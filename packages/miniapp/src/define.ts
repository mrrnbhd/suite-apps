import type { MiniappManifestCore } from "./manifest.js";

/**
 * The manifest fields a miniapp author writes.
 *
 * The build owns the generated half — `format`, `publisher`, `files` and
 * `signature` — so a source declaration cannot claim a publisher, hash or
 * signature it does not have. The rest is the same shape the parser reads, which
 * is what makes `defineMiniapp` a typed source of truth rather than a second
 * vocabulary.
 *
 * R2.3: the source manifest's `version` is the app version, and the build emits
 * the generated fields from the output directory and the signing key.
 */
export type MiniappSource = Omit<
  MiniappManifestCore,
  "format" | "publisher" | "files" | "signature"
>;

/**
 * Declare a miniapp's source manifest.
 *
 * This is intentionally a compile-time contract: the literal is checked against
 * `MiniappSource`, so an unknown field, capability or document shape is a type
 * error at the authoring site instead of a refusal after signing. The build
 * still parses the emitted JSON with `parseMiniappManifest`, which is the one
 * runtime boundary; this function never turns a bad value into a good one.
 */
export function defineMiniapp<const Definition extends MiniappSource>(
  definition: Definition,
): Definition {
  return definition;
}
