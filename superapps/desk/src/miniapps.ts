import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseWith, type SuiteWidget, suiteWidgetsSchema } from "@suite/miniapp/contracts";
import {
  miniappCommandContributionSchema,
  miniappProviderContributionSchema,
} from "@suite/miniapp/contracts/commands";
import {
  DEFAULT_MINIAPP_RING,
  isMiniappRing,
  isSafeMiniappId,
  isSafeMiniappPath,
  MINIAPP_CONTRACT_VERSION,
  MINIAPP_FORMAT,
  type MiniappContributions,
  type MiniappDocument,
  type MiniappManifestCore,
  type MiniappRing,
  miniappAllows,
  miniappDocumentSchema,
  miniappFitsSuperapp,
  miniappMinimumSuperapp,
  miniappRing,
  type SuperappContract,
} from "@suite/miniapp/manifest";
import { DESK_SUPERAPP, platformFit, type SuperappDeclaration } from "@suite/miniapp/platforms";
import { resolveProtocolAsset } from "@suite/superapp-runtime/electron";
import { Effect, Schema } from "effect";
import { DEFAULT_CONTAINER_ID } from "./container.js";
import { FIRST_PARTY_PUBLISHER_ID, miniappStorageKey } from "./miniappIdentity.js";
import {
  MINIAPP_CAPABILITIES,
  MINIAPP_SCHEME,
  type MiniappCapability,
  type MiniappSummary,
} from "./shared.js";

export { isSafeMiniappId, MINIAPP_FORMAT, miniappAllows } from "@suite/miniapp/manifest";

/**
 * A miniapp on disk.
 *
 * The superapp knows a manifest, an entry and a set of capabilities. It does not
 * import the miniapp, run its code, or guess what its documents mean. The manifest
 * is data; everything else belongs to the renderer that arrives later.
 *
 * Signed miniapps are the load path: `installedMiniapps.ts` verifies an archive against
 * the pinned key and installs it under `<dataRoot>/miniapps/<id>/<version>`. This
 * module's directory discovery is the explicit development path only; a packaged
 * build never reads an unsigned directory.
 */
/** What this superapp implements. A miniapp built for a newer contract is refused by name. */
export const SUPERAPP_CONTRACT_VERSION = MINIAPP_CONTRACT_VERSION;
export const SUPERAPP_VERSION = 1;

/**
 * The rings this superapp offers by default (S12.10).
 *
 * `stable` alone. `preview` is added only by the person's explicit choice, which
 * is a superapp setting: a miniapp may declare its ring, but never widen the set.
 */
export const SUPERAPP_RINGS: readonly MiniappRing[] = [DEFAULT_MINIAPP_RING];

/** The rings a superapp setting names, falling back to the default when it names none. */
export function superappRingsFor(value: string | undefined): readonly MiniappRing[] {
  const requested = (value ?? "")
    .split(/[\s,]+/u)
    .map((ring) => ring.trim())
    .filter((ring) => ring.length > 0);
  const rings = requested.filter(isMiniappRing);
  // `stable` is always the base; a setting can only add `preview` to it.
  return rings.length === 0 ? SUPERAPP_RINGS : [...new Set([DEFAULT_MINIAPP_RING, ...rings])];
}

/**
 * The capabilities this superapp actually serves.
 *
 * The declaration lives in `@suite/miniapp/platforms` beside the Go superapp's, so the
 * catalogue compares one shared fact rather than a copy. `relay` is part of the
 * desk declaration there: the supervisor starts the relay worker and the miniapp
 * broker forwards opaque frames, while Go has no relay to supervise.
 */
export const SUPERAPP_DECLARATION: SuperappDeclaration = DESK_SUPERAPP;

export const SUPERAPP_CAPABILITIES = SUPERAPP_DECLARATION.capabilities;

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

/**
 * A superapp floor is a whole superapp version from 1, under either spelling (S3.11).
 * The older `minimumSuperappVersion` is the same fact a manifest signed before the
 * field existed carries.
 */
const superappFloorSchema = Schema.Int.check(
  Schema.makeFilter((value) =>
    Number.isInteger(value) && value >= 1 ? undefined : "a whole superapp version of 1 or more",
  ),
);

