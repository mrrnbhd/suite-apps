---
audience: developer
---

# Decisions

These are the rules that shape Suite Desk: what the superapp owns, what a miniapp may do, how
documents, files, identity, consent, screens and updates behave, and where a miniapp boundary
sits.

## The superapp, not a monolith

- One installed Electron app. Apps are miniapps, not separate runtimes. The superapp owns the window, the
  tab strip, the spaces, installation and updates.
- A miniapp is a signed bundle with a manifest, an entry and declared capabilities. The superapp does not
  import a miniapp, run its main code, or learn its domain.
- The superapp is not the same-process container the architecture page rejects. Every miniapp gets its own
  `WebContentsView`, its own custom-protocol origin and its own session partition.
- Suite Desk is the desktop superapp. Its catalogue, Home, Screens manager, store and update surface are
  the one desktop install path; Start was removed (#314).

## Miniapps are renderer-only

- No miniapp-supplied Node, no raw `fs`, no raw network. A miniapp runs in a sandboxed renderer with
  context isolation and no Node integration.
- The superapp exposes a narrow capability API. The spike implements `documents`, `files`,
  `identity.miniapp`, the `network` policy, `relay`, `recents` and `notifications`; `storage` and
  `commands` are in the shared vocabulary but are refused at discovery until their service exists.
  A manifest never widens the bridge by asking. `relay` is not a general socket: the superapp supervises
  the relay worker and gives a miniapp one pinned connection to it, and only while that relay is ready.
- `capabilities` is the required list and `optionalCapabilities` is what a miniapp may use when the
  superapp serves it. A missing required capability refuses the miniapp; a missing optional one degrades.
  The loaded summary carries both lists, so `miniappAllows` grants a served optional service while the
  miniapp still loads where that service is absent. Planner's `relay` is the first use: Desk syncs,
  and a superapp without the transport runs the same miniapp as a local-only planner (S4.1, S7.1).
- Browser storage is not the `storage` capability. Every miniapp has its own persistent session
  partition, so `localStorage` and IndexedDB are miniapp-local; `storage` names a superapp key-value service
  that this spike does not implement.
- A miniapp that needs background work or heavy native work waits for an OS-sandboxed service. A
  `utilityProcess` is not a sandbox; it can read anything the superapp can, so it is not a miniapp boundary.
- Trusted superapp services may use `utilityProcess`. The space-document replica, file I/O and future
  sync client are superapp code, not miniapp code.

## Identity, origin and session

- A miniapp's origin is `suite-miniapp://<container-id>.<miniapp-id>/`; its session is
  `persist:<container-id>:<miniapp-id>`. The two travel together. A miniapp that loads from another origin
  is a bug. V1 uses the `default` container; its id is in the path, origin and partition from day
  one so adding containers is a UI change, not a storage migration.
- The custom protocol is registered on the miniapp's own session. Registering it only on the default
  session leaves a partitioned miniapp with no handler.
- The superapp derives the miniapp id from the sender's `webContents`, never from a request field. A
  renderer with no mapping gets nothing.
- Navigation is limited to the miniapp's own origin. Window opens are denied; an http(s) link goes to
  the OS browser.
- Permissions are denied wholesale. Network is denied unless the manifest declares it; a
  network-capable miniapp may reach HTTPS and WSS only. Downloads are denied; a miniapp that needs to
  export a file waits for the superapp's file service.

## Miniapp identity and keys

- The device key is the superapp's, stored at `<dataRoot>/identity/device.json` with mode 0600. A
  missing file is a first run and gets a fresh Ed25519 seed. A malformed file is refused rather
  than replaced, because minting a new device key would silently change every miniapp's identity.
  The device key never crosses the miniapp bridge and is not a miniapp capability.
- `identity.miniapp` is derived per miniapp with HKDF-SHA256 from the device seed. The input keying
  material is the 32-byte seed; the salt is `suite/miniapp-identity/v1`; the info is
  `suite/miniapp-identity/v1`, a NUL, the publisher id, a NUL, the miniapp id; the output is 32 bytes,
  used as an Ed25519 seed. Both ids are lower-case kebab-case, so the NUL separator cannot be
  forged. The version label is part of the tuple, so a later derivation can be introduced without
  reusing today's keys.
- The tuple is **`(publisher id, miniapp id)`**, not the miniapp id alone. A container can hold the same
  public miniapp id under two publishers (S2.2), and those are two install identities that must not
  share a key. A publisher _key_ rotation keeps the publisher id (S2.3), so the miniapp key survives
  it; a migration to another publisher changes the tuple and therefore the key, which is the
  identity half of "inherits nothing".
- The miniapp receives the derived **public** key, its fingerprint and a superapp-mediated `sign` call for
  the miniapp's own data. The derived secret and the device key stay in the main process. That is why
  the forbidden-signature rule can be enforced rather than advised: a miniapp has no secret to sign
  with, and the one signing call refuses `relay-frame`, `role-record` and `membership-change`
  before it calls Ed25519. A miniapp key is scoped to the miniapp's own data (S4.7).
- The derivation is superapp-local. Both superapps derive the key by the same rule over `(publisher id, miniapp
  id)` and `suite/miniapp-identity/v1`, but each keeps its own device key and there is no portable or
  recoverable identity yet (S2.8), so a miniapp sees a different public key per device. That portability
  is the remaining gap; the derivation itself is no longer superapp-specific.

## Documents and files

- The superapp carries bytes plus a document name or a relative file path. It never parses a `.canvas`,
  `.planner`, `.budget` or miniapp document.
- The `files` capability is a scoped filesystem: relative paths inside the miniapp's root, superapp-owned
  atomic writes, backups and locks; absolute paths, `..`, symlinks and non-regular files refused.
  Each `(container, miniapp)` gets one `MiniappFileStore`, opened lazily under
  `files/<container>/<miniapp>` in the superapp data root and never inside the miniapp's code directory.
  The lock owner is the tab id, so destroying a view releases the locks it held.
- External files are a user-consented superapp handle. The person picks in a superapp-owned platform dialog;
  the main process keeps the absolute path and the miniapp gets an opaque token plus
  `{ name, size, mtimeMs }`. Filters are data (a display name and bare lower-case extensions), never
  a path or a glob. A token is scoped to the sender's `(container, miniapp, tab)` and is released when
  the view is destroyed, crashes or is replaced. `pickOpen`/`pickSave` return `null` on cancellation.
  `pickSave` does not truncate until the miniapp writes; a write is a temporary sibling renamed over the
  destination, so a failure leaves the previous file in place. `importFile` copies into the miniapp's
  own `files` root and returns a relative `FileEntry`, never an external path.
- A document id is a file name inside the sender's miniapp root, never a path. Slashes, `..`, absolute
  paths and control characters are refused before the filesystem is reached. A files path is
  relative and slash-separated; the same refusals apply before `realpath` and `lstat`.
- The superapp document service writes an envelope: magic and envelope version, then a JSON
  header (publisher, miniapp, document, schema, payload length, payload checksum), then the miniapp's
  payload bytes. The superapp reads the header and checks the payload hash; it never interprets the
  payload. A rewrite copies the payload byte for byte, so a field the miniapp added survives.
- The superapp owns durability for documents as it does for files: one write at a time per document, a
  flushed temporary file renamed into place, the previous copy as `<name>.bak`, crash recovery from
  that copy, and a `.corrupt-<timestamp>` quarantine for a file that does not verify. A newer
  envelope or schema is refused with a sentence and the file's path in the data root, never replaced
  by a fresh document and never rewritten by an older build.
- A miniapp declares its documents, migration chain and projection in the manifest. The superapp finds the
  declaration by id, proves one chain to the declared version before it writes, takes one `.bak` of
  the whole document, and invokes each declared entry with a handle scoped to that document. The
  declared `version` is the envelope's schema version and the newest the superapp will open; a miniapp that
  writes one format under many names declares it once with `mode: "multi"` and the declaration
  applies to every name. The entry is miniapp code and runs in the miniapp's renderer; the main process
  never imports miniapp code and never parses the payload. The envelope's schema version records a
  completed step, so a second run writes nothing; a failed entry restores the one backup, so the old
  document stays readable. A declared projection is bound to the miniapp's own renderer
  (`reminderProjections.ts`); a migration entry still waits for its own write handle.
- A miniapp's blobs are three content-addressed class stores under
  `blobs/<container>/<miniapp>/<class>/<sha256>`; see
  [Blobs and export](../reference/decisions.md#blobs-and-export). `blobs.ts` re-hashes a
  blob on read, refuses a mismatch and clears only `cache`. `exportBundle.ts` runs the declared
  `export` entry with a save handle that cannot leave the bundle or write the superapp's `manifest.json`
  or `assets/`, then writes every asset as original bytes with a verified manifest entry.
- Writes are atomic: a temporary file in the same root, then a rename. Backups and temp files live
  under the same miniapp root.
- `documents` and `files` are separate services with separate roots and capabilities. A miniapp cannot
  list, open, save, read or remove another miniapp's documents or files, even if it knows the name.

## The person's files and library

- The superapp owns where a document lives, so "show me my file" is a superapp action. A miniapp names a
  document it already owns; `documents.reveal` resolves it with `DocumentStore.locate`, and the main
  process opens the platform file manager at that absolute path. The miniapp receives the summary and
  never the path. A missing document returns `null` and opens nothing.
- The superapp records every open in a recent list at `<dataRoot>/recents.json`: one record across
  miniapps, keyed by `(container, publisher, miniapp, document)`. The superapp never reads the document, so a
  row is metadata: miniapp id, document name (the id) and the open time. A miniapp sees its own rows with a
  document id, and another miniapp's row as miniapp id and time only — no document id and no name — because
  S11.1 forbids one miniapp enumerating another's documents. The superapp's own launcher may still read the
  whole record. `forget` deletes the row and leaves the document.
- The recent record **survives a miniapp removal**. It is the person's history rather than the miniapp's
  data, and the publisher id is part of the key, so a later install by another publisher under the
  same miniapp id is a different app. Uninstalling does not silently erase where the person has been;
  they remove a row with forget, or the app records a fresh open.
- `recents` is a First use capability. The superapp asks once per miniapp version through the one consent
  surface and stores the answer in `consent.json`, not with the rows. A denial is a sentence, not an
  empty list, and it is shown on the miniapp's card until the person asks again there.
- The version-1 `recents.json` carried its own permission map. It is read once at startup and each
  answer is attached to the version installed today, marked `recents-v1`; a miniapp with no installed
  version is re-asked rather than guessed. The file is then rewritten as rows only.
- The superapp watches a miniapp's own document directory only while one of its tabs is open. It keeps a
  fingerprint per document at `<dataRoot>/library.json`, so `documents.pendingChanges` compares the
  files with what the miniapp last saw and reports ids, including a change made while the miniapp was
  closed or the superapp was off. The first look at a miniapp is a baseline, never a flood of "changed"
  rows. While a tab is open the superapp pushes ids on the `suite:documents:changed` event; nothing is
  delivered to a closed miniapp, and a miniapp never polls. The miniapp's own save is marked seen, so it is
  not reported back to the miniapp as an external change.
- Folder import is a superapp copy, not a miniapp read. `files.importFolder` opens a superapp directory picker,
  walks the choice with the archive reader's discipline (safe relative names, regular files only, no
  symlinks, bounded entry count, per-file size and total size), and only then writes into the miniapp's
  own `files` root under `imports/<name>`. A refused import writes nothing and removes its partial
  directory. The miniapp receives a relative destination and the `FileEntry` list; the source path is
  spent in the main process. A second import gets a free name, and an explicit destination that
  already exists is refused rather than merged.

## Reminders

- A reminder is superapp mechanism with miniapp meaning. The miniapp declares a projection in its manifest
  (`documents[].projection`) and binds that entry in its prelude; the superapp calls it on save and on
  open with a read-only handle, and receives display rows: id, title, body, instant and deep link.
  The miniapp never schedules, polls or formats a notification.
- The superapp owns the queue at `<dataRoot>/reminders.json` (rows only). A row carries the miniapp id and a
  captured-at time. The queue survives the miniapp closing and a superapp restart, and the scheduler reads
  only the rows, so nothing runs when the miniapp is closed.
- `notifications` is a Token capability: the scheduler asks the miniapp that owns the earliest row
  through the consent surface, and the grant expires after thirty days. A denial or an unsupported
  system is a sentence on Home and a refusal on the miniapp's card, not a silent drop; the rows stay
  queued for the person's deliberate re-ask.
- The version-1 queue carried one superapp-wide permission and no miniapp id. That answer cannot become a
  per-miniapp grant without re-granting to miniapps the person never saw, so it is not copied: each miniapp
  is asked at its next reminder and the consent record marks the migration unmappable.
- Rows are refreshed only on save and on open. A projection that returns invalid rows removes the
  miniapp's rows; a transport failure keeps the last good rows. A click focuses the superapp and routes the
  deep link, and the miniapp resolves it once it is running.
- Removing a miniapp's last version prunes its rows; a miniapp that drops `notifications` loses them too.
  Nothing outlives its miniapp.

## Consent

- There is one consent record, at `<dataRoot>/trust/consent.json` beside the publisher trust store,
  keyed by `(publisher, miniapp, version, capability)` (S4.2, S4.3). It records the tier, the reason the
  person saw, the answer and when; a denial is an entry, not an absent row. The file is the superapp's
  and the person's, not a miniapp proxy: `ConsentRecord.answersFor` returns only one publisher and
  miniapp, and there is no superapp method that hands a miniapp another miniapp's answers. The rules are in
  `@suite/superapp-policy`, which Suite Go runs too; this superapp keeps the file, the warning prefix, the
  dialog and the copy.
- Every capability asks through the same `askConsent` surface in the main process. The dialog names
  the miniapp, the capability, the tier and the reason; the record decides whether a person is asked
  at all. A remembered denial never opens the dialog again, which is what makes a miniapp unable to
  nag; the miniapp's card is the only deliberate re-ask.
- Tiers are a property of the capability, not a caller's choice. `documents`, `files`, `network` and
  `identity.miniapp` are install-tier: the install confirmation or the first-run review showed them, so
  they are recorded then and never asked per use. The install record covers the manifest's **required**
  list; an optional `relay` or `commands` is not granted merely by installing, and an install-tier
  capability with no recorded entry is asked the first time it is used. A denial is remembered and
  blocks every later use. `recents` is first-use. `notifications` is a token, re-asked when thirty
  days pass. Every-use is implemented for the media capabilities the spec names, which this superapp does
  not serve yet.
- Keying by version is deliberate: an update that adds a capability has no answer for the new
  version and pauses on a fresh consent, while a removed capability is no longer read because the
  miniapp no longer declares it. Removing a miniapp's last version clears its rows.
- The two ad-hoc answers are migrated once, in `migrateLegacyConsentRecords`. Recents keeps a grant
  or refusal because its old key named the publisher and miniapp; notifications does not, because its
  old answer named no miniapp. Re-asking is visible, and silently copying a superapp-wide grant would not
  be.

## UI ownership

- The superapp owns the chrome: tab strip, capsule, launcher, command palette, menus, dialogs, toasts,
  notifications, status and update/permission surfaces.
- The superapp renders miniapp-declared contributions: commands, menus, toolbar items, status items,
  keybindings and widgets. Contributions are data, not DOM. The superapp validates and renders them.
- A miniapp owns only its content. It never renders into superapp chrome, and the superapp never imports miniapp UI.
- **One menu bar, and the superapp draws it.** The active miniapp draws no bar of its own; it publishes a
  `MenuSlots` value to `window.suite.menuBar`, and the superapp renders it in the tab strip's one
  physical bar. The miniapp keeps its own `MenuBar` only when it runs standalone. The superapp treats a
  slot's `id` as opaque: it draws the descriptor and echoes the id back, so it never learns what
  "explain mode" or "view" means. That is deliberate — one explain/tutorial layer that works in
  every app cannot rely on the superapp understanding each app's vocabulary, which is why every control
  may carry a `help` sentence in the contract.
- A `tabs` slot carries its own accessible `label` ("Open boards"), because the superapp cannot name a
  miniapp's surfaces. A row with `checked` is a `menuitemradio`, not a plain item, so the current choice
  is announced; a disabled row may carry `disabledReason` and the superapp shows that sentence rather
  than a silent grey control. The superapp still learns no vocabulary from either.
- A dropdown opens in a portal positioned from its trigger's box. The bar scrolls horizontally, so a
  menu drawn inside it would be clipped to the bar's height. Arrow keys belong to the composite that
  has focus — the tab strip, a miniapp's tablist, an open menu — and a plain header does not claim them;
  only a `role="menubar"` gets horizontal traversal from the bar.
- **The superapp bar is two thin rows.** The first is the superapp's: mark, open tabs, search, sync and the
  window controls. The second is the active miniapp's: the document's name, its takeover and its
  actions. The miniapp row is absent when the active surface published nothing, so Home costs one row
  and a document costs two. Both rows follow the density scale (`--control-height`) instead of a
  fixed 44px, and the renderer reports the measured total to the main process so miniapp views sit
  below the real bar rather than a guessed constant.
- Desk hides the native menu bar (`autoHideMenuBar`), as Planner and Budget already do. The template
  stays installed, so its accelerators (⌘W, ⌘K, ⌘S) keep working; it is no longer a third permanent
  band above the two superapp rows.
- A miniapp control may report **state as well as commands**: a toggle carries an optional `value` and
  `tone`, a row carries an optional `description`, and a `segmented` kind draws a closed set as a
  radiogroup. The superapp still receives values and ids only, never a miniapp's meaning. When the miniapp row
  does not fit, the superapp folds the controls after the first into its own `…` menu built from the same
  descriptors; the nodes stay mounted so no control is lost, and nothing is injected into superapp chrome.
- Help is the fourth miniapp on the same rule. Both its reader and its explorer detect the bridge and
  draw no header when hosted, publishing the page name, a **Help sections** menu and, below `md`, a
  **Contents** toggle. Standalone, no bridge means the miniapp keeps its own header unchanged.
- Theme is superapp state, not miniapp state. Suite Desk owns the preset, brightness and density on desktop
  (Suite Go owns them on mobile), stores the choice at `<dataRoot>/theme.json`, and paints every miniapp
  view with the resolved CSS variables plus `data-theme`, `data-theme-mode` and the `dark` class. A
  miniapp has no picker and no stored choice; a change repaints open views through
  `ShellWindow.setTheme` and a miniapp installed later starts in the same theme. The controls are in the
  **View** menu — light, dark or follow-the-system, Suite, Warm, Solarized or Catppuccin, and compact,
  cozy or comfortable — in the first-run wizard's appearance step, and in **Settings → Appearance**.
  `logseq` is kept as a stored-id alias for `warm`, so an old selection resolves to the warm palette
  rather than to a missing theme. Per-miniapp palettes and user-authored themes remain out of scope.
- A shared component kit is optional, not a requirement; Canvas must be able to be a canvas.
- Documents are first-class in the launcher and recents, but tabs are app sessions. The superapp indexes
  metadata and opens the owning miniapp through a deep link. Recents are local; space entries are
  shareable later.

## Spaces

- A **Space** is the user-facing grouping; it is not necessarily work. A **Container** is the local data identity; a **Session** is the local set of open windows and tabs. A domain app may still call its own document a “workspace”; the superapp does not.
- The space document is a Loro document owned by the superapp. It is the one document the superapp may parse.
- Its shape is container-ready: a tab carries a `spaceId`, and the document carries a default space.
  V1 exposes one default container and flat tabs; adding containers and saved spaces is a UI change,
  not a data migration.
- A stored tab is a discriminated union of a **miniapp** tab and a **screen** tab. The document is at
  `shell.version = 2`; a version-1 tab has no `kind` and reads as a miniapp tab. Old tabs are not dropped
  or rewritten on read. A screen tab is superapp chrome and renders a Screen; it creates no miniapp view.
- The space document stores structure, not document content: containers, spaces, groups, entries, pins,
  labels and ordering. No paths, commands, URLs to open, or executable actions.
- Open tabs, window bounds and focus are local session state. They must not sync to another device.
- The launcher's recents are local. A shared space later carries entries, not what you viewed.

## Home and Screens

- Home is a Screen named Home (`desk-home`), the superapp's own Loro document at
  `<dataRoot>/screens/desk-home.loro`. It is a role, not a permanent tab: launch restores the saved
  session, and the brand and `+` open it again, so closing its tab is safe. A fresh data root shows
  the first-run wizard; its last step opens Home. A new Home holds the superapp launcher (`desk.apps` on
  Desk, `go.apps` on Go) as its only widget: the installed apps as marks, **Add apps**, and a path to
  the catalogue. Removing the launcher leaves an empty Home that says **There is room here** and
  offers **Add a widget** and **Browse apps**; with no apps installed, the launcher and the panel both
  offer **Add apps** and **Install from a file…**. A one-time migration (`home-launcher-added` in
  `<dataRoot>/migrations.json`) adds the launcher to an existing Home that has no widgets; a Home with
  other widgets and no launcher is left alone, so removing it remains the person's choice.
- A composite row is one placement and one edit target. It moves, resizes and removes as a whole;
  its children keep their order and weight, and are not separately placed, dragged or removed. A
  committed move or resize stays undoable for six seconds, by Ctrl/Cmd+Z or the bar's **Undo**.
- A Screen tab's context menu, also reachable with `Shift+F10`, offers **Set as Home**; the same
  action is in **Settings → Home**. Settings is superapp chrome, not a miniapp and not a Screen: it draws
  appearance, the Home choice and the catalogue, and it opens from the new-tab picker, the View
  menu's **Settings…** item, or a tab's menu. Miniapps is a list and the selected app's record, using
  the same card Home draws; a visible **Details** link is the route to the record, and **Update** is
  never hidden behind a menu. It keeps no state on the page; every control calls a superapp action and
  repaints from the next snapshot.
- The first-run wizard is superapp chrome, not a miniapp and not a Screen. It lists the trusted catalogue,
  selects every app by default, chooses palette, brightness and density, and installs the selected
  apps concurrently. The appearance step names each chosen app's publisher id, key fingerprint, miniapp
  id, version and required capability list before **Install**; optional services are not part of the
  install consent and are asked on first use. That review is the install consent, so the superapp calls
  the same verified installer without a second per-app dialog. Completion is recorded per data
  root at `<dataRoot>/onboarding.json`; a missing, unreadable or older record repeats the wizard, and
  only a completed record reveals the chrome. A root that already has a space document or a Screen is
  an upgrade, not a first run. While the wizard is showing, no miniapp view is painted, even for a
  restored or deep-linked tab.
- A screen tab is superapp chrome. It creates no `WebContentsView`; activating one hides every miniapp view,
  which exposes the chrome's composition in the same content area. A miniapp tab hides the composition
  and shows that miniapp's view. Closing the last tab shows an empty state, not a second copy of the
  miniapp grid.
- The superapp widget table belongs to the superapp and is keyed by registry id. `desk.apps` is the launcher:
  it has no capture action and no app behind it, and it draws the installed apps as marks, **Add
  apps**, and the path into the local catalogue. It is in a new Home by default; removing it leaves
  the empty Home described above. An existing empty Home gains it once through the recorded
  migration, while a Home with other widgets and no launcher keeps the person's composition. Superapp
  widgets resolve before the miniapp registry, so an installed miniapp cannot shadow `desk.apps`.
- App widgets are declared by installed miniapp manifests (`widgets`) and resolved through
  `@suite/screens` as `<miniapp id>.<widget id>`. The superapp draws the declared title, fields and resolved
  settings with its own components; the miniapp supplies data, never DOM. An unknown registry id is a
  named placeholder with a sentence, and the placement and its saved settings stay in the document.
- A row is composition, not a page builder. A `kind: "row"` entry groups 2–8 widgets one level deep;
  each child declares a `weight` and the row has its own size class and `row` or `carousel` layout.
  The shared `screenLayout` turns the weights into shared widths on a wide window; at phone width the
  row becomes one horizontal, snapping line instead of squeezing its children. Children keep document
  order for keyboard and screen-reader users, and a superapp that cannot draw the row flattens it to a
  stacked list rather than dropping placements.
- Edit mode is superapp chrome: named buttons and named keys add, remove, move earlier/later and change
  the size, which is one of `1x1`, `1x2`, `2x1`, `2x2` or `full`. A placement carries `x` and `y` on
  a four-cell grid, and `size` is the single source of its width and height; `full` is four cells.
  A tile is dragged by its handle and resized by its bottom-right grip or the size picker; removing
  asks once. Focus survives the rebuild, and a row child is focusable and removable while the row
  keeps at least two items. The renderer holds no document state; an action names a registry id and
  the main process answers with the new state.
- The screen store writes a snapshot through a temporary file and rename, keeps the previous good
  snapshot as `<id>.loro.bak`, and quarantines an unreadable, oversized or newer file as
  `<id>.loro.corrupt-<time>` before starting a fresh Home. It never deletes the only copy and never
  guesses at a newer shape.
- Capture delivery is not in this slice. An app widget says a capture is not available yet rather
  than offering a button that cannot work. The registry's capture build stays unused until the
  delivery path exists.
- A Screen is portable as a `.screen` file the person owns: a Loro snapshot in a small envelope with
  the magic `SUITE-SCREEN`, a separate envelope version, and a canonical JSON header that names the
  Screen `version`, `id`, `name`, whether it was Home, and the payload length. The extension is
  `.screen` and the media type is `application/vnd.suite.screen`. Export from the Screens manager
  writes a temporary sibling and renames it into the path the person chose.
- Import reads and validates before it writes. It refuses a file that is not a Suite screen, an
  envelope or Screen version newer than this build, a header that does not match its bytes, a shape
  with an unknown size, a bad widget id, a duplicate placement or more than 64 placements. The
  refusal is a sentence that names the next action, and the existing Screens and Home choice are
  untouched. A valid import always creates a new Screen; a colliding id gets a new one rather than
  replacing it, and a file that was Home on the writer's device becomes Home here. Unknown widget ids
  and settings remain as named placeholders, so a round trip restores order, size, settings and Home.
- Sync is still later (#199). A `.screen` file is a manual copy; the superapp has no Screen sync
  transport, and a miniapp never reads or writes a Screen document.

## The chrome is one React renderer

- The page is one React tree: `src/renderer/react/chrome.tsx` mounts `ChromeApp`, which draws the
  superapp bar and picker, the first-run wizard, the sync panel, the Command Surface, Settings, the
  Screen composition and the launcher empty state. The vanilla `shell.js` was ported surface by
  surface (#522) and is deleted; there is no second renderer.
- The superapp surfaces live once in `@suite/ui/chrome` (#523): `SuperappMenuBar`, `MiniappLibrary`,
  `MiniappSettings`, `ScreensSurface`, `CommandSurface` and `NoticeBar`. Desk's `ChromeApp` maps its
  pushed snapshot into their view types and passes callbacks; the components hold only what a person
  typed or toggled. A Desk-local copy of a surface would be a second drawing of the same thing, so
  Go can adopt the components in #528 without a fork.
- `vite.chrome.config.ts` builds the page into `dist/renderer/chrome.js` and `chrome.css` and imports
  `@suite/ui` at build time. The page still runs from `suite-chrome://` under `script-src 'self'`, so
  nothing is fetched and no new origin exists.
- `ChromeApp` keeps the superapp snapshot, the open surface and the one notice. A surface component
  keeps only what a person typed or toggled, and every action goes back through
  `window.suiteShell`; no component reads a file, keeps a document or learns a miniapp's internals.
- The surfaced ids, classes, roles, labels, keyboard paths and copy strings are the ones the vanilla
  page drew, so `shell.css` and the `.e2e`/`@proof` specs kept working while both existed. They are
  covered by markup tests per surface instead of the old source-reading tests.
- Tailwind is compiled for the page without preflight, so `shell.css`'s base styles are unchanged.

## The overlay is a second view above the miniapps

- A miniapp view is a native layer above the chrome page, so HTML in that page cannot draw over it.
  Desk adds one transparent `WebContentsView` after every miniapp view (#557). It is hidden when idle,
  covers the window's content area when open, and never hides the miniapp underneath.
- The overlay is a second renderer: `src/renderer/react/overlay.tsx` mounts `OverlayApp` from
  `overlay.html`, built by `vite.overlay.config.ts` beside the chrome bundle. It renders exactly one
  descriptor at a time — the tab switch list, a miniapp's folded controls or the new-tab picker — plus a
  transparent scrim. It owns click-away, Escape and the focus trap.
- The channels are narrow and typed: chrome → main `overlay.open({ kind, anchor, payload })` and
  `overlay.close`; main → overlay `overlay.show` / `overlay.hide`; overlay → main `overlay.action` and
  `overlay.closed({ reason })`; main → chrome `overlay.closed`. A descriptor carries display rows and a
  trigger name, never a document, a path or miniapp data.
- Opening focuses the overlay; closing returns focus to the trigger the descriptor named and then runs
  the chosen action. The miniapp is not focusable while the overlay is up because the overlay owns the
  window's focus and input.
- The overlay page is transparent. The superapp paints the same preset, mode, density and legibility
  tokens onto its root with `paintThemeSurface`, exactly as it paints a miniapp view; only the scrim and
  the surface itself draw a colour.
- The first pass moves the tab switch menu, the miniapp fold menu and the new-tab picker. The second
  pass moves `MiniappSettings` and the sync panel, which draw from display-only descriptors and send a
  section, theme or relay change back on `overlay.action`; the chrome applies it to the still-open
  surface on `CHROME_OVERLAY_ACTION`. The final choice closes as before. `SuperappTabBar` and
  `SuperappMenuBar` keep their inline popovers when no `onOverlay` is supplied, which is how Go keeps its
  iframe-safe menus.
- The Command Surface is the live overlay surface. Its descriptor carries only the active miniapp id;
  the query, listing, scopes and recents do not cross with it. The page implements
  `CommandSurfaceSource` by sending one request on `OVERLAY_IPC.command` (`list`, `search`, `items`,
  `invoke`, `capture`, `open-item`, `open-hit`, `clear-recents`), and main validates the shape on the
  same `onOverlay` origin-and-path guard before calling the helpers the chrome's command channels
  already use. The overlay never gets a miniapp id chosen by itself: it passes back only ids it was given
  in rows, and a malformed request answers `undefined` before any service call.
- Superapp copy crosses as text, not as a callback. The Settings descriptor maps each catalogue row to
  the superapp's refusal sentence (`refusalLabels`, keyed by app id), and `OverlayApp` rebuilds the
  function `MiniappLibrary` already takes so the overlay keeps the superapp-specific refusal words.
- The one quick-capture rule lives in `shared.ts`: `commandInvocationArgs` decides that
  `planner.quick-task` sends its typed line as `{ title }`, and `commandClearsQuery` decides that a
  successful quick task clears the input. The chrome's inline source and main's overlay proxy use the
  same two helpers, and `invoke` answers `{ outcome, clearQuery }` so the overlay names no app.
- The miniapp-hide path is the failed-overlay fallback only. `chromeOverlayOpen` still reports the bar
  popovers and the inline Command Surface so the miniapp is hidden when one of those really draws inside
  the chrome page, but with the overlay page loaded `commandOpen` stays false and the bar supplies no
  inline popover. The only source of `popover(true)` is therefore a fallback surface created because
  `overlay.html` did not load.
- The overlay view is rebuilt with the window and after its renderer crashes. A new miniapp view is
  appended above it, so the superapp raises the overlay again after every miniapp view is added.
- If `overlay.html` fails to load, the view stays hidden and an open surface is closed first. The
  `overlayAvailable` state field goes false, so the chrome stops supplying `onOverlay` and the bar
  draws its own inline popovers again; a superapp notice says why. A blank page never becomes a scrim
  over the miniapp, so the miniapp keeps input.

## Channels

- Suite Desk is a superapp, so it carries one channel for the whole product. Stable is `run.suite.desk` on
  `master`. Each pre-release channel has its own id — `run.suite.slop.desk`, `run.suite.nightly.desk`
  or `run.suite.preview.desk` — on the branch of the same name; the display name, desktop entry,
  metainfo, icon and launcher follow the id.
- Every channel is its own install. Stable, slop, nightly and preview sit side by side; nightly and
  preview moved from the shared `run.suite.slop.desk` id, so an older nightly or preview install
  reinstalls once under the new id without migrating its data.
- The pre-release keeps the stable sandbox grants and is isolated by its id, not by a Documents
  folder. Its data root is that channel's sandbox — `~/.var/app/run.suite.nightly.desk/config/Suite Desk/desk`
  for nightly — so its `miniapps/` installs and `spaces.loro` cannot collide with stable's
  `~/.var/app/run.suite.desk/config/Suite Desk/desk` or with another channel's. The superapp has no
  `Documents/Suite` grant to split, and a pre-release must not gain a `Documents/Suite Slop` folder.
- A channel is a distribution fact, not a miniapp fact. A miniapp carries a signed version and no channel,
  and the superapp's signed miniapp loader is unchanged.

## Updates, signing and installation

- The superapp owns its update path. A miniapp has no IPC to the updater, installer or uninstaller.
- Signed miniapps are the load path. A `.suiteminiapp` archive carries a signed `miniapp.json` and the files
  it lists. The superapp resolves the manifest's `publisher.key` against its local trust store, verifies
  the signature with that key, and verifies every file hash; it refuses duplicate entries, extra files
  and paths that leave the miniapp root before it extracts anything. Only verified installs load in a
  packaged build.
- The trust store is `<dataRoot>/trust/publishers.json` (`SUITE_DESK_TRUST` moves it). It is created
  with the first-party Suite key preinstalled, and that pin wins over an edited file. A person adds
  another key only after seeing its fingerprint; the install refusal shows the fingerprint, and the
  unknown-publisher dialog adds the key only from that display. A malformed store is ignored rather
  than guessed at, so it trusts the first-party key and nothing else.
- Install and update — and the first-run review — show the publisher id, key fingerprint, miniapp id,
  version and capability list before anything is written. The result is a short superapp toast with the
  app and version plus **Details**; the same publisher, key, id, version and capabilities stay in
  that app's record, never in the transient line.
- The install identity is `(publisher id, miniapp id)`. The active publisher is recorded beside the
  version directories. A different publisher under an existing id is refused without the explicit
  migration. A different key under the same id is refused unless a rotation statement retired the
  old key: the statement is signed by the outgoing key, carries the same publisher id, the new key
  and a strictly increasing sequence, and the store is written only after the person confirms the
  new fingerprint. The retired key still verifies installed versions; the current key is required
  for a new install. A migration inherits no documents, files, session storage or grants: documents,
  files and the renderer partition are keyed by both ids. The first-party publisher keeps its
  pre-S2.1 storage paths so an existing install is not moved.
- A revocation is a signed advisory for one `(publisher, miniapp)`, delivered as a local file. The
  publisher that owns the miniapp may issue it with the key that signed the miniapp (current or retired);
  another publisher may not. The person may record an unsigned local advisory. A recorded advisory
  refuses a new install and marks the catalogue entry refused, but the installed-version scan never
  consults it: an installed miniapp keeps running until the person disables or removes it. The
  catalogue operator key is now pinned for the index, but a catalogue-issued advisory still has no
  verification path of its own and is refused.
- The catalogue has two sources. The local directory is `.suiteminiapp` files, `<dataRoot>/catalogue` by
  default and `SUITE_DESK_CATALOGUE` when set; a person may install from a file with no index and no
  network. The published index is `https://flatpak.suite.run/index.json` by default and
  `SUITE_DESK_INDEX` when set (or `none` for the local directory only). Its operator key is a
  compile-time constant in `packages/miniapp/src/pinnedKey.ts`, imported by both superapps and never a
  value the index supplies. The superapp
  fetches and verifies the index before listing an entry, refuses a lower `sequence`, a `previous`
  that does not name the last verified head, and an `expires` in the past, and records that head in
  `<dataRoot>/trust/index-head.json`. A refused or unreachable index leaves the local directory
  usable and the catalogue names the source in use instead of falling back silently.
  Every archive is read and verified before it is listed; a refused
  archive still lists with its refusal sentence and can never be installed. Listing extracts nothing.
- Home's `desk.apps` is the launcher shelf: installed apps as marks, **Add apps**, and the catalogue
  path. It does not list the catalogue itself; the catalogue is superapp chrome in **Settings → Miniapps**
  and the command surface. Catalogue cards show the mark, name, sentence, capabilities and status
  pill; technical records (publisher id and key fingerprint) sit behind a keyboard-accessible
  disclosure.
  Refused entries state the actual reason in words ("Publisher not trusted", "Needs a newer Suite Desk",
  "Not available on this superapp") on their disabled actions.
- An install is `<dataRoot>/miniapps/<id>/<version>/`, written to a temporary sibling and renamed into
  place. An existing version is refused, not overwritten; installs are additive, so an older version
  stays available when a newer archive fails verification.
- An update is installing a newer version for the same id and publisher. The loader selects the
  highest valid version for the active publisher. The newer directory is additive; the old one is not
  deleted silently. The launcher offers an explicit remove action for each non-current version.
- Uninstall removes exactly `<dataRoot>/miniapps/<id>/<version>/`. A symlinked install root, id
  directory or version directory is refused, the version must resolve inside the real miniapp root, and
  the path is checked before removal. A miniapp's documents and files live outside that root and are
  never removed. If a tab for that miniapp is open, the superapp closes it first and says so; a view is
  bound to the version that loaded it, so the superapp does not assume an open tab matches the selected
  version.
- Installation is user-initiated and superapp-only: the chrome bridge opens the file picker or installs a
  catalogue entry, and the miniapp bridge has no installer or lifecycle channel. A new app opens
  immediately after install. A tab already open keeps its loaded view; running a replaced version of
  that miniapp needs a restart, because the session's protocol handler is bound when its first view
  loads. A catalogue install reports its stages to the surface that started it: download (bytes
  received against the index archive size, the display total), verify (the digest), extract (the
  archive's files), consent and done. `MiniappInstallProgress` in `@suite/contracts` is the one shape
  both superapps use. A missing total stays an indeterminate stage, never an invented percentage, and a
  failure names its stage and leaves the same card retryable. Desk forwards the stage to the
  requesting renderer and, while Settings keeps the overlay open, to that surface too, on
  `suite:shell:install-progress`; Go calls its catalogue directly. The library card, the first-run
  row and Home's app tile draw the same `MiniappInstallProgress` component.

## Routing and launch

- The superapp claims `suite://` and parses `suite://<miniapp-id>/<path>` in one pure function. A malformed
  id, an unknown or uninstalled miniapp, and a miniapp with no entry are refused. A link never installs or
  updates.
- The single-instance lock keeps one superapp. Linux and Windows route the link from the second
  instance's argv; macOS routes `open-url`, holding a link that arrives before the window exists.
- A link opens or focuses the miniapp's tab and loads the miniapp's current installed entry. The chrome's
  own link opening is unchanged, and a miniapp still needs `network` to hand a link to the OS browser.
- The superapp stores a launch context per tab and derives the tab from the sender. A miniapp calls
  `window.suite.launch()` and receives `{ kind: "document", documentId }`, `{ kind: "create" }`,
  `{ kind: "launcher" }` or `{ kind: "deep-link", url }`; it never parses a launch out of a URL and
  never names another tab. A miniapp with documents is never opened on a start page: an ordinary open
  resolves to the most recent document, then any document, then a new one. The miniapp's own launcher
  pages and prompts were removed; the superapp picker owns that choice.
- Unsigned directory miniapps are an explicit development path: `SUITE_DESK_DEV_MINIAPPS=1` in an
  unpackaged checkout. The switch is ignored in a packaged build. In that mode a development miniapp wins
  a collision with an installed miniapp of the same id, because the person is iterating on the directory;
  the installed copy stays on disk.
- Miniapps update independently of the superapp. A miniapp contract carries `contractVersion` and
  `minimumSuperappVersion` so an old superapp refuses a miniapp it cannot run rather than crashing.

## Sync and collaboration

- Sync stays a separate relay and service. The superapp does not become the relay.
- The superapp supervises the relay as a worker thread (`relaySupervisor.ts`). It starts the relay's
  worker entry in this process with its own store and a whitelisted environment, waits for one JSON
  readiness line before it reports sync as available, applies a bounded restart policy, and sends
  `stop` before it exits. The worker closes its listener, console and store before it exits. A crash
  is shown on the Sync surface, not swallowed, and a successful restart keeps the crash sentence
  visible.
- The relay starts without a `documents` grant. The only path it receives is its own store;
  the relay's argument parser refuses a document, file, workspace or data-root argument by name, and
  the supervisor's environment is a whitelist rather than the superapp's whole environment.
- The relay is a `worker_threads` thread, not a second copy of the superapp's executable. Under Flatpak
  the Electron binary is zypak-wrapped, and a child launched with `ELECTRON_RUN_AS_NODE=1` aborts in
  zypak when the whitelisted environment has no session bus; the packaged superapp also fuses
  `runAsNode` off. A thread is Node code in this process, so it never launches Electron.
- The miniapp-facing service is `relayAdapter.ts`: `connect({ url, certificateSha256 })` opens a
  pinned socket only to this superapp's relay, returns a tab-scoped connection and forwards opaque bytes.
  The superapp never parses a frame, and a token from one tab cannot be spent by another.
- The superapp's space-document key is the superapp's own. It never holds an app document key.
- The order is: local space document first, then personal multi-device sync of structure, then
  shared spaces with presence and follow. Shared control is not planned.
- A shared space is the unit. Containers and other spaces stay private. Documents are shared by their
  apps, not by the superapp; the superapp shows shared/not-shared state and deep-links to the app's
  share UI.
- Presence is ephemeral. Authority is signed membership and roles, not a CRDT field. A CRDT-based ACL
  is a vulnerability.
- Collaboration is shared context, not remote control. Follow is a local action; a collaborator
  cannot move another person's windows or launch apps.

## Reset Suite

- **Settings → Backup → Reset Suite is destructive data removal and is deliberately gated.** It
  removes documents, miniapp files, publisher trust and consent, Screens, the theme and settings,
  recents, reminders, installed apps and the device identity, then relaunches into first run. The
  app code and the superapp binary stay. It is a testing and repair path, not a way to tidy a profile.
- The confirmation names what is removed. A separate acknowledgement gates the destructive button;
  opening the confirmation puts focus on the acknowledgement, never on the button.
- The Desk adapter moves the data root to `<dataRoot>.reset-<timestamp>` and creates a fresh empty
  root, in the same conservative order as restore. A failure before the new root exists puts the old
  tree back; a crash between the two steps is undone from `.suite-reset-pending.json` on the next
  start. A failed reset returns a sentence and leaves Settings usable, unless the old tree cannot be
  put back: then the superapp closes so no store can recreate the root, and the next start restores it.
- An old tree whose cleanup delete fails keeps its marker, so the next start retries instead of
  silently leaving the previous documents and identity beside the fresh root.
- Suite Go shows the same shared first-run wizard on a fresh profile and on the reload after
  Reset. The key `suite-go:shell:first-run` records `started` when the wizard is first shown and
  `done` only when it finishes, so a relaunch mid-setup keeps the wizard; a keyless profile with
  documents, a chosen theme or installed miniapps is an upgrade and is marked done without asking.
  The wizard holds completion while the verified catalogue is unknown, and Reset removes the key
  with the rest of the `suite-go:` profile.
- Reset does not change the backup format or restore semantics. Exporting a backup first is the
  same action the Backup section already offers.

## What this spike deliberately leaves out

- app-widget capture delivery (app widgets render; captures are not sent);
- Screen sync across devices (#199; a portable `.screen` file is manual);
- per-document keys, relay frame verification, the header index and gap recovery (S7.2–S7.6, #304);
- a user-visible space document file, export and backup;
- document-first launcher entries, recents and cross-app search;
- tab tear-off and split view;
- superapp-rendered miniapp contributions beyond widgets;
- containers and saved spaces in the UI;
- space-document sync and shared spaces;
- macOS packaging.
- a per-miniapp OS sandbox.

Each of those is a later gate. The README states what works today, and the cross-app decision record
states the direction.
