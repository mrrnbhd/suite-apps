import { Directory, Filesystem } from "@capacitor/filesystem";
import { SUITE_MINIAPP_PUBLIC_KEY } from "@suite/miniapp/pinned-key";
import { GO_SUPERAPP, platformFit } from "@suite/miniapp/platforms";
import {
  buildMiniappArchive,
  MiniappArchiveError,
  type MiniappArchiveLimits,
  readMiniappArchive,
} from "@suite/superapp-runtime/superapp/archive";
import {
  bytesToBase64,
  checkNetworkPolicy,
  compareMiniappVersions,
  DEFAULT_MINIAPP_RING,
  type MiniappCapability,
  type MiniappManifest,
  type MiniappRing,
  miniappAllows,
  miniappDocumentSealsNetwork,
  miniappFitsSuperapp,
  networkAllowlist,
  parseMiniappManifest,
  sha256Hex,
  verifyMiniappFiles,
  verifyMiniappSignature,
} from "../contract/index.js";
import { MINIAPP_BOOTSTRAP_ENTRY, miniappEntryDocument } from "./miniappEntry.js";

/**
 * Installed domain miniapps.
 *
 * Three things this deliberately does not do: parse a domain's data, import a miniapp's code
 * to ask what it is, or keep a miniapp that failed verification. The first two are the container
 * learning a domain; the third is the whole point of the signature.
 *
 * Storage layout is `miniapps/<id>/<version>/`, so two versions can exist at once and an
 * upgrade can fall back to the one that worked.
 */

/** Where miniapps live, relative to the app's data directory. */
const ROOT = "miniapps";

const MIB = 1024 * 1024;

/**
 * The compressed archive size this superapp accepts.
 *
 * The shared reader owns the per-entry, total and entry-count limits; this is the one cap the
 * caller sets, because it is the size a person chose to download. A miniapp larger than this is
 * refused before a single entry is decompressed.
 */
export const MAX_ARCHIVE_BYTES = 64 * MIB;

/**
 * The key that signs miniapps, re-exported from the shared trust root.
 *
 * `@suite/miniapp` pins `SUITE_MINIAPP_PUBLIC_KEY` at `packages/miniapp/src/pinnedKey.ts`, and the desktop
 * superapp reads the same constant. Keeping one copy is the point: two pins would let the phone and the
 * desktop accept different miniapps while both calling themselves Suite. An empty value refuses every
 * miniapp, which is the correct default for a build with no key: an unverified miniapp is never better
 * than no miniapp.
 *
 * The private half is a release secret and lives outside this repository, at
 * `~/.config/suite/keys/miniapp-key` (or wherever `SUITE_KEYS_DIR` points). `pnpm planner:miniapp`
 * reads it from `$SUITE_MINIAPP_KEY` or that file. `pnpm keys status` prints its fingerprint and
 * says whether the key on this machine is the key this constant trusts — the check that matters,
 * because a miniapp signed by anything else is refused on the device as `untrusted`.
 *
 * Rotation is one change: `pnpm keys generate miniapp`, put the public half in the shared pin, rebuild
 * every miniapp. [Keys](../../../../docs/operate/keys.md) states the procedure and what a fingerprint
 * proves.
 */
export const MINIAPP_PUBLIC_KEY = SUITE_MINIAPP_PUBLIC_KEY;

/**
 * What this build implements. Bumped when the superapp services a miniapp may call change.
 *
 * 2 added `notifications`: a miniapp may ask for a reminder to be delivered by the phone's own alarm
 * clock. 3 added `files`: the miniapp-scoped store and the platform picker and share sheet. A miniapp
 * that declares 3 needs a superapp that has it; a miniapp that declares 1 or 2 still installs.
 */
export const SUPERAPP_CONTRACT_VERSION = 3;
export const SUPERAPP_VERSION = 1;

/**
 * The miniapp capabilities this superapp actually serves.
 *
 * The list itself lives in `@suite/miniapp/platforms`, beside Desk's, so the
 * catalogue compares one shared fact rather than a copy that drifts. Go serves
 * `documents`, `storage`, `recents`, `notifications`, `files` and the per-miniapp
 * `identity.miniapp`; `network` is the miniapp's own declared egress, which the superapp
 * permits and holds to a sealed CSP. It does **not** serve `relay`, `commands`
 * or projections: a phone has no relay worker to supervise and no superapp command
 * surface, and a miniapp that requires those is refused rather than half-loaded.
 *
 * S4.8 says a superapp refuses a miniapp naming a capability it does not implement,
 * rather than installing it and letting the first call fail.
 */
