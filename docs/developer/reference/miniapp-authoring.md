---
audience: developer
---

# Miniapp authoring

How to lay out a miniapp source directory and prove it. The rule is
[repo-structure.md R2.2](../../spec/repo-structure.md#2-miniapps); this page is the working reference the
miniapp READMEs link, not a second copy of the clause. The manifest itself is
[S3.5–S3.7](../../spec/superapp.md#3-miniapp-format-canonical-bytes-and-manifest) and
[manifest.schema.json](../../spec/manifest.schema.json).

A miniapp is its own workspace package at `miniapps/<app>` (`@suite/<app>`); its `package.json`
declares `"suite": { "miniapp": true }` and its source lives in `miniapp/`. The package owns the build toolchain, so nothing is installed or built inside `miniapp/`; the
build writes to a generated directory outside it.

## What the directory holds

| Path | What it is |
| --- | --- |
| `miniapp.json` | The source manifest. `version` equals the app's `package.json` version. The build adds `format`, `publisher`, `files` and `signature`. |
| `src/` | The miniapp entry and its prelude. Renderer-only: no Electron, no Node. |
| `vite.config.ts` | The one build config, named the same in every app. |
| `*.test.*` | At least one test, run by the miniapp package's `test` script. |
| `README.md` | Points at this page and names the app's build command. |

Anything else is allowed. `dist/`, `node_modules/` and other generated directories are not: the
before-commit tree is the miniapp's source, and a generated directory there means the build or the
install wrote into it.

## Declare the miniapp

The app's `package.json` carries the declaration, which is how the checker knows the app is a miniapp
and not an app that still ships its old artifact:

```json
"suite": { "miniapp": true }
```

The convention lands before the other apps convert, so an undeclared `miniapp/` is reported as skipped
rather than failed. Declaring it is the step that opts into the rule.

## Manifest rules

- The source manifest names only fields the superapp implements. An unknown field or capability fails
  the checker instead of failing at install (S3.7); the checker reads
  [manifest.schema.json](../../spec/manifest.schema.json), so a new schema field needs no checker edit.
- Do not hand-write `files`, `publisher` or `signature`. The miniapp build generates them from the
  output directory (R2.3).
- The source manifest may omit the generated fields. Required fields are the built manifest's
  business, not the source's.

## Build and test

Each miniapp is its own workspace package and owns the commands; there is no shared miniapp build entry
point. Budget, Planner, Canvas and Help are the worked examples:

```sh
mise exec -- pnpm --filter @suite/budget run test
mise exec -- pnpm --filter @suite/budget run typecheck
mise exec -- pnpm budget:miniapp

mise exec -- pnpm --filter @suite/planner run test
mise exec -- pnpm --filter @suite/planner run typecheck
mise exec -- pnpm planner:miniapp

mise exec -- pnpm --filter @suite/canvas run test
mise exec -- pnpm --filter @suite/canvas run typecheck
mise exec -- pnpm canvas:miniapp

mise exec -- pnpm --filter @suite/help run test
mise exec -- pnpm --filter @suite/help run typecheck
mise exec -- pnpm help:miniapp
```

All four build to `miniapps/<app>/.dev/pack` and sign the archive from there. The output path is the
app's, under a generated directory the root `.gitignore` already covers; never point it back into
`miniapp/`. A build also writes `<id>-<version>.card.json` beside `<id>-<version>.suiteminiapp` for the
catalogue's shadow tiles; [Channels](./channels.md#miniapps-and-cards) states that
sidecar's name, format and URL.

Canvas is the largest conversion and the first with a document format that already had an export
envelope of its own: the miniapp payload is that `.canvas` envelope, so the superapp carries the snapshot,
manifest and embedded images unchanged and a re-import returns the same content.

Help also carries generated content, so its build has a second proof:

```sh
mise exec -- pnpm help:miniapp --check-repro
```

It builds twice into generated directories and compares every payload path and SHA-256, with no
signing key. A miniapp whose bytes come from generated content must not change hash without a source
change; a mismatch fails the command and names the paths.

The miniapp package's `test` script runs the miniapp tests with the miniapp's config and an explicit `root`.
That is what keeps `node_modules` out of `miniapp/`; the package itself owns Vite, Vitest and jsdom.

## Check it

```sh
mise exec -- node scripts/miniapp-shape.mjs
```

It runs in the gate's `scripts` row. It fails a declared miniapp that is missing a required file, has
no test, carries a generated directory, whose manifest version differs from the app version, or
whose manifest names a field or capability the schema does not define. When the convention changes,
the required minimum changes in `scripts/miniapp-shape.mjs` and R2.2 explains it; no app is exempt
because it is older.

`node scripts/miniapp-readiness.mjs` is the on-demand proof that every miniapp builds, verifies, installs
and does its primary job. It is not a gate row because it builds all four miniapps; [Miniapp
readiness](../how-to/miniapp-readiness.md) records what it proves and what a person still has to do.
