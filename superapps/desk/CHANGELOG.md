# Changelog

Written for people, not commits. This app is a spike; its version is its own until it becomes the
shipped host.

## [Unreleased]

### Added

- **Windows behaves like the host it is.** The packaged build registers `suite://`, `.suitepack` and
  `.screen` file associations, keeps a tray icon whose menu returns to the window, and uses the same
  verified install/import path for a file the OS opens. Install, update, reinstall and uninstall
  retry a Windows sharing violation with a short backoff instead of failing on a momentarily locked
  directory.
- **The slop channel updates itself, unsigned.** A packaged Windows slop build checks the newest
  `suite-slop-*` release, orders a same-version build by its recorded commit and package time,
  downloads the `Suite-Desk-Slop-Setup-*.exe` only after a newer release exists, verifies its
  `.sha256`, asks for a restart, and installs silently. It is a local setting (Help → Update
  Automatically), never runs in a checkout or another channel, and sends no telemetry. The installer
  stays unsigned, so SmartScreen may still warn.

### Changed

- **Settings → Packs is one ledger.** The old cards are now the same app card Home draws, in one list
  with the selected app's record beside it: publisher, key fingerprint, versions, access, update,
  reinstall, older versions and uninstall. A completed install is a short toast with **Details** and
  **Dismiss**; a failure stays on its row with **Retry**.
- **Home is a mosaic you can edit.** The launcher is the first tile, installed apps open from it, and
  **Add widget** opens a drawer. Tiles drag, resize from the corner, move from the keyboard and
  remove with a six-second Undo; a composite row is one tile, not a row of child controls. Home holds
  at most 64 placements, and an existing empty Home gains the launcher once.
- **The first-run wizard gets out of the way.** Apps, Look and Install share one frame: the chosen
  apps and the action sit in a right margin, the publisher, pack id and access live behind each app's
  **Details**, and four apps fit at 1440×900 without the page scrolling. A failed install keeps its
  stage, its sentence and a **Retry** on its own row.
- **Installing does not grant optional services.** The install consent records only the
  capabilities the manifest requires; an optional `relay` or `commands` is not granted merely by
  installing, and its first use asks once. A denial is remembered and blocks.
- **A refused relay stays closed.** Denying the relay prompt now refuses the connection instead of
  opening the host's relay anyway.

## [0.8.0] - 2026-12-04

### Release

- **A backup you can actually move.** Settings → Backup exports an encrypted `.suitebackup` holding
  your documents, app files, consent, Screens and identity, and restores it on another machine. A
  restore keeps a copy of what was there before and warns before it replaces a live identity.
- **Reset Suite.** Settings → Backup can return the host to the start wizard without clearing data
  by hand; it says what it removes and offers a backup first.
- **The first-run review tells the truth.** The install review shows the publisher key's fingerprint
  and installs the exact row it reviewed; a failed catalogue says so and offers Refresh.
- **Install progress.** A pack install shows download, verify, extract and consent on the card, in
  Home and in Settings, and a failure names the stage it reached and offers a retry.
- **Windows pre-release builds.** Slop, nightly, preview and stable installers install beside each
  other, with channel-scoped shortcuts and data roots.

## [0.7.0] - 2026-12-03

### Release

- **Host surfaces sit above the pack.** Settings, the sync panel and the Command Surface open in a
  transparent overlay page over the live pack instead of hiding it, so a search, a settings change or
  a sync check no longer takes the document away. The overlay is a typed protocol and falls back to
  the old hide-the-pack path when the page cannot be created.
- **Home is one shelf.** The Home Screen draws a store-style app grid with every app's official mark,
  its one-line description and its state on the bottom edge, so a row of unequal descriptions still
  reads as one shelf.
- **Suite Desk runs on Windows.** An unsigned, per-user installer carries the same Electron host and
  the same packs as the Flatpak. Windows warns on first run and there is no auto-update; the release
  page names the checksum and the build provenance.
- **The bar wears the product's mark.** The host bar's Suite mark is the window icon's own artwork,
  so the thing someone clicks to start the app and the thing the app draws about itself are one mark.

### Changed

