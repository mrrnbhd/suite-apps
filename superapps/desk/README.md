# Suite Desk

The desktop superapp. One installed Electron app; each app is a sandboxed, signed miniapp opened as a tab.

Suite Desk is the desktop superapp and the only desktop install path. Canvas, Planner, Budget and Help
remain frozen Flatpaks beside it; the relay runs as a supervised worker of the superapp (#315). The superapp
boundary it proves is:

- one window, a superapp-owned tab strip, miniapp views and superapp-rendered Screen tabs;
- each miniapp on its own `suite-miniapp://<container>.<id>` origin and its own session partition;
- renderer-only miniapps: no Node, no raw filesystem, no network unless the manifest declares it;
- a scoped document API that carries opaque bytes and never a path;
- a scoped `files` service with relative paths, superapp-owned backups and locks;
- a whole-installation encrypted backup: one `.suitebackup` file, a conservative restore with a
  pre-restore copy and a separately confirmed identity;
- one superapp-owned consent record for every capability: install, first use, every use and token, with
  a refusal shown on the miniapp's card and re-askable only there;
- a superapp-owned reminder queue: a miniapp declares a projection, the superapp validates display rows and
  schedules them with the miniapp closed; a denial is visible and a removed miniapp takes its rows with it;
- a superapp-owned Command Surface: one input with Capture, Command and Search modes, miniapp-declared
  commands and scopes, deterministic ranking and session recency, and a separate scoped command
  channel that carries no document bytes;
- a supervised relay worker and a narrow miniapp-facing relay service: a pinned socket, opaque frames and
  no documents grant;
- a user-consented external file surface: a superapp-owned picker, opaque handles, single-file import
  and a bounded folder import that copies into the miniapp's own root;
- the person's file and library surface: reveal a document where the superapp keeps it, a superapp recent
  list, and a document watch that reports changes while the miniapp is closed and while it is open;
- a catalogue that reads local `.suiteminiapp` files and the operator-signed published index, with
  verified install/refusal entries;
- install, update, reinstall and uninstall, version by version;
- `suite://<miniapp-id>/<path>` routing and a launch context per tab;
- a superapp-owned Loro space document that restores tabs, models miniapp and screen tabs, and is
  container-ready;
- a superapp-owned Home Screen that opens before any miniapp, renders the miniapp grid as a superapp widget,
  and draws declared app widgets and named placeholders for unknown ones;
- three sample miniapps that exercise the boundary on purpose.

## Run it

```sh
mise exec -- pnpm --filter @suite/desk dev
```

`dev` builds the shared miniapp packages and the superapp, then opens the window. It sets
`SUITE_DESK_DEV_MINIAPPS=1` for both steps, so the unsigned sample directories in
`builtin-miniapps/` load while iterating. To build without launching: `mise exec -- pnpm --filter @suite/desk build:all`.

`start` is plain: it opens a window with only verified installed miniapps. Do not run it in a headless
session; the check path is:

```sh
mise exec -- node scripts/gate.mjs --only desk
```

The app loads signed installs from `<dataRoot>/miniapps/<id>/<version>`. It never reads
`resources/miniapps`, and `SUITE_DESK_DEV_MINIAPPS=1` is ignored in a packaged build. A development miniapp
directory is `builtin-miniapps/<id>/` beside the checkout and only loads when that switch is set. Data lives
under Electron's `userData` directory (`~/.config/Suite Desk/desk` on Linux); `SUITE_DESK_DATA` and
`SUITE_DESK_USER_DATA` override the data and profile directories for a test. The local catalogue
is `<dataRoot>/catalogue`; `SUITE_DESK_CATALOGUE` points it at another directory. The publisher
trust store is `<dataRoot>/trust/publishers.json` and the consent record is
`<dataRoot>/trust/consent.json`; `SUITE_DESK_TRUST` points both elsewhere. The
catalogue index is `https://flatpak.suite.run/index.json`; `SUITE_DESK_INDEX` points at another
index or, with `none`, leaves only the local directory.

The shared miniapp work lives outside this app: `packages/miniapp` owns the manifest and signature,
`packages/miniapp-runtime` owns the miniapp-facing `window.suite` contract and the shared superapp, and
`packages/miniapp-superapp` owns the scoped file store and the archive reader. The superapp uses the shared miniapp id, path and capability vocabulary. Menus, toolbar and status
contributions and multi-window work are the next slices; commands, search and scopes are served now.

The miniapp manifest, canonical bytes and pinned key are shared with Suite Go: one `.suiteminiapp`
installs on either superapp. Go defaults `independent` when the shared manifest omits it, as it already
defaults `isolation`. The superapps differ by transport (this contextBridge preload; Go's
`suite.frame.v1` frame) and by the capabilities they serve (`relay` is desktop-only), not by the
format. [Status](../../docs/developer/reference/status.md) records what each superapp serves.

## Install as a Flatpak

The superapp installs as the Flatpak **Suite Desk**, id `run.suite.desk`:

```sh
flatpak install --user suite run.suite.desk
flatpak run run.suite.desk
```

The `run.suite.desk` id is a fresh start. An existing `run.suite.shell` install does not update into
it, so remove that old card if it is there; the new id opens an empty data root, and
`~/.var/app/run.suite.shell` is ignored and may be deleted. No data is copied or migrated.

Updates arrive through Flatpak: `flatpak update --user` replaces the deployment, and the app does
not check for or install its own update. From a checkout, `node scripts/flatpak.mjs --app desk`
builds the same unpacked tree into the local store.

A pre-release channel is the same build under its channel's id — `run.suite.slop.desk`,
`run.suite.nightly.desk` or `run.suite.preview.desk` — on the branch of the same name:

```sh
node scripts/flatpak.mjs --app desk --channel nightly
flatpak install --user suite-local run.suite.nightly.desk//nightly
```

The id, the branch, the desktop name (`Suite Desk (nightly)`) and the desktop entry, metainfo, icon
and launcher names carry the channel. Each channel is its own install, so stable, slop, nightly and
preview sit side by side. Nightly and preview had already moved from a shared pre-release id (#380),
and this rename moves all four Desk ids to `.desk`. An older install does not update into the new id;
it installs once and the old card is removed by hand. There is no data migration.

The pre-release keeps the stable sandbox grants and gets its own profile from its id. Its data root is
that channel's sandbox, `~/.var/app/run.suite.nightly.desk/config/Suite Desk/desk` for nightly, with its
own `miniapps/` and `spaces.loro`; stable's `~/.var/app/run.suite.desk/config/Suite Desk/desk` and every
other channel's root are never opened by it. The superapp has no `Documents/Suite` grant to split, and
the pre-release does not gain a `Documents/Suite Slop` folder: files still cross only through the
portals.

Miniapps live in the sandbox data directory, `~/.var/app/run.suite.desk`, not in the checkout. A
development miniapp under `builtin-miniapps/` therefore does not load in the Flatpak, and `SUITE_DESK_DEV_MINIAPPS=1`
stays a convenience of an unpackaged build. The Flatpak's desktop entry claims
`x-scheme-handler/suite`, and the app claims the scheme at runtime, so a `suite://` link reaches the
superapp.

## Install on Windows

The rolling release carries an unsigned x64 NSIS installer, `Suite-Desk-Setup-<version>.exe`. It
installs per user, creates Start-menu and desktop shortcuts, claims `suite://`, associates
`.suiteminiapp` and `.screen`, and opens the same superapp and miniapps as the Flatpak. Its data root is
Electron's `%APPDATA%\Suite Desk\desk`.

It is not Authenticode-signed, so Windows SmartScreen warns on first run: choose **More info → Run
anyway** only after checking the SHA-256 in the release manifest. Stable, nightly and preview update
by installing a newer build over the old one. **Slop** is the one channel that checks for its own
update; see [Updating a slop build](#updating-a-slop-build).

Each channel is its own install and data root: stable is `run.suite.desk` / `Suite Desk`, and a
pre-release is `run.suite.nightly.desk` / `Suite Desk Nightly` (and the same for `slop` and
`preview`). Build one from a Windows checkout with:

```sh
node superapps/desk/scripts/package-windows.mjs --channel stable
```

The app has a tray icon while it runs. Closing the window leaves the superapp in the tray; the tray's
**Open Suite Desk**, **New Tab**, **Settings…** and **Quit Suite Desk** are the way back. Double-click
the icon to reopen the window. Every other platform keeps the window as the only surface.

A `.suiteminiapp` double-click or a `.screen` file opens through the installer's file association. The
file is still read, verified and confirmed exactly as if it came from **Add from a file…**; the
association is not a way to skip a signature or a dialog. `suite://<miniapp-id>/<path>` works from the
installer registration and from the second-instance argument path described in
[Suite links and launch](#suite-links-and-launch).

### Updating a slop build

A packaged **Suite Desk Slop** build may update itself from the newest `suite-slop-*` release. The
check is on by default and is a local setting: **Help → Update Automatically** toggles it, and
**Help → Check for Updates…** asks now. A checkout, stable, nightly and preview never check. The
update is skipped entirely in an unpackaged build and when `SUITE_DESK_UPDATE=off` is set;
`SUITE_DESK_UPDATE_FEED` points the check at another release list for a test.

The feed is GitHub's public release list for `mrrnbhd/suite-apps`. A release is considered only when
its tag matches `suite-slop-<date>-<sha7>` and it carries both `Suite-Desk-Slop-Setup-*.exe` and its
`.sha256`. The app orders releases by app version and then by publication time; a slop page carries
one app version for many pushes, so the packaged build records its short commit (`suiteRevision`) and
package time (`suiteBuiltAt`) and treats an equal version as newer only when the commit differs and
the page was published after that package time. A release with no checksum, a checksum naming another
file, a size over the superapp cap, or a digest that does not match is refused before anything runs.

The download is written under `<dataRoot>/updates` only after its SHA-256 matches, then the person
confirms the restart. The installer runs silently (`/S --updated --force-run`) and relaunches the
app. It stays **unsigned**: the checksum proves the bytes are the ones the release page serves, not
who built them, and SmartScreen may still warn. The request carries no account, no token, no install
id and no telemetry; the only network is the release list and, when a newer build exists, the
checksum and installer downloads. The feed design is recorded in
[the decisions](../../docs/developer/reference/decisions.md#windows-slop-updates-itself-unsigned-2026-12-04).

## Installing, updating and removing a miniapp

The catalogue has two sources, and the Apps widget names the one in use. The local directory is
`.suiteminiapp` files under `<dataRoot>/catalogue` (or `SUITE_DESK_CATALOGUE`). The published index is
`https://flatpak.suite.run/index.json` (or `SUITE_DESK_INDEX`), fetched at launch and verified
against the operator key pinned in `packages/miniapp/src/pinnedKey.ts`, which both superapps import. The
pin is a compile-time constant, never a value the index supplies. An index entry is listed only
after the index verified; the archive it names is still read and verified before it is listed, and
again before install.

The catalogue is in **Settings → Miniapps**, the same installed-miniapp and catalogue widget a Screen can
hold; it can also be added to any Screen from **Edit**. A trusted entry offers **Install**; an
installed miniapp with a newer trusted catalogue version offers **Update**. A refused entry stays
visible with the sentence that explains it and cannot be installed. A `.suiteminiapp` file can also be
opened on its own, which is how a reinstall replaces an installed version.
Removing a miniapp leaves its documents and files on disk until the person removes them.

The index refusals are named, not silent: an index changed after signing, an unsigned index, an
index signed by an operator key this superapp does not pin, an expired index, a lower `sequence` than
the last verified head (`<dataRoot>/trust/index-head.json`), and a `previous` that does not name
that head's digest are all refused before any entry appears. When the index is refused or
unreachable, the local directory stays usable and the widget says why the published index is not in
use (S12.1). Every archive is read with the shared archive reader and verified: the publisher key in
the manifest against the local trust store, the manifest signature with that key, the superapp contract
and capability list, and every file hash. An indexed entry must also match the id, version, size and
SHA-256 the index displayed. A trusted entry offers **Install**; an installed miniapp with a newer
trusted catalogue version offers **Update**. A refused entry stays visible with its refusal sentence
and cannot be installed.
Listing never extracts
an archive, so a refusal leaves nothing behind. Each card body shows the mark, name, sentence,
capabilities and status, with the publisher id and key fingerprint kept behind a
keyboard-accessible disclosure.

The trust store is `<dataRoot>/trust/publishers.json` (`SUITE_DESK_TRUST` moves it). It is created
with the first-party Suite key preinstalled; that pin always wins, even if the file is edited. Another
key is added only through the install dialog: a miniapp signed by an unknown key is refused with the
key's SHA-256 fingerprint in the refusal, and **Trust this publisher** adds that key only after the
person has seen it. A malformed store is ignored rather than guessed at, so a broken file trusts the
first-party key and nothing else.

Before an install or update writes anything, the superapp shows the publisher id, key fingerprint, miniapp
id, version and capability list and waits for confirmation. The result is a short toast with
**Details**; the same publisher, key, id, version and capabilities stay in that app's Settings →
Miniapps record. A development directory has no publisher and says so.

The local directory remains a first-class distribution path: a person may install from a file with
no index and no network (S12.1). The published index adds the store's catalogue; it never replaces
the local directory or the **Add from a file…** picker.

The **Add from a file…** button is the original file picker. The superapp reads at most 64 MiB, verifies the
archive with the same rules, refuses extra files and paths that leave the miniapp root, and only then
writes `<dataRoot>/miniapps/<id>/<version>/`, with the active publisher recorded beside the versions.
Installs are additive and an existing version is never overwritten except by an explicit reinstall. A
`.suiteminiapp` signed for Suite Go is the same format and installs here; a miniapp that declares a
capability this superapp does not serve is refused at install with that reason.

The install identity is `(publisher id, miniapp id)`. A different publisher under an existing miniapp id is
refused unless the superapp passes the explicit migration, and even then it starts with no documents,
files or session storage: those are keyed by both ids. The first-party publisher keeps the old
`documents/<container>/<miniapp>` and `persist:<container>:<miniapp>` paths so an existing install is not
moved; any other publisher gets a segment containing its id.

Updating is installing a newer archive for the same id and the same publisher. The loader selects the
highest valid version for the active publisher, so the new version runs after a restart (or
immediately when no tab is open). The old version stays on disk until the person removes it; Home
lists each non-current version with an explicit **Remove** action. Nothing is deleted silently.

**Reinstall** replaces the version directory that is already installed. The new archive is verified
and extracted into a temporary sibling first; only then is the old directory moved aside and the new
one renamed into place. A refused or failed reinstall puts the previous version back, and its
documents and files were never part of the swap.

A publisher key can rotate without changing the publisher id. The publisher signs a rotation
statement carrying the outgoing key, the new key, the same id and a sequence; **Rotate a key…** opens
that file and the superapp verifies it before showing the new fingerprint. Only the confirmation that
follows that display rewrites `<dataRoot>/trust/publishers.json`. The outgoing key is retired, not
deleted: a version installed before the rotation still loads, and the next update must be signed by
the new key. A replayed sequence or a signature from any key but the outgoing one is refused. The
first-party pin is a release constant and is not changed at runtime.

A revocation is a signed advisory delivered as a small JSON file. **Add revocation…** opens it; the
miniapp's own publisher signs with the key that signed the miniapp (a retired key still counts), and the
person may record an unsigned local advisory. A publisher cannot revoke another publisher's miniapp. A
recorded advisory blocks a new install and marks the catalogue entry as refused; it never disables
or removes an installed miniapp. A catalogue operator is a valid issuer in the spec; the index key is
pinned, but an advisory has no operator verification path yet, so that form is still refused.
Advisories live in `<dataRoot>/trust/revocations.json` beside the publisher store.

**Uninstall** removes exactly `<dataRoot>/miniapps/<id>/<version>`. A symlinked install root, id
directory or version directory is refused, and the version must resolve inside the real miniapp root;
a path outside it, or a version that is not a safe segment, is refused before removal. If a tab for
that miniapp is open, the superapp closes it first and says so in the notice; the view is bound to the
version that loaded it and the superapp does not keep a second copy of that binding. The miniapp's documents
under `documents/<container>/<miniapp>` and its files under `files/<container>/<miniapp>` are never touched.

A newly installed app appears on Home immediately and opens now. A tab that is already open
keeps its loaded view; running a replaced version of that miniapp needs a Suite restart, because the
miniapp session's protocol handler is bound when its first view loads. The install and uninstall IPC
exist on the chrome bridge only; a miniapp has no installer or lifecycle channel.

## Suite links and launch

The superapp claims `suite://` and routes `suite://<miniapp-id>/<path>` in one pure function. A malformed
id, an unknown or uninstalled miniapp, and a miniapp with no entry are refused with a sentence shown on
Home. The path is metadata for the miniapp; the superapp loads the miniapp's current installed entry.
A deep link never installs or updates anything.

Linux and Windows deliver a link as an argument to a second launch: the single-instance lock keeps
one superapp, the second-instance event focuses it and routes the link. macOS delivers an `open-url`
event; a link that arrives before the window exists is held and drained at startup.

Each tab stores the context it was opened with. `window.suite.launch()` returns it from the main
process, keyed by the sender's tab, so a miniapp never parses a launch out of a URL and never names
another tab. A plain open is `{ kind: "launcher" }`; a deep link is
`{ kind: "deep-link", url }`. The chrome's own link opening is unchanged, and a miniapp still cannot
hand a link to the OS browser without `network`.

## Theme tokens a miniapp can rely on

A miniapp has no theme setting and no copy of `@suite/theme`. The superapp resolves the preset and mode
once, then injects one `:root` sheet into every miniapp view: **57 custom properties**, all of them
complete in the first sheet injected and replaced as a set when the person changes the theme. A
miniapp reads `var(--token)` and imports nothing at runtime.

| Layer         | Variables                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Colour (30)   | `--canvas`, `--surface`, `--surface-sunk`, `--surface-strong`, `--accent`, `--accent-strong`, `--danger`, `--success`, `--warning`, `--ink`, `--ink-muted`, `--ink-faint`, `--hairline`, `--border-strong`, `--focus`, `--on-accent`, `--on-danger`, `--on-success`, `--on-warning`, `--hue-slate`, `--hue-blue`, `--hue-green`, `--hue-amber`, `--hue-rose`, `--hue-violet`, `--chart-1` … `--chart-5` |
| Type (10)     | `--text-caption`, `--text-label`, `--text-body`, `--text-title`, `--text-display`, and `--leading-caption`, `--leading-label`, `--leading-body`, `--leading-title`, `--leading-display`                                                                                                                                                                                                                 |
| Density (7)   | `--control-height`, `--control-height-sm`, `--control-padding-x`, `--control-padding-x-sm`, `--control-gap`, `--control-gap-sm`, `--row-padding-y`                                                                                                                                                                                                                                                      |
| Radius (4)    | `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-xl`                                                                                                                                                                                                                                                                                                                                              |
| Elevation (2) | `--shadow-xl`, `--shadow-2xl`                                                                                                                                                                                                                                                                                                                                                                           |
| Motion (4)    | `--duration-fast`, `--duration-base`, `--duration-slow`, `--ease-standard`                                                                                                                                                                                                                                                                                                                              |

The sheet also carries `color-scheme`, and the superapp sets `data-theme`, `data-theme-mode`, the
`.dark` class and `style.color-scheme` on the document element, because a stylesheet sometimes
needs the answer as a rule rather than as a value.

The values are the ones that already shipped: the same type steps, the `cozy` density, Tailwind's
four radius steps and two shadows, and the base transition duration a `transition-colors` already
ran at. Publishing them moves no pixel. The type, density, radius, shadow and motion record is
`scaleVariables(density)` in
[`packages/theme/src/scale.ts`](../../packages/theme/src/scale.ts); the colour record is
`cssVariables(preset, mode)`. The superapp injects `scaleVariables(DEFAULT_DENSITY)` with the resolved
colour values in `themeCss()`, so a miniapp does not need a separate scale handshake.

## The shape

```text
Suite Desk (one BaseWindow)
├── chrome view (full window, sandboxed renderer)
│   ├── tab strip
│   └── content area
│       ├── Home / Screen composition (a screen tab is active)
│       └── empty state (no tab is active)
├── miniapp views (one WebContentsView per miniapp tab, below the tab bar)
│   ├── suite-miniapp://default.welcome  → persist:default:welcome
│   └── suite-miniapp://default.scratch  → persist:default:scratch
└── overlay view (one transparent WebContentsView above every miniapp, hidden when idle)
    └── suite-desk://app/overlay.html  → the tab switch list, the miniapp fold menu, the new-tab picker
```

The chrome view is the only renderer the superapp itself draws. A miniapp view covers the content area when
its tab is active; switching tabs only hides the other views, so a half-typed document survives a
switch. Closing a miniapp tab destroys its view. A Screen tab is superapp chrome: no view is created for it,
so hiding every miniapp view is what makes the composition visible.

The overlay view is a second superapp renderer for surfaces that must reach below the tab bar. It is
transparent, hidden when idle, and layered above every miniapp, so a menu or panel no longer hides the
miniapp underneath it. The overlay draws the tab switch list, the miniapp fold menu, the new-tab picker,
Settings, the sync panel and the Command Surface. Settings and sync send in-place changes (a section,
a theme, a relay start or stop) back to the chrome on `overlay-action` and stay open; a final choice
arrives on `overlay.closed`. The Command Surface is the live surface: the descriptor carries only the
active miniapp, and search, scopes, recents, capture and invoke travel back through one validated overlay
command channel to the same main-process helpers the chrome's command channels use. The chrome's
miniapp-hide path is now the failed-overlay fallback only; with the overlay page up, nothing hides a miniapp
for a superapp surface.

The chrome is **one React page**. `src/renderer/react/chrome.tsx` mounts `ChromeApp`, which draws the
superapp bar and new-tab picker, the first-run wizard, the sync panel, the Command Surface, Settings, the
Screen composition and the launcher empty state. `SuperappTabBar` and `FirstRun` come from `@suite/ui`;
`vite.chrome.config.ts` builds the bundle into `dist/renderer/chrome.js` and `chrome.css`. The page is
still a read-only view of the state the main process pushes: it never reads a file, keeps no document
state and calls superapp actions that answer with the new state. Tailwind is compiled without preflight,
so the page's own `shell.css` base styles are unchanged. The chrome's semantic classes come from
`@suite/ui/chrome.css`, imported by `react/chrome.css`; `shell.css` now keeps the document frame,
the Home grid's desktop geometry and Desk's own surface treatment.

The default container id is already in the data model: documents live under
`documents/default/<miniapp>`, miniapp files under `files/<container>/<miniapp>`, a miniapp origin is
`suite-miniapp://default.<miniapp>`, and its session is `persist:default:<miniapp>`. Adding more containers is
a UI change, not a storage migration.

A **Space** is the user-facing grouping — not necessarily work. A **Container** is the data
identity. A **Session** is the local set of open windows and tabs. The spike’s space document still
stores the live tabs; the multi-window phase splits session state into its own local store.

A stored tab is a discriminated union: a **miniapp** tab names a miniapp and entry, and a **screen** tab
names a superapp screen. The document is at `shell.version = 2`; a version-1 document has no `kind`, and
its tabs read as miniapp tabs. Old tabs are not dropped or rewritten on read.

## Home and Screens

Home is the superapp's own Screen, `desk-home`, stored at `<dataRoot>/screens/desk-home.loro`. It is a
role, not a permanent tab: launch restores the saved session, and the brand and the `+` button open
Home again, so closing its tab is safe. A fresh data root shows the first-run wizard instead; its
last step opens Home. A Home that has never been edited is empty and offers **Open** (the first
installed app, preferring Canvas), **Create a document** and **Choose an app**; with no apps it offers
**Install from a file…** and **Choose an app**.

Home can be changed in two places: a Screen tab's context menu or the tab's `Shift+F10` menu offers
**Set as Home**, and **Settings → Home** lists every Screen with the same action. Settings is the
superapp surface for appearance (palette, brightness and density), Home and the catalogue; it opens from
the new-tab picker, the View menu's **Settings…** item, or from a tab's menu.

The first-run wizard is superapp chrome from `@suite/ui/chrome`. It selects every trusted catalogue app
by default, chooses palette, brightness and density, and installs the selection concurrently through
the same verified installer the catalogue uses. Before **Install**, the appearance step names every
chosen app's publisher and its key fingerprint under **Signed by …**, describes its capabilities in
plain words, and shows its version, so the selection is informed consent and the superapp does not ask
once per app. The apps step reads the signed catalogue before it offers anything: a failed index read
keeps setup open with the superapp's sentence and **Retry**, and an empty verified catalogue offers a
refresh rather than claiming the catalogue has no apps. Completion is recorded at
`<dataRoot>/onboarding.json`; a missing, unreadable or older record repeats the wizard. A root that
already has a space document or a Screen is an upgrade, not a first run. **Skip choosing for now**
leaves every app unselected and continues to the look step.

The composition is the same content area the launcher used to fill. A composed Home looks like this:

```json
{
  "format": "suite.screen",
  "version": 2,
  "id": "desk-home",
  "name": "Home",
  "widgets": [
    {
      "kind": "row",
      "size": "full",
      "layout": "row",
      "items": [
        { "registryId": "planner.quick-task", "weight": 2 },
        { "registryId": "budget.saved-views", "weight": 1 }
      ]
    }
  ]
}
```

A Screen tab is superapp-rendered. Opening, activating, switching away from and closing one are ordinary
tab actions, and no miniapp view is created for it. While a screen tab is active every miniapp view is
hidden, which exposes the chrome's composition; switching to a miniapp tab shows that miniapp's view and
hides the composition. Closing the last tab shows an empty state with one way back to Home, not a
second copy of the miniapp grid.

`desk.apps` is an optional **superapp widget**, not a `SuiteWidget` descriptor: it lives in a superapp table
keyed by registry id and has no capture action or app behind it. It draws the installed-miniapp grid,
the search field, the local catalogue and **Add from a file…**. A new Home does not include it, and the first
launch on an upgraded root removes the old default placement from Home, because the picker and the
catalogue are superapp surfaces rather than a widget the person has to dismiss. Removal happens once; a
person who adds it back keeps it. Superapp widgets are resolved first, so an installed miniapp cannot shadow
`desk.apps`.

App widgets come from `widgets` in each installed miniapp manifest, resolved through
`@suite/screens`'s registry as `<miniapp id>.<widget id>`. The superapp draws the declared title, fields and
resolved settings with its own components; the miniapp supplies data, never DOM. A registry id that
does not resolve is a named placeholder with a sentence, and the placement and its settings stay in
the document. This slice does **not** deliver captures: an app widget says so, rather than offering a
button that cannot work.

**Edit** on Home adds an inline edit surface. Every action has a named button and a key on the
focused widget:

| Action               | Key                     | Button                              |
| -------------------- | ----------------------- | ----------------------------------- |
| Move earlier / later | `↑` / `↓`               | Move earlier, Move later            |
| Smaller / larger     | `←` / `→`               | Size: … cycles `1x1`, `2x1`, `full` |
| Remove               | `Delete` or `Backspace` | Remove                              |

The size classes stay exactly `1x1`, `2x1` and `full`. Adding is a named **Add widget** control fed by
the superapp table and the installed miniapps. The chrome never keeps document state; every action names a
registry id and the main process answers with the new state. Unknown ids and unknown settings survive
editing, saving and reopening.

A row groups two to eight widgets one level deep. Its items declare a `weight`, which is their share
of the row on a wide window; at phone width the row becomes one horizontal, snapping line instead of
squeezing them. The shared `screenLayout` computes both modes, children stay in document order, and a
superapp that cannot draw a row flattens it to a stacked list rather than dropping it. Rows are drawn in
this slice and are not edited inline; their placements and settings survive every flat edit.

The Screens manager exports the current Screen as a `.screen` file and imports one. The file is a Loro
snapshot in a `SUITE-SCREEN` envelope with a canonical header (Screen version, id, name, Home flag and
payload length); the extension is `.screen` and the media type is `application/vnd.suite.screen`.
Export writes through a temporary sibling into the path the person chose. Import validates the
envelope, version and shape before touching the store: a newer file is refused with a sentence that
names the next action, and the existing Screens and Home choice are untouched. A valid import always
adds a new Screen; a colliding id gets a new one, and a file that was Home on the writer's device
becomes Home here.

The screen store writes a snapshot through a temporary file and rename, keeps the previous good
snapshot as `<id>.loro.bak`, and renames an unreadable or oversized file to `<id>.loro.corrupt-<time>`
before starting a fresh Home. It never deletes the only copy and never repairs a newer version by
guessing. The same migration chain runs for a stored snapshot and an imported file, with one fixture
per version in `@suite/screens`.

## Backup

**Settings → Backup** writes one encrypted `.suitebackup` file for the installation. It carries every
superapp document, the miniapp file store, the publisher trust store, consent and revocations, the Screens and
their index, the device key, the theme choice, recents, reminders, the space document and the list of
installed apps. Caches, downloaded miniapp archives, miniapp code, relay state, logs, development files,
locks, temporary files and `*.corrupt-*` copies are left out. The installed-app list is a record for
the person; nothing reinstalls it automatically, and a restore replaces the whole root, so install the
apps again from the catalogue.

A bundle records `superapp: "desk"` and restores only on Suite Desk. Cross-superapp portability is #575 and
S2.8; a Go bundle is refused before any write.

The passphrase is never stored or logged. Restore decrypts and verifies in memory, writes the entries
to a 0700 staging directory beside the data root on the same filesystem, fsyncs them, writes a
pre-restore bundle with its own random key (saved beside it as a `.key` file), writes a recovery marker,
then swaps the staged tree in. A failure before the swap leaves the old root alone; a failure during
it puts the old root back, and a crash between the two renames is undone on the next start from the
marker. The superapp restarts after a successful restore.

The device identity is a separate choice: turning it on replaces this device's key, and turning it off
(or restoring a bundle with no identity) keeps the current key. Two live devices with one identity can
conflict in sync. The adapter is `src/backup.ts`; the codec and the inclusion rule are
`@suite/superapp-policy/backup`. The Settings controls are the shared `MiniappSettings` surface, in both the
inline page and the overlay above a miniapp.

### Reset Suite

**Settings → Backup → Reset Suite** returns the installation to its first-run state. It closes miniapp
views and stops the relay first, then moves `<dataRoot>` to `<dataRoot>.reset-<timestamp>` and creates
a fresh empty root, so the previous tree is still on disk until the new one exists. The fresh root
removes documents, miniapp files, publisher trust and consent, Screens, theme and settings, recents,
reminders, installed apps and the device key; the app code stays. The superapp then relaunches into the
first-run wizard.

The confirmation names the data it removes and a separate acknowledgement gates the destructive
button. A failure returns a sentence and leaves Settings usable; the adapter (`src/reset.ts`) follows
the restore's conservative order, and `.suite-reset-pending.json` undoes a crash between the two
steps on the next start. If the old tree cannot be put back, the superapp closes rather than let a store
flush recreate the root, and the next start restores the old tree. Export a backup first from the
same section when the data matters.

## Command Surface

One superapp-owned input opens over any surface with `Ctrl/Cmd+K` or the **Commands** button. It draws in
the transparent overlay view above the active miniapp, so the miniapp is not hidden for it, and its live
source is one validated IPC proxy back to the main process. It has three modes:

- **Command** lists the superapp's own commands and the commands installed miniapps declare in
  `contributions.commands`. Ranking is deterministic: exact title, then prefix, then keyword, then the
  superapp session's recency, then title. **Clear recents** empties that session list; nothing is written
  to a profile, sent anywhere or keyed to another app.
- **Capture** chooses an app and one of its declared scopes, then sends the typed line to that miniapp.
- **Search** asks each open miniapp that declares a `search` provider and aggregates its opaque result
  ids plus display metadata. The superapp never indexes content and opens a hit through its `suite://`
  link.

A miniapp declares its providers in the one `contributions.providers` list. Each entry is
`{kind, entry, scopes?}` where `kind` is `commands`, `search` or `scopes`, `entry` is the miniapp-side
method, and `scopes` names the ids it serves. An undeclared entry is refused, not called. A miniapp must
also declare the `commands` capability, and the first call asks for that grant at its install tier; a
denial is remembered on the miniapp's card.

Invocation uses `suite:command:*`, a separate scoped channel. The superapp sends
`{commandId, scope, arguments}` — string values only — and the miniapp answers `{ok, message, open?}`.
The superapp parses `open` as a `suite://` link. No document bytes, path or file handle crosses this
channel, and the sender still decides the miniapp. A closed miniapp cannot answer: scope rows come from the
in-memory display-row cache with an age and **Open app to refresh**, and a command asks the person to
open the app. An app or scope this build cannot resolve stays as a named placeholder.

Planner is the first provider. It binds `commands` and `scopes`; `planner.quick-task` captures through
Planner's own parser and document layer, and the `today` and `inbox` scopes return item rows with a
`suite://planner/...` link. Its source is `miniapps/planner/pack/src/provider.ts`.

## The miniapp contract

An installed miniapp is one version directory, `<dataRoot>/miniapps/<id>/<version>/`, holding
`manifest.json` and the files the manifest lists. It arrives as a `.suiteminiapp` archive, which is a zip
whose `manifest.json` is signed. A development miniapp is a plain directory with the same shape under
`builtin-miniapps/` beside the checkout:

```json
{
  "format": "suite.miniapp",
  "id": "welcome",
  "name": "Welcome",
  "version": "0.1.0",
  "entry": "index.html",
  "contractVersion": 1,
  "capabilities": ["documents"],
  "description": "Demo miniapp for the superapp boundary."
}
```

The superapp exposes one global to a miniapp:

```js
window.suite = {
  miniappId,
  containerId,
  info(),
  launch: () => Promise<MiniappLaunchContext>,
  identity: { miniapp: () => Promise<MiniappIdentity>, sign: (bytes) => Promise<string> },
  documents: { list, create, open, save, remove },
  files: {
    list, stat, mkdir, read, write, rename, remove, backup, lock,
    pickOpen, pickSave, importFile,
  },
  setTitle(title),
  openExternal(url),
};
```

`launch()` is asynchronous because it crosses the bridge. It resolves to `{ kind: "launcher" }` for
an ordinary open or `{ kind: "deep-link", url }` when a `suite://` link opened this tab.

The `identity.miniapp` capability gives a miniapp its own key: `identity.miniapp()` resolves to
`{ publisherId, miniappId, algorithm: "Ed25519", publicKey, fingerprint }`, derived by the superapp from
`(publisher id, miniapp id)` and its device key. The device key and the derived secret never cross the
bridge. `identity.sign(bytes)` asks the superapp to sign the miniapp's own data; the signing call refuses a
relay frame, a relay role record and a membership change (S2.6, S4.7). A miniapp without the capability
gets a rejected call. Suite Go derives the key by the same rule from the same `(publisher id, miniapp
id)` tuple, but each superapp keeps its own device key and there is no portable or recoverable identity
yet (S2.8), so a miniapp sees a different public key per device.

The document API requires the `documents` capability; without it, every document call returns
nothing. `documents` is scoped by the sender's container and miniapp id, so the same miniapp in two
containers has two separate document roots. A document id is a name inside that miniapp's root; it is
never a path. `save` writes bytes atomically. The superapp does not parse a document, so the miniapp owns
its format. `welcome` stores a JSON note; `scratch` stores plain UTF-8 text.

Each document is a superapp envelope: magic, envelope version, publisher, miniapp id, document id, schema
version, payload length and a SHA-256 of the payload, then the miniapp's bytes untouched. The superapp reads
the header and verifies the payload hash; it never decodes the payload. Saves are serialized, kept
atomic, backed up as `<name>.bak` and recovered after a crash; a file that does not verify is
quarantined as `<name>.corrupt-<timestamp>` and refused, and a newer envelope or schema is refused
with a sentence naming the file rather than replaced by a fresh document. `list` reports the payload
size, not the envelope size. A file written before the envelope is refused and left as it is.

A miniapp may declare its documents and a migration chain (S6.3). The superapp finds the declaration by id,
proves the chain before it writes, takes one backup and invokes each declared entry with a handle
scoped to that single document; the entry body is miniapp code, and the superapp passes bytes without
parsing them. The declared `version` is the schema version the superapp stamps into the envelope and the
newest it will open; a miniapp that writes one format under many names declares it once with
`mode: "multi"` and the superapp applies it to every name. The envelope's schema version records each
completed step, so a second run invokes no entry and leaves the file unchanged; a failed entry
restores the backup, so the old document stays readable (S6.6). The runner that executes an entry is
injected into `src/documentMigrations.ts`; binding it to a miniapp renderer is not built yet.

A miniapp's blobs live in three content-addressed class stores under
`blobs/<container>/<miniapp>/<class>/<sha256>`: `asset`, `derived` and `cache`. The first-party publisher
keeps that segment; any other publisher's store is `blobs/<container>/<publisher>~<miniapp>/<class>/<sha256>`,
so a migrated publisher starts with no blobs and an existing install is not moved. A manifest store
name declares its class, a read re-hashes the bytes and refuses a mismatch, and clearing the cache
removes only cache. Export writes every asset as its original bytes at `assets/<sha256>` in a
superapp-chosen bundle, records it with its hash and length and verifies every hash, then writes
`manifest.json` last. The miniapp's declared `export` entry runs first through a save handle that cannot
leave the bundle or write the superapp's manifest or assets; a miniapp that declares no export entry is
still exported for its assets with `miniappExport: null` (S6.7, S6.8). The blob stores and export entry
are not bound to a miniapp renderer yet.

The `files` service requires the `files` capability. It is a separate root from `documents`, created
lazily per `(container, miniapp)` at `files/<container>/<miniapp>` and never inside the miniapp's code
directory. Paths are relative and slash-separated; `..`, absolute paths, symlinks and non-regular
files are refused. Writes are atomic and may carry `expectedMtimeMs`; `backup` returns the relative
path of a dated sibling. `lock` returns a `FileLock`, and the superapp releases every lock a tab held
when its view is destroyed. A miniapp without `files` gets a rejected call, not an empty success.

The spike serves `documents`, `files`, `identity.miniapp`, `network`, `recents`, `notifications`,
`relay` and `commands`. A manifest that declares `storage` is refused until the matching service
exists; the shared capability vocabulary is wider than this superapp, and loading a miniapp into a missing
service would only produce buttons that fail.

## Sync and the relay worker

The superapp owns the relay's lifecycle. `src/relaySupervisor.ts` starts `src/relayWorker.ts` as a
`worker_threads` thread with only `--store <dataRoot>/relay --host 127.0.0.1 --port 0`, waits for one
JSON readiness line before it reports sync as available, and applies a bounded restart policy. The
thread runs the relay's own child entry (`services/relay/src/child.ts`), which closes its listener,
console and store before it writes `stopped`; the superapp sends `{"type":"stop"}` before it exits and
terminates the thread after the bound. `build:all` builds `@suite/sync-server` first, and
`SUITE_DESK_RELAY_WORKER` names another entry for a test.

The relay is a thread, never a second copy of the superapp's executable. Under Flatpak the Electron binary
is zypak-wrapped, and a child launched with `ELECTRON_RUN_AS_NODE=1` aborts in zypak
(`DetermineZygoteStrategy: Assertion failed: bus`) because the whitelisted environment has no session
bus; the packaged superapp also fuses `runAsNode` off, so that child could not have run the relay anyway.
A thread is Node code in this process, ships inside the app's asar with its `@suite/sync-server`
dependency, and stays inside the superapp's sandbox.

The superapp chrome shows the state the tray app used to own: on/off, the advertised address, the
certificate fingerprint, the `suite://relay` code, start/stop and the last crash. The relay has no
`documents` grant; the supervisor passes a whitelisted environment and no document path.

A miniapp with the `relay` capability calls `relay.connect({ url, certificateSha256 })`. The superapp opens
the socket only to the relay it supervises, verifies the same pin it shows, and returns a tab-scoped
connection whose `send`, `onFrame`, `onClose` and `close` carry opaque bytes. The superapp never parses a
frame, and a token from one tab cannot be spent by another. Per-document keys, frame verification,
the header index and gap recovery are still S7.2–S7.6 (#304).

External files are the consented half of `files`: the person, not the miniapp, chooses what to open or
where to save. `pickOpen(filters)` and `pickSave(suggestedName)` show a superapp-owned platform dialog
and resolve to a `FileHandle`, or to `null` when the person cancels. The superapp keeps the absolute path
in the main process; the miniapp receives an opaque token and `{ name, size, mtimeMs }`, and `read`,
`write` and `close` spend the token over IPC. A token is scoped to the sending tab's
`(container, miniapp, tab)`; another miniapp or tab is refused, and every handle a tab owns is released
when its view is destroyed, crashes or is replaced.

Filters are data: `{ name, extensions }` with bare lower-case extensions and no dot. A filter name
may not contain a path separator, a glob metacharacter or a drive colon, so it never names a path or
a pattern; invalid filters are refused before the dialog opens. The miniapp-superapp cap (`256 MiB`, exported
as `MINIAPP_FILE_MAX_BYTES`) applies to both reads and writes.

The person chooses the save destination; picking one does not create or truncate it. A new
destination reports `{ name, size: 0, mtimeMs: 0 }`; an existing one reports its current values and
is left untouched. A handle's write
goes to a temporary sibling in the destination's own directory and is renamed over it only on
success. A failed write leaves the previous file in place and removes the temporary file; a
successful write replaces the file rather than truncating it in place. `importFile(handle, name?)`
reads the external bytes and copies them into the miniapp's own `files` root through `MiniappFileStore`,
returning a `FileEntry` whose `path` is relative to that root. It refuses an oversized source and
never returns an external path.

A miniapp's own browser storage (`localStorage`, IndexedDB) is per-miniapp and persistent because every
miniapp has its own session partition. The `storage` capability refers to a separate superapp-provided
key-value service, not to browser storage; that service is not implemented yet.

A miniapp cannot:

- use Node or `require`;
- read another miniapp's documents or files;
- ask for an absolute path or a path outside its own root, or learn the path of a file the person
  picked through the superapp dialog;
- write a download outside its document or file root;
- reach the network without the `network` capability, or hand a link to the OS browser through
  `openExternal` or `window.open`;
- open a window, navigate away from its own origin, or grant itself a permission;
- sign a relay frame, a relay role record or a membership change with its own key;
- install or update another miniapp.

## Security notes

- **Miniapp identity comes from the main process.** The sender's `webContents` id maps to a miniapp and tab;
  the miniapp's own claim about its id is never trusted.
- **Every root is per miniapp and every path is validated.** A document name cannot contain a slash;
  a file path must be relative and may not contain `..`, an empty segment or a control character.
  Both refuse absolute paths before the filesystem is reached. A symlink or other non-regular file
  is refused, and `list` skips one. Backups and temp files use the same file root.
- **The miniapp session denies permissions wholesale.** A miniapp without `network` may load only its own
  `suite-miniapp://` origin; the protocol handler also sets a CSP. A miniapp with `network` may reach HTTPS
  and WSS only, and only it may hand an `http`/`https` link to the OS browser. `openExternal` and a
  miniapp's `window.open` are both refused without the capability; the chrome's own link opener is not
  gated, because it is the superapp.
- **The superapp owns its space document.** It may parse `spaces.loro`; it never parses `.canvas`,
  `.planner`, `.budget` or a miniapp's own bytes.
- **The superapp owns updates.** A miniapp has no IPC to the updater or installer. Miniapp installation is
  user-initiated, superapp-only selectable from a file, and signature-verified before it is extracted.

This is capability-level isolation inside one OS sandbox, not a separate OS sandbox per miniapp. A
compromised superapp can read everything it brokers; a Chromium escape is still a Chromium escape. The
decision record owns that trade.

## What is not built yet

- `identity.miniapp` parity in Suite Go, so a miniapp sees one identity across desktop and mobile;
- app-widget capture delivery (app widgets render their declared fields, but the superapp does not send
  a capture to the miniapp yet);
- per-document keys, relay frame verification, the header index and gap recovery (S7.2–S7.6, #304);
- binding a declared migration, projection or export entry to a miniapp renderer, and any app's own
  migration bodies (the superapp's chain, backup, idempotence and failed-migration path exist and are
  tested);
- backing up `asset` and `derived` blobs, and exposing the blob stores or export over the bridge
  (the stores and the bundle writer exist and are tested);
- a user-visible space document file, export and backup;
- document-first launcher entries and cross-app search across closed miniapps (the Command Surface
  searches open miniapps and cached display rows only);
- tab tear-off and split view (the view tree is ready; the UI is not);
- the remaining miniapp contributions: menus, toolbar and status (commands, search and scopes are
  superapp-rendered now);
- Screen sync across a person's devices (#199; a portable `.screen` file is a manual copy);
- containers and saved spaces in the UI (the space document already carries a space id);
- space-document sync, shared spaces, presence and follow;
- macOS packaging.

## Sample miniapps

These directories load only with `SUITE_DESK_DEV_MINIAPPS=1`; their cards on Home carry a `dev` pill.

- `builtin-miniapps/welcome` — notes, title updates, and three deliberate boundary tests: a blocked `fetch`, a
  refused sibling-path open, and a refused `files` call without the capability.
- `builtin-miniapps/scratch` — one `scratch.txt`, plus a probe that cannot read Conformance's file from another
  miniapp root.
- `builtin-miniapps/conformance` — the `files` service end to end: write/list/read, `mkdir`, rename, backup,
  remove, lock/refuse/unlock, traversal refusals and a cross-miniapp marker.

## Checks

```sh
mise exec -- pnpm --filter @suite/desk exec biome check .
mise exec -- pnpm --filter @suite/desk exec tsc --noEmit -p tsconfig.json
mise exec -- pnpm --filter @suite/desk test
mise exec -- pnpm --filter @suite/desk build
```

`biome.json` lists the ignored paths explicitly (`dist`, `node_modules`, `release`, coverage and
test output) instead of asking Biome to read the ignore file. Biome's git-ignore integration panics on
the workspace's symlinked packages in this checkout; the explicit list is the same set, and a new
ignored directory should be added there too.

The tests cover miniapp manifest discovery and traversal, document scoping, the `files` service's
per-miniapp and per-container isolation, lock ownership, the external surface's filter validation,
token ownership and cancellation, import into the miniapp root, declared-document resolution, a
declared schema version stamped into the envelope, a two-step migration's idempotence and
failed-migration restore, projection refusal before the schema is current, the three blob class
stores and their content addressing, two publishers' blob stores
staying apart under one miniapp id, cache clearing that keeps
assets and derived blobs, export-bundle manifests with a verified hash per asset, the no-export-entry
asset fallback and the save handle's path refusal, catalogue trust and refusal (valid, wrong-key,
tampered and unsigned), the published index's pin and its refusals (tampered, unsigned, wrong
operator, expired, rolled back and broken chain), install from the
catalogue, additive updates,
version-only uninstall and symlink refusal, uninstall planning for open tabs, `suite://` parsing and
refusals, launch contexts, space document open/close/title and persistence, version-1 and version-2
space documents with both tab kinds, Home creation and ordering, the screen store's save, backup and
quarantine, add/remove/move/resize including the keyboard's earlier/later path, unknown widget
placeholders, and the channel names the two preloads spell out by hand. The platform dialog itself
is not exercised: tests use an injected picker, because a native dialog cannot run headlessly. The
Electron window, protocol registration, `open-url`/`second-instance` delivery and the rendered
composition are not exercised headlessly; their pure model and view pieces are, and Budget's miniapp
renderer is mounted in its own suite over a fake `window.suite` rather than in an Electron view.
