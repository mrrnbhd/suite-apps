# Changelog

What changed, in a person's words rather than commits.

Versions here are Suite Go's own. Its version lives in [`app.config.json`](app.config.json), the copy
the Android build reads; `package.json` and Gradle repeat it because the build needs all three. A
release is tagged `go-v<version>`; the APK itself is attached to the rolling Suite release. The rules
are in [Version ownership](../../docs/developer/how-to/release.md#version-ownership).

## [Unreleased]

## [0.8.0] - 2026-12-04

### Release

- **A freshly installed app opens on the first try.** A pack with no document or data root yet now gets its host page prepared once per mount, and a missing pack file root is created before the pack reads it. Opening Budget, Canvas or Help no longer depends on another app having created a document first.

### Fixed

- **The first open of Canvas no longer reports a directory that cannot be overwritten.** Preparing a pack's bootstrap page serialises the write, treats an existing pack directory as done and skips a page whose bytes have not changed. The Android plugin's "already exists" answer is no longer a start-up failure.
- **A phone shows its tabs.** Below 768px the open-tab strip moves to its own full-width row under the bar's controls, so Home and the open apps and Screens stay visible, scrollable, switchable and closable instead of shrinking to zero width.

### Changed

- **Settings → Packs is one ledger.** The old cards are now the same app card Home draws, in one list
  with the selected app's record in a sheet: publisher, key fingerprint, versions, access, update,
  reinstall, older versions and uninstall. A completed install is a short toast with **Details** and
  **Dismiss**; a failure stays on its row with **Retry**.
- **Home is a mosaic you can edit.** The launcher is the first tile, installed apps open from it, and
  **Add widget** opens a sheet. Tiles drag, resize from the corner, move from the keyboard and remove
  with a six-second Undo; a composite row is one tile, not a row of child controls. Home holds at
  most 64 placements.
- **The first-run review fits the phone.** The shared wizard now keeps the chosen apps and the
  install action in a margin on a wide window and in a fixed bottom bar on the phone; **Details**
  opens as a sheet with Escape and focus return. The app row is its mark, name, version, one
  sentence and **Details**; the publisher, pack id and access are no longer always on screen.

## [0.7.0] - 2026-12-04

### Release

- **A real first run.** Go opens the shared first-run wizard on a fresh profile: choose mini-apps,
  theme and install, then land on Home; Reset returns to it. Existing profiles are not shown the
  wizard.
- **Install progress.** Download, verify, extract and consent are shown on the app card and in
  Settings, with a failure that names the stage and offers a retry.
- **Backup and reset.** The encrypted backup and Reset Suite in the Backup section work on the phone.
- **The install review names the publisher.** The first-run review shows the pinned publisher key's
  fingerprint, and a catalogue that cannot be read says so instead of looking empty.

## [0.6.0] - 2026-12-03

### Release

- **Home is the same shelf as Desk.** One store-style app grid with every app's official mark, its
  description and its state on the bottom edge, drawn by the shared card the desktop mounts.
- **Settings from the host bar.** The bar's Settings control opens the host Settings surface and
  returns focus to the control when it closes.
- **The chrome's styles come from the package.** `@suite/ui/chrome.css` defines the card, library,
  Settings, Screen and pack-rail rules; Go imports it and keeps its own notch, safe-area and module
  frames.

### Fixed

- **A short description no longer leaves the state line floating.** An app card fills its grid cell
  and keeps its state on the bottom edge, so a row of cards with different copy lines up.

## [0.5.0] - 2026-12-01

### Release

- **Go is a tablet superapp at Desk parity.** The same chrome, Home Screen and pack surfaces as Suite
  Desk, laid out for a tablet. Canvas, Planner, Budget and Help install from the signed catalogue and
  open from one signed artifact.
- **One pack, two hosts.** A `.suitepack` signed once installs on Desk and Go. Go verifies the same
  canonical bytes and supplies `window.suite` over its own frame transport, so a pack is no longer
  built twice.
- **Tablet text is legible.** At 834–1199 the shell and every pack frame raise type (body 15px) and
  controls (48px) through the shared legibility axis, without changing density. Pinch zoom and
  Android's font scale work again: the viewport no longer disables them, and the stylesheet reflows
  instead of clipping at 200%.

### Added

- **The shared chrome.** The host bar with tabs and the two-question new-tab picker, the pack library,
  Settings, the Screens editor, the command surface and notices are the same `@suite/ui/chrome`
  components Suite Desk mounts.
- **Home is a Screen.** A host-owned Loro Screen with the shared widget registry, a Home role, unknown
  widgets kept visible, and `.screen` export/import through the shared codec.
- **A tab strip that carries forward.** A version 1 tab strip migrates into the shared shape instead
  of being dropped.

### Changed

- **Tabs and Home live in the Screen model.** An unreadable Screen snapshot is preserved, named in the
  manager, and never overwritten by a fresh Home.
- **One capture path.** The quick-capture sheet is the shared Command Surface; the second capture
  mechanism is gone.

### Fixed

- **The Screen source names its host.** The widget browser said "Suite Desk" on Go; the surface now
  takes the host's own name.
- **A denial names the installed version.** A pack's refusal sentence is scoped to the version it was
  answered for.

Suite Desk ships 0.6.0 in the same release.

## [0.3.0] - 2026-11-27

### Added

- **Go gets the host-parity shell.** Identity, consent and the shell's navigation now follow the same
  model as Suite Desk: install, choose packs and answer a capability question the same way on the
  phone. The version code moves so an installed 0.2.0 updates instead of sitting beside the new
  build.

### Changed

- **Go follows the host's theme and density.** The palette, brightness and density chosen in the
  phone's settings reach each pack frame, and the settings sheet exposes the scale.

### Fixed

- **Browse apps catches up after a missed publication.** The catalogue accepted only an index whose
  `previous` digest matched the head the phone had stored, so skipping a nightly or preview left the
  catalogue empty until the app's data was cleared. A higher sequence is now accepted on its
  signature; a lower or rewritten sequence is still refused.

## [0.2.0] - 2026-11-24

### Added

- **The catalogue installs from the signed index.** **Browse apps** fetches the published index
  from the store's own origin, verifies the operator signature, and refuses a tampered, expired or
  rolled-back index before a row is shown. The row then installs, updates, reinstalls or removes the
  version it displayed. The index, the pinned key and the verifier are the same ones the desktop
  host reads, so the phone and the desktop agree on what is offered.
- **A pack can use its own files on Go.** The host serves the `files` capability with one scoped root
  per publisher and pack under the app's data directory, relative paths, atomic writes, backups,
  locks and a size cap, so a pack that imports, exports or attaches files works on the phone instead
  of refusing.

### Changed

- **Packs are read through the shared archive contract.** The loader now uses
  `@suite/pack-host/archive` instead of decompressing untrusted bytes with `unzipSync`, so the
  compressed, per-file, total and entry-count caps, safe paths, duplicate refusal and
  symlink/non-regular refusal apply on the phone exactly as they do on the desktop.
- **Every installed file is verified again when packs are discovered.** A pack edited after
  install is refused with the same `files` reason rather than trusted because its manifest was
  signed once.
- **A publish cannot go backwards.** Before Gradle runs, the release path reads the newest published
  release manifest for the package id and refuses a `versionCode` lower than one already shipped, so
  a channel move cannot strand an install.

### Fixed

- **An archive could write files its manifest did not list.** Install now compares the archive's
  file set with the manifest, refuses extras and missing files, and writes only the files the
  manifest names.

**Fresh catalogue.** The signed remote starts a new index sequence after the fresh-start wipe. An
existing `run.suite.go` or old slop install must clear its app data (or be reinstalled) before it can
trust the new index; packs and documents from the old install are not migrated.

## [0.1.0] - 2026-11-18

The first version with a real domain in it, and the first with a number in more than one place.

### Added

- **Planner runs here.** It installs as a signed pack and opens a real `.planner`: edit, leave the
  module, come back, kill the app and reopen, and the document is there. The container still knows no
  domain — everything Planner knows about itself lives in its own repository.
- **`android:release`**, which builds a release APK from a keystore in the environment and refuses to
  start without one. A debug build is what you iterate with; this is the one that is a promise.
- **A version**, in `app.config.json`, repeated in `package.json` and passed to Gradle. A test fails
  if the three disagree, because an APK whose version disagrees with its own package tells every
  install there is no update.

### Changed

- **A pack that does not declare `network` now has to prove it cannot reach one.** Its entry document
  must carry a `Content-Security-Policy` with `default-src 'self'` and `connect-src 'self'` (or
  `'none'`), and the install refuses it otherwise. `'self'` rather than `'none'` because Loro's wasm
  is fetched same-origin — `'none'` produces a blank frame.
- **`pnpm check` verifies the committed package output.** It ships for git consumers, and a `dist`
  that disagrees with its source hands them something nobody built.

### Fixed

- **A pack asking for its own documents received every module's.** The module filter was dropped on
  the way to the shell, so a pack could open another domain's file — and could enumerate them.
- **A request that was never answered stalled every later one.** Replies are dropped when a frame's
  window is gone, and the requests share one queue, so a lost reply silently stopped the debounced
  save. It now fails after ten seconds and names the method.

**The container exists, and it has not been sold a lie yet.**

`@suite/go` is the module contract: a domain declares an id, a name, which capabilities it claims and
which capture kinds it accepts, and the container routes on that declaration without running a line of
domain code. `ModuleHost` hands a mounted module a document store that carries bytes and cannot read
them, namespaced key-value storage, the container's chrome, and resolved theme values.

The shell is a Capacitor app with a home screen in three bands: a capture bar that doubles as the
target picker, pinned domain tiles, and recents. With no domains installed it says so, in the places
the content will appear rather than in a modal that apologises for an empty state.

`pnpm android:install` builds an APK, installs it over USB and launches it; `pnpm android:watch` repeats
that on every save. `pnpm doctor` reports the toolchain and prints the command that fixes whatever is
missing — including the two failures that only ever happen to a person setting this up once.
