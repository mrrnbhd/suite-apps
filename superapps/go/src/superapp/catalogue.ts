import {
  MAX_INDEX_BYTES,
  type MiniappCapability,
  type MiniappIndexEntry,
  type MiniappIndexFailureReason,
  type PlatformFitView,
  parseMiniappIndexJson,
  platformFit,
  platformFitView,
  SUITE_INDEX_PUBLIC_KEY,
  verifyMiniappIndex,
} from "@suite/miniapp";
import type { MiniappInstallFailedStage, MiniappInstallProgress } from "@suite/miniapp/contracts";
import { GO_SUPERAPP } from "@suite/miniapp/platforms";
import type { KeyValueStore } from "../contract/index.js";
import { compareMiniappVersions, sha256Hex } from "../contract/index.js";
import {
  GO_SUPERAPP_CAPABILITIES,
  type InstallFailureReason,
  type InstallOutcome,
  MAX_ARCHIVE_BYTES,
  type MiniappStore,
} from "./miniapps.js";

/**
 * The published catalogue, read on the phone.
 *
 * This is the same index the desktop shell reads: the same pinned operator key, imported from
 * `@suite/miniapp` (`packages/miniapp/src/pinnedKey.ts`) rather than copied, the same
 * `https://flatpak.suite.run/index.json`, and the same `@suite/miniapp` verifier. Go does not parse
 * or check the index itself. `parseMiniappIndexJson` refuses an oversized file, a duplicate key and a
 * malformed entry; `verifyMiniappIndex` refuses an unsigned index, a changed one, one signed by a key
 * this superapp does not pin, an expired one and a lower `sequence`. A higher sequence is accepted on
 * its signature even when the superapp missed publications, so a gap cannot strand the catalogue;
 * `previous` stays the audit link. Only after all of that does a row become visible.
 *
 * What this module adds is a superapp-side head record: the last verified `sequence` and digest, kept
 * in the app's own key-value store so a replay is refused on the next launch too. The head is
 * written only after every check passed.
 */

/** The published index, beside the Flatpak summary on the store's own origin (same as desktop). */
export const DEFAULT_CATALOGUE_INDEX_URL = "https://flatpak.suite.run/index.json";

export const INDEX_HEAD_KEY = "index-head";
const INDEX_HEAD_VERSION = 1;

const INDEX_TIMEOUT_MS = 15_000;
const ARCHIVE_TIMEOUT_MS = 60_000;

/** Go's declaration for a platform check, including the capabilities this build serves. */
const CATALOGUE_SUPERAPP = { ...GO_SUPERAPP, capabilities: GO_SUPERAPP_CAPABILITIES };

/** A request function, injected so tests never touch the network. */
export type CatalogueFetch = (input: string, init?: RequestInit) => Promise<Response>;

/** The last verified index, so a replay cannot move the catalogue backwards. */
export interface CatalogueHead {
  readonly sequence: number;
  readonly digest: string;
}

/** The action the catalogue row offers for one available version. */
export type CatalogueAction = "install" | "update" | "reinstall" | "current";

/** One miniapp the verified index offers, with what is installed beside it. */
export interface CatalogueEntry {
  readonly id: string;
  readonly name: string;
  /**
   * The position the verified index gave this miniapp.
   *
   * The index is the one ordered declaration the superapp has, so Home can show a
   * shadow shelf in the publisher's order without a domain id in the shell.
   */
  readonly order: number;
  readonly description: string | null;
  readonly version: string;
  readonly capabilities: readonly MiniappCapability[];
  /**
   * What this phone knows about the miniapp's `platforms`.
   *
   * The index does not carry a platform declaration, so a covered capability
   * set is `unknown` here — never `available`. The archive's manifest is read at
   * install and the store refuses a kind this phone is not (S4.8).
   */
  readonly platform: PlatformFitView;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly url: string;
  readonly publisher: string;
  readonly installedVersion: string | null;
  readonly action: CatalogueAction;
}

