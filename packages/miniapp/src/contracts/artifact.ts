import { Schema } from "effect";
import { CONTRACT_VERSION, isContractCompatible } from "./contractVersion.js";
import { type ContractParse, parseWith, strictSchema } from "./parse.js";

/**
 * `suite.artifact` — one signed, installable thing, described the same way wherever it came from.
 *
 * Two mechanisms in this suite already answer the same question. A desktop app ships an
 * electron-builder feed that names one AppImage and a detached ed25519 signature over that feed. A
 * mobile miniapp ships a manifest naming several files with a hash each, and a signature over the
 * manifest. Both pin a public key at build time. Both refuse an install that fails and keep the
 * working copy.
 *
 * Neither is wrong. What is wrong is that a reader has to hold two vocabularies to answer "is this
 * the artifact I think it is". This schema is the common sentence, not a replacement for either
 * format: nothing here is written to disk yet, and no installer reads it.
 *
 * ## What it deliberately does not carry
 *
 * **No executable path.** A manifest that names the binary to run lets a tampered manifest point
 * the launcher anywhere, which `suite.app` already refuses for the same reason. `entry` exists only
 * for a miniapp, where the entry is a module the superapp imports under its own policy rather than a
 * process it spawns.
 */

export const SUITE_ARTIFACT_FORMAT = "suite.artifact";

/**
 * The two kinds of thing this suite installs.
 *
 * `app` is a desktop application: one binary, installed once, updated in place.
 * `miniapp` is a mobile module: several files, installed and removed on demand.
 */
export const suiteArtifactKindSchema = Schema.Literals(["app", "miniapp"]);

const ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/u;
const SHA256_PATTERN = /^[0-9a-f]{64}$/u;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

const sha256Schema = Schema.String.check(
  Schema.isPattern(SHA256_PATTERN, { message: "expected a lower-case hex sha256" }),
);

const semverSchema = Schema.String.check(Schema.isPattern(SEMVER_PATTERN));

export const suiteArtifactFileSchema = strictSchema(
  Schema.Struct({
    /** Relative to the artifact root. Never absolute, never containing `..`. */
    path: Schema.String.check(Schema.isMinLength(1)).check(
      Schema.makeFilter((value) =>
        !value.startsWith("/") && !value.split("/").includes("..")
          ? undefined
          : "an artifact path is relative and cannot climb out of the artifact",
      ),
    ),
    sha256: sha256Schema,
    size: Schema.Natural,
  }),
);

export const suiteArtifactSignatureSchema = strictSchema(
  Schema.Struct({
    /** One algorithm, named so a future one is a visible change rather than a guess. */
    algorithm: Schema.Literal("ed25519"),
    /** The first 32 hex characters of sha256 over the public key, as the desktop updater publishes it. */
    keyFingerprint: Schema.String.check(
      Schema.isPattern(/^[0-9a-f]{32}$/u, { message: "expected 32 hex characters" }),
    ),
    /** Base64, detached, over the canonical bytes of this document with the signature removed. */
    value: Schema.String.check(Schema.isMinLength(1)),
  }),
);

export const suiteArtifactSchema = strictSchema(
  Schema.Struct({
    format: Schema.Literal(SUITE_ARTIFACT_FORMAT),
    /** Which contract this document was written against, so an old reader can refuse cleanly. */
    contractVersion: semverSchema,
    kind: suiteArtifactKindSchema,
    /** Lower kebab-case. The same id space as an app id, a manifest directory and a relay key. */
    id: Schema.String.check(
      Schema.isPattern(ID_PATTERN, {
        message: "an artifact id is lower kebab-case, 1-32 characters",
      }),
    ),
    name: Schema.String.check(Schema.isMinLength(1)),
    version: semverSchema,
    /**
     * The oldest superapp that can run this. Absent means "any superapp that can read this document".
     *
     * A miniapp needs it because the superapp provides the APIs a module calls. An app does not, because
     * it ships its own runtime.
     */
    minimumSuperappVersion: Schema.optional(semverSchema),
    /** Present only for a miniapp: the module the superapp imports. Never a path to spawn. */
    entry: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
    /** Every file the artifact consists of. An app has one; a miniapp has many. */
    files: Schema.Array(suiteArtifactFileSchema).check(Schema.isMinLength(1)),
    signature: suiteArtifactSignatureSchema,
  })
    .check(
      Schema.makeFilter((value) =>
        value.kind !== "miniapp" || value.entry !== undefined
          ? undefined
          : { path: ["entry"], issue: "a miniapp declares its entry module" },
      ),
    )
    .check(
      Schema.makeFilter((value) =>
        value.kind !== "app" || value.entry === undefined
          ? undefined
          : {
              path: ["entry"],
              issue:
                "an app names no entry: the install location belongs to the superapp's registry",
            },
      ),
    )
    .check(
      Schema.makeFilter((value) =>
        new Set(value.files.map((file) => file.path)).size === value.files.length
          ? undefined
          : { path: ["files"], issue: "two files share a path" },
      ),
    ),
);

export type SuiteArtifact = typeof suiteArtifactSchema.Type;

export const parseSuiteArtifact = (input: unknown): ContractParse<SuiteArtifact> =>
  parseWith(suiteArtifactSchema, input);

/** The contract this module was written against. */
export const SUITE_ARTIFACT_CONTRACT_VERSION = CONTRACT_VERSION;

/** True when this build can read that artifact document. */
export function isArtifactCompatible(contractVersion: string): boolean {
  return isContractCompatible(contractVersion);
}
