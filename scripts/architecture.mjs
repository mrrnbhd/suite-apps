#!/usr/bin/env node
/**
 * The architecture-boundary check: the package direction from #630, the app
 * isolation rule, and the browser-only rule for the miniapp runtime and UI.
 *
 * The package graph is read from each workspace `package.json`, not a hand
 * list, so a new shared package joins the check by existing. The source scan
 * catches the other half a dependency graph cannot see: a package that imports
 * a forbidden module without declaring it (rare with pnpm, common with a stale
 * lockfile or a bundler alias).
 *
 * Usage:
 *   node scripts/architecture.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { readProjects } from "./affected.mjs";
import { ARCHITECTURE_DEBT, inspectProjectEdges, projectKind } from "./lib/architecture.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SOURCE_FILE = /\.(?:ts|tsx|mts|cts)$/u;
const TEST_FILE = /\.(?:test|spec)\./u;

const FROM_SPECIFIER = /\bfrom\s+["']([^"']+)["']/gu;
const DYNAMIC_SPECIFIER = /\bimport\s*\(\s*["']([^"']+)["']/gu;

/** Every source file under a directory, repository-relative. */
function sourceFiles(root, directory) {
  const files = [];
  function walk(path) {
    let entries;
    try {
      entries = readdirSync(path, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const child = join(path, entry.name);
      if (entry.isDirectory()) {
        walk(child);
      } else if (SOURCE_FILE.test(entry.name) && !TEST_FILE.test(entry.name)) {
        files.push(relative(root, child));
      }
    }
  }
  walk(join(root, directory));
  return files;
}

/** Every module specifier an import in `source` names. */
export function importSpecifiers(source) {
  const found = new Set();
  for (const match of source.matchAll(FROM_SPECIFIER)) found.add(match[1]);
  for (const match of source.matchAll(DYNAMIC_SPECIFIER)) found.add(match[1]);
  return [...found];
}

function matchesPackage(specifier, name) {
  return specifier === name || specifier.startsWith(`${name}/`);
}

function specifierKind(specifier) {
  if (specifier.startsWith("node:") || specifier === "electron") return "node-or-electron";
  if (specifier === "react" || specifier === "react-dom" || specifier.startsWith("react/"))
    return "react";
  if (specifier.startsWith("@suite/")) return "suite";
  return "other";
}

const projects = readProjects(ROOT);
const edges = inspectProjectEdges(projects, ARCHITECTURE_DEBT);
const violations = [...edges.violations];

const apps = projects.filter((project) => projectKind(project.dir) === "app");
const appNames = new Set(apps.map((project) => project.name));

for (const app of apps) {
  for (const file of sourceFiles(ROOT, `${app.dir}/src`)) {
    const source = readFileSync(join(ROOT, file), "utf8");
    for (const specifier of importSpecifiers(source)) {
      if (specifierKind(specifier) !== "suite") continue;
      const imported = [...appNames].find((name) => matchesPackage(specifier, name));
      if (imported !== undefined && imported !== app.name) {
        violations.push({
          rule: "app-imports-app",
          file,
          detail: `${app.name} imports ${imported}`,
        });
      }
    }
  }
}

// The contract packages are pure data: no Node, DOM, Electron or React.
for (const contract of projects.filter((project) => projectKind(project.dir) === "contract")) {
  for (const file of sourceFiles(ROOT, `${contract.dir}/src`)) {
    if (file.endsWith("/node.ts") || file.includes("/node/")) continue;
    const source = readFileSync(join(ROOT, file), "utf8");
    for (const specifier of importSpecifiers(source)) {
      if (specifierKind(specifier) === "node-or-electron" || specifierKind(specifier) === "react") {
        violations.push({
          rule: "contract-is-pure",
          file,
          detail: `${contract.name} imports ${specifier}`,
        });
      }
      if (specifierKind(specifier) === "suite") {
        violations.push({
          rule: "contract-is-pure",
          file,
          detail: `${contract.name} imports ${specifier}`,
        });
      }
    }
  }
}

// The miniapp runtime bridge and UI are browser code. The explicit `node.ts`
// entry is the main-process boundary, not part of that runtime.
for (const browserPackage of ["packages/miniapp-runtime", "packages/ui"]) {
  const name = projects.find((project) => project.dir === browserPackage)?.name ?? browserPackage;
  for (const file of sourceFiles(ROOT, `${browserPackage}/src`)) {
    if (file.includes("/node/") || file.endsWith("/node.ts")) continue;
    const source = readFileSync(join(ROOT, file), "utf8");
    for (const specifier of importSpecifiers(source)) {
      if (specifierKind(specifier) === "node-or-electron") {
        violations.push({
          rule: "browser-package-is-browser-safe",
          file,
          detail: `${name} imports ${specifier}`,
        });
      }
    }
  }
}

if (edges.used.length > 0) {
  process.stdout.write(
    `architecture debt in use: ${edges.used.map((entry) => `${entry.from} → ${entry.to}`).join(", ")}\n`,
  );
}

if (violations.length > 0) {
  process.stderr.write(`architecture check failed with ${violations.length} violation(s):\n`);
  for (const violation of violations) {
    process.stderr.write(
      `  ${violation.rule}: ${violation.file ?? `${violation.from} → ${violation.to}`} (${violation.detail})\n`,
    );
  }
  process.exit(1);
}

process.stdout.write(
  `architecture ok: ${projects.length} project(s), ${edges.used.length} recorded exception(s)\n`,
);