export type CatalogueLoad =
  | {
      readonly ok: true;
      readonly entries: readonly CatalogueEntry[];
      readonly sequence: number;
      readonly digest: string;
    }
  | {
      readonly ok: false;
      readonly reason: "unreachable" | "refused";
      readonly message: string;
    };

export type CatalogueInstall =
  | {
      readonly ok: true;
      readonly entry: CatalogueEntry;
      readonly action: Exclude<CatalogueAction, "current">;
      readonly outcome: Extract<InstallOutcome, { readonly ok: true }>;
    }
  | {
      readonly ok: false;
      readonly reason: InstallFailureReason | "missing" | "unreachable";
      readonly message: string;
    };

export interface CatalogueOptions {
  readonly miniapps: MiniappStore;
  /** The store that holds the head record. Namespaced by the caller. */
  readonly store: Pick<KeyValueStore, "get" | "set">;
  /** Production never passes this; a test does. */
  readonly indexUrl?: string;
  readonly operatorKeys?: readonly string[];
  readonly now?: Date;
  readonly fetch?: CatalogueFetch;
}

/** Report one install stage to the surface that started it. */
export type CatalogueProgressReporter = (progress: MiniappInstallProgress) => void;

export interface Catalogue {
  /** Fetch, verify and list. Nothing is returned unless the whole index verified. */
  load(): Promise<CatalogueLoad>;
  /** Install the displayed version, replacing the same version only when it is a reinstall. */
  install(
    id: string,
    version: string,
    onProgress?: CatalogueProgressReporter,
  ): Promise<CatalogueInstall>;
  /** Remove every installed version of a miniapp. Documents live outside the miniapp root and stay. */
  remove(id: string): Promise<void>;
  /** The last verified head, for tests and a status line. */
  head(): Promise<CatalogueHead | null>;
}

