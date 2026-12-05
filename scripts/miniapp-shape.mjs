#!/usr/bin/env node
/**
 * Enforce the packed-app shape in `miniapps/<app>/miniapp/`.
 *
 * The convention lives in docs/spec/repo-structure.md R2.2 and the authoring
 * reference it links. This script is the enforcement: it runs in the gate's
 * `scripts` row, so a miniapp that drifts fails CI rather than a review.
 *
 *   node scripts/miniapp-shape.mjs
 *   node scripts/miniapp-shape.mjs --check   # the same check
 *
 * What it checks, for every declared packable app:
 *
 *   1. `miniapp/` holds the required files and has at least one miniapp test.
 *   2. `miniapp.json`'s version equals the app's `package.json` version.
 *   3. No generated directory (`dist/`, `node_modules/`, …) is in the tree.
 *   4. `miniapp.json` names no field, value or capability the shipped schema
 *      does not define (S3.7). The field list is read from
 *      `docs/spec/manifest.schema.json`; this file does not repeat it.
 *   5. Every declared `platforms` kind that this tree has a superapp for can actually
 *      run the miniapp: the superapp's served capabilities cover its required list. A
 *      kind no superapp declares is left alone, because the vocabulary is open (S3.5).
 *   6. A `mobile` miniapp's entry does not ship `frame-ancestors 'none'`. Suite Go
 *      mounts a miniapp in a same-origin iframe, so the directive either allows
 *      `'self'` or is absent.
 *
 * A miniapp is declared by its app, not inferred from a directory: `package.json`
 * carries `"suite": { "miniapp": true }`. The declaration is what lets the rule
 * land before the other apps are converted — an unconverted `miniapp/` is skipped
 * with a note, not exempted silently. The required minimum lives in the
 * constants below; an app may add files to `miniapp/` freely.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// The superapp declarations are the same values Desk and Go import. Node's type
// stripping loads this source file without a build step; the file has no runtime
// imports of its own.
import { platformFit, SUPERAPP_DECLARATIONS } from "../packages/miniapp/src/platforms.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** The minimum a miniapp source directory holds. Extra files are allowed. */
export const REQUIRED = [
  { path: "miniapp.json", kind: "file" },
  { path: "vite.config.ts", kind: "file" },
  { path: "README.md", kind: "file" },
  { path: "src", kind: "directory" },
];

/**
 * A miniapp test. The gate runs the miniapp package's `test` script, and CI is where a
 * miniapp's tests become proof, so a miniapp with none fails here.
 */
export const MINIAPP_TEST = /\.test\.[cm]?[jt]sx?$/u;

/**
 * Generated directories. They belong outside the committed source, in the
 * build's output directory; finding one under `miniapp/` means a build or an
 * install wrote into the source tree.
 */
export const GENERATED_DIRS = new Set([
  "dist",
  "node_modules",
  "build",
  "out",
  "coverage",
  ".vite",
  ".turbo",
  "storybook-static",
  "test-results",
  "playwright-report",
  "release",
]);

/**
 * Fields the miniapp build generates from the output directory and the signing key
 * (R2.3). A source manifest that carries one is a hand-written list or signature,
 * which is exactly what the build is supposed to own.
 */
