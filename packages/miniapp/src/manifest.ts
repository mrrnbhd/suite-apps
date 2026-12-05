import { Effect, Schema } from "effect";
import { canonicalJsonValue, compareCodeUnits, findDuplicateJsonKey } from "./canonical.js";
import { MINIAPP_CAPABILITIES, type MiniappCapability } from "./capabilities.js";
import {
  miniappCommandContributionSchema,
  miniappProviderContributionSchema,
} from "./contracts/commands.js";
import { parseWith, strictSchema } from "./contracts/parse.js";
import { type SuiteWidget, suiteWidgetsSchema } from "./contracts/widgets.js";
import type { MiniappContributions } from "./contributions.js";
import { isSafeMiniappPlatform, type MiniappPlatform } from "./platforms.js";

export type { MiniappContributions } from "./contributions.js";

/**
 * A Suite miniapp.
 *
 * The manifest is the whole declaration: what the miniapp is, which entry the superapp
 * loads, what capabilities it may ask for, what it contributes to the chrome, and
 * the hash of every file. The Ed25519 signature covers the canonical bytes of
 * this manifest; the per-file hashes cover the bytes on disk. Both are required.
 *
 * The same shape is intended for desktop and mobile. A field a superapp does not know
 * is a reason to refuse the miniapp, not a reason to ignore it.
 */
export const MINIAPP_FORMAT = "suite.miniapp";
export const MINIAPP_CONTRACT_VERSION = 1;

/**
 * The rings a miniapp may declare (S3.11).
 *
 * A ring is the miniapp's own stability, not a superapp channel (S12.8). The channel names `slop` and
 * `nightly` describe the superapp build, so they are deliberately not in this list: a manifest that
 * names one is refused rather than treated as some future ring. The vocabulary is closed, like a
 * capability, not open like a superapp kind.
 */
export const MINIAPP_RINGS = ["stable", "preview"] as const;
export type MiniappRing = (typeof MINIAPP_RINGS)[number];

/** What an absent `ring` means. It is never written into the canonical bytes. */
export const DEFAULT_MINIAPP_RING: MiniappRing = "stable";

export function isMiniappRing(value: string): value is MiniappRing {
  return (MINIAPP_RINGS as readonly string[]).includes(value);
}

const MINIAPP_ID = /^[a-z0-9][a-z0-9-]{0,31}$/u;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;
const SHA256_HEX = /^[a-f0-9]{64}$/u;
const COMMAND_ID = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*$/u;
const MENU_ID = /^[a-z0-9][a-z0-9-]*$/u;
const FILE_EXTENSION = /^\.[a-z0-9][a-z0-9+.-]*$/u;
const DEEP_LINK = /^[a-z0-9][a-z0-9-]*$/u;
const LOCALE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u;
const NETWORK_ORIGIN = /^(https|wss):\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?$/u;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this rejects.
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/u;

export function isSafeMiniappId(value: string): boolean {
  return MINIAPP_ID.test(value);
}

/** A manifest or index version: semver, including a pre-release or build suffix. */
export function isSafeMiniappVersion(value: string): boolean {
  return SEMVER.test(value);
}

/** A lower-case hex SHA-256, the only digest form a miniapp or an index carries. */
export function isSha256Hex(value: string): boolean {
  return SHA256_HEX.test(value);
}

/**
 * The one order miniapp paths are compared in: UTF-16 code units.
 *
 * `localeCompare` puts `ä` beside `a` in one locale and after `z` in another, so a manifest signed
 * on one machine was refused as untrusted on the next. Code-unit order is the same everywhere and
 * needs no collation data, which is what makes canonical bytes canonical. The catalogue index uses
 * the same rule through `compareCodeUnits`.
 */
export const compareMiniappPaths = compareCodeUnits;

/** A relative HTML path that cannot leave the miniapp. */
function isSafeHtmlPath(value: string): boolean {
  return isSafeMiniappPath(value) && value.toLowerCase().endsWith(".html");
}