export function createCatalogue(options: CatalogueOptions): Catalogue {
  const fetchImpl = options.fetch ?? fetch;
  const indexUrl = options.indexUrl ?? DEFAULT_CATALOGUE_INDEX_URL;
  const operatorKeys = options.operatorKeys ?? [SUITE_INDEX_PUBLIC_KEY];
  const now = () => options.now ?? new Date();

  /** The last loaded index, kept so `install` installs what was displayed. */
  let offered: ReadonlyMap<string, MiniappIndexEntry> = new Map();

  const readHead = async (): Promise<CatalogueHead | null> => {
    const raw = await options.store.get(INDEX_HEAD_KEY);
    if (raw === null || raw.length === 0) return null;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      throw new Error("the recorded catalogue head is not valid JSON");
    }
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("the recorded catalogue head is malformed");
    }
    const record = value as Record<string, unknown>;
    if (record.version !== INDEX_HEAD_VERSION) {
      throw new Error("the recorded catalogue head has an unknown version");
    }
    if (
      typeof record.sequence !== "number" ||
      !Number.isSafeInteger(record.sequence) ||
      record.sequence < 0
    ) {
      throw new Error("the recorded catalogue head has no usable sequence");
    }
    if (typeof record.digest !== "string" || !/^[a-f0-9]{64}$/u.test(record.digest)) {
      throw new Error("the recorded catalogue head has no usable digest");
    }
    return { sequence: record.sequence, digest: record.digest };
  };

  const writeHead = async (head: CatalogueHead): Promise<void> => {
    await options.store.set(
      INDEX_HEAD_KEY,
      JSON.stringify({ version: INDEX_HEAD_VERSION, ...head }),
    );
  };

  const load = async (): Promise<CatalogueLoad> => {
    let text: string;
    try {
      text = await fetchIndexText(indexUrl, fetchImpl);
    } catch (error) {
      return {
        ok: false,
        reason: "unreachable",
        message: `The published catalogue could not be fetched: ${errorText(error)}.`,
      };
    }

    const parsed = parseMiniappIndexJson(text);
    if (!parsed.ok) {
      return {
        ok: false,
        reason: "refused",
        message: looksUnsigned(text)
          ? "This catalogue index is unsigned; a catalogue must carry at least one operator signature."
          : `This catalogue index is not valid: ${parsed.issues
              .map((issue) =>
                issue.path.length > 0 ? `${issue.path}: ${issue.message}` : issue.message,
              )
              .join("; ")}.`,
      };
    }

    let head: CatalogueHead | null;
    try {
      head = await readHead();
    } catch (error) {
      return {
        ok: false,
        reason: "refused",
        message: `The trusted catalogue head could not be read: ${errorText(error)}.`,
      };
    }

    const verified = await verifyMiniappIndex(parsed.value, {
      operatorKeys,
      now: now(),
      head,
      floorSpelling: parsed.floorSpelling,
    });
    if (!verified.ok) {
      return {
        ok: false,
        reason: "refused",
        message: describeVerification(
          parsed.value,
          verified.reason,
          verified.message,
          operatorKeys,
        ),
      };
    }

    try {
      await writeHead({ sequence: parsed.value.sequence, digest: verified.digest });
    } catch (error) {
      return {
        ok: false,
        reason: "refused",
        message: `The verified index could not be recorded, so a later rollback could not be refused: ${errorText(error)}.`,
      };
    }

    const installed = new Map(
      (await options.miniapps.discover()).map((miniapp) => [miniapp.manifest.id, miniapp] as const),
    );

    // One row per miniapp. The index may carry several versions; the newest is what a person is
    // offered, and the installed version beside it says whether that is an update.
    const newest = new Map<string, MiniappIndexEntry>();
    for (const entry of parsed.value.entries) {
      const current = newest.get(entry.id);
      if (current === undefined || compareMiniappVersions(entry.version, current.version) > 0) {
        newest.set(entry.id, entry);
      }
    }

    offered = newest;

    // The index's own order is the shelf's order. Sorting by name here would
    // replace the publisher's declaration with an accident of the alphabet, and
    // a superapp-owned order table would be the container learning a domain.
    const entries = [...newest.values()].map((entry, order): CatalogueEntry => {
      const miniapp = installed.get(entry.id);
      const installedVersion = miniapp?.manifest.version ?? null;
      return {
        id: entry.id,
        name: entry.name,
        order,
        description: entry.description ?? null,
        version: entry.version,
        capabilities: entry.capabilities,
        platform: cataloguePlatform(entry.platforms, entry.capabilities),
        sizeBytes: entry.archive.size,
        sha256: entry.archive.sha256,
        url: entry.archive.url,
        publisher: entry.publisher,
        installedVersion,
        action: actionFor(installedVersion, entry.version),
      };
    });

    return { ok: true, entries, sequence: parsed.value.sequence, digest: verified.digest };
  };

  const install = async (
    id: string,
    version: string,
    onProgress: CatalogueProgressReporter = () => {},
  ): Promise<CatalogueInstall> => {
    const report = (progress: MiniappInstallProgress): void => onProgress(progress);

    const entry = offered.get(id);
    if (entry === undefined || entry.version !== version) {
      return {
        ok: false,
        reason: "missing",
        message: "That app is not in the catalogue this screen verified. Refresh and try again.",
      };
    }

    const installedVersion = await installedVersionOf(options.miniapps, id);
    const action = actionFor(installedVersion, entry.version);
    if (action === "current") {
      return {
        ok: false,
        reason: "invalid",
        message: `${entry.name} ${entry.version} is already the newest installed version. Reinstall only replaces the same version.`,
      };
    }

    // The index carries capabilities, so a definite mismatch is refused before the
    // archive is downloaded. A platform-only mismatch is caught by the miniapp store
    // once it reads the manifest.
    const fit = platformFit(
      {
        ...(entry.platforms === undefined ? {} : { platforms: entry.platforms }),
        capabilities: entry.capabilities,
      },
      CATALOGUE_SUPERAPP,
    );
    if (fit.state === "unavailable") {
      return {
        ok: false,
        reason: "platform",
        message: fit.reason ?? "That miniapp is not available on this phone.",
      };
    }

    // The index's archive size is the display total. It is never a percentage guessed
    // before the request starts, and a server that sends no chunks simply reaches it once.
    const totalBytes = entry.archive.size > 0 ? entry.archive.size : undefined;
    const download = (receivedBytes: number): MiniappInstallProgress => ({
      stage: "download",
      receivedBytes,
      ...(totalBytes === undefined ? {} : { totalBytes }),
    });
    report(download(0));

    let bytes: Uint8Array;
    try {
      bytes = await fetchArchive(entry.archive.url, fetchImpl, (received) =>
        report(download(received)),
      );
      report(download(bytes.byteLength));
    } catch (error) {
      const message = `The archive for ${entry.name} ${entry.version} could not be fetched: ${errorText(error)}.`;
      report({ stage: "failed", failedStage: "download", detail: message });
      return { ok: false, reason: "unreachable", message };
    }

    report({ stage: "verify" });
    // Checked here as well as inside the store so the refusal happens before the zip reader sees
    // a byte. The store repeats it because it is the last gate before extraction.
    if ((await sha256Hex(bytes)) !== entry.archive.sha256) {
      const message =
        "That archive does not match the digest the catalogue displayed; it was refused before it was opened.";
      report({ stage: "failed", failedStage: "verify", detail: message });
      return { ok: false, reason: "digest", message };
    }

    report({ stage: "extract" });
    const outcome = await options.miniapps.install(bytes, {
      // A reinstall of the same version replaces that directory. An update is a new version
      // directory beside the old one, so the previous version stays for rollback.
      replace: action === "reinstall",
      expected: {
        id: entry.id,
        version: entry.version,
        sha256: entry.archive.sha256,
        size: entry.archive.size,
      },
    });
    if (!outcome.ok) {
      report({
        stage: "failed",
        failedStage: installFailureStage(outcome.reason),
        detail: outcome.message,
      });
      return { ok: false, reason: outcome.reason, message: outcome.message };
    }

    report({ stage: "consent" });
    report({ stage: "done" });
    return {
      ok: true,
      entry: {
        ...entryToCatalogue(entry),
        installedVersion: entry.version,
        action: "current",
      },
      action,
      outcome,
    };
  };

  const remove = async (id: string): Promise<void> => {
    await options.miniapps.uninstall(id);
  };

  return { load, install, remove, head: readHead };
}

