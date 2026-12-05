# superapps/desk

The desktop superapp spike. Read the repository `AGENTS.md` first, then [`README.md`](README.md) and
[`docs/superapp/decisions.md`](../../docs/developer/explanation/superapp-decisions.md).

## Rules for this directory

- **Miniapps are renderer-only.** Do not add `nodeIntegration`, a miniapp-supplied Node entry, a raw
  filesystem API or a raw network API. A feature that needs those needs an OS-sandboxed service, not
  a wider bridge.
- **A miniapp never gets an absolute path.** Documents cross the bridge as an id plus bytes; miniapp files
  cross as a relative, slash-separated path plus bytes. Every id and path is resolved under the
  sender's own root; reject slashes (for a document), `..`, control characters and absolute paths.
  `documents` and `files` have separate roots and capabilities.
- **The sender decides the miniapp.** Never accept a miniapp id from the renderer. The main process maps
  `webContents.id` to a miniapp and scopes every call by that mapping.
- **The superapp owns the chrome.** The tab strip, launcher, capsules, dialogs and status are superapp
  surfaces. A miniapp draws only its content. Do not inject miniapp DOM into superapp chrome.
- **The space document is the superapp's document.** It may be parsed here. `.canvas`, `.planner`, `.budget`
  and a miniapp's own bytes may not.
- **One origin, one session, one miniapp.** Keep the custom-protocol superapp
  `suite-miniapp://<container>.<id>` and the `persist:<container>:<id>` partition together. A miniapp that
  loads from another origin is a bug.
- **The superapp owns updates.** A miniapp has no IPC to the updater or installer. Miniapp install is superapp-only,
  user-initiated and verified before extraction.
- **Unsigned directory miniapps need `SUITE_DESK_DEV_MINIAPPS=1` and an unpackaged build.** They are a
  development convenience, not a release path. The switch is ignored in a packaged app, and a plain
  `start` loads only installed miniapps. Do not widen that into a release path by deleting the
  distinction.
- **The superapp supervises the relay; no miniapp owns it.** The superapp spawns, watches and restarts the relay
  child and reads its status over IPC; the relay keeps its own process and starts without a documents
  grant. Do not put a document key or a miniapp's sync transport inside this app. The space-document key
  is the superapp's own and is not an app document key.

## Checks

```sh
mise exec -- pnpm --filter @suite/desk exec biome check .
mise exec -- pnpm --filter @suite/desk exec tsc --noEmit -p tsconfig.json
mise exec -- pnpm --filter @suite/desk test
mise exec -- pnpm --filter @suite/desk build
```

Do not launch the window, `pnpm dev` or Playwright in a headless session. The gate is
`node scripts/gate.mjs --only desk`.

## Docs

A shape change updates [`docs/superapp/decisions.md`](../../docs/developer/explanation/superapp-decisions.md) here, and the
cross-app rule in [`docs/developer/reference/decisions.md`](../../docs/developer/reference/decisions.md) when it changes
the superapp model. Keep this spike's README honest about what is not built.