/** A relative, slash-separated path that cannot leave the miniapp. */
export function isSafeMiniappPath(value: string): boolean {
  if (value.length === 0 || value.length > 512) return false;
  if (value.startsWith("/") || value.startsWith("\\")) return false;
  if (CONTROL_CHARACTER.test(value)) return false;
  return value
    .split("/")
    .every(
      (segment) => segment !== "" && segment !== "." && segment !== ".." && !segment.includes("\\"),
    );
}

export interface MiniappFile {
  readonly path: string;
  /** Lower-case hex. */
  readonly sha256: string;
  readonly bytes: number;
}

/**
 * The publisher whose key signed the miniapp.
 *
 * The schema requires it. The desktop superapp still installs manifests signed by the
 * one pinned Suite key and has no publisher trust store, so this parser accepts the
 * field without requiring it until that seam lands.
 */
export interface MiniappPublisher {
  readonly key: string;
  readonly id?: string;
}

export interface MiniappDocumentMigration {
  readonly from: number;
  readonly to: number;
  /** A relative HTML path inside the miniapp. */
  readonly entry: string;
}

/** One document format the miniapp declares, with its migrations and projection. */
export interface MiniappDocument {
  readonly id: string;
  readonly format: string;
  readonly version: number;
  /**
   * The noun a superapp shows for this document ("Canvas" / "Canvases").
   *
   * Absent means the superapp says "document". The field is display only; it never reaches a path
   * or a document id.
   */
  readonly name?: {
    readonly singular: string;
    readonly plural: string;
  };
  readonly mode?: "single" | "multi";
  readonly migrations?: readonly MiniappDocumentMigration[];
  readonly projection?: string;
  readonly criticalFields?: readonly string[];
}

export type MiniappBlobClass = "asset" | "derived" | "cache";

export interface MiniappBlob {
  readonly store: string;
  readonly class: MiniappBlobClass;
}

export interface MiniappSync {
  readonly documents?: readonly string[];
  readonly blobs?: readonly string[];
}

export interface MiniappNetwork {
  readonly allow: readonly string[];
}

export type { MiniappPlatform } from "./platforms.js";
export type MiniappInput = "pointer" | "touch" | "keyboard";

/** The slice of a document a widget may read or write. */
export interface MiniappWidgetData {
  readonly scope: "projection" | "scoped" | "full";
  readonly read?: readonly string[];
  readonly write?: readonly string[];
}

/** A widget whose interface is signed code, with a declarative fallback. */
export interface MiniappCodeWidget {
  readonly id: string;
  readonly title: string;
  readonly size: "1x1" | "2x1" | "full";
  readonly capabilities: readonly "capture"[];
  readonly action: Readonly<Record<string, unknown>>;
  readonly settings?: readonly Readonly<Record<string, unknown>>[];
  readonly data?: MiniappWidgetData;
  readonly entry: string;
  readonly sha256: string;
  readonly fallback: {
    readonly id: string;
    readonly title: string;
    readonly size: "1x1" | "2x1" | "full";
    readonly capabilities: readonly "capture"[];
    readonly action: Readonly<Record<string, unknown>>;
    readonly settings?: readonly Readonly<Record<string, unknown>>[];
    readonly data?: MiniappWidgetData;
  };
}

export type MiniappComponentKind = "map" | "video" | "camera" | "model3d" | "ar.surface";

/** A native surface the superapp may draw, or fall back to the web. */
export interface MiniappComponent {
  readonly kind: MiniappComponentKind;
  readonly fallback: "web" | "none";
}

/** A lazy entry that shares this miniapp's signature, origin and capabilities. */
export interface MiniappSubpackage {
  readonly id: string;
  readonly entry: string;
}

/** A separately signed artifact this miniapp pins. */
export interface MiniappAddon {
  readonly id: string;
  readonly version: string;
  readonly sha256: string;
}

export interface MiniappExport {
  readonly entry: string;
}