const ringSchema = Schema.optional(
  Schema.String.check(
    Schema.makeFilter((value) =>
      isMiniappRing(value)
        ? undefined
        : `a miniapp ring: "stable" or "preview"; ${JSON.stringify(value)} is not one (a channel is a superapp property, never a miniapp ring)`,
    ),
  ),
);

const manifestSchema = Schema.Struct({
  format: Schema.Literal(MINIAPP_FORMAT),
  id: Schema.String.check(
    Schema.makeFilter((value) =>
      isSafeMiniappId(value) ? undefined : "lower kebab-case, at most 32 characters",
    ),
  ),
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  version: Schema.String.check(Schema.isPattern(SEMVER)),
  ring: ringSchema,
  entry: Schema.String.check(
    Schema.makeFilter((value) =>
      isSafeMiniappPath(value) ? undefined : "a relative path inside the miniapp",
    ),
  ),
  description: Schema.optional(Schema.String.check(Schema.isMaxLength(200))),
  contractVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  minSuperapp: Schema.optional(superappFloorSchema),
  minimumSuperappVersion: Schema.optional(superappFloorSchema),
  publisher: Schema.optional(
    Schema.Struct({
      key: Schema.String.check(Schema.isMinLength(32)),
      id: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64))),
    }),
  ),
  capabilities: Schema.Array(Schema.Literals(MINIAPP_CAPABILITIES)).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  optionalCapabilities: Schema.optional(Schema.Array(Schema.Literals(MINIAPP_CAPABILITIES))),
  documents: Schema.optional(Schema.Array(miniappDocumentSchema).check(Schema.isMaxLength(64))),
  contributions: Schema.optional(
    Schema.Struct({
      commands: Schema.optional(
        Schema.Array(miniappCommandContributionSchema).check(Schema.isMaxLength(200)),
      ),
      providers: Schema.optional(
        Schema.Array(miniappProviderContributionSchema).check(Schema.isMaxLength(16)),
      ),
      menus: Schema.optional(
        Schema.Array(
          Schema.Struct({
            menu: Schema.String.check(Schema.isMinLength(1)),
            command: Schema.String.check(Schema.isMinLength(1)),
            label: Schema.optional(
              Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
            ),
            group: Schema.optional(
              Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(40)),
            ),
            when: Schema.optional(
              Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
            ),
          }),
        ).check(Schema.isMaxLength(500)),
      ),
      fileExtensions: Schema.optional(
        Schema.Array(Schema.String.check(Schema.isMinLength(1))).check(Schema.isMaxLength(32)),
      ),
      deepLinks: Schema.optional(
        Schema.Array(Schema.String.check(Schema.isMinLength(1))).check(Schema.isMaxLength(32)),
      ),
    }),
  ),
  // Opaque superapp kinds (S3.5): a development miniapp may name a kind this superapp has
  // never heard of, and the fit check below decides what that means.
  platforms: Schema.optional(Schema.Array(Schema.String).check(Schema.isMinLength(1))),
  widgets: Schema.optional(suiteWidgetsSchema),
}).check(
  Schema.makeFilter((value) =>
    value.minSuperapp !== undefined && value.minimumSuperappVersion !== undefined
      ? {
          path: ["minSuperapp"],
          issue: `minSuperapp (${value.minSuperapp}) and minimumSuperappVersion (${value.minimumSuperappVersion}) are the same superapp floor; carry one spelling, not both`,
        }
      : undefined,
  ),
);

/** A miniapp plus where its files live. `root` never crosses the IPC bridge. */
export interface MiniappInfo extends MiniappSummary {
  readonly root: string;
  /** The miniapp's effective ring and superapp floor, for the catalogue and refusal copy. */
  readonly ring?: MiniappRing;
  readonly minSuperapp?: number;
  /** Widget descriptors the manifest declares. The superapp draws them; it runs no code. */
  readonly widgets?: readonly SuiteWidget[];
  /** Documents the manifest declares, with their migrations and projection. */
  readonly documents?: readonly MiniappDocument[];
  /** The commands and providers this miniapp declares for the superapp chrome. */
  readonly contributions?: MiniappContributions;
}

export interface MiniappRequest {
  readonly file: string;
  readonly miniapp: MiniappInfo;
}