export const GO_SUPERAPP_CAPABILITIES: readonly MiniappCapability[] = [...GO_SUPERAPP.capabilities];

export interface InstalledMiniapp {
  readonly manifest: MiniappManifest;
  /** Where the miniapp's entry lives, as a URL the WebView can import. */
  readonly entryUrl: string;
  readonly installedAt: number;
  readonly bytes: number;
}

export type InstallFailureReason =
  | "unreadable"
  | "invalid"
  | "unsigned"
  | "untrusted"
  | "files"
  | "digest"
  | "superapp"
  | "capability"
  | "platform"
  | "policy"
  | "failed";

export type InstallOutcome =
  | { readonly ok: true; readonly miniapp: InstalledMiniapp }
  | {
      readonly ok: false;
      readonly reason: InstallFailureReason;
      readonly message: string;
    };

/**
 * The catalogue entry an archive is being installed for.
 *
 * S12.7: the bytes installed must be the bytes the index displayed. The digest is checked before
 * the archive is read at all, so a changed archive costs no decompression; the id and version are
 * checked after the manifest parses, so a readable archive cannot silently become another app.
 */
export interface ExpectedMiniapp {
  readonly id: string;
  readonly version: string;
  readonly sha256: string;
  readonly size?: number;
}

export interface MiniappInstallOptions {
  /** Replace the same version directory. The catalogue names this for a reinstall. */
  readonly replace?: boolean;
  /** The verified index entry this archive must match. */
  readonly expected?: ExpectedMiniapp;
}

/**
 * A path the superapp writes itself, never a manifest payload.
 *
 * The wrapper is generated from the verified entry on every mount, so it is not
 * part of the signature and must not make a legitimate install look padded. The
 * name is superapp-reserved; a manifest that lists it is refused below.
 */
function isSuperappGeneratedEntry(path: string): boolean {
  return path === MINIAPP_BOOTSTRAP_ENTRY || path.endsWith(`/${MINIAPP_BOOTSTRAP_ENTRY}`);
}

/**
 * The URL a miniapp file is served from.
 *
 * Capacitor proxies `/_capacitor_file_/` to the real filesystem from its own origin, so a
 * miniapp's relative imports, `.wasm` and fonts resolve exactly as they would from `dist/`.
 * Verified on a device: an `import()` of this shape runs, and a `WebAssembly.instantiate`
 * of a relative `.wasm` inside it succeeds.
 */