- **The chrome's styles live in the package.** `@suite/ui/chrome.css` defines the card, library,
  Settings, Command Surface, Screens and pack-rail rules once; Desk imports it and keeps only the
  page frame, the Home grid's desktop geometry and its own surface treatment in `shell.css`. The
  workbench loads the same sheet, so a story no longer depends on Desk being the host that opened it.
- **The overlay owns the open surface.** Settings, sync and commands share one overlay document and
  one focus-return path; closing the Command Surface with Mod+K returns to the pack.

### Fixed

- **A short description no longer leaves the state line floating.** An app card fills its grid cell
  and keeps "Installed" on the bottom edge, so a row of cards with different copy lines up.

## [0.6.0] - 2026-12-01

### Release

- **The chrome is one React renderer.** `shell.js` is gone. Every superapp surface is React, and the
  shared surfaces live in `@suite/ui/chrome` — the same components Suite Go mounts. Desk keeps only
  its platform wiring: the shell state, catalogue reducer, relay panel, theme application and
  keyboard handling.
- **No behaviour change intended.** Classes, ids, copy, roles and keyboard paths are unchanged, and
  the proof spec passes. The only intentional deltas are two accessibility fixes axe found.
- **Parity with Go.** The pack library, Settings, Screens editor, command surface, host bar and
  notices are one implementation for both superapps.

### Changed

- **Screens, library, Settings and the command surface moved to the shared package.** Desk maps its
  own state into their props; the package knows no Desk path, store or pack id.
- **`shell.css` still paints the page**, because the package ships no host stylesheet.

### Fixed

- **Two axe defects the new stories exposed.** The Command Surface drew `role="listbox"` around empty
  states; the role is now present only with options. Home-role buttons and the host mark had
  accessible names that did not contain their visible text.

Suite Go ships 0.5.0 in the same release.

## [0.5.0] - 2026-11-27

### Release

- **Screens are a grid you can edit.** A Screen is four cells wide. Drag a tile by its handle, resize
  it from the corner, pick a size class (`1×1`, `1×2`, `2×1`, `2×2`, full row), and remove it with one
  confirmation. The widget browser has a search field and names each widget's source and default size.
  On a narrow window the grid returns to one column and the editing handles hide.
- **The chrome is one host-drawn bar.** Desk draws the menu bar from the pack's own slots instead of
  each pack drawing a second band. A crowded pack row folds into the host's `…` menu, and Help stops
  drawing a header when a host is already drawing one.
- **The first run is a wizard, not a default tab.** Choose apps, palette, brightness and density, watch
  the selected apps install concurrently, and land on an empty Home.
- **The pack library is one grid.** Installed packs come first, each id appears once at its highest
  version, and an installed pack offers an update only when a newer trusted version is available on
  this host.
- **Suite Go stays at 0.2.0 (versionCode 3);** this release does not bump it.

### Added

- **A new tab asks two questions.** First the surface — Recents, Packs, Screens, Open a file…,
  Settings — then the document inside it, with **New \<noun\>** where a pack declares one.
- **Settings, a tab menu and the pack rail.** A pack's page shows its mark, description and one
  primary action; publisher, key, capabilities and signature sit behind **More details**.
- **Bar descriptors.** A control can report its value and tone, a refused control says why, and a
  closed set of choices draws as a real radiogroup.
- **Theme choices.** Catppuccin joins the palette set, Suite and Warm are separate, and density
  reaches the hosts and the packs.

### Changed

- **Screen documents are schema v3.** Every placement carries `x` and `y`; the size class remains the
  single source of width and height. A v2 document migrates in place, packing its entries in order
  into the first free cells without dropping one.
- **The catalogue is declarative.** A pack publishes its card, descriptor and slots; the host draws
  them, and a publish that does not parse is dropped at the boundary rather than half-drawn.

### Fixed

- **The catalogue catches up after a missed publication.** A host that had not opened the app since
  an older index refused every newer one, because the index's `previous` digest no longer matched
  the head it had stored. A higher sequence is now accepted on its signature, so a person who skips
  a nightly or preview still sees the catalogue; a lower sequence and a rewritten sequence are
  still refused.
- **The bar's keyboard order.** A checked menu row takes focus, tabs and the dropdown complete with
  arrows, Home and End, and a control's help text reaches menu rows, tabs and buttons.