export const GENERATED_FIELDS = ["files", "signature"];

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${relative(process.cwd(), path)}: ${error.message}`);
  }
}

function isDirectory(path) {
  return existsSync(path) && statSync(path).isDirectory();
}

function isFile(path) {
  return existsSync(path) && statSync(path).isFile();
}

/** Resolve a local `#/$defs/...` reference against the schema document. */
function deref(schema, root) {
  let node = schema;
  while (node !== undefined && typeof node.$ref === "string") {
    node = node.$ref
      .replace(/^#\//u, "")
      .split("/")
      .reduce((current, key) => current?.[key], root);
  }
  return node;
}

/** The JSON types the schema names, for the handful this check needs. */
function matchesType(type, value) {
  if (type === "array") return Array.isArray(value);
  if (type === "integer") return Number.isInteger(value);
  if (type === "number") return typeof value === "number";
  if (type === "object")
    return value !== null && typeof value === "object" && !Array.isArray(value);
  return typeof value === type;
}

/**
 * The manifest against the schema's field names, enum values and constants.
 *
 * Only the parts S3.7 needs: an unknown field or a value outside a closed
 * vocabulary is a refusal. Required fields are the build's business — the
 * source manifest is signed later, after `publisher`, `files` and `signature`
 * are generated — so their absence is not this check's failure.
 */
export function schemaProblems(schema, manifest) {
  const problems = [];

  function visit(node, value, path) {
    const resolved = deref(node, schema);
    if (resolved === undefined) {
      problems.push(`${path}: manifest.schema.json has no schema for this position`);
      return;
    }

    if (resolved.type !== undefined && !matchesType(resolved.type, value)) {
      problems.push(`${path}: must be ${resolved.type}`);
      return;
    }
    if (resolved.const !== undefined && value !== resolved.const) {
      problems.push(`${path}: must be ${JSON.stringify(resolved.const)}`);
    }
    if (Array.isArray(resolved.enum) && !resolved.enum.includes(value)) {
      problems.push(
        `${path}: ${JSON.stringify(value)} is not a value manifest.schema.json defines`,
      );
    }
    if (
      typeof value === "string" &&
      Array.isArray(resolved.enum) === false &&
      typeof resolved.pattern === "string" &&
      !new RegExp(resolved.pattern, "u").test(value)
    ) {
      problems.push(`${path}: ${JSON.stringify(value)} does not match ${resolved.pattern}`);
    }

    if (Array.isArray(value)) {
      if (resolved.minItems !== undefined && value.length < resolved.minItems) {
        problems.push(`${path}: fewer than ${resolved.minItems} items`);
      }
      if (resolved.uniqueItems === true && new Set(value).size !== value.length) {
        problems.push(`${path}: duplicate items`);
      }
      if (resolved.items !== undefined) {
        value.forEach((item, index) => visit(resolved.items, item, `${path}[${index}]`));
      }
      return;
    }

    if (value === null || typeof value !== "object") return;

    const properties = resolved.properties ?? {};
    for (const [key, child] of Object.entries(value)) {
      const childPath = `${path}.${key}`;
      if (properties[key] !== undefined) {
        visit(properties[key], child, childPath);
      } else if (resolved.additionalProperties === false) {
        problems.push(`${childPath}: manifest.schema.json declares no such field`);
      } else if (typeof resolved.additionalProperties === "object") {
        visit(resolved.additionalProperties, child, childPath);
      }
    }
  }

  visit(schema, manifest, "miniapp.json");
  return problems;
}

/** Walk a miniapp directory, collecting tests and rejecting generated directories. */
function walkMiniapp(miniappDir, problems) {
  let tests = 0;

  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (GENERATED_DIRS.has(entry.name)) {
          problems.push(
            `${relative(ROOT, path)}: generated directory in the miniapp source; build to the app's output directory instead`,
          );
          continue;
        }
        walk(path);
      } else if (MINIAPP_TEST.test(entry.name)) {
        tests += 1;
      }
    }
  }

  walk(miniappDir);
  return tests;
}

/**
 * Every declared superapp kind this tree can judge must be able to run the miniapp.
 *
 * A miniapp may name a kind with no superapp here (`tv`, `xr`, …); the vocabulary is
 * open and this checker has no coverage declaration to compare, so it says
 * nothing. A kind we do know — `desktop` or `mobile` — either covers the miniapp's
 * required capabilities or the declaration is a lie the build must not sign.
 */
export function platformProblems(manifest) {
  const platforms = manifest?.platforms;
  if (!Array.isArray(platforms) || platforms.length === 0) return [];
  const capabilities = Array.isArray(manifest.capabilities) ? manifest.capabilities : [];

  const problems = [];
  for (const platform of platforms) {
    if (typeof platform !== "string") continue;
    const superapps = SUPERAPP_DECLARATIONS.filter((superapp) => superapp.kind === platform);
    if (superapps.length === 0) continue;
    const fits = superapps.map((superapp) =>
      platformFit({ platforms: [platform], capabilities }, superapp),
    );
    if (fits.some((fit) => fit.state === "available")) continue;
    const reason = fits.find((fit) => fit.reason !== null)?.reason ?? "no superapp can run it";
    problems.push(
      `platforms ${JSON.stringify(platform)} cannot run with these capabilities: ${reason}`,
    );
  }
  return problems;
}