export function miniappFileUrl(absoluteDir: string, relativePath: string): string {
  // Normalised here rather than at every call site: `getUri` hands back `file:///data/...`,
  // and naively prefixing that produced `/_capacitor_file_//data/...`, which resolves on
  // this WebView but is not a URL worth relying on.
  const dir = absoluteDir.replace(/^file:\/\//u, "").replace(/\/+$/u, "");
  const relative = relativePath.replace(/^\/+/u, "");
  const rooted = dir.startsWith("/") ? dir : `/${dir}`;
  return `https://localhost/_capacitor_file_${rooted}/${relative}`;
}

interface ManifestEnvelope {
  readonly manifest: MiniappManifest;
  /** Payload files from the archive, excluding `miniapp.json`. */
  readonly files: ReadonlyMap<string, Uint8Array>;
}

/** One candidate the loader refused, so a caller can say why rather than only that it vanished. */
export interface MiniappIssue {
  readonly id: string | null;
  readonly version: string | null;
  readonly reason: Extract<InstallOutcome, { readonly ok: false }>["reason"];
  readonly message: string;
}

function refusal(
  reason: MiniappIssue["reason"],
  message: string,
  id: string | null = null,
  version: string | null = null,
): MiniappIssue {
  return { id, version, reason, message };
}

/**
 * The capability the superapp does not serve, or null.
 *
 * Named one by one rather than "unsupported miniapp": the person needs to know whether the app is
 * built for a newer superapp or asks for something this phone does not do (S4.8).
 */
function unsupportedCapability(
  manifest: Pick<MiniappManifest, "id" | "name" | "capabilities">,
  served: readonly MiniappCapability[],
): string | null {
  const missing = manifest.capabilities.filter((capability) => !served.includes(capability));
  if (missing.length === 0) return null;
  return `${manifest.name} asks for ${missing.join(", ")}, which Suite Go does not serve.`;
}

/**
 * Read a miniapp archive through the shared contract.
 *
 * `readMiniappArchive` is the same reader the desktop superapp uses: it streams the zip, checks each
 * entry's declared size before decompressing and the bytes produced after, and refuses unsafe
 * paths, duplicates, symlinks and non-regular entries, too many files, and an archive without a
 * root `miniapp.json`. This function owns only the manifest parse; the archive owns the zip.
 */
async function readEnvelope(
  bytes: Uint8Array,
  limits: MiniappArchiveLimits,
): Promise<
  | { readonly ok: true; readonly envelope: ManifestEnvelope }
  | { readonly ok: false; readonly issue: MiniappIssue }
> {
  let archive: Awaited<ReturnType<typeof readMiniappArchive>>;
  try {
    archive = await readMiniappArchive(bytes, limits);
  } catch (error) {
    return {
      ok: false,
      issue: refusal(
        "invalid",
        error instanceof MiniappArchiveError
          ? error.message
          : "That file is not a miniapp archive this build can read.",
      ),
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(archive.manifestBytes));
  } catch {
    return {
      ok: false,
      issue: refusal("invalid", "That miniapp's miniapp.json is not valid JSON."),
    };
  }

  const parsed = parseMiniappManifest(raw);
  if (!parsed.ok) {
    return {
      ok: false,
      issue: refusal(
        "invalid",
        "That file is not a Suite miniapp, or its manifest is not one this build reads.",
      ),
    };
  }

  return { ok: true, envelope: { manifest: parsed.value, files: archive.files } };
}

/**
 * Bytes through the filesystem plugin, base64 on both sides.
 *
 * `writeFile` rejects a plain string as invalid input — it wants base64 or a Blob — and a plain
 * write would have "worked" only by accident on a platform that accepted it. Writing and reading
 * the same way means the manifest on disk round-trips regardless.
 */
async function readFileBytes(path: string): Promise<Uint8Array> {
  const file = await Filesystem.readFile({ path, directory: Directory.Data });
  const base64 = typeof file.data === "string" ? file.data : "";
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function readTextFile(path: string): Promise<string> {
  return new TextDecoder().decode(await readFileBytes(path));
}

async function writeTextFile(path: string, text: string): Promise<void> {
  await Filesystem.writeFile({
    path,
    data: bytesToBase64(new TextEncoder().encode(text)),
    directory: Directory.Data,
    recursive: true,
  });
}

/** The text at a path, or null when there is no readable file there. */
async function readTextFileOrNull(path: string): Promise<string | null> {
  try {
    return await readTextFile(path);
  } catch {
    return null;
  }
}

/**
 * Create a directory, tolerating the one answer that means it is already done.
 *
 * Android's filesystem plugin reports `mkdir` on an existing directory as
 * `Directory ... already exists, cannot be overwritten` even with
 * `recursive: true` (the flag only creates missing parents). A superapp that treats
 * that as a failure cannot open a miniapp twice, so an existing directory is
 * stat'ed and accepted; a file or anything else at the path is still an error.
 */
async function ensureDir(path: string): Promise<void> {
  try {
    await Filesystem.mkdir({ path, directory: Directory.Data, recursive: true });
  } catch (error) {
    const info = await Filesystem.stat({ path, directory: Directory.Data }).catch(() => null);
    if (info === null || String(info.type) !== "directory") throw error;
  }
}

/** Whether a file or directory exists. A missing path is `false`, never an error. */
async function pathExists(path: string): Promise<boolean> {
  try {
    await Filesystem.stat({ path, directory: Directory.Data });
    return true;
  } catch {
    return false;
  }
}

interface InstalledListing {
  /** Relative slash-separated paths, `miniapp.json` included. */
  readonly files: readonly string[];
  /** Entries that are neither a regular file nor a directory. */
  readonly nonRegular: readonly string[];
}

/**
 * Every entry under an installed miniapp directory.
 *
 * The plugin's `readdir` reports each entry's type. A symlink or a device node is refused rather
 * than read: a miniapp's files are bytes it declared, and a link is a path outside the miniapp wearing
 * one of those names. `miniapp.json` is listed too so the caller can exempt it from the file set.
 */
async function listInstalledFiles(directory: string, prefix = ""): Promise<InstalledListing> {
  const listing = await Filesystem.readdir({ path: directory, directory: Directory.Data });
  const files: string[] = [];
  const nonRegular: string[] = [];

  for (const entry of listing.files) {
    const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    const type: string = entry.type;
    if (type === "directory") {
      const nested = await listInstalledFiles(`${directory}/${entry.name}`, path);
      files.push(...nested.files);
      nonRegular.push(...nested.nonRegular);
    } else if (type === "file") {
      files.push(path);
    } else {
      nonRegular.push(path);
    }
  }

  return { files, nonRegular };
}

export interface MiniappStore {
  /**
   * What is on disk.
   *
   * Read from storage rather than remembered, because a store that only knew what it installed
   * this session would lose every miniapp on a restart — and "installed" has to survive the app
   * being killed, which is the normal way it ends.
   */
  discover(): Promise<readonly InstalledMiniapp[]>;
  /** Why the most recent `discover` refused a candidate. Empty when nothing was refused. */
  issues(): Promise<readonly MiniappIssue[]>;
  list(): Promise<readonly InstalledMiniapp[]>;
  install(bytes: Uint8Array, options?: MiniappInstallOptions): Promise<InstallOutcome>;
  uninstall(id: string): Promise<void>;
  /** The directory a miniapp is installed in, for a launch URL. Kept for `uninstall` and tests. */
  directoryOf(id: string): Promise<string>;
  /**
   * The URL of the superapp wrapper that installs `window.suite` before the miniapp's
   * own script, written beside the verified entry.
   *
   * The bootstrap URL is an argument because it belongs to the shell build, not
   * to the installed archive. The wrapper is superapp-generated from the entry the
   * signature covers, so it is never part of the signed file list.
   */
  prepareEntry(
    miniapp: InstalledMiniapp,
    bootstrapUrl: string,
    contextToken: string,
  ): Promise<string>;
}

/**
 * Does the installed miniapp still honour the network rule?
 *
 * Reads the entry document from disk, which is the only file the policy lives in. A miniapp whose entry
 * cannot be read is treated as not honouring it: the alternative is offering a miniapp whose declaration
 * cannot be checked, which is the state this rule exists to end.
 */
async function miniappHonoursNetworkPolicy(
  dir: string,
  manifest: MiniappManifest,
): Promise<boolean> {
  // S4.4: declaring `network` is not permission to reach anything. A miniapp with
  // no exact-origin list is refused on load as well as at install, because it
  // may have been installed by an older build.
  if (miniappAllows(manifest, "network")) return networkAllowlist(manifest).length > 0;
  try {
    const html = await readTextFile(`${dir}/${manifest.entry}`);
    return miniappDocumentSealsNetwork(html);
  } catch {
    return false;
  }
}

export function createMiniappStore(
  options: {
    readonly publicKey?: string;
    readonly contractVersion?: number;
    readonly superappVersion?: number;
    /**
     * The rings this superapp offers (S12.10). Defaults to `stable` alone; `preview`
     * is added only by the person's explicit superapp setting.
     */
    readonly rings?: readonly MiniappRing[];
    /** The miniapp capabilities this superapp serves. Production is `GO_SUPERAPP_CAPABILITIES`. */
    readonly capabilities?: readonly MiniappCapability[];
    /** Test seams for the archive caps. Production uses `MAX_ARCHIVE_BYTES` and the reader defaults. */
    readonly archiveLimits?: MiniappArchiveLimits;
  } = {},
): MiniappStore {
  const publicKey = options.publicKey ?? MINIAPP_PUBLIC_KEY;
  const servedCapabilities = options.capabilities ?? GO_SUPERAPP_CAPABILITIES;
  const superapp = {
    contractVersion: options.contractVersion ?? SUPERAPP_CONTRACT_VERSION,
    superappVersion: options.superappVersion ?? SUPERAPP_VERSION,
    rings: options.rings ?? [DEFAULT_MINIAPP_RING],
  };
  const platformSuperapp = { ...GO_SUPERAPP, capabilities: servedCapabilities };
  const archiveLimits: MiniappArchiveLimits = {
    maxArchiveBytes: MAX_ARCHIVE_BYTES,
    ...options.archiveLimits,
  };

  const installed: Map<string, InstalledMiniapp> = new Map();
  let issues: readonly MiniappIssue[] = [];

  /**
   * One write per wrapper path at a time.
   *
   * `prepareEntry` is called from an effect that can run again while the first
   * call is still writing: the shell renders more than once as the tab and frame
   * mount, and a miniapp's wrapper is written at every mount. Two concurrent native
   * `writeFile` calls for the same new path race inside the plugin: one creates
   * the file and the other's `createNewFile` returns false, which Android reports
   * as `writeFile failed with: An unknown error occurred`. Serialising the write,
   * and skipping it when the wrapper already has the same bytes, makes first open
   * idempotent and independent of how many renders it took.
   */
  const entryWrites = new Map<string, Promise<void>>();

  const enqueueEntryWrite = (path: string, work: () => Promise<void>): Promise<void> => {
    const previous = entryWrites.get(path) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(work);
    entryWrites.set(path, next);
    void next
      .finally(() => {
        if (entryWrites.get(path) === next) entryWrites.delete(path);
      })
      .catch(() => undefined);
    return next;
  };

  const absoluteDir = async (id: string): Promise<string> => {
    // `Filesystem.getUri` is the only supported way to learn the real path, and the
    // `_capacitor_file_` proxy needs a real path rather than a directory-relative one.
    const uri = await Filesystem.getUri({
      path: `${ROOT}/${id}`,
      directory: Directory.Data,
    });
    return uri.uri;
  };

  /**
   * Read and re-verify one installed version from disk.
   *
   * The manifest is not evidence by itself: it was verified at install, but the bytes on disk can
   * change afterwards. Every listed file is hashed again here, and the directory's own file set is
   * compared with the manifest, so a tampered or padded miniapp is refused on launch instead of run.
   */
  const verifyInstalled = async (
    id: string,
    version: string,
  ): Promise<
    | { readonly ok: true; readonly manifest: MiniappManifest }
    | { readonly ok: false; readonly issue: MiniappIssue }
  > => {
    const dir = `${ROOT}/${id}/${version}`;
    const refuse = (reason: MiniappIssue["reason"], message: string) => ({
      ok: false as const,
      issue: refusal(reason, message, id, version),
    });

    let raw: unknown;
    try {
      raw = JSON.parse(await readTextFile(`${dir}/miniapp.json`));
    } catch {
      return refuse("unreadable", `${id} ${version} has no readable miniapp.json.`);
    }

    const parsed = parseMiniappManifest(raw);
    if (!parsed.ok) {
      return refuse("invalid", `${id} ${version} is not a miniapp manifest this build reads.`);
    }
    const manifest = parsed.value;
    if (manifest.id !== id || manifest.version !== version) {
      return refuse(
        "invalid",
        `${id} ${version} holds a manifest for ${manifest.id} ${manifest.version}.`,
      );
    }

    if (!(await verifyMiniappSignature(manifest, publicKey))) {
      return refuse("untrusted", `${id} ${version} is not signed by this superapp's miniapp key.`);
    }

    const capability = unsupportedCapability(manifest, servedCapabilities);
    if (capability !== null) {
      return refuse("capability", `${id} ${version}: ${capability}`);
    }

    // S3.12 applies to what is on disk as well as to what arrives: a superapp setting
    // that stops offering a ring must not keep launching that miniapp.
    const fit = miniappFitsSuperapp(manifest, superapp);
    if (!fit.ok) return refuse("superapp", `${id} ${version}: ${fit.message}`);

    // S4.8: a miniapp that does not name this phone's kind, or needs a capability it
    // lacks, is refused when it is read rather than when its first call fails.
    const platform = platformFit(manifest, platformSuperapp);
    if (platform.state === "unavailable") {
      return refuse("platform", `${id} ${version}: ${platform.reason}`);
    }

    let listing: InstalledListing;
    try {
      listing = await listInstalledFiles(dir);
    } catch {
      return refuse("unreadable", `${id} ${version} could not be listed.`);
    }

    if (listing.nonRegular.length > 0) {
      return refuse(
        "files",
        `${id} ${version} contains a link or a non-regular file: ${listing.nonRegular[0] ?? "an entry"}.`,
      );
    }

    const listed = new Set(manifest.files.map((file) => file.path));
    if (listed.has("miniapp.json")) {
      return refuse("invalid", `${id} ${version} lists miniapp.json as a payload file.`);
    }
    if ([...listed].some(isSuperappGeneratedEntry)) {
      return refuse(
        "invalid",
        `${id} ${version} lists ${MINIAPP_BOOTSTRAP_ENTRY} as a payload file; that name is the superapp's.`,
      );
    }

    const extra = listing.files.filter(
      (path) => path !== "miniapp.json" && !listed.has(path) && !isSuperappGeneratedEntry(path),
    );
    if (extra.length > 0) {
      return refuse("files", `${id} ${version} includes unlisted files: ${extra.join(", ")}.`);
    }

    const mismatches = await verifyMiniappFiles(manifest, async (path) => {
      try {
        return await readFileBytes(`${dir}/${path}`);
      } catch {
        return null;
      }
    });
    if (mismatches.length > 0) {
      const first = mismatches[0];
      return refuse(
        "files",
        `${id} ${version} failed verification: ${first?.path ?? "a file"} (${
          first?.reason ?? "mismatch"
        }).`,
      );
    }

    // Checked here as well as at install, because a miniapp installed before this rule existed would
    // otherwise be offered forever: the rule has to apply to what is on disk, not only to what
    // arrives next.
    if (!(await miniappHonoursNetworkPolicy(dir, manifest))) {
      return refuse("policy", `${id} ${version} does not honour the network rule.`);
    }

    return { ok: true, manifest };
  };

  return {
    async discover() {
      const found: InstalledMiniapp[] = [];
      const refused: MiniappIssue[] = [];
      installed.clear();
      issues = [];

      let ids: readonly string[] = [];
      try {
        const listing = await Filesystem.readdir({ path: ROOT, directory: Directory.Data });
        ids = listing.files
          .filter((entry) => (entry.type as string) === "directory")
          .map((entry) => entry.name);
      } catch {
        return found;
      }

      for (const id of ids) {
        let versions: readonly string[] = [];
        try {
          const listing = await Filesystem.readdir({
            path: `${ROOT}/${id}`,
            directory: Directory.Data,
          });
          versions = listing.files
            .filter((entry) => (entry.type as string) === "directory")
            // A crash can leave a temporary sibling of a version directory behind. It is not a
            // version, and treating it as one would offer a half-written miniapp.
            .filter((entry) => !entry.name.startsWith(".tmp-"))
            .map((entry) => entry.name);
        } catch {
          continue;
        }

        // The newest version that still verifies, by semver rather than by directory name:
        // string order puts 1.9.0 above 1.10.0. The desktop superapp makes the same choice from the
        // same layout, so the phone and the desktop agree on the active version. A stray
        // non-version directory is still visited (and refused by its manifest) rather than
        // crashing the scan.
        const ordered = [...versions]
          .sort((left, right) => {
            try {
              return compareMiniappVersions(left, right);
            } catch {
              return left < right ? -1 : left > right ? 1 : 0;
            }
          })
          .reverse();
        for (const version of ordered) {
          const verified = await verifyInstalled(id, version);
          if (!verified.ok) {
            refused.push(verified.issue);
            continue;
          }

          const baseDir = await absoluteDir(`${id}/${version}`);
          const miniapp: InstalledMiniapp = {
            manifest: verified.manifest,
            entryUrl: miniappFileUrl(baseDir, verified.manifest.entry),
            installedAt: 0,
            bytes: verified.manifest.files.reduce((total, file) => total + file.bytes, 0),
          };
          found.push(miniapp);
          installed.set(id, miniapp);
          break;
        }
      }

      issues = refused;
      return found;
    },

    async issues() {
      return issues;
    },

    async list() {
      return [...installed.values()];
    },

    async directoryOf(id) {
      return absoluteDir(id);
    },

    async prepareEntry(miniapp, bootstrapUrl, contextToken) {
      // A mount that outlives its miniapp must not recreate the directory
      // `uninstall` just removed.
      const current = installed.get(miniapp.manifest.id);
      if (current === undefined || current.manifest.version !== miniapp.manifest.version) {
        throw new Error(`${miniapp.manifest.name} is no longer installed.`);
      }
      // The wrapper is a sibling of the entry, never a fixed top-level name: a
      // miniapp may put its page in a subdirectory, and a relative sibling is what
      // keeps the miniapp's own `./assets/...` URLs resolving.
      const entry = miniapp.manifest.entry.replace(/^\/+/u, "");
      const slash = entry.lastIndexOf("/");
      const directory = slash < 0 ? "" : entry.slice(0, slash);
      const wrapper =
        directory.length === 0
          ? MINIAPP_BOOTSTRAP_ENTRY
          : `${directory}/${MINIAPP_BOOTSTRAP_ENTRY}`;
      const relative = `${ROOT}/${miniapp.manifest.id}/${miniapp.manifest.version}`;
      const baseDir = await absoluteDir(`${miniapp.manifest.id}/${miniapp.manifest.version}`);

      const source = await readTextFile(`${relative}/${entry}`);
      const document = miniappEntryDocument(source, bootstrapUrl, contextToken);
      const wrapperPath = `${relative}/${wrapper}`;

      // Queue per path, then compare: a second mount with the same bytes (the
      // common case after the first open) costs one read and no write. A changed
      // theme or bootstrap URL still rewrites the wrapper, once.
      await enqueueEntryWrite(wrapperPath, async () => {
        await ensureDir(relative);
        if ((await readTextFileOrNull(wrapperPath)) === document) return;
        await writeTextFile(wrapperPath, document);
      });
      return miniappFileUrl(baseDir, wrapper);
    },

    async install(bytes, installOptions = {}) {
      if (publicKey.length === 0) {
        return {
          ok: false,
          reason: "untrusted",
          message: "This build has no miniapp signing key, so it cannot trust any miniapp yet.",
        };
      }

      // S12.7: the catalogue index displayed a digest and size. Check them before the archive is
      // read at all, so an archive the catalogue did not name is refused without decompression.
      const expected = installOptions.expected;
      if (expected !== undefined) {
        if (expected.size !== undefined && bytes.byteLength !== expected.size) {
          return {
            ok: false,
            reason: "digest",
            message: `That archive is ${bytes.byteLength} bytes; the catalogue lists ${expected.size}.`,
          };
        }
        if ((await sha256Hex(bytes)) !== expected.sha256) {
          return {
            ok: false,
            reason: "digest",
            message:
              "That archive does not match the digest the catalogue displayed; it was refused before it was opened.",
          };
        }
      }

      const read = await readEnvelope(bytes, archiveLimits);
      if (!read.ok) {
        return { ok: false, reason: read.issue.reason, message: read.issue.message };
      }

      const { manifest, files } = read.envelope;

      if (
        expected !== undefined &&
        (manifest.id !== expected.id || manifest.version !== expected.version)
      ) {
        return {
          ok: false,
          reason: "invalid",
          message: `That archive is ${manifest.id} ${manifest.version}; the catalogue lists ${expected.id} ${expected.version}.`,
        };
      }

      if (!(await verifyMiniappSignature(manifest, publicKey))) {
        return {
          ok: false,
          reason: "unsigned",
          message: "That miniapp's signature does not match. It may be damaged or not from Suite.",
        };
      }

      const capability = unsupportedCapability(manifest, servedCapabilities);
      if (capability !== null) {
        return { ok: false, reason: "capability", message: capability };
      }

      const platform = platformFit(manifest, platformSuperapp);
      if (platform.state === "unavailable") {
        return {
          ok: false,
          reason: "platform",
          message: platform.reason ?? "That miniapp is not available on this phone.",
        };
      }

      const listed = new Set(manifest.files.map((file) => file.path));
      if (listed.has("miniapp.json")) {
        return {
          ok: false,
          reason: "invalid",
          message: "That miniapp lists miniapp.json as a payload file.",
        };
      }

      const extra = [...files.keys()].filter((path) => !listed.has(path));
      if (extra.length > 0) {
        return {
          ok: false,
          reason: "files",
          message: `That miniapp includes files its manifest does not list: ${extra.join(", ")}.`,
        };
      }

      // Only files the manifest names are candidates, so an extra entry can neither be written nor
      // influence the policy check. A missing one is caught by `verifyMiniappFiles` below.
      const payload: Record<string, Uint8Array> = Object.create(null);
      for (const file of manifest.files) {
        const content = files.get(file.path);
        if (content !== undefined) payload[file.path] = content;
      }

      const mismatches = await verifyMiniappFiles(manifest, async (path) => payload[path] ?? null);
      if (mismatches.length > 0) {
        const first = mismatches[0];
        return {
          ok: false,
          reason: "files",
          message: `That miniapp is damaged: ${first?.path ?? "a file"} does not match its manifest.`,
        };
      }

      // The files are verified, so what this reads is what would be installed. A miniapp that does not
      // declare the network has to prove it cannot reach it; see `checkNetworkPolicy`.
      const policy = checkNetworkPolicy(manifest, payload);
      if (!policy.ok) return { ok: false, reason: "policy", message: policy.message };

      const fit = miniappFitsSuperapp(manifest, superapp);
      if (!fit.ok) return { ok: false, reason: "superapp", message: fit.message };

      const idRoot = `${ROOT}/${manifest.id}`;
      const target = `${idRoot}/${manifest.version}`;
      const temporary = `${idRoot}/.tmp-${crypto.randomUUID()}`;

      // The same version is a reinstall, and only a reinstall may replace it. An update is a new
      // version directory beside the old one, which is what lets yesterday's version keep working.
      if ((await pathExists(target)) && installOptions.replace !== true) {
        return {
          ok: false,
          reason: "failed",
          message: `${manifest.id} ${manifest.version} is already installed; it was not replaced.`,
        };
      }

      try {
        // Write into a temporary sibling first: a launch that scans mid-install must never see a
        // half-written version, and a crash leaves a `.tmp-` directory discovery ignores.
        await ensureDir(temporary);
        // The manifest is written too, not just the payload. Discovery reads it to decide what
        // is installed, and an install that left it behind would vanish on the next launch.
        await writeTextFile(`${temporary}/miniapp.json`, JSON.stringify(manifest));
        for (const file of manifest.files) {
          const content = payload[file.path];
          if (content === undefined) continue;
          await Filesystem.writeFile({
            path: `${temporary}/${file.path}`,
            data: bytesToBase64(content),
            directory: Directory.Data,
            recursive: true,
          });
        }

        // Re-checked after the write: a concurrent install may have created the target while this
        // one was extracting. The refusal is the same one the first check made.
        if (await pathExists(target)) {
          if (installOptions.replace !== true) {
            await Filesystem.rmdir({
              path: temporary,
              directory: Directory.Data,
              recursive: true,
            }).catch(() => undefined);
            return {
              ok: false,
              reason: "failed",
              message: `${manifest.id} ${manifest.version} is already installed; it was not replaced.`,
            };
          }
          // A reinstall: move the old version aside, put the verified one in place, and restore the
          // old one if the swap fails. The previous version is intact at every point.
          const backup = `${idRoot}/.tmp-${crypto.randomUUID()}-previous`;
          await Filesystem.rename({
            from: target,
            to: backup,
            directory: Directory.Data,
          });
          try {
            await Filesystem.rename({
              from: temporary,
              to: target,
              directory: Directory.Data,
            });
          } catch (error) {
            await Filesystem.rename({
              from: backup,
              to: target,
              directory: Directory.Data,
            }).catch(() => undefined);
            throw error;
          }
          await Filesystem.rmdir({
            path: backup,
            directory: Directory.Data,
            recursive: true,
          }).catch(() => undefined);
        } else {
          await Filesystem.rename({
            from: temporary,
            to: target,
            directory: Directory.Data,
          });
        }

        const baseDir = await absoluteDir(`${manifest.id}/${manifest.version}`);
        const miniapp: InstalledMiniapp = {
          manifest,
          entryUrl: miniappFileUrl(baseDir, manifest.entry),
          installedAt: Date.now(),
          bytes: manifest.files.reduce((total, file) => total + file.bytes, 0),
        };
        installed.set(manifest.id, miniapp);
        return { ok: true, miniapp };
      } catch (error) {
        await Filesystem.rmdir({
          path: temporary,
          directory: Directory.Data,
          recursive: true,
        }).catch(() => undefined);
        return {
          ok: false,
          reason: "failed",
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },

    async uninstall(id) {
      installed.delete(id);
      // Let a wrapper write that was already queued finish before the directory
      // goes, so it cannot recreate the path `uninstall` removes.
      const prefix = `${ROOT}/${id}/`;
      const pending = [...entryWrites]
        .filter(([path]) => path.startsWith(prefix))
        .map(([, work]) => work);
      await Promise.allSettled(pending);
      for (const path of entryWrites.keys()) {
        if (path.startsWith(prefix)) entryWrites.delete(path);
      }
      // Remove the whole miniapp directory, every version of it, so the space actually returns.
      await Filesystem.rmdir({
        path: `${ROOT}/${id}`,
        directory: Directory.Data,
        recursive: true,
      }).catch(() => undefined);
    },
  };
}

/**
 * Build a miniapp file. Used by tests, never by the app at runtime.
 *
 * The writer is the shared one, so the test fixture and the loader cannot drift: the same
 * `MiniappManifest` type, the same canonical bytes, one implementation of the format.
 */
export const miniappArchive = buildMiniappArchive;

/** Hash a set of files the way `files[]` in a manifest expects. */
export async function manifestFiles(
  files: Readonly<Record<string, Uint8Array>>,
): Promise<MiniappManifest["files"]> {
  const out: MiniappManifest["files"][number][] = [];
  for (const path of Object.keys(files).sort()) {
    const content = files[path];
    if (!content) continue;
    out.push({ path, sha256: await sha256Hex(content), bytes: content.byteLength });
  }
  return out;
}