/**
 * Where a development miniapp directory lives.
 *
 * Development miniapps always sit beside the app's checkout. `resourcesPath` is
 * deliberately not a source: a packaged build must not load an unsigned
 * directory, and only `SUITE_DESK_DEV_MINIAPPS=1` in a checkout opts into these.
 */
export function miniappsRootFor(appPath: string): string {
  return join(appPath, "builtin-miniapps");
}

export function miniappOrigin(id: string, containerId = DEFAULT_CONTAINER_ID): string {
  return `${MINIAPP_SCHEME}://${containerId}.${id}`;
}

/** The URL a miniapp file is loaded from. Segments are encoded; the resolver re-checks them. */
export function miniappUrl(id: string, entry: string, containerId = DEFAULT_CONTAINER_ID): string {
  return `${miniappOrigin(id, containerId)}/${entry.split("/").map(encodeURIComponent).join("/")}`;
}

/**
 * What a tab loads now: the installed miniapp, and its current entry.
 *
 * A tab records the entry that existed when it was opened, and the space
 * document keeps that value for display. An updated miniapp may rename its entry,
 * so loading the recorded path after a restart reaches a file that is no longer
 * there. The installed miniapp's `entry` is the only path that exists now.
 */
export function tabViewTarget(
  miniapps: readonly MiniappInfo[],
  tab: { readonly miniappId: string; readonly entry: string },
  containerId = DEFAULT_CONTAINER_ID,
): { readonly miniapp: MiniappInfo; readonly url: string } | null {
  const miniapp = miniapps.find((candidate) => candidate.id === tab.miniappId);
  if (miniapp === undefined) return null;
  return { miniapp, url: miniappUrl(miniapp.id, miniapp.entry, containerId) };
}

/**
 * The URL a miniapp may hand to the OS browser, or `null`.
 *
 * The browser is network egress outside the miniapp's session and its CSP, so the
 * same `network` capability that governs those governs this. A miniapp without it
 * gets no browser open, even for a link it cannot otherwise reach.
 */
