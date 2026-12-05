# Planner's pack source

Planner's renderer built as a signed desktop pack. The Electron shell is retired, so the pack is the
app and `miniapps/planner/package.json` owns the shipped version. The layout is the convention in
[docs/spec/repo-structure.md R2.2](../../../docs/spec/repo-structure.md#2-packs), and the authoring
steps live in [the pack authoring reference](../../../docs/developer/reference/miniapp-authoring.md).

- `miniapp.json` is the source manifest; its version tracks the app's `package.json`, and its
  `documents` entry declares the workspace at `SCHEMA_VERSION` from `miniapps/planner/pack/src/core` with the
  `reminders` projection. `sync.documents` names that same workspace as the one document sync covers.
  The document layer lives in `miniapps/planner/pack/src/core`.
- `capabilities` declares `documents`, `files`, `notifications` and `recents`. `recents` lets the
  launcher list the host's rows for this pack. `optionalCapabilities` declares `relay`: Desk serves
  the opaque frame transport, and a host without it runs the same pack as a local-only planner
  (S7.1). A host that refuses either leaves the surface absent or refused without a crash.
- `src/renderer/` is the renderer tree the pack builds. Its page is the `index.html` beside
  `manifest.json`; the retired Electron shell kept no second copy.
- `src/prelude.ts` installs `window.suitePlanner` over the host's `window.suite`; `src/main.ts`
  imports it before the renderer.
- `src/bridge.ts` is the adapter: the host document envelope carries a Loro snapshot unchanged, and
  the pack owns the schema, the snapshot export/import codec and the reminder projection. The
  debounce, boundary flush, picker handle lifecycle, notices and disposal come from
  `@suite/miniapp-runtime`'s shared bridge; this file keeps Planner's `WorkspaceDocument`.
- `src/sync/` is Planner's sync, run inside the pack. It is the shared
  `@suite/miniapp-runtime/relay` lifecycle — group, sealed frames, ordered apply, durable cursor,
  reconnect and pending join — over the superapp's opaque-frame relay service, the same seam Chat
  and Canvas use. `service.ts` adds only Planner's opaque workspace id, its identity and its
  people-facing sentences. `identity.ts` keeps the Ed25519 installation key in
  `sync/identity.json`; the shared stores keep the group, relay pin, cursor, pending join and
  contacts under the pack's `files` root. `gap.ts` reads the relay's `joined` greeting and refuses
  to pretend when retention dropped frames this device missed. The relay sees sealed frames only:
  the host never receives a document, a key or a path.
- `src/projection.ts` is the declared reminder projection: it returns display rows from one
  snapshot and never schedules, polls or shows a notification. The host calls it on save and on
  open, then owns the queue and delivery.
- `src/PackRender.test.tsx` mounts Planner's own renderer over the same services the shell's preload
  exposes and exercises a task, a day page, and an export/import pair.
- `vite.config.ts` builds into `miniapps/planner/.dev/pack`, outside this source tree.
- `pnpm planner:miniapp` builds and signs the archive.

Mobile follows the pack's Tailwind conventions: views trim their gutter below `sm`, and the
`.touch` utility in `theme/styles.css` gives the pack's own small controls the 44px floor on a
coarse pointer or a phone-width viewport. No action is hover-only; the row overflow menus and inbox
buttons are always present.

## Chrome and the shared shells

The frame is `@suite/ui`'s, not Planner's:

| Region | Owner |
| --- | --- |
| Frame, desktop rail column, content region | `AppShell`. The rail is `--shell-nav-width` (228px), so its width is the shared column's, not a second flex child. |
| Top bar | The shared `MenuBar`, passed as `AppShell`'s `header`. It keeps the mark/home, workspace name, view menu, export/import and sync controls. |
| View list (rail and drawer) | `ListView`, labelled "Views". Arrows, Home/End and Enter are the shared listbox pattern; selecting a view updates the store. |
| Calendar side panel | `DetailView` with a title, the selected day as its subtitle, and the scrolling timeline as its body. |

Below `md` the shell is asked for **no** navigation: `useViewport()` from `@suite/ui` is the one
width decision, so a phone omits the column and the drawer in `Sidebar.tsx` carries the same
`ListView`. From tablet up Planner hands the shell its navigation, and the shell's `auto` contract
draws it as the focus-trapped drawer at 768–1199 and as the permanent rail at 1200+. The drawer is
controlled by `Shell.tsx`, so choosing a view closes it and the day plan is not left underneath it.
The rail's brand, `WorkspaceActions` and `PrivacyLine`, the drawer itself, `ViewMenu` (a Radix menu
over Planner's own view registry, not a listbox), the `DayCalendar` timeline, and every view stay
app-specific. They compose the shared shell rather than redrawing it.


## Tablet width (768–1199px)

The rail is the shell's drawer, so the day view, the week view and the inbox use the whole window
instead of the space left beside a column. The task detail is a dialog over that view rather than a
second list-detail implementation: the same `TaskDetail` body is used at every width, and at tablet
it opens at the shared `xl` panel size (896px) instead of the `lg` shape Desk uses. The calendar
timeline stays a desktop column, exactly as it is today.

## Suite Go

The installed pack opens on Go with the capabilities it requires — `documents`, `files`,
`notifications` and `recents` — and the optional `relay` and `commands` it does not require. Go
serves the four required ones and withholds the two optional ones, so the pack runs as a local-only
planner: the sync pill reads **Local only**, `syncEnable` refuses with the sentence that this host
does not offer the relay capability, and no command provider is bound. `src/GoHost.test.tsx` mounts
the pack over exactly that host shape and proves both halves.


Nothing generated belongs here: `node scripts/pack-shape.mjs` fails the gate if a `dist/` or
`node_modules/` appears under `pack/`.