export interface MiniappManifestCore {
  readonly format: typeof MINIAPP_FORMAT;
  readonly id: string;
  readonly name: string;
  /**
   * One line for the launcher. Optional, and absent from the canonical bytes
   * when a manifest does not carry it, so an older signature still verifies.
   */
  readonly description?: string;
  readonly version: string;
  /**
   * The miniapp's own stability: `stable` when absent, or `preview`. Part of the
   * signed version, so it cannot be changed without a new signature (S12.10).
   */
  readonly ring?: MiniappRing;
  readonly entry: string;
  readonly contractVersion: number;
  /** The lowest superapp version that can run this miniapp. Absent means no floor. */
  readonly minSuperapp?: number;
  /**
   * The pre-S3.11 spelling of `minSuperapp`. A manifest signed before the field was
   * named carries it, so the parser still accepts it; a manifest may carry one
   * spelling or the other, never both.
   */
  readonly minimumSuperappVersion?: number;
  readonly publisher?: MiniappPublisher;
  readonly capabilities: readonly MiniappCapability[];
  readonly optionalCapabilities?: readonly MiniappCapability[];
  readonly documents?: readonly MiniappDocument[];
  readonly blobs?: readonly MiniappBlob[];
  readonly sync?: MiniappSync;
  readonly network?: MiniappNetwork;
  readonly platforms?: readonly MiniappPlatform[];
  readonly input?: readonly MiniappInput[];
  readonly defaultLocale?: string;
  readonly locales?: readonly string[];
  readonly contributions?: MiniappContributions;
  readonly widgets?: readonly SuiteWidget[];
  readonly codeWidgets?: readonly MiniappCodeWidget[];
  readonly components?: readonly MiniappComponent[];
  readonly subpackages?: readonly MiniappSubpackage[];
  readonly addons?: readonly MiniappAddon[];
  readonly export?: MiniappExport;
  readonly license?: string;
  readonly source?: string;
  readonly deprecated?: boolean;
  readonly replacement?: string;
  readonly sunset?: string;
  readonly files: readonly MiniappFile[];
}

export interface MiniappManifest extends MiniappManifestCore {
  /** Base64 Ed25519 signature over `canonicalManifestBytes(manifest)`. */
  readonly signature: string;
}

export interface MiniappIssue {
  readonly path: string;
  readonly message: string;
}

export type MiniappParse =
  | { readonly ok: true; readonly value: MiniappManifest }
  | { readonly ok: false; readonly issues: readonly MiniappIssue[] };

const fileSchema = Schema.Struct({
  path: Schema.String.check(
    Schema.makeFilter((value) =>
      isSafeMiniappPath(value) ? undefined : "a relative path inside the miniapp",
    ),
  ),
  sha256: Schema.String.check(Schema.isPattern(SHA256_HEX)),
  bytes: Schema.Natural,
});

const commandSchema = miniappCommandContributionSchema;

const providerSchema = miniappProviderContributionSchema;

const menuSchema = Schema.Struct({
  menu: Schema.String.check(Schema.isPattern(MENU_ID)),
  command: Schema.String.check(Schema.isPattern(COMMAND_ID)),
  label: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80))),
  group: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(40))),
  when: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200))),
});

const contributionsSchema = Schema.Struct({
  commands: Schema.optional(Schema.Array(commandSchema).check(Schema.isMaxLength(200))),
  providers: Schema.optional(Schema.Array(providerSchema).check(Schema.isMaxLength(16))),
  menus: Schema.optional(Schema.Array(menuSchema).check(Schema.isMaxLength(500))),
  fileExtensions: Schema.optional(
    Schema.Array(Schema.String.check(Schema.isPattern(FILE_EXTENSION))).check(
      Schema.isMaxLength(32),
    ),
  ),
  deepLinks: Schema.optional(
    Schema.Array(Schema.String.check(Schema.isPattern(DEEP_LINK))).check(Schema.isMaxLength(32)),
  ),
});

function unique<T>(items: readonly T[]): boolean {
  return new Set(items).size === items.length;
}