/** `desktop only`, `desktop, mobile`, or `unknown (no platforms declared)`. */
export function platformsSummary(manifest) {
  const platforms = manifest?.platforms;
  if (!Array.isArray(platforms) || platforms.length === 0) {
    return "unknown (no platforms declared)";
  }
  return platforms.length === 1 ? `${platforms[0]} only` : platforms.join(", ");
}

/**
 * Every `frame-ancestors` value a miniapp entry declares.
 *
 * The entry may carry more than one CSP meta and each policy may repeat a
 * directive; all of them are returned so a `'none'` in any one is seen.
 */
export function frameAncestorsValues(html) {
  const values = [];
  for (const meta of html.matchAll(/<meta\b[^>]*>/giu)) {
    if (!/http-equiv\s*=\s*["']?content-security-policy["']?/iu.test(meta[0])) continue;
    const content = /content\s*=\s*("([^"]*)"|'([^']*)')/iu.exec(meta[0]);
    if (content === null) continue;
    const policy = content[2] ?? content[3] ?? "";
    for (const part of policy.split(";")) {
      const [name, ...parts] = part.trim().split(/\s+/u);
      if (name?.toLowerCase() !== "frame-ancestors") continue;
      const value = parts.join(" ");
      if (value.length > 0) values.push(value);
    }
  }
  return values;
}

/**
 * `frame-ancestors 'none'` refuses the same-origin frame a phone superapp mounts a miniapp in.
 *
 * Desk mounts a miniapp in a `WebContentsView`, so the directive never governs its window. A miniapp
 * that declares `mobile` is mounted in Suite Go's iframe, and a policy that refuses every
 * ancestor is the one shape that cannot render there. Absent is fine: the superapp has no policy to
 * contradict. The message names the miniapp and the directive because a person reads the failure on
 * the miniapp, not on this file.
 */
export function frameAncestorsProblems(app, html) {
  return frameAncestorsValues(html)
    .filter((value) => value.split(/\s+/u).some((token) => token.toLowerCase() === "'none'"))
    .map(
      (value) =>
        `${app} declares mobile, but frame-ancestors ${JSON.stringify(value)} refuses the superapp's ` +
        "same-origin frame; use frame-ancestors 'self' or omit the directive",
    );
}

/**
 * Check every packable app under `root`.
 *
 * Returns `{ ok, miniapps, skipped, problems }`. `miniapps` is the apps checked and
 * `skipped` is a `miniapp/` whose app has not declared itself yet, so a
 * run says plainly what it did not cover.
 */
export function checkMiniappShape({
  root = ROOT,
  schemaPath = join(root, "docs", "spec", "manifest.schema.json"),
} = {}) {
  const miniappsDir = join(root, "miniapps");
  const schema = readJson(schemaPath);
  const miniapps = [];
  const skipped = [];
  const problems = [];

  for (const entry of readdirSync(miniappsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const app = entry.name;
    const miniappDir = join(miniappsDir, app, "pack");
    // The miniapp package declares itself and owns the app version the source
    // manifest must match (R2.2).
    const miniappManifest = join(miniappsDir, app, "package.json");
    if (!isFile(miniappManifest)) {
      problems.push(
        `${relative(root, miniappManifest)}: miniapp source has no miniapp package.json`,
      );
      continue;
    }
    const pkg = readJson(miniappManifest);
    const declared = pkg?.suite?.miniapp === true;

    if (!declared) {
      skipped.push({
        app,
        dir: relative(root, miniappDir),
        reason: `not declared packable; add "suite": { "miniapp": true } to its package.json when it becomes a miniapp`,
      });
      continue;
    }

    // The miniapp package owns the shipped version, which must match the source
    // manifest (R2.2).
    const appVersion = readJson(miniappManifest).version;

    if (!isDirectory(miniappDir)) {
      problems.push(
        `${relative(root, miniappDir)}: declared packable but has no miniapp directory`,
      );
      continue;
    }

    miniapps.push({ app, dir: relative(root, miniappDir) });

    for (const required of REQUIRED) {
      const path = join(miniappDir, required.path);
      const present = required.kind === "directory" ? isDirectory(path) : isFile(path);
      if (!present) {
        problems.push(
          `${relative(root, path)}: missing required miniapp ${required.kind === "directory" ? "directory" : "file"}`,
        );
      }
    }

    if (walkMiniapp(miniappDir, problems) === 0) {
      problems.push(
        `${relative(root, miniappDir)}: no miniapp test; add at least one *.test.* and wire it into the miniapp package's test script`,
      );
    }

    const manifestPath = join(miniappDir, "miniapp.json");
    if (!isFile(manifestPath)) continue;
    const manifest = readJson(manifestPath);

    if (manifest.version !== appVersion) {
      problems.push(
        `${relative(root, manifestPath)}: version ${JSON.stringify(manifest.version)} does not match the app version ${JSON.stringify(appVersion)}`,
      );
    }

    for (const field of GENERATED_FIELDS) {
      if (manifest[field] !== undefined) {
        problems.push(
          `${relative(root, manifestPath)}: ${field} is generated by the miniapp build; the source manifest must not hand-write it`,
        );
      }
    }

    for (const problem of schemaProblems(schema, manifest)) {
      problems.push(`${relative(root, manifestPath)}: ${problem}`);
    }
    for (const problem of platformProblems(manifest)) {
      problems.push(`${relative(root, manifestPath)}: ${problem}`);
    }

    // A phone superapp mounts the entry in a same-origin iframe. Check the page the manifest names,
    // not only index.html, so a miniapp that moves its entry is still covered.
    const mobile = Array.isArray(manifest.platforms) && manifest.platforms.includes("mobile");
    const entryFile =
      typeof manifest.entry === "string" ? manifest.entry.replace(/^\/+/u, "") : null;
    if (mobile && entryFile !== null) {
      const entryPath = join(miniappDir, entryFile);
      if (isFile(entryPath)) {
        for (const problem of frameAncestorsProblems(app, readFileSync(entryPath, "utf8"))) {
          problems.push(`${relative(root, entryPath)}: ${problem}`);
        }
      }
    }
  }

  miniapps.sort((left, right) => left.app.localeCompare(right.app));
  skipped.sort((left, right) => left.app.localeCompare(right.app));
  return { ok: problems.length === 0, miniapps, skipped, problems };
}

function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(`Suite miniapp shape

  node scripts/miniapp-shape.mjs [--check]

Checks every app whose package.json declares "suite": { "miniapp": true }.
The convention is docs/spec/repo-structure.md R2.2; the authoring reference
is docs/build-a-miniapp/authoring.md.
`);
    return 0;
  }

  const known = new Set(["--check"]);
  for (const flag of argv) {
    if (flag.startsWith("--") && !known.has(flag)) {
      process.stderr.write(`miniapp-shape: unknown option ${flag}\n`);
      return 2;
    }
  }

  const result = checkMiniappShape();
  for (const miniapp of result.miniapps) {
    const manifestPath = join(ROOT, miniapp.dir, "miniapp.json");
    const manifest = isFile(manifestPath) ? readJson(manifestPath) : null;
    process.stdout.write(
      `ok    ${miniapp.app.padEnd(10)} ${miniapp.dir}  miniapps for: ${platformsSummary(manifest)}\n`,
    );
  }
  for (const miniapp of result.skipped) {
    process.stdout.write(`skip  ${miniapp.app.padEnd(10)} ${miniapp.dir} (${miniapp.reason})\n`);
  }
  for (const problem of result.problems) {
    process.stderr.write(`FAIL  ${problem}\n`);
  }
  if (result.ok) {
    process.stdout.write(
      `miniapp shape ok: ${result.miniapps.length} miniapp${result.miniapps.length === 1 ? "" : "s"}\n`,
    );
  }
  return result.ok ? 0 : 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(`miniapp-shape: ${error.message}\n`);
    process.exit(1);
  }
}
