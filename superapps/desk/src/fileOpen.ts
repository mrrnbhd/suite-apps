import { extname, isAbsolute } from "node:path";

/**
 * A file the OS handed this launch through a file association.
 *
 * Windows and Linux pass an associated file as an argument to a second launch;
 * macOS uses `open-file`. The superapp only recognizes the two extensions it owns,
 * and the miniapp path still goes through the same picker-grade verification: a
 * file association is a way to choose a file, not a way to skip a signature or
 * a confirmation.
 */

export type AssociatedFileKind = "miniapp" | "screen";

export interface AssociatedFile {
  readonly kind: AssociatedFileKind;
  /** The path as the OS supplied it. Main checks that it is a regular file. */
  readonly path: string;
}

const EXTENSIONS: Readonly<Record<string, AssociatedFileKind>> = {
  ".suiteminiapp": "miniapp",
  ".screen": "screen",
};

/**
 * Find one associated file in an argv.
 *
 * An argument that starts with `-` is a switch; a `suite://` link is routed by
 * the deep-link path, not here. A relative path is accepted because Windows may
 * hand `%1` relative to the working directory; `main` resolves it and proves it
 * is a regular file before reading. The last match wins so a launcher that
 * appends the user's file after its own arguments behaves as a person expects.
 */
export function associatedFileFromArgv(argv: readonly string[]): AssociatedFile | null {
  let found: AssociatedFile | null = null;
  for (const argument of argv) {
    const value = argument.trim();
    if (value.length === 0 || value.startsWith("-")) continue;
    if (/^suite:\/\//iu.test(value)) continue;
    if (value.includes("\u0000")) continue;
    const kind = EXTENSIONS[extname(value).toLowerCase()];
    if (kind === undefined) continue;
    if (!isAbsolute(value) && /^[a-z]+:\/\//iu.test(value)) continue;
    found = { kind, path: value };
  }
  return found;
}