/**
 * What the index lets this phone know about a miniapp's platforms.
 *
 * A current index carries the manifest's declaration, so the row can say the
 * miniapp is built for `desktop` without downloading it. An older index has no
 * declaration: a covered capability set is then unknown, never available. The
 * archive's manifest is read at install either way, where the miniapp store refuses
 * a kind this phone is not (S4.8).
 */
function cataloguePlatform(
  platforms: readonly string[] | undefined,
  capabilities: readonly MiniappCapability[],
): PlatformFitView {
  const fit = platformFit(
    {
      ...(platforms === undefined ? {} : { platforms }),
      capabilities,
    },
    CATALOGUE_SUPERAPP,
  );
  if (fit.state === "unknown") {
    return {
      state: "unknown",
      reason:
        "platform unknown — the catalogue index carries no platform declaration; the install checks the miniapp",
    };
  }
  return platformFitView(fit);
}

/** What the row offers: nothing installed, an older version, the same version, or a newer one. */
export function actionFor(
  installedVersion: string | null,
  offeredVersion: string,
): CatalogueAction {
  if (installedVersion === null) return "install";
  const order = compareMiniappVersions(offeredVersion, installedVersion);
  if (order > 0) return "update";
  if (order === 0) return "reinstall";
  return "current";
}

async function installedVersionOf(miniapps: MiniappStore, id: string): Promise<string | null> {
  const miniapp = (await miniapps.discover()).find((candidate) => candidate.manifest.id === id);
  return miniapp?.manifest.version ?? null;
}