export function externalLinkFor(
  miniapp: Pick<MiniappSummary, "capabilities">,
  url: string,
): string | null {
  if (!miniappAllows(miniapp, "network")) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function miniappPartition(
  id: string,
  containerId = DEFAULT_CONTAINER_ID,
  publisherId = FIRST_PARTY_PUBLISHER_ID,
): string {
  return `persist:${containerId}:${miniappStorageKey(publisherId, id)}`;
}

function readMiniapp(directory: string, superapp: SuperappContract): MiniappInfo | null {
  const manifestPath = join(directory, "miniapp.json");
  if (!existsSync(manifestPath)) return null;

  try {
    const raw: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
    const parsed = parseWith(manifestSchema, raw);
    if (!parsed.ok) {
      console.warn(`[desk] ${manifestPath} is not a miniapp manifest`, parsed.issues);
      return null;
    }

    // The development schema is the unsigned subset this loader accepts; the
    // fit rules come from the one shared contract, not a second copy.
    const manifest = parsed.value as unknown as MiniappManifestCore;
    const fit = miniappFitsSuperapp(manifest, superapp);
    if (!fit.ok) {
      // S3.12 names the miniapp, the requirement and the superapp's own value. A ring
      // refusal names the ring and the superapp's offered set, which is the setting
      // that would have to change.
      if (fit.reason === "ring") {
        const ring = miniappRing(manifest);
        const offered = superapp.rings ?? SUPERAPP_RINGS;
        console.warn(
          `[desk] ${manifest.id} is a ${ring} ring miniapp; this superapp offers ${offered.join(", ") || "no ring"}`,
        );
      } else {
        console.warn(`[desk] ${manifest.id}: ${fit.message}`);
      }
      return null;
    }

    const unsupported = parsed.value.capabilities.filter(
      (capability) => !(SUPERAPP_CAPABILITIES as readonly string[]).includes(capability),
    );
    if (unsupported.length > 0) {
      console.warn(
        `[desk] ${parsed.value.id} asks for unimplemented ${unsupported.join(", ")}; refusing it`,
      );
      return null;
    }

    const platform = platformFit(
      {
        ...(parsed.value.platforms === undefined ? {} : { platforms: parsed.value.platforms }),
        capabilities: parsed.value.capabilities,
      },
      SUPERAPP_DECLARATION,
    );
    if (platform.state === "unavailable") {
      console.warn(`[desk] ${parsed.value.id} is ${platform.reason}; refusing it`);
      return null;
    }

    const entryPath = join(directory, parsed.value.entry);
    if (!existsSync(entryPath) || !statSync(entryPath).isFile()) {
      console.warn(`[desk] ${parsed.value.id} names an entry that does not exist: ${entryPath}`);
      return null;
    }

    // The summary is what every later `miniappAllows` call reads, so it carries the
    // optional capabilities too. The load refusal above still checks only the
    // required list: a missing optional capability degrades (S4.1), and the superapp's
    // absent service is what a miniapp observes.
    const declared = [
      ...new Set([...parsed.value.capabilities, ...(parsed.value.optionalCapabilities ?? [])]),
    ] as readonly MiniappCapability[];

    return {
      id: parsed.value.id,
      name: parsed.value.name,
      version: parsed.value.version,
      description: parsed.value.description ?? null,
      entry: parsed.value.entry,
      capabilities: declared,
      ring: miniappRing(manifest),
      ...(miniappMinimumSuperapp(manifest) === undefined
        ? {}
        : { minSuperapp: miniappMinimumSuperapp(manifest) as number }),
      documents: (parsed.value.documents ?? []) as readonly MiniappDocument[],
      widgets: parsed.value.widgets ?? [],
      contributions: (parsed.value.contributions ?? {}) as MiniappContributions,
      publisher: null,
      root: directory,
      source: "development",
    };
  } catch (error) {
    console.warn(`[desk] could not read ${manifestPath}`, error);
    return null;
  }
}

export interface MiniappDiscoveryOptions {
  /** The rings this superapp offers; defaults to `SUPERAPP_RINGS` (`stable` alone). */
  readonly rings?: readonly MiniappRing[];
  readonly superappVersion?: number;
  readonly contractVersion?: number;
}

export function discoverMiniapps(
  root: string,
  options: MiniappDiscoveryOptions | readonly MiniappRing[] = {},
): readonly MiniappInfo[] {
  if (!existsSync(root)) return [];

  const resolved: MiniappDiscoveryOptions = Array.isArray(options)
    ? { rings: options as readonly MiniappRing[] }
    : (options as MiniappDiscoveryOptions);
  const superapp: SuperappContract = {
    contractVersion: resolved.contractVersion ?? SUPERAPP_CONTRACT_VERSION,
    superappVersion: resolved.superappVersion ?? SUPERAPP_VERSION,
    rings: resolved.rings ?? SUPERAPP_RINGS,
  };
  const found: MiniappInfo[] = [];
  const seen = new Set<string>();
  const entries = readdirSync(root, { withFileTypes: true }).sort((left, right) =>
    left.name.localeCompare(right.name),
  );
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const miniapp = readMiniapp(join(root, entry.name), superapp);
    if (miniapp === null) continue;
    if (seen.has(miniapp.id)) {
      console.warn(`[desk] duplicate miniapp id ${miniapp.id}; ignoring ${miniapp.root}`);
      continue;
    }
    seen.add(miniapp.id);
    found.push(miniapp);
  }
  return found.sort((left, right) => left.name.localeCompare(right.name));
}

/**
 * Resolve a `suite-miniapp://<container>.<id>/...` request against that miniapp's own directory.
 *
 * The shared resolver is the authority on traversal: it reads the raw URL so a
 * `..` is refused before `new URL` can normalise it away. This function only
 * finds the miniapp by superapp and delegates.
 */
export function resolveMiniappRequest(
  requestUrl: string,
  miniapps: readonly MiniappInfo[],
  containerId = DEFAULT_CONTAINER_ID,
): MiniappRequest | null {
  let superapp: string;
  try {
    superapp = new URL(requestUrl).host.toLowerCase();
  } catch {
    return null;
  }

  const origin = `${MINIAPP_SCHEME}://${superapp}`;
  const miniapp = miniapps.find((candidate) => miniappOrigin(candidate.id, containerId) === origin);
  if (miniapp === undefined) return null;

  const resolved = resolveProtocolAsset(requestUrl, miniapp.root, {
    scheme: MINIAPP_SCHEME,
    hosts: [superapp],
  });
  return resolved.ok ? { file: resolved.file, miniapp } : null;
}
