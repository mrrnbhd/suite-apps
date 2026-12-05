import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  decideUpdate,
  type InstalledBuild,
  newestSlopUpdate,
  parseChecksum,
  parseSlopReleases,
  type SlopUpdateCandidate,
  UPDATE_RELEASE_REPO,
  type UpdateDecision,
} from "./updateFeed.js";

/**
 * The Windows slop auto-updater.
 *
 * Only an installed, packaged slop build checks. A checkout, stable, nightly and
 * preview never do: the channel is a local profile marker, and this module is
 * the one place that reads it for updates. The check is user-gated (the
 * `updates.json` preference, toggled from the Help menu), and there is no
 * telemetry: one release-list request and, only when a release is newer, one
 * checksum and one installer download, each carrying no account and no install
 * id.
 *
 * The installer is unsigned. The `.sha256` beside it proves the bytes match what
 * the release page serves; it does not prove who built them, and SmartScreen may
 * still warn. That is the slop channel's stated trade, and the README says so.
 */

export const UPDATE_PREFERENCES_FILE = "updates.json";
export const UPDATE_PREFERENCES_VERSION = 1;
export const UPDATE_FEED_VARIABLE = "SUITE_DESK_UPDATE_FEED";
export const UPDATE_OFF_VARIABLE = "SUITE_DESK_UPDATE";

/** The public release list. A caller may point the variable at a fixture. */
export const DEFAULT_UPDATE_FEED_URL = `https://api.github.com/repos/${UPDATE_RELEASE_REPO}/releases?per_page=30`;

/** One installer, larger than any Suite Desk build this superapp would fetch. */
export const MAX_UPDATE_INSTALLER_BYTES = 512 * 1024 * 1024;
const MAX_CHECKSUM_BYTES = 4096;
const FEED_TIMEOUT_MS = 20_000;
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

export interface UpdatePreferences {
  readonly version: typeof UPDATE_PREFERENCES_VERSION;
  /** Check for and prepare a slop update after launch. */
  readonly autoUpdate: boolean;
}

export const DEFAULT_UPDATE_PREFERENCES: UpdatePreferences = {
  version: UPDATE_PREFERENCES_VERSION,
  autoUpdate: true,
};

/**
 * Whether this build may check at all.
 *
 * The slop channel is the one unsigned auto-update path. Everything else keeps
 * its own update mechanism (Flatpak, APK, the release installer), and an
 * unpackaged build has no installer to replace.
 */
export function updatesEligible(input: {
  readonly platform: NodeJS.Platform;
  readonly isPackaged: boolean;
  readonly channel: string | undefined;
}): boolean {
  return input.platform === "win32" && input.isPackaged && input.channel === "slop";
}

/** The feed URL, or null when a test or operator switched the check off. */
export function updateFeedUrlFor(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  const off = env[UPDATE_OFF_VARIABLE]?.trim().toLowerCase();
  if (off === "off" || off === "none" || off === "0") return null;
  const override = env[UPDATE_FEED_VARIABLE]?.trim();
  return override !== undefined && override.length > 0 ? override : DEFAULT_UPDATE_FEED_URL;
}

/**
 * Read the preference file.
 *
 * A missing file is the default (on), because a shipped slop build is the one
 * place a person expects the next push. A malformed file is the default too, but
 * only after the caller has reported it: an unreadable preference is not a
 * reason to run an unattended installer, so `main` turns the default into a
 * visible setting rather than a silent one.
 */