function entryToCatalogue(entry: MiniappIndexEntry): CatalogueEntry {
  return {
    id: entry.id,
    name: entry.name,
    // A single install result has no shelf position; the next load assigns one.
    order: 0,
    description: entry.description ?? null,
    version: entry.version,
    capabilities: entry.capabilities,
    platform: cataloguePlatform(entry.platforms, entry.capabilities),
    sizeBytes: entry.archive.size,
    sha256: entry.archive.sha256,
    url: entry.archive.url,
    publisher: entry.publisher,
    installedVersion: null,
    action: "install",
  };
}

/**
 * A refusal in the sentence a person sees.
 *
 * Each branch names the rule instead of "invalid": a changed index, a key this superapp does not pin,
 * an expired catalogue, a lower sequence and a broken chain are different facts with different
 * next steps.
 */
function describeVerification(
  index: { readonly threshold: number; readonly signatures: readonly { readonly key: string }[] },
  reason: MiniappIndexFailureReason,
  message: string,
  operatorKeys: readonly string[],
): string {
  if (reason === "signature") {
    return "This catalogue index was changed after it was signed: an operator signature does not verify.";
  }
  if (reason === "threshold") {
    const pinned = new Set(operatorKeys);
    if (!index.signatures.some((signature) => pinned.has(signature.key))) {
      return "This catalogue index is signed by an operator key this superapp does not pin, so it was refused.";
    }
    return `This catalogue index carries fewer valid operator signatures than its threshold of ${index.threshold}.`;
  }
  if (reason === "expired") return message;
  if (reason === "rollback") return message;
  if (reason === "chain") {
    return message.length > 0
      ? message
      : "This catalogue index does not name the digest of the index it would replace, so the chain is refused.";
  }
  return message;
}

/** True when the text parses as an object with no signatures at all. */
function looksUnsigned(text: string): boolean {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return false;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return false;
  const signatures = (raw as Record<string, unknown>).signatures;
  return !Array.isArray(signatures) || signatures.length === 0;
}

async function fetchIndexText(url: string, fetchImpl: CatalogueFetch): Promise<string> {
  const response = await fetchImpl(url, {
    headers: { accept: "application/json" },
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(INDEX_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`the server answered ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_INDEX_BYTES) {
    throw new Error(`the index is larger than ${MAX_INDEX_BYTES} bytes`);
  }
  return new TextDecoder().decode(bytes);
}

/** Which stage an installer refusal belongs to, for the row's sentence. */
function installFailureStage(reason: InstallFailureReason): MiniappInstallFailedStage {
  return reason === "files" || reason === "failed" ? "extract" : "verify";
}

async function fetchArchive(
  url: string,
  fetchImpl: CatalogueFetch,
  onProgress?: (receivedBytes: number) => void,
): Promise<Uint8Array> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("the catalogue entry names an archive URL this superapp will not fetch");
  }
  if (parsed.protocol !== "https:" || parsed.username !== "" || parsed.password !== "") {
    throw new Error("the catalogue entry names an archive URL this superapp will not fetch");
  }

  const response = await fetchImpl(url, {
    headers: { accept: "application/octet-stream" },
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(ARCHIVE_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`the archive server answered ${response.status}`);
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_ARCHIVE_BYTES) {
    throw new Error("the archive is larger than this superapp will read");
  }
  const body = response.body;
  if (body === null) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_ARCHIVE_BYTES) {
      throw new Error("the archive is larger than this superapp will read");
    }
    onProgress?.(bytes.byteLength);
    return bytes;
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value === undefined) continue;
    chunks.push(value);
    received += value.byteLength;
    onProgress?.(received);
  }
  if (received > MAX_ARCHIVE_BYTES) {
    throw new Error("the archive is larger than this superapp will read");
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return "an unknown error";
}