const uniqueFilter = <T>(message: string) =>
  Schema.makeFilter((items: readonly T[]) => (unique(items) ? undefined : message));

const publisherSchema = Schema.Struct({
  key: Schema.String.check(Schema.isMinLength(32)),
  id: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64))),
});

/**
 * The noun a superapp shows for one of a miniapp's documents.
 *
 * A superapp's picker needs a word for "New <thing>" and "Recent <things>", and only the miniapp knows
 * it. A miniapp that declares none keeps the superapp's neutral "document", so every miniapp that shipped
 * before this field still parses.
 *
 * Surrounding whitespace is refused rather than trimmed: the manifest that is signed must be the
 * manifest that is installed, and a parse that silently rewrites a value makes those two differ.
 */
const NO_EDGE_SPACE = /^\S(?:.*\S)?$/u;
const documentNameSchema = Schema.Struct({
  singular: Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(40),
    Schema.isPattern(NO_EDGE_SPACE, { message: "no leading or trailing whitespace" }),
  ),
  plural: Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(40),
    Schema.isPattern(NO_EDGE_SPACE, { message: "no leading or trailing whitespace" }),
  ),
});

/** One declared document. A superapp validates this shape before it looks for an entry. */
export const miniappDocumentSchema = strictSchema(
  Schema.Struct({
    id: Schema.String.check(Schema.isPattern(MINIAPP_ID)),
    format: Schema.String.check(Schema.isMinLength(1)),
    version: Schema.Int.check(Schema.isGreaterThan(0)),
    name: Schema.optional(documentNameSchema),
    mode: Schema.optional(Schema.Literals(["single", "multi"])),
    migrations: Schema.optional(
      Schema.Array(
        Schema.Struct({
          from: Schema.Int.check(Schema.isGreaterThan(0)),
          to: Schema.Int.check(Schema.isGreaterThan(0)),
          entry: Schema.String.check(Schema.isMinLength(1)),
        }),
      ),
    ),
    projection: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
    criticalFields: Schema.optional(Schema.Array(Schema.String.check(Schema.isMinLength(1)))),
  }),
);

const blobSchema = Schema.Struct({
  store: Schema.String.check(Schema.isPattern(MINIAPP_ID)),
  class: Schema.Literals(["asset", "derived", "cache"]),
});

const uniqueIds = Schema.Array(Schema.String.check(Schema.isMinLength(1))).check(
  uniqueFilter("duplicate item"),
);

const syncSchema = Schema.Struct({
  documents: Schema.optional(uniqueIds),
  blobs: Schema.optional(uniqueIds),
});

const networkSchema = Schema.Struct({
  allow: Schema.Array(Schema.String.check(Schema.isPattern(NETWORK_ORIGIN)))
    .check(Schema.isMinLength(1), Schema.isMaxLength(64))
    .check(uniqueFilter("duplicate item")),
});

// Deliberately a string, not an enum: see `platforms.ts` and the schema's
// `$comment`. A miniapp may name a kind this superapp has never heard of.
const platformsSchema = Schema.Array(
  Schema.String.check(
    Schema.makeFilter((value) =>
      isSafeMiniappPlatform(value) ? undefined : "a lower-case superapp kind",
    ),
  ),
)
  .check(Schema.isMinLength(1))
  .check(uniqueFilter("duplicate item"));

const inputSchema = Schema.Array(Schema.Literals(["pointer", "touch", "keyboard"]))
  .check(Schema.isMinLength(1))
  .check(uniqueFilter("duplicate item"));

const localesSchema = Schema.Array(Schema.String.check(Schema.isPattern(LOCALE))).check(
  uniqueFilter("duplicate item"),
);

/**
 * The ring is a closed vocabulary, so an unknown value is a refusal (S3.11).
 * The message names the two values, the rejected value and the reason a channel
 * name is not one: `JSON.stringify` is what a manifest author can search for.
 */
