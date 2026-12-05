import { Effect, Schema } from "effect";
import { CONTRACT_VERSION, isContractCompatible } from "./contractVersion.js";
import { type ContractParse, parseWith, strictSchema } from "./parse.js";
import { suiteWidgetsSchema } from "./widgets.js";

/**
 * `suite.app` — the manifest a signed app ships beside itself.
 *
 * The manifest deliberately carries **no executable path**. A file that names
 * the binary to run would let a stale or tampered manifest point a launcher at
 * anything; the superapp's own install record names what may run.
 */
export const SUITE_APP_MANIFEST_FORMAT = "suite.app";

/** Every deep link is under this prefix; an app's own is `suite://<id>/`. */
export const SUITE_PROTOCOL_PREFIX = "suite://";

const APP_ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/u;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

/** Lower kebab-case. It is also the deep-link superapp, the manifest directory name and the relay key. */
export const suiteAppIdSchema = Schema.String.check(
  Schema.isPattern(APP_ID_PATTERN, {
    message: "an app id is lower kebab-case, 1-32 characters",
  }),
);

export const suiteSemverSchema = Schema.String.check(
  Schema.isPattern(SEMVER_PATTERN, { message: "expected a semver version" }),
);

/**
 * What an app can do, stated positively so the superapp can say "this app is older than
 * the hub expects" instead of failing at a missing route.
 */
export const suiteCapabilitySchema = Schema.Literals([
  "document.file",
  "document.bundle",
  "sync",
  "attachments",
  "publish",
]);

export const suiteReleaseChannelSchema = Schema.Literals(["stable", "beta", "alpha"]);

const urlSchema = Schema.String.check(
  Schema.makeFilter((value) => (URL.canParse(value) ? undefined : "expected a URL"), {
    expected: "a URL",
  }),
);

export const suiteAppUpdateSchema = strictSchema(
  Schema.Struct({
    /** Where the app's own updater reads its release feed. */
    feed: urlSchema,
    channel: suiteReleaseChannelSchema.pipe(Schema.withDecodingDefault(Effect.succeed("stable"))),
  }),
);

const fileExtensionSchema = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]{1,16}$/u, {
    message: "a file extension is lower-case letters and digits, no dot",
  }),
);

const protocolSchema = Schema.String.check(
  Schema.isPattern(/^[a-z][a-z0-9+.-]{0,39}$/u, {
    message: "a protocol is a lower-case scheme, no colon",
  }),
);

function duplicateIssues(
  values: readonly string[],
  path: string,
): ReadonlyArray<{ readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }> {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) return [{ path: [path], issue: `duplicate value ${value}` }];
    seen.add(value);
  }
  return [];
}

export const suiteAppManifestSchema = strictSchema(
  Schema.Struct({
    format: Schema.Literal(SUITE_APP_MANIFEST_FORMAT),
    id: suiteAppIdSchema,
    name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
    version: suiteSemverSchema,
    /** The contract this build of the app was written against. */
    contractVersion: suiteSemverSchema.pipe(
      Schema.withDecodingDefault(Effect.succeed(CONTRACT_VERSION)),
    ),
    deepLinkPrefix: Schema.String.check(
      Schema.makeFilter(
        (value) =>
          value.startsWith(SUITE_PROTOCOL_PREFIX)
            ? undefined
            : `must start with ${SUITE_PROTOCOL_PREFIX}`,
        { expected: `a string starting with ${SUITE_PROTOCOL_PREFIX}` },
      ),
    ),
    fileExtensions: Schema.Array(fileExtensionSchema)
      .check(Schema.isMaxLength(16))
      .pipe(Schema.withDecodingDefault(Effect.succeed([]))),
    protocols: Schema.Array(protocolSchema)
      .check(Schema.isMaxLength(8))
      .pipe(Schema.withDecodingDefault(Effect.succeed([]))),
    minHubVersion: Schema.optional(suiteSemverSchema),
    update: Schema.optional(suiteAppUpdateSchema),
    capabilities: Schema.Array(suiteCapabilitySchema)
      .check(Schema.isMaxLength(16))
      .pipe(Schema.withDecodingDefault(Effect.succeed([]))),
    /**
     * The superapp surfaces this app offers. Absent means none, which is what every
     * manifest written before widgets said — the default is how those apps stay
     * unchanged rather than gaining an empty field they never declared.
     */
    widgets: suiteWidgetsSchema.pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  }).check(
    Schema.makeFilter((manifest) => {
      const expected = `${SUITE_PROTOCOL_PREFIX}${manifest.id}/`;
      const issues: Array<{ readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }> =
        [];
      if (manifest.deepLinkPrefix !== expected) {
        issues.push({ path: ["deepLinkPrefix"], issue: `must be ${expected}` });
      }
      issues.push(...duplicateIssues(manifest.fileExtensions, "fileExtensions"));
      issues.push(...duplicateIssues(manifest.protocols, "protocols"));
      issues.push(...duplicateIssues(manifest.capabilities, "capabilities"));
      return issues;
    }),
  ),
);

export type SuiteAppManifest = typeof suiteAppManifestSchema.Type;
export type SuiteCapability = typeof suiteCapabilitySchema.Type;
export type SuiteReleaseChannel = typeof suiteReleaseChannelSchema.Type;

/** Parse a manifest read from disk without throwing; every failure is reported. */
export function parseAppManifest(value: unknown): ContractParse<SuiteAppManifest> {
  return parseWith(suiteAppManifestSchema, value);
}

/**
 * Whether this app can be launched by a hub implementing `hubContract`.
 *
 * Called in both directions: the superapp asks "can I route to this app?", and the app
 * asks "did the superapp hand me a link in a shape I understand?".
 */
export function manifestFitsHub(
  manifest: Pick<SuiteAppManifest, "contractVersion">,
  hubContract: string = CONTRACT_VERSION,
): boolean {
  return isContractCompatible(manifest.contractVersion, hubContract);
}

/** The deep link that opens this app with nothing selected. */
export function appEntryLink(manifest: Pick<SuiteAppManifest, "id">): string {
  return `${SUITE_PROTOCOL_PREFIX}${manifest.id}/`;
}
