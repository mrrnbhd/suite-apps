/**
 * The prelude artifact: the shared libraries' `dist/` output, proved once and
 * reused by the app rows (#693).
 *
 * A row that runs `--only` otherwise rebuilds every `packages/*` library, runs
 * every shared suite and repeats the scripts row. CI moves those steps into one
 * `prelude` job, uploads this directory and gives each row `--prelude-dir`.
 *
 * The manifest names the commit it was built from. Reusing another commit's
 * output would prove the wrong tree, so a missing manifest, another commit or a
 * missing `dist/` is an error: the gate never falls back to rebuilding, because
 * a silent rebuild is exactly the duplicate the artifact exists to remove.
 */
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const PRELUDE_KIND = "suite-gate-prelude";

/** The manifest inside a staged or downloaded prelude directory. */
export function preludeManifestPath(dir) {
  return join(dir, "prelude.json");
}

/** A short sha for a message, or a name for a value that is not a sha. */
export function shortSha(sha) {
  return typeof sha === "string" && sha.length >= 7 ? sha.slice(0, 7) : "unknown";
}

/** Repo-relative directories under `packages/` that carry a built `dist/`. */
export function preludeDirs(root) {
  const packages = join(root, "packages");
  if (!existsSync(packages)) return [];
  return readdirSync(packages, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(packages, entry.name, "dist")))
    .map((entry) => `packages/${entry.name}`)
    .sort();
}

/**
 * Copy every built `dist/` into `target` and write the manifest beside it.
 *
 * The layout is the artifact layout: `target/prelude.json` and
 * `target/packages/<name>/dist/`, so a downloaded artifact is a directory the
 * gate can read directly.
 */
export function stagePrelude(root, target, { commit }) {
  const dirs = preludeDirs(root);
  rmSync(target, { recursive: true, force: true });
  for (const dir of dirs) {
    cpSync(join(root, dir, "dist"), join(target, dir, "dist"), { recursive: true });
  }
  const manifest = { kind: PRELUDE_KIND, commit, at: new Date().toISOString(), dirs };
  writeFileSync(preludeManifestPath(target), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

/**
 * Read a prelude directory and prove it is this commit's prelude.
 *
 * `{ ok: true, manifest }` or `{ ok: false, reason }`; the reason names the
 * file and the commits so a CI failure says which tree the artifact proves.
 */
export function readPrelude(dir, { commit }) {
  const path = preludeManifestPath(dir);
  if (!existsSync(path)) {
    return { ok: false, reason: `no prelude manifest at ${path}` };
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return { ok: false, reason: `${path} is not readable JSON` };
  }

  if (manifest?.kind !== PRELUDE_KIND) {
    return { ok: false, reason: `${path} is not a gate prelude` };
  }
  if (manifest.commit !== commit) {
    return {
      ok: false,
      reason: `${path} proves ${shortSha(manifest.commit)}, not ${shortSha(commit)}`,
    };
  }
  if (!Array.isArray(manifest.dirs) || manifest.dirs.length === 0) {
    return { ok: false, reason: `${path} names no package dist` };
  }

  const missing = manifest.dirs.filter((entry) => !existsSync(join(dir, entry, "dist")));
  if (missing.length > 0) {
    return { ok: false, reason: `${path} is missing ${missing.join(", ")}` };
  }
  return { ok: true, manifest };
}

/** Copy a verified prelude's `dist/` directories into the workdir under test. */
export function copyPrelude(workdir, source, dirs) {
  for (const dir of dirs) {
    rmSync(join(workdir, dir, "dist"), { recursive: true, force: true });
    cpSync(join(source, dir, "dist"), join(workdir, dir, "dist"), { recursive: true });
  }
}