const ringSchema = Schema.optional(
  Schema.Opaque<MiniappRing>()(
    Schema.Unknown.check(
      Schema.makeFilter((value) =>
        typeof value === "string" && isMiniappRing(value)
          ? undefined
          : `a miniapp ring: "stable" or "preview"; ${describeRejected(value)} is not one (a channel is a superapp property, never a miniapp ring)`,
      ),
    ),
  ),
);

/** A superapp version is a whole number from 1, under either spelling of the field. */
const superappFloorSchema = Schema.Opaque<number>()(
  Schema.Unknown.check(
    Schema.makeFilter((value) =>
      typeof value === "number" && Number.isInteger(value) && value >= 1
        ? undefined
        : `a whole superapp version of 1 or more; ${describeRejected(value)} is not one`,
    ),
  ),
);

/** The rejected value as a manifest author wrote it, for a refusal sentence. */
function describeRejected(value: unknown): string {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? String(value) : text;
  } catch {
    return String(value);
  }
}

const widgetDataSchema = Schema.Struct({
  scope: Schema.Literals(["projection", "scoped", "full"]),
  read: Schema.optional(Schema.Array(Schema.String.check(Schema.isMinLength(1)))),
  write: Schema.optional(Schema.Array(Schema.String.check(Schema.isMinLength(1)))),
});

const widgetDescriptorSchema = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(MINIAPP_ID)),
  title: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(60)),
  size: Schema.Literals(["1x1", "2x1", "full"]),
  capabilities: Schema.Array(Schema.Literal("capture")),
  action: Schema.Record(Schema.String, Schema.Unknown),
  settings: Schema.optional(Schema.Array(Schema.Record(Schema.String, Schema.Unknown))),
  data: Schema.optional(widgetDataSchema),
});

const codeWidgetSchema = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(MINIAPP_ID)),
  title: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(60)),
  size: Schema.Literals(["1x1", "2x1", "full"]),
  capabilities: Schema.Array(Schema.Literal("capture")),
  action: Schema.Record(Schema.String, Schema.Unknown),
  settings: Schema.optional(Schema.Array(Schema.Record(Schema.String, Schema.Unknown))),
  data: Schema.optional(widgetDataSchema),
  entry: Schema.String.check(
    Schema.makeFilter((value) =>
      isSafeHtmlPath(value) ? undefined : "a relative HTML path inside the miniapp",
    ),
  ),
  sha256: Schema.String.check(Schema.isPattern(SHA256_HEX)),
  fallback: widgetDescriptorSchema,
});

const componentSchema = Schema.Struct({
  kind: Schema.Literals(["map", "video", "camera", "model3d", "ar.surface"]),
  fallback: Schema.Literals(["web", "none"]),
});

const subpackageSchema = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(MINIAPP_ID)),
  entry: Schema.String.check(
    Schema.makeFilter((value) =>
      isSafeHtmlPath(value) ? undefined : "a relative HTML path inside the miniapp",
    ),
  ),
});

const addonSchema = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(MINIAPP_ID)),
  version: Schema.String.check(Schema.isPattern(SEMVER)),
  sha256: Schema.String.check(Schema.isPattern(SHA256_HEX)),
});

const exportSchema = Schema.Struct({
  entry: Schema.String.check(Schema.isMinLength(1)),
});