- **The widget grid.** A tile cannot run past the fourth column, a row keeps at least two items, and
  Backspace no longer removes a widget.

## [0.4.0] - 2026-11-25

### Release

- **Suite Desk is the name.** Product, package, directory, Flatpak ids, gate row, window and install
  names, and docs are Desk. Stable is `run.suite.desk`; the pre-release ids are
  `run.suite.<channel>.desk` for `slop`, `nightly` and `preview`.
- **Fresh start.** The new id starts with an empty data root; the old `run.suite.shell` install and
  data are not migrated. The old releases and refs are being retired deliberately.
- **The four packs are mobile-ready.** Canvas, Planner, Budget and Help declare desktop and mobile,
  carry card sidecars beside their archives and are in the catalogue index. Suite Go stays at 0.2.0
  (versionCode 3); this release does not bump it.

### Changed

- **The host is Suite Desk all the way down.** The product name from #335 now reaches the identity:
  the package is `@suite/desk`, the directory is `superapps/desk`, the Flatpak is `run.suite.desk`, and
  the pre-release ids are `run.suite.slop.desk`, `run.suite.nightly.desk` and
  `run.suite.preview.desk`. The environment is `SUITE_DESK_*`, the gate row is `desk`, and release
  artifacts are `suite-desk-*`. This is a deliberate breaking rename.
- **The new id starts with a fresh data root.** `run.suite.desk` is a new application identity, not
  an update of `run.suite.shell`. There is no migration: an old `~/.var/app/run.suite.shell` install
  and its data are ignored and may be removed by the owner. Stable, slop, nightly and preview keep
  their separate data roots under their own `.desk` ids.

## [0.3.0] - 2026-11-24

### Added

- **The host owns the theme.** One choice covers the host and every pack, and the per-app pickers
  are gone. Help and Canvas keep a readable fallback when they open outside a host.
- **One consent record and one consent surface.** Every capability asks at the tier the spec names
  — install, first use, a thirty-day token or every use — through one dialog that says which pack,
  capability and reason. The record is plain JSON beside the publisher trust store, keyed by
  publisher, pack, version and capability; a refusal is a stored row, and a pack's answers never
  reach another pack. Recents and the host-wide reminder permission migrate once instead of asking
  again, and an unmappable answer is re-asked rather than silently granted.
- **The host runs the reminders a pack declares.** The queue survives the pack closing and a host
  restart, asks once for the notification tier, shows a denial instead of hiding it, and routes a
  click back to the pack. A failed or refused delivery stays queued and retries with a backoff
  rather than re-arming in the same tick.
- **The host carries the file and library surface.** Reveal in folder, the recent list, the document
  watch and folder import are host calls, so a pack presents a file without ever holding a host
  path and the library refreshes while it is open.
- **A publisher is trusted, not just the Suite key.** The trust store records a publisher and its
  key, verifies signed rotation and revocation advisories, derives a per-pack identity key, and
  keeps two publishers that reuse a pack id apart. The install confirmation names the publisher and
  the fingerprint it recorded.
- **The catalogue reads the published index.** The operator key is pinned in the shell, and the
  index is verified before an entry is listed: signature, `sequence`, `previous` and `expires` are
  all checked against the last verified head. A tampered, unsigned, wrong-operator, expired or
  rolled-back index is refused with a sentence naming the reason, and the catalogue says whether it
  is showing the published index or the local directory.
- **Install, update, remove and reinstall are catalogue actions.** A person chooses the action from
  the row, an update is additive and explicit, and removing a pack deletes its installed version and
  clears its consent and reminder rows while its documents stay in the host's document store.
- **Budget and Planner ship as packs, and Canvas and Help build as packs.** Budget is the first
  pack that opens a document: its entry, prelude and assets serve over `suite-pack://`, its
  renderer mounts over the pack bridge, and a budget round-trips through the host document envelope
  with no second file path. A pack declares the platforms it supports, and a desktop-only pack is
  refused by a host that cannot serve it. The test suite mounts a pack renderer over the same
  `window.suite` services the preload exposes; the Electron view itself stays outside the headless
  gate.
