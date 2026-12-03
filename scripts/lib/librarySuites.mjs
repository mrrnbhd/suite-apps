/**
 * The shared packages whose suites the gate prelude runs.
 *
 * The directory is the owner: a package under `packages/*` that declares a
 * `test` script joins the prelude, and removing the script leaves it. A package
 * that is its own gate row (today only `@suite/ui`) is skipped because that row
 * already runs its suite; the prelude must not prove it twice.
 *
 * `dir` is the workspace project's directory, and `package` is the name
 * `pnpm --filter` receives, so a failure can name the package that failed.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Every `packages/*` project with a `test` script, except the gate's own rows. */
export function discoverLibrarySuites(root, { skipDirs = [] } = {}) {
  const packages = join(root, "packages");
  if (!existsSync(packages)) return [];
  const skipped = new Set(skipDirs);
  const suites = [];
  for (const entry of readdirSync(packages, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = `packages/${entry.name}`;
    if (skipped.has(dir)) continue;
    const manifest = join(root, dir, "package.json");
    if (!existsSync(manifest)) continue;
    const parsed = JSON.parse(readFileSync(manifest, "utf8"));
    if (typeof parsed.name !== "string" || typeof parsed.scripts?.test !== "string") continue;
    suites.push({ dir, package: parsed.name });
  }
  return suites.sort((left, right) => left.package.localeCompare(right.package));
}