const manifestSchema = Schema.Struct({
  format: Schema.Literal(MINIAPP_FORMAT),
  id: Schema.String.check(Schema.isPattern(MINIAPP_ID)),
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  description: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200))),
  version: Schema.String.check(Schema.isPattern(SEMVER)),
  ring: ringSchema,
  entry: Schema.String.check(
    Schema.makeFilter((value) =>
      isSafeMiniappPath(value) ? undefined : "a relative path inside the miniapp",
    ),
  ),
  contractVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  minSuperapp: Schema.optional(superappFloorSchema),
  minimumSuperappVersion: Schema.optional(superappFloorSchema),
  publisher: Schema.optional(publisherSchema),
  capabilities: Schema.Array(Schema.Literals(MINIAPP_CAPABILITIES)).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  optionalCapabilities: Schema.optional(Schema.Array(Schema.Literals(MINIAPP_CAPABILITIES))),
  documents: Schema.optional(Schema.Array(miniappDocumentSchema).check(Schema.isMaxLength(64))),
  blobs: Schema.optional(Schema.Array(blobSchema).check(Schema.isMaxLength(64))),
  sync: Schema.optional(syncSchema),
  network: Schema.optional(networkSchema),
  platforms: Schema.optional(platformsSchema),
  input: Schema.optional(inputSchema),
  defaultLocale: Schema.optional(Schema.String.check(Schema.isPattern(LOCALE))),
  locales: Schema.optional(localesSchema),
  contributions: Schema.optional(contributionsSchema),
  widgets: Schema.optional(suiteWidgetsSchema),
  codeWidgets: Schema.optional(Schema.Array(codeWidgetSchema).check(Schema.isMaxLength(64))),
  components: Schema.optional(Schema.Array(componentSchema).check(Schema.isMaxLength(16))),
  subpackages: Schema.optional(Schema.Array(subpackageSchema).check(Schema.isMaxLength(64))),
  addons: Schema.optional(Schema.Array(addonSchema).check(Schema.isMaxLength(64))),
  export: Schema.optional(exportSchema),
  license: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64))),
  source: Schema.optional(Schema.String.check(Schema.isPattern(/^https:\/\//u))),
  deprecated: Schema.optional(Schema.Boolean),
  replacement: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64))),
  sunset: Schema.optional(Schema.String.check(Schema.isPattern(ISO_DATE))),
  files: Schema.Array(fileSchema).check(Schema.isMinLength(1), Schema.isMaxLength(2048)),
  signature: Schema.String.check(Schema.isMinLength(1)),
}).check(
  Schema.makeFilter((value) => {
    const issues: Array<{ readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }> = [];

    // Two spellings of one fact would sign the same floor twice and leave a
    // reader to choose; a manifest carries exactly one (S3.11).
    if (value.minSuperapp !== undefined && value.minimumSuperappVersion !== undefined) {
      issues.push({
        path: ["minSuperapp"],
        issue: `minSuperapp (${value.minSuperapp}) and minimumSuperappVersion (${value.minimumSuperappVersion}) are the same superapp floor; carry one spelling, not both`,
      });
    }

    const files = new Set<string>();
    value.files.forEach((file, index) => {
      if (files.has(file.path)) {
        issues.push({ path: ["files", index, "path"], issue: `duplicate path ${file.path}` });
      }
      files.add(file.path);
    });
    if (!files.has(value.entry)) {
      issues.push({ path: ["entry"], issue: "must name a file the manifest lists" });
    }
    if (!value.entry.toLowerCase().endsWith(".html")) {
      issues.push({ path: ["entry"], issue: "a miniapp entry is an HTML document" });
    }

    const capabilities = new Set<string>();
    value.capabilities.forEach((capability, index) => {
      if (capabilities.has(capability)) {
        issues.push({ path: ["capabilities", index], issue: `duplicate ${capability}` });
      }
      capabilities.add(capability);
    });

    if (value.contributions !== undefined) {
      const commands = new Set<string>();
      const providers = new Set<string>();
      value.contributions.providers?.forEach((provider, index) => {
        const key = `${provider.kind}\u0000${provider.entry}`;
        if (providers.has(key)) {
          issues.push({
            path: ["contributions", "providers", index, "entry"],
            issue: `duplicate ${provider.kind} provider ${provider.entry}`,
          });
        }
        providers.add(key);
      });

      value.contributions.commands?.forEach((command, index) => {
        if (commands.has(command.id)) {
          issues.push({
            path: ["contributions", "commands", index, "id"],
            issue: `duplicate command ${command.id}`,
          });
        }
        commands.add(command.id);

        // A provider entry is a call target, so it must be one the manifest
        // already declared. An explicit `provider` naming nothing is refused
        // here rather than called and failing later.
        if (command.provider !== undefined && !providers.has(`commands\u0000${command.provider}`)) {
          issues.push({
            path: ["contributions", "commands", index, "provider"],
            issue: `provider ${command.provider} is not declared in contributions.providers`,
          });
        }

        if (command.icon !== undefined && !files.has(command.icon)) {
          issues.push({
            path: ["contributions", "commands", index, "icon"],
            issue: `icon ${command.icon} is not a file the manifest lists`,
          });
        }
      });

      uniqueStrings(
        value.contributions.fileExtensions,
        ["contributions", "fileExtensions"],
        issues,
      );
      uniqueStrings(value.contributions.deepLinks, ["contributions", "deepLinks"], issues);
    }

    return issues;
  }),
);