- **The Screens manager belongs to the host.** A person can create, rename, duplicate and delete a
  Screen and choose which one is Home. `screens.json` remembers the role, the last Screen is kept,
  and deleting Home asks for its replacement first. The rule and its tests moved from Start (#314).
- **Documents carry a host envelope.** Each pack document is a magic-and-version prefix, a canonical
  header (publisher, pack, document, schema, payload length, payload checksum) and the pack's payload
  bytes untouched. Saves are serialized, atomic, backed up and recovered after a crash; a file that
  does not verify is quarantined, a newer envelope or schema is refused with its path, and a
  pre-envelope file is left as it is.
- **Declared documents migrate through the host.** A pack's manifest entries are carried into the
  installed pack, the host proves a single migration chain before it writes, takes one backup and
  invokes each declared entry with a handle scoped to that document. The schema stamp makes a second
  run a no-op, a failed entry restores the backup, and a projection refuses a document whose schema
  is not current. The entry runner is injected; binding it to a pack renderer is still open.
- **Blobs are classified and export is a bundle.** A pack's `asset`, `derived` and `cache` blobs live
  in three pack-scoped, content-addressed stores; a read re-hashes and refuses a mismatch, and
  clearing cache touches no asset or derived blob. Export runs the pack's declared `export` entry
  with a host save handle, writes every asset as its original bytes with a verified SHA-256 and a
  manifest entry, and records a missing export entry as `packExport: null` while still exporting the
  assets. The entry runner is injected and the stores are not on the bridge yet.
- **A pack's declared schema is what the host stamps.** A manifest document declaration now supplies
  the envelope's schema version and the newest version the host opens. A pack that writes one format
  under many names declares it once with `mode: "multi"`; Budget declares its snapshot at schema 1.

### Changed

- **Suite Desk is the host's name and the only desktop host.** The Flatpak id stays
  `run.suite.shell`, so an existing install updates in place. Install it once, then install, update,
  remove and reinstall packs from its catalogue. Suite Start is retired (#314): the frozen Flatpaks
  keep their `flatpak install` lines, and no second hub lists or updates them.
- **The relay stops shipping a tray app.** The Sync code stays as the protocol, the client library
  and the relay implementation; the host is where its surface will live, and the signed remote keeps
  the last published ref for anyone who already has it (#315).

## [0.2.0] - 2026-11-22

### Added

- **Home is a Screen.** The host opens a shell-owned Home Screen before any pack, renders the pack
  grid as a host widget, and draws declared app widgets and named placeholders for unknown ones.
- **Screen tabs.** A tab is either a pack or a host Screen. Opening, switching and restoring a Screen
  tab works without creating a pack view, and the space document stores both tab kinds.
- **The pack catalogue and lifecycle.** A local directory of `.suitepack` files is verified before
  it is listed, trusted entries install, and uninstall and additive updates are explicit actions
  with a refusal sentence for anything that fails verification.
- **Routing.** `suite://<pack-id>/<path>` links resolve through one host-owned function and open the
  current installed pack; a malformed, unknown or uninstalled target is refused with a sentence.
- **The external file surface.** A host-owned picker hands a pack opaque handles, and import copies
  a person's file into the pack root without exposing a host path.
- **Packaging as `run.suite.shell`.** The host now builds as a Flatpak named Suite Desk, with a narrower
  sandbox than Start: no host Flatpak service, no host filesystem grants, and no scheme handler yet.

## [0.1.0] - 2026-11-22

### Added

- **One host, many packs.** A `BaseWindow` with a host-owned tab strip, a launcher and one
  `WebContentsView` per pack tab.
- **A real pack boundary.** Each pack is served from `suite-pack://<container>.<id>`, uses its own
  session partition, runs with no Node, and reaches documents only through a sender-scoped API.
- **Opaque documents.** Create, list, open, save and remove a pack's documents; the host carries
  bytes, never a path, and never parses the format.
- **A Loro space document.** Tabs, titles and the active tab restore from `spaces.loro`; the shape is
  container-ready, with one default space and one default container.
- **Three sample packs.** Welcome exercises notes and the two boundary failures (network, sibling
  path); Scratch proves a second pack and a second document root; Conformance exercises the scoped
  files service: relative paths, backups, locks and refusals.
