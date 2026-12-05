<p align="center"><a href="https://suite.run"><img src="docs/assets/suite-icon.png" alt="Suite" width="96" height="96"></a></p>

# Suite

Suite is a local-first superapp. **Suite Desk** is the superapp on your computer; **Suite Go** is the superapp
on your phone. Canvas for boards, Planner for days, Budget for money, Help for the handbook: signed
miniapps that share one place, and every document they open is a file you own. Share a board or a plan
with the people you choose, and it stays your file. There is no account, no ads, no telemetry and no
server this project operates: copy a document, back it up, open it offline. Read
[`PRODUCT.md`](PRODUCT.md) for the product definition and [`DESIGN.md`](DESIGN.md) for the design
contract.

<!-- The brand asset is the Suite Desk app icon, promoted in #411. -->

> **Alpha.** Suite Desk is alpha and Suite Go is v0. Linux x86_64, Windows x64 and Android arm64 are
> the published targets. Keep documents somewhere you back up.

## Install

Install Suite Desk on Linux or Windows, or Suite Go on Android. Add the signed Flatpak remote once,
then install the stable release:

```sh
flatpak remote-add --user --if-not-exists --from suite https://flatpak.suite.run/suite.flatpakrepo
flatpak install --user suite run.suite.desk
```

Suite Go is not a Flatpak: download `suite-go.apk` from the stable release page and
`adb install -r -t suite-go.apk`. The Flatpak remote is the update path (`flatpak update --user`);
[Channels](./docs/developer/reference/channels.md) says what each channel promises.

On Windows, download the installer from the row for the channel you want below; stable is the one to
keep. The installer is unsigned, so SmartScreen warns on the first run. Stable, nightly and preview
have no auto-update; the slop installer checks its release page for a newer slop build and installs
it after a confirmation.

The tables below are generated from the channel model. They name the install command and the page
shape, not a version or a live pre-release tag: `package.json` owns the version (D6.4) and pruning
removes old pre-release pages. Run `node scripts/release-status.mjs --write` after a channel change;
it reads `gh release list` and the release's assets and rewrites both this block and `RELEASES.md`,
and `--check-readme` fails when either drifts.

<!-- BEGIN generated:channels (scripts/release-status.mjs; do not edit by hand) -->

### Release

| Channel | Suite Desk (Linux) | Suite Desk (Windows) | Suite Go | Page |
| --- | --- | --- | --- | --- |
| `stable` | `flatpak install --user suite run.suite.desk` | [Suite-Desk-Setup.exe](https://github.com/mrrnbhd/suite-apps/releases/latest/download/Suite-Desk-Setup.exe) | [`suite-go.apk`](https://github.com/mrrnbhd/suite-apps/releases/latest/download/suite-go.apk) | [`suite-<date>`](https://github.com/mrrnbhd/suite-apps/releases/latest) |

### Pre-Release

| Channel | Suite Desk (Linux) | Suite Desk (Windows) | Suite Go | Page |
| --- | --- | --- | --- | --- |
| `preview` | `flatpak install --user suite run.suite.preview.desk//preview` | `Suite-Desk-Preview-Setup-<version>-preview.exe` on that page | `suite-go-preview-<version>.apk` on that page | `suite-preview-<date>` |
| `nightly` | `flatpak install --user suite run.suite.nightly.desk//nightly` | `Suite-Desk-Nightly-Setup-<version>-nightly.exe` on that page | `suite-go-nightly-<version>.apk` on that page | `suite-nightly-<date>` |
| `slop` | `flatpak install --user suite run.suite.slop.desk//slop` | `Suite-Desk-Slop-Setup-<version>-slop.exe` on that page | `suite-go-slop-<version>.apk` on that page | `suite-slop-<date>-<revision>` |

<!-- END generated:channels -->

On Linux and Android each channel installs beside the others, so a `preview` build and the `stable`
one can both be installed. On Windows the installers, shortcuts and runtime data roots sit side by
side too: stable keeps `%APPDATA%\Suite Desk` and each pre-release writes its own channel root, so two
Windows channels do not share data. Suite Go is not a Flatpak: download the channel page's APK and
`adb install -r -t`. The rolling
[`suite-<date>` release](https://github.com/mrrnbhd/suite-apps/releases/latest) is the
GitHub mirror; the signed remote is the update path.

## Apps and miniapps

A miniapp is a small signed app for one job. The superapp checks who made it and that every file is the one
they signed before it runs, gives it its own space, and lets it do only what it asks for. A miniapp draws
its own content; the superapp owns the window chrome and carries your files without reading them. Canvas,
Planner, Budget and Help are the miniapps today.

Behind that promise are [the superapp specification](docs/spec/superapp.md) and its
[ledger](docs/spec/ledger.md), which says what the code already does. [The miniapp
model](docs/developer/explanation/miniapp-model.md) explains what is borrowed from WeChat and the W3C MiniApp
work, and where Suite differs.

## Documents

A document is a file you own. Suite hands it to a miniapp without giving the app your file system:
each app sees only the documents it is allowed to open. Copy it, back it up, open it offline.
Nothing here has an account or a hosted copy.

## State

Desk is alpha: Home, the catalogue, install, update, remove and `suite://` links work; some parts are
still being built. Go is v0: Scratch proves capture and the document handoff, Canvas is a
placeholder, and an installed miniapp appears on home.

[Status](./docs/developer/reference/status.md) has every subsystem, including the parts that are not built.

## Build

Node and pnpm are pinned in `package.json`; `mise exec --` resolves both.

```sh
mise exec -- pnpm install
mise exec -- node scripts/gate.mjs               # every row, in dependency order
mise exec -- node scripts/gate.mjs --only desk
mise exec -- node scripts/gate.mjs --fresh       # prove the commit, not the working tree
```

A pull request runs the rows its diff can break; `main` runs the prelude, the merge queue proves the
exact SHA, and the nightly keeps the full gate. Read [Commands](./docs/developer/how-to/commands.md) before
running a heavy check.

## Documentation

`mise exec -- pnpm docs:dev` starts Suite Help's dev server, the offline reader. It shows the
handbook, the developer documentation and a code explorer over one index. The check path is
headless: `docs:check`, `docs:index:check` and `docs:build`.

Start at [docs/README.md](docs/README.md): the [handbook](docs/handbook/README.md) for a person
using Suite, the [developer documentation](docs/developer/README.md) for a person changing it, and
the [specification](docs/spec/README.md) for the normative contract.

## Contributing

Read `AGENTS.md` at the root and the owning app's `AGENTS.md` before editing. Shared packages are
`workspace:*`; a change that needs a sibling app edited is a coordination, not a side effect.
Start with [CONTRIBUTING.md](CONTRIBUTING.md) for the branch, commit and verification rules.

Report a vulnerability privately through [SECURITY.md](SECURITY.md). Accessibility has its own
[statement](ACCESSIBILITY.md) and a report path.

## Licence

MIT, © Suite contributors.