export const miniappManifestSchema = strictSchema(manifestSchema);

function uniqueStrings(
  values: readonly string[] | undefined,
  path: ReadonlyArray<string | number>,
  issues: Array<{ readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }>,
): void {
  if (values === undefined) return;
  const seen = new Set<string>();
  values.forEach((value, index) => {
    if (seen.has(value)) {
      issues.push({ path: [...path, index], issue: `duplicate ${value}` });
    }
    seen.add(value);
  });
}

export function parseMiniappManifest(value: unknown): MiniappParse {
  const parsed = parseWith(manifestSchema, value);
  if (!parsed.ok) return { ok: false, issues: parsed.issues };
  return { ok: true, value: parsed.value as MiniappManifest };
}

/**
 * Parse `miniapp.json` text, refusing a duplicate key before `JSON.parse` sees it.
 *
 * `JSON.parse` keeps the last of two identical keys without a word, so a manifest could show one
 * `entry` or `signature` to a verifier and another to whatever reads it next. That is a signature
 * bypass, not a formatting wart. The scan walks the raw text, decodes string escapes, and reports
 * the second key with its path; only a text with no duplicate keys reaches the parser.
 */
export function parseMiniappManifestJson(text: string): MiniappParse {
  const duplicate = findDuplicateJsonKey(text);
  if (duplicate !== null) {
    return {
      ok: false,
      issues: [
        {
          path: duplicate.path,
          message: `duplicate key ${JSON.stringify(duplicate.key)}`,
        },
      ],
    };
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      issues: [
        {
          path: "",
          message: error instanceof Error ? error.message : "not valid JSON",
        },
      ],
    };
  }
  return parseMiniappManifest(value);
}

/**
 * A manifest field order that never changes.
 *
 * S3.3 makes the canonical bytes a fixed field order. The order is the schema's, minus `signature`,
 * so a reader can compare the two lists directly. Nested objects are rebuilt with code-unit-sorted
 * keys for the same reason: a signature may not depend on the order a JSON author happened to use.
 */
const MANIFEST_FIELD_ORDER: readonly (keyof MiniappManifestCore)[] = [
  "format",
  "id",
  "name",
  "description",
  "version",
  "ring",
  "entry",
  "contractVersion",
  "minSuperapp",
  "minimumSuperappVersion",
  "publisher",
  "capabilities",
  "optionalCapabilities",
  "documents",
  "blobs",
  "sync",
  "network",
  "platforms",
  "input",
  "defaultLocale",
  "locales",
  "widgets",
  "codeWidgets",
  "components",
  "contributions",
  "subpackages",
  "addons",
  "export",
  "license",
  "source",
  "deprecated",
  "replacement",
  "sunset",
  "files",
];

/**
 * The exact bytes a signature covers.
 *
 * Built field by field in the schema's order, not by `JSON.stringify(manifest)`, so a signature
 * verifies on every superapp. An optional field that is absent contributes no key at all: `null` is not
 * a value the schema accepts, and emitting it would sign a different document from the one that was
 * written. Capabilities (required and optional) and files are sorted by code unit, never by locale;
 * command, menu, document and widget order is preserved because it is an authoring decision.
 *
 * Ed25519 over these bytes follows RFC 8032 and the signature travels as standard base64; see
 * `signMiniappManifest` and `verifyMiniappSignature`.
 */