export async function loadUpdatePreferences(
  dataRoot: string,
): Promise<{ readonly preferences: UpdatePreferences; readonly problem: string | null }> {
  let text: string;
  try {
    text = await readFile(join(dataRoot, UPDATE_PREFERENCES_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { preferences: DEFAULT_UPDATE_PREFERENCES, problem: null };
    }
    return {
      preferences: DEFAULT_UPDATE_PREFERENCES,
      problem: "The update preference could not be read; the default is in use.",
    };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {
      preferences: DEFAULT_UPDATE_PREFERENCES,
      problem: "The update preference is not JSON; the default is in use.",
    };
  }
  if (typeof raw !== "object" || raw === null) {
    return {
      preferences: DEFAULT_UPDATE_PREFERENCES,
      problem: "The update preference has no record; the default is in use.",
    };
  }
  const record = raw as Record<string, unknown>;
  return {
    preferences: {
      version: UPDATE_PREFERENCES_VERSION,
      autoUpdate: record.autoUpdate !== false,
    },
    problem: null,
  };
}

/** Write the preference atomically. A failure reaches the person, not a log only. */
export async function saveUpdatePreferences(
  dataRoot: string,
  preferences: UpdatePreferences,
): Promise<void> {
  await mkdir(dataRoot, { recursive: true });
  const target = join(dataRoot, UPDATE_PREFERENCES_FILE);
  const temporary = `${target}.tmp`;
  await writeFile(
    temporary,
    `${JSON.stringify(
      { version: UPDATE_PREFERENCES_VERSION, autoUpdate: preferences.autoUpdate },
      null,
      2,
    )}\n`,
  );
  await rename(temporary, target);
}

export type UpdateCheck =
  | { readonly ok: true; readonly decision: UpdateDecision }
  | { readonly ok: false; readonly message: string };

/**
 * Fetch the release list and decide.
 *
 * A failed request is a sentence, never a thrown error at launch: a machine
 * offline, GitHub rate limiting an anonymous request, or a release page being
 * written must not stop the app or leave a half-downloaded installer.
 */
export async function checkForSlopUpdate(input: {
  readonly current: InstalledBuild;
  readonly feedUrl: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<UpdateCheck> {
  const fetchImpl = input.fetchImpl ?? fetch;
  let raw: unknown;
  try {
    const response = await fetchImpl(input.feedUrl, {
      method: "GET",
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": "Suite-Desk-Slop-Updater",
      },
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });
    if (!response.ok) {
      return {
        ok: false,
        message:
          response.status === 403
            ? "GitHub refused the update check (its anonymous request limit may be reached). Try again later."
            : `The update check answered ${response.status}.`,
      };
    }
    raw = await response.json();
  } catch (error) {
    return { ok: false, message: `The update check could not reach GitHub: ${errorText(error)}.` };
  }
  return {
    ok: true,
    decision: decideUpdate(newestSlopUpdate(parseSlopReleases(raw)), input.current),
  };
}

export type PreparedUpdate =
  | {
      readonly ok: true;
      readonly candidate: SlopUpdateCandidate;
      readonly path: string;
      readonly sha256: string;
    }
  | { readonly ok: false; readonly message: string };

/**
 * Download the installer and prove its checksum before anything runs.
 *
 * The checksum is fetched first and the installer is written through a temporary
 * sibling, so a failed or oversized download leaves no file the rest of the app
 * could mistake for an update. The caller still owns the confirmation and the
 * restart.
 */
export async function prepareSlopUpdate(input: {
  readonly candidate: SlopUpdateCandidate;
  readonly dataRoot: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<PreparedUpdate> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const cacheRoot = join(input.dataRoot, "updates");

  let checksumText: string;
  try {
    const response = await fetchImpl(input.candidate.checksum.url, {
      method: "GET",
      headers: { accept: "text/plain", "user-agent": "Suite-Desk-Slop-Updater" },
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { ok: false, message: `The checksum could not be fetched (${response.status}).` };
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_CHECKSUM_BYTES) {
      return { ok: false, message: "The checksum file is too large to be a checksum." };
    }
    checksumText = new TextDecoder().decode(bytes);
  } catch (error) {
    return { ok: false, message: `The checksum could not be fetched: ${errorText(error)}.` };
  }

  const parsed = parseChecksum(checksumText, input.candidate.installer.name);
  if (!parsed.ok) return { ok: false, message: parsed.message };

  let installed: Uint8Array;
  try {
    const response = await fetchImpl(input.candidate.installer.url, {
      method: "GET",
      headers: { accept: "application/octet-stream", "user-agent": "Suite-Desk-Slop-Updater" },
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { ok: false, message: `The installer could not be downloaded (${response.status}).` };
    }
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_UPDATE_INSTALLER_BYTES) {
      return { ok: false, message: "The installer is larger than this superapp will download." };
    }
    installed = new Uint8Array(await response.arrayBuffer());
    if (installed.byteLength > MAX_UPDATE_INSTALLER_BYTES) {
      return { ok: false, message: "The installer is larger than this superapp will download." };
    }
  } catch (error) {
    return { ok: false, message: `The installer could not be downloaded: ${errorText(error)}.` };
  }

  const digest = createHash("sha256").update(installed).digest("hex");
  if (digest !== parsed.sha256) {
    return {
      ok: false,
      message: "The downloaded installer does not match its published SHA-256; it was not run.",
    };
  }

  const destination = join(cacheRoot, input.candidate.installer.name);
  const temporary = join(cacheRoot, `.tmp-${digest.slice(0, 12)}.exe`);
  try {
    await mkdir(cacheRoot, { recursive: true });
    await writeFile(temporary, installed);
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    return { ok: false, message: `The installer could not be saved: ${errorText(error)}.` };
  }

  return {
    ok: true,
    candidate: input.candidate,
    path: destination,
    sha256: digest,
  };
}

/**
 * The silent NSIS arguments.
 *
 * `/S` is silent. `--updated` tells electron-builder's installer this is an
 * update rather than a first install, and `--force-run` makes the assisted
 * installer launch the app after a silent run. The app ignores both if it sees
 * them in its own argv.
 */
export function silentInstallerArgs(): readonly string[] {
  return ["/S", "--updated", "--force-run"];
}

/** A sentence for the confirmation and the notice. The version is the only changing fact. */
export function updateMessage(candidate: SlopUpdateCandidate): string {
  return `Suite Desk Slop ${candidate.version} (${candidate.revision}) is ready. It is unsigned; Windows SmartScreen may warn when it installs.`;
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return "an unknown error";
}
