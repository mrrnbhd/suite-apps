# Changelog

Written for people, not commits: what you can do now that you could not before, and what changed
underneath enough to matter.

Versions here are Suite Help's own. It ships through Flatpak, so the deployment version follows
this file and there is no AppImage release tag.

## [0.1.12] - 2026-12-06

### Removed

- **The code explorer.** Help no longer indexes the repository or browses modules, tours and
  symbols. The `docs/modules` and `docs/tours` sources were removed earlier, so those views had
  had nothing to show since; the handbook and the developer documentation remain, with the same
  search and the same offline reading.

### Fixed

- **The developer section opens on its real front page.** `/developer` resolved to the developer
  README instead of `docs/README.md`, which made the root page unreachable from the reader.

## [0.1.11] - 2026-12-04

### Changed

- **The pack carries the current shared runtime and chrome.** No new Help feature; the patch keeps the signed archive in step with the shared packages so the catalogue can publish it beside the other packs.

## [0.1.10] - 2026-12-03

### Fixed

- **Help's handbook and explorer find their data on Suite Go.** The pack asked for
  `/data/docs.json` and `/data/handbook-search.json`, which on Go resolved to the host root and
  404'd. Every generated data file now resolves beside the pack entry, so the same archive reads
  the handbook index, the search index and the explorer tree on Desk and Go.

## [0.1.9] - 2026-12-01

### Changed

- **Help's handbook draws on the shared frame.** The reader's header, contents rail, on-this-page list and phone drawer are the shared shell's instead of a second copy of them, so the page tree is a drawer at tablet width and a permanent rail at desktop width. The phone keeps its own contents drawer, and the reading column keeps the width it had.
- **The explorer gives its navigator to the shell at tablet width.** It was already a drawer in that band; the drawer is now controlled by the explorer, so choosing a page closes it instead of leaving it over the content, and the row-resize handle is desktop-only so a drawer no longer offers to resize a column it is not.

## [0.1.8] - 2026-12-01

### Changed

- **Help is rebuilt from today's tree.** The pack is a snapshot of the repository, so the cross-app
  interop and portable identity pages, and an explorer index that matches the source, change the
  archive again. The 0.1.7 archive stays published and installable.

## [0.1.7] - 2026-11-27

### Changed

- **Help is rebuilt from today's tree.** The pack is a snapshot, so the catalogue catch-up fix and
  the release notes that describe it change the archive again. The previous versions stay
  published and installable.

## [0.1.6] - 2026-11-27

### Changed

- **Help is rebuilt from today's tree.** The pack embeds the repository snapshot — the handbook
  pages, the explorer index and the code notes — so a release that changes the repository changes
  the pack even when Help's own code does not. This version carries the UI inspirations page and an
  explorer index that matches the source; the previous version's archive stays published and
  installable.

## [0.1.5] - 2026-11-27

### Changed

- **Help fits the host's bar.** When Suite Desk is drawing the window, Help publishes its sections
  into the host's menu bar and no longer draws a second header of its own. Opened outside a host it
  keeps its own bar. The pack's bytes changed, so the signed catalogue gets a new version.

## [0.1.4] - 2026-11-26

### Added

- **Help fits a phone.** At phone width the explorer's navigator opens as a drawer and closes back
  to the page a person was reading; above the breakpoint the desktop navigator stays in the shell.

### Changed

- **Help owns its renderer and documentation generator.** The explorer, handbook reader and index
  generator build from the pack's own source, so the pack and the frozen desktop app compile one
  copy.

## [0.1.3] - 2026-11-24

### Added

- **Help is mobile-ready.** The pack now declares `desktop` and `mobile`, so Suite Go can install it:
  it asks for no host capability and reads only its own archive. The build also writes a card
  sidecar with Help's own headset mark, its one-line description and shelf order 4.

- **Help is a pack.** The same explorer and handbook now build as a signed `.suitepack` for the
  Suite host, with the generated index and compiled documentation pages inside the archive. The
  pack asks the host for no capability: it reads only its own bundle, and hash routes keep Browser,
  Modules, Tours and the handbook working from one entry file.

## [0.1.2] - 2026-11-21

### Changed

- **A smaller install and faster updates.** The Flatpak ships one locale instead of 55,
  production files drop source maps, declarations and test fixtures, and static deltas make
  an update a delta instead of a full download.

### Fixed

- **Handbook links stay in Help.** A link between two pages now opens the handbook route
  (`/handbook/…`) instead of the retired `/docs/…` URL, including a link whose label wraps across
  lines. Links that leave `docs/` open GitHub, as before.
- **The app manifest reports the version it ships.** `suite.app.json` follows `package.json`, so
  Start's card reads 0.1.1 rather than the stale 0.1.0. A unit test now compares the two.

## [0.1.1] - 2026-11-21

### Added

- **Help wears the suite's theme.** The reader now offers the shared presets and a
  Brightness control — System, Light or Dark — in both navigator footers, remembered per device as
  `suite.theme`, instead of carrying a second neutral palette of its own. The Fumadocs tokens map
  to the suite roles, and Shiki follows the resolved light or dark mode.

### Changed

- **One mark for Help everywhere.** The app, the window frame, the packaged icon and the Flatpak
  entry all use the headset on the hub's ink tile that Start already shows on its card.

## [0.1.0] - 2026-11-21

### Added

- **The documentation reader is an app.** Suite Help ships the Browser, Modules and Tours explorer
  and the Handbook as one local-first Electron app. It runs from a static build over
  `suite-help://app/`, needs no checkout or server, and installs through Flatpak.
- **The handbook keeps the Fumadocs look without the Next stack.** The pages under `docs/` are
  compiled by Fumadocs MDX and read through the Fumadocs headless source loader in React Router.
  Search runs over a generated index, so it works offline.