export function canonicalManifestBytes(manifest: MiniappManifestCore): Uint8Array {
  const canonical: Record<string, unknown> = {};
  for (const field of MANIFEST_FIELD_ORDER) {
    const value = manifest[field];
    if (value === undefined) continue;

    if (field === "capabilities" || field === "optionalCapabilities") {
      canonical[field] = [...new Set(value as readonly string[])].sort(compareMiniappPaths);
    } else if (field === "files") {
      canonical.files = (value as readonly MiniappFile[])
        .map((file) => canonicalJsonValue(file) as { path: string })
        .sort((left, right) => compareMiniappPaths(left.path, right.path));
    } else if (field === "contributions") {
      canonical.contributions = canonicalContributions(value as MiniappContributions);
    } else {
      canonical[field] = canonicalJsonValue(value);
    }
  }
  return new TextEncoder().encode(JSON.stringify(canonical));
}

/** Contribution order is authored, except the two path sets, which are sorted like files. */
function canonicalContributions(contributions: MiniappContributions): Record<string, unknown> {
  const canonical = canonicalJsonValue(contributions) as Record<string, unknown>;
  for (const field of ["fileExtensions", "deepLinks"]) {
    const list = canonical[field];
    if (Array.isArray(list)) {
      canonical[field] = [...new Set(list)].sort(compareMiniappPaths);
    }
  }
  return canonical;
}

export interface SuperappContract {
  readonly contractVersion: number;
  readonly superappVersion: number;
  /**
   * The rings this superapp offers. Absent means `stable` alone: a preview miniapp is
   * not offered until a person turns its ring on (S12.10). The set is the superapp's
   * preference, never something a miniapp can widen.
   */
  readonly rings?: readonly MiniappRing[];
}

export type SuperappFit =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "contract" | "superapp" | "ring";
      readonly message: string;
    };

/**
 * The ring a manifest declares, with the absent case defaulted to `stable`.
 * Reading the default here, rather than parsing it into the manifest, is what
 * keeps a manifest without a ring byte-identical to the one that was signed.
 */
export function miniappRing(manifest: Pick<MiniappManifestCore, "ring">): MiniappRing {
  return manifest.ring ?? DEFAULT_MINIAPP_RING;
}

/** The superapp floor a manifest declares, under either spelling. */
export function miniappMinimumSuperapp(
  manifest: Pick<MiniappManifestCore, "minSuperapp" | "minimumSuperappVersion">,
): number | undefined {
  return manifest.minSuperapp ?? manifest.minimumSuperappVersion;
}

export function miniappFitsSuperapp(
  manifest: MiniappManifestCore,
  superapp: SuperappContract,
): SuperappFit {
  if (manifest.contractVersion > superapp.contractVersion) {
    return {
      ok: false,
      reason: "contract",
      message: `${manifest.name} needs miniapp contract ${manifest.contractVersion}; this superapp implements ${superapp.contractVersion}.`,
    };
  }
  const minimumSuperapp = miniappMinimumSuperapp(manifest);
  if (minimumSuperapp !== undefined && minimumSuperapp > superapp.superappVersion) {
    return {
      ok: false,
      reason: "superapp",
      message: `${manifest.name} needs superapp ${minimumSuperapp}; this superapp is ${superapp.superappVersion}.`,
    };
  }
  const ring = miniappRing(manifest);
  const offered = superapp.rings ?? [DEFAULT_MINIAPP_RING];
  if (!offered.includes(ring)) {
    return {
      ok: false,
      reason: "ring",
      message: `${manifest.name} is a ${ring} ring miniapp; this superapp offers ${offered.join(" and ") || "no ring"}.`,
    };
  }
  return { ok: true };
}

export function miniappAllows(
  manifest: Pick<MiniappManifestCore, "capabilities">,
  capability: MiniappCapability,
): boolean {
  return manifest.capabilities.includes(capability);
}
