# Budget's miniapp source

Budget's renderer and document layer as one signed miniapp. The layout follows
[docs/spec/repo-structure.md](../../../docs/spec/repo-structure.md).

- `miniapp.json` is the source manifest the build signs. Its `version` tracks
  Budget's app version, and its `documents` entry declares the snapshot format at
  `SCHEMA_VERSION` from [`src/core/schema.ts`](src/core/schema.ts). `src/contract.ts`
  is the typed `defineMiniapp` declaration and `src/manifest.test.ts` keeps the
  two equal.
- `src/core/` is Budget's schema, document layer, import/export and reports. The
  document is Effect `Schema`; money is integer minor units and a currency is
  always explicit.
- `src/renderer/` is Budget's one renderer source: styles, tests and test setup.
  The Electron shell is retired; the miniapp is the app and its version lives in
  `miniapps/budget/package.json`.
- `src/` also holds the prelude and the runtime, with their tests. The runtime module is
  the adapter over `@suite/miniapp-runtime`'s shared save, boundary, picker and
  notice runtime: it keeps Budget's library entries, snapshot policy and file
  codec. `src/Render.test.tsx` mounts the renderer over the prelude and opens,
  edits, saves, exports and re-imports a budget; `src/runtime.test.ts` covers the
  same library directly.
- `vite.config.ts` builds into `miniapps/budget/.dev/pack`, outside this source
  tree.
- `pnpm --dir ../.. run budget:miniapp` builds and signs the archive.

Nothing generated belongs here: the gate's shape check fails if a `dist/` or
`node_modules/` appears under `pack/`.

## Suite Go

The installed miniapp opens on Go with the two capabilities it declares —
`documents` and `files` — and nothing else. It is the same signed archive Desk
installs. `src/GoSuperapp.test.tsx` mounts the miniapp over a Go-shaped `window.suite`
and opens a budget through the launcher. Budget asks for no relay, network,
notification or command service, so Go withholds nothing this miniapp uses.

## Chrome and the shared shells

The frame is `@suite/ui`'s, not Budget's:

| Region | Owner |
| --- | --- |
| Frame, desktop rail column, content region | `AppShell`. The rail is `--shell-nav-width` (236px), so the column's width is the shared shell's, not a local flex child. |
| Top bar | The shared `MenuBar`, passed as `AppShell`'s `header`. The command bar, undo/redo, import, add transaction, save status and view menu stay where they were. |
| Rail lists | `ListView` for the three everyday views, the on/off-budget accounts, the closed-account disclosure and the tools. One listbox pattern for views, account selection and tools. |
| Phone bar and Tools sheet | Still Budget's own `MobileNav`: four primary tabs and one sheet for schedules, payees, rules, import and export. |

Below `md` the shell is asked for **no** navigation: `useViewport()` from
`@suite/ui` is the one width decision, so a phone omits the rail and the bottom bar
carries the phone's destinations. At tablet the shell asks for the navigation and
draws it as its focus-trapped drawer, with the same views, accounts and tools;
choosing one closes it. The rail's budget name, account balances, `Export` menu and
`PrivacyLine`, the closed-account disclosure, `ViewMenu`, `MobileNav`, and every
view remain app-specific. `DetailView` is not used: the selected account's header
owns a responsive action row that the shared pane would put in its title bar, so
that pane stays Budget's own shape rather than bending the shared one.
