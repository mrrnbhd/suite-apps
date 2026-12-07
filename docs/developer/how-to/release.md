---
audience: developer
---

# Package and release

The suite ships a Flatpak for the Linux desktop superapp, signed miniapps from the miniapp catalogue, and a
release-signed APK for Suite Go. Each app keeps its own version and release notes; the root owns the
gate and the publishing paths.

## What a release is

A desktop release is a Flatpak deployment on the signed OSTree remote, built from a commit the gate
has proven, with a changelog section for the version in the app's `CHANGELOG.md`. Windows ships an
unsigned per-user installer attached to the same rolling release; stable also attaches the same
bytes as `Suite-Desk-Setup.exe`, the version-free name the release tables link through
`releases/latest`. Suite Go's release is a release-signed APK attached to the rolling Suite release,
on the stable or a pre-release channel. The relay is retired as a shipped app; the signed remote
keeps its last ref and no new build is published.

There is no app update feed, AppImage, Arch package or second copy to roll back to. For the desktop
apps, Flatpak owns the deployment and the remote is the update channel.

## The release workflow

`.github/workflows/release.yml` is one workflow of staged jobs. `prove` reads the nightly proof for the
exact commit. `windows` builds and smokes the installer in parallel. `build` packages and signs the
Flatpak, the APK, the SBOM, the release manifest and the catalogue index, and attests them. `publish`
attaches everything to the drafts, publishes the remote and the index, verifies a clean install, and
flips the drafts. Every stage hands the next an artifact, so `gh run rerun <run-id> --failed` retries a
failed `publish` without repeating the build, and the run summary names the failed stage with that
command. An `approval` job sits between `prove` and `build` for preview and stable.

## Desktop apps

Run the local build first:

```sh
node scripts/flatpak.mjs --app canvas
```

That builds the unpacked tree, exports it to `~/suite-flatpak/repo`, signs the repository summary with
the store key, adds the remote and installs. The export also writes static deltas
(`--generate-static-deltas`), so an update from the previous build fetches the objects that changed
rather than the whole ref. `--no-build` reuses `release/linux-unpacked`; `--no-install` publishes
without touching the client.

Publish the same repository. The public store is the path people install from:

```sh
node scripts/flatpak-remote.mjs --target s3              # dry run: every aws command
node scripts/flatpak-remote.mjs --target s3 --publish    # upload, then invalidate CloudFront
```

`--target s3` reads `SUITE_FLATPAK_S3_BUCKET` and `SUITE_FLATPAK_CLOUDFRONT_DISTRIBUTION` (or
`--bucket` and `--distribution`), and refuses to publish without them or when `aws` is not on `PATH`.
The dry run prints every `aws s3 sync`, `aws s3 cp` and `aws cloudfront create-invalidation` command
and runs none of them. A publication first merges the refs already on the bucket into the repository
it built, then signs a summary naming every channel, verifies it, writes the `.flatpakrepo`, and
uploads the same bytes; it never builds a second repository. A summary that lost a merged ref refuses
before any upload, and a first publication has nothing to merge.
[Channels](../reference/channels.md#one-summary-names-every-channel) records the
rule, the appstream caveat and `--no-merge-published`.

A pipeline that built the repository in an earlier step names it instead of relying on the default:

```sh
node scripts/flatpak-remote.mjs --target s3 \
  --from-repo "$SUITE_FLATPAK_REPO" \
  --commit-file .dev/release/flatpak-commits --publish
```

`--from-repo` falls back to `SUITE_FLATPAK_REPO` and then `~/suite-flatpak/repo`, so a run that
built the repository this time needs no extra flag. `--commit-file` is written after this run signs
the summary and before the upload: one `<commit>  <ref>` line for each app ref on the published
branch. The summary is re-signed by the publish, with the same key and the same semantics; the
commits are not rewritten, so attest the commit file rather than the signed summary. The file is
written before the upload starts, so a failed upload leaves behind the commits the run tried to ship.

The cache rule follows from the names. The content-addressed trees (`objects/**`, `refs/**`,
`summaries/**`, `deltas/**`, `delta-indexes/**`) sync with
`Cache-Control: public,max-age=31536000,immutable` and no `--delete`, because an old object or delta
is harmless. The summary and the `.flatpakrepo` change on every publication, so they are copied with
`Cache-Control: no-cache` and CloudFront invalidates only those paths afterwards.
[`channels.md`](../reference/channels.md) names the files and the exact
invalidation paths.

`suite-dev` remains the local test remote, at `http://10.28.20.200:8088/`:

```sh
node scripts/flatpak-remote.mjs --target lan --publish
```

The publish refuses a dirty tree or a HEAD that `.dev/gate-status.json` does not prove. It publishes
the repository the local flow built; it never builds a second one. Publication copies bytes and
commits nothing, so the gate proof stays on HEAD.

## Pre-release channels

A pre-release is a build of the same app on the `slop`, `nightly` or `preview` branch. On Flatpak it
is a different install, not just a different build: each channel has its own id —
`run.suite.slop.<app>`, `run.suite.nightly.<app>` or `run.suite.preview.<app>` — and its own data
root. On Windows the installer, app id, shortcut and runtime data root are channel-scoped too:
`package-windows.mjs` writes the channel into the packaged app metadata, and the superapp names itself
"Suite Desk" on stable or "Suite Desk Slop", "Suite Desk Nightly" or "Suite Desk Preview" on a
pre-release before Electron resolves `userData`. Stable keeps `run.suite.<app>`, so stable, slop,
nightly and preview can all be installed at once. Slop's Go id is unchanged and its Desk id is
`run.suite.slop.desk`; nightly and preview moved from the shared `run.suite.slop` id, so an existing
nightly or preview install reinstalls once under the new id. No pre-release data is migrated.

```sh
node scripts/flatpak.mjs --app desk --channel nightly
node scripts/flatpak-remote.mjs --target s3 --channel nightly --publish
```

A pre-release build is only for the superapp now. Canvas, Planner, Budget and Help have no pre-release
build at all: their Flatpak builds are retired and their signed miniapps carry the versions instead.

Slop is the exception that does not wait for a person: an operator dispatches `release.yml` with
`channel: slop` after a superapp change lands on `main`, and that publishes the tip with the merge queue
as its proof. The workflow builds the Desk superapp on `--channel slop` (`run.suite.slop.desk//slop`),
the Suite Go slop APK, and the slop Windows installer, then writes the page.
It runs no fresh gate, e2e, clean install, SBOM,
attestation or miniapp index; the page says **merge-queue-proven, not full-gate-proven**. Its tag is
`suite-slop-<YYYY.MM.DD>-<sha7>`, the APK is `suite-go-slop-<version>-<sha7>.apk` and the Windows
installer is `Suite-Desk-Slop-Setup-<version>-slop.exe`. The seven
newest slop pages are kept, a second run for the same commit is a no-op, and stable refs and Latest
are never moved. [Channels](../reference/channels.md#slop-publication) states the promise.

The pre-release branch is published on the same signed remote; the stable refs are not rewritten. See
[Channels](../reference/channels.md#pre-release-channels) for the identity and the
desktop-entry rule.

## GitHub releases

GitHub shows one "Latest" release per repository, so this repository has one rolling Suite release
tagged `suite-YYYY.MM.DD` and marked Latest. It names the superapp rows, each with its current
version, channel, maturity and install: a `flatpak install` command for Suite Desk on Linux, the
unsigned installer for Suite Desk on Windows, and the APK asset for Suite Go. The body puts the two
Desktop rows in one **Desktop** table and Go in a **Mobile** table; the SmartScreen and update caveat is
a note under the Desktop table, and it differs by channel: stable, nightly and preview install a newer
build by hand, while slop checks its own release page. A miniapp carries a signed version and has no release page,
and per-app releases are retired.

On stable, the Desktop table's Windows row links
`releases/latest/download/Suite-Desk-Setup.exe` once the release carries the alias. Until then it
links the versioned installer, so the current Latest page never advertises a dead alias URL; the next
publication adds the alias and the next generated table switches to it automatically. The README's
stable Windows cell follows the same rule, but links the Latest release page until the alias exists
because the README restates no version. A pre-release names its versioned installer on its own page
(`Suite-Desk-<Channel>-Setup-<version>-<channel>.exe`) and has no stable alias; slop's is
`Suite-Desk-Slop-Setup-<version>-slop.exe`. Every channel has a Windows row, so no Desktop table
falls back to the Linux-only form.

Every note names the channel the release was published from — `stable`, `nightly`, `preview` or
`slop` — separately from the product maturity, so a `stable`-channel build can still be `alpha`. A
channel belongs to a superapp; a miniapp carries a signed version, not a channel. A slop page also names
its commit and says it is merge-queue-proven, not full-gate-proven.

The rolling body also carries an **Artifacts** section when `.dev/release/release-manifest.json`
exists. It names the Flatpak's OSTree commit, its id and branch, the bundle's SHA-256, the APK's
SHA-256, the Windows installer's SHA-256, a link to the manifest asset on the release page, and a
paste-able block to check a download: `sha256sum -c <apk>.sha256`, then `flatpak install --user suite
<id>` and `flatpak info <id>`; on Windows, `Get-FileHash .\Suite-Desk-Setup.exe -Algorithm SHA256`
when the release carries the stable alias, or the versioned file name until it does. The numbers are
read from the manifest, never re-hashed here. They are final in a draft: the
bytes are built and attached before publication, and `--publish` only locks them. A local `--write`
run has no manifest, so it omits the section instead of inventing digests; `--manifest <path>` names
a manifest somewhere else.

Both come from the versions already in the repository. The script reads `package.json` and the
`## [version] - YYYY-MM-DD` section of the changelog, refuses a version with no section or a date
that is not a real calendar day, and does nothing to GitHub by default. Pass one of `--draft`,
`--publish`, `--write` and `--dry-run`; they are modes, not flags to combine:

```sh
mise exec -- node scripts/release-status.mjs             # dry run: every command and body
mise exec -- node scripts/release-status.mjs --draft     # create or update the draft
mise exec -- node scripts/release-status.mjs --publish   # publish the draft, then write RELEASES.md
mise exec -- node scripts/release-status.mjs --write     # refresh RELEASES.md and the README tables
mise exec -- node scripts/release-status.mjs --check-readme
                                                        # fail when either generated table drifts
mise exec -- node scripts/release-status.mjs --draft --channel preview
                                                        # suite-preview-<date>, prerelease
mise exec -- node scripts/release-status.mjs --draft --channel slop \
  --revision "$(git rev-parse --short=7 HEAD)"
                                                        # suite-slop-<date>-<sha7>, prerelease
mise exec -- node scripts/release-status.mjs --prune --channel nightly --keep 14
                                                        # delete older nightly releases
mise exec -- node scripts/release-status.mjs --prune --channel slop --keep 7
                                                        # keep the newest slop builds
```

Stable publishes `suite-<date>` and is the repository's Latest release. A pre-release channel
publishes its own `suite-<channel>-<date>` release, marked *pre-release*; it never moves Latest, and
the stable release body links the newest preview and nightly pages. Stable's tag is the newest
changelog date — the snapshot the body names — while a pre-release tag is the day it is published in
UTC (`suite-nightly-2026.11.23`), even when no app version changed. The body still says "This is the
2026-11-22 build", because the snapshot is what the release contains. Slop adds the commit:
`suite-slop-2026.11.23-abc1234`, and its APK is named for the same commit. A slop run without
`--revision` refuses, because the commit is what keeps two builds of one day apart.

Publication is two phases because a published GitHub release is immutable: its tag, assets and body
lock at publication. The order is draft → attach assets → publish.

1. `--draft` creates the rolling release as a draft, with its body and tag plan. Rerunning it
   updates the same draft, so it is idempotent; a target that is already published is refused, not
   edited, so the run stops before its assets would upload into an immutable release. It never
   writes `RELEASES.md`.
2. Attach the artifacts the release carries while it is still a draft. For Suite Go that is
   `node scripts/android-release.mjs --upload <apk>`; `--publish` builds the APK and attaches it in
   one step.
3. `--publish` refreshes the draft body from the assets it now carries, publishes it with
   `gh release edit --draft=false`, and writes `RELEASES.md` with real links.

`--publish` only flips a draft, so it cannot clobber a published asset or body. A release that is
already published is immutable and is skipped with a message naming it. A version with no draft is
refused instead, because publishing it would attach nothing: run `--draft` first. `--publish` writes
`RELEASES.md` from the state GitHub has after the run, so repeating it once the release is out
refreshes the page and changes nothing on GitHub.

There is one release per tag. A second nightly or preview publication on the same day needs `--date`
with another day, because the earlier `suite-<channel>-YYYY.MM.DD` tag is already published and cannot
be reused; on stable `--date` also sets the snapshot date the body names, while a pre-release keeps
its newest-changelog snapshot. A slop rerun for the same commit is a no-op instead: the tag already
names the commit, so the run stops before building and never moves the tag. A new merge gets a new
`sha7`. `--draft` refuses by name when the tag it would draft already exists and is published: a skip
would send the caller's asset upload into an immutable release, so a same-day nightly or preview
rerun must pass `--date`.

A missing tag is created at HEAD, the commit the body describes; an existing tag is never moved.

[`RELEASES.md`](../../../RELEASES.md) is the human mirror of the Latest release. `--write` and
`--publish` write it; `--draft` does not. It lists the superapp rows and carries no per-app release
links or **pending** rows. `--write` needs no tag plan, so it succeeds on a checkout where no per-app
tag exists. It does need an authenticated `gh`: it reads `gh release list` and the release's assets.
Before the release exists the page names the snapshot but no tag link, and says the APK and installer
are not uploaded yet; once the release is published it links the tag and the artifacts. A page that
still links an older release, or still says it is unpublished after the release is out, is stale. The
same run also refreshes the README's generated Release and Pre-Release tables, so the two human pages
come from one read of the tree.

`node scripts/release-status.mjs --check-readme` fails when either page's generated tables differ
from what `--write` would render: the README block, and the channel, Desktop and Mobile tables in
`RELEASES.md`. It reads the published assets when `gh` is available, so it requires the alias exactly
once the release carries it; without `gh` it accepts either the alias or the versioned fallback. It
runs in the gate's scripts row and the pull-request `fast` job, and `.github/workflows/release.yml`
runs it before `--draft`, so a stale table cannot reach a release.

The signed Flatpak remote above remains the update path. GitHub Packages is not used for the
Flatpaks.

## Release Suite Desk (the superapp)

Suite Desk is the desktop superapp and the first row of the rolling release's Desktop table. One command runs
its publish sequence in the order that keeps every artifact on a commit the gate proved:

```sh
mise exec -- node scripts/release-suite.mjs --publish                 # the public store
mise exec -- node scripts/release-suite.mjs --target lan --publish    # the suite-dev fallback
```

It runs, in order: `node scripts/gate.mjs --fresh`; `pnpm --filter @suite/desk package:dir`;
`node scripts/flatpak.mjs --app desk`; `node scripts/flatpak-remote.mjs --target s3|lan --publish`;
`node scripts/release-status.mjs --draft`; `node scripts/android-release.mjs --publish`, which attaches
the APK to that draft; `node scripts/release-status.mjs --publish`, which publishes the draft and
writes `RELEASES.md` with the APK link.

`--target s3` is the public store and the update path people install from; it reads its own bucket,
distribution and credentials inside `flatpak-remote.mjs`, and `release-suite.mjs` passes only the
target. `--target lan` publishes the same repository to the `suite-dev` test superapp, which is the
fallback when the store is not reachable. `--skip-gate` reuses the existing proof, and `--skip-apk`
leaves the APK steps out for a desktop-only release.

Without `--publish` the command is a dry run: it prints every step and passes `--publish` to no
child, so nothing is built, signed, uploaded or written. A publish refuses unless
`.dev/gate-status.json` names HEAD, says `ok`, came from a clean `--fresh` export and is not an
`--only` run. `--skip-gate` does not waive that rule; it only avoids running the gate again. The
sequence prints the install lines for `run.suite.desk` and the APK path and alias at the end.

## Suite Go (Android)

Suite Go's artifact is an APK attached to the rolling release. The rolling release is drafted first,
the APK is attached to the draft, and only then is the release published:

```sh
mise exec -- node scripts/release-status.mjs --draft     # draft the rolling release
mise exec -- node scripts/android-release.mjs --publish  # build and attach the stable APK to the draft
mise exec -- node scripts/android-release.mjs --channel slop \
  --revision "$(git rev-parse --short=7 HEAD)" --publish
mise exec -- node scripts/release-status.mjs --publish   # publish the draft and write RELEASES.md
```

The order is the point: an asset cannot be added after a release is published. Until the stable APK
is attached, the Go row names the file instead of linking it and the draft body says the APK is
attached during the same promotion. `--publish` re-renders the body from the draft's assets before it
flips the draft, so the published page links the download. Running `--draft` again after publication
skips the released page with a message rather than editing it.

`--channel` accepts `stable` (the default), `slop`, `nightly` and `preview`, and names the channel
the note reports. The stable asset keeps `suite-go-<version>.apk` and the `suite-go.apk` alias, so
`https://github.com/mrrnbhd/suite-apps/releases/latest/download/suite-go.apk` always
names the newest stable build. A pre-release is `suite-go-<channel>-<version>.apk` and has no stable
alias; a slop build adds the commit (`suite-go-slop-<version>-<sha7>.apk`) and requires `--revision`.

A release build is signed by the key at `~/.config/suite/keys/suite-go-release.jks`, and the script
verifies the APK's certificate against the pinned fingerprint before it uploads anything. `pnpm
android:key status` answers the same question by hand. The debug keystore is the dev loop only: it
is a different signer, so it cannot update a release install.
[Suite Go's README](../../../superapps/go/README.md#install-the-apk) states the install path, and [Android
notes](./android.md#release-signing-and-channels) own the channels, the
`versionCode` rule and the keystore.

A pipeline that already built and attested the APK uploads those exact bytes with `--upload`:

```sh
mise exec -- node scripts/android-release.mjs --upload .dev/release/suite-go-0.1.0.apk --publish
mise exec -- node scripts/android-release.mjs --upload "$APK" --channel slop \
  --revision "$(git rev-parse --short=7 HEAD)" --publish
```

The upload path never runs Gradle and never reads the keystore. It checks the APK's certificate
against the pinned release certificate, reads the package id and version name from `aapt`, and
stages the same bytes under the asset name, writing the checksum into `superapps/go/.dev/release`. The
package id names the channel — `run.suite.nightly.go` is nightly — so `--channel` is optional and is
checked against both the package id and the version name suffix when passed. Without `--publish` the
command verifies the APK and prints the upload only, like the build path.

An `--upload` publish needs a draft rolling release. A published release is refused because its
assets are locked; `--allow-published` is the explicit exception, and only for a repository that has
not enabled immutable releases. An unknown immutability state is refused rather than guessed. The
build path (`--publish` without `--upload`) still builds and uploads in one step for a workstation,
and re-hashes the staged APK immediately before the upload so the bytes sent are the bytes it
checked.

## Suite Desk (Windows)

The Windows artifact is an unsigned NSIS installer for x64, built from the same commit and channel
as the Flatpak. It has a channel-scoped application identity, Start-menu entry, installer file name
and runtime data root: `run.suite.desk`, `Suite-Desk-Setup-<version>.exe` and `%APPDATA%\Suite Desk`
on stable, or `run.suite.<channel>.desk`,
`Suite-Desk-<Channel>-Setup-<version>-<channel>.exe` and `%APPDATA%\Suite Desk <Channel>` on `slop`,
`nightly` and `preview`. The installers and shortcuts therefore sit side by side, and so do their
profiles.

`package-windows.mjs` passes the channel as `-c.extraMetadata.suiteChannel=<channel>`, which the
build writes into the packaged app's own `package.json`. At startup the superapp reads that marker from
`app.getAppPath()` before setting the app name, so `app.getPath("userData")` becomes the channel's
folder; stable keeps the shipped "Suite Desk" name and its current root, and a pre-release starts at
its channel root with no migration. On Linux, and in a checkout, the name stays "Suite Desk".

Build it on Windows (or the Windows runner) after the shared libraries:

```sh
node superapps/desk/scripts/package-windows.mjs --channel stable
```

### What the Windows lane proves, and what it does not

Every Windows publication runs the same three checks, and nothing more:

- **It packages.** `package-windows.mjs` builds the NSIS installer for the channel; the job fails if no
  `*Setup*.exe` appears, so a packaging break cannot reach a release.
- **It installs and starts.** The installer runs silently into a temporary directory, the installed
  `suite.exe` launches, and the job fails if it exits within ten seconds. That catches a missing
  native module or a crash on first paint; it does not exercise the window after that.
- **It reaches the catalogue and the update path.** `windows-smoke.mjs` fetches the published catalogue,
  verifies it against the pinned operator key, downloads and installs an archive, installs a second
  version over the first, and exercises the update-feed decision, using the built modules and a local
  server. A Windows build that cannot resolve or update a miniapp fails before it is attached.

What it does not prove: tray behaviour, file-association handling, DPI and multi-monitor layout,
sleep/resume, or an upgrade installed over a previous version. Those are a person's Windows pass, not
a lane. There is no Windows ARM64 lane; the artifact is x64 only.

### Size

One measured installer, from the published assets:

| Channel | File | Bytes | Size |
| --- | --- | --- | --- |
| stable | `Suite-Desk-Setup-<version>.exe` | 120,007,007 | ~114 MiB |
| nightly | `Suite-Desk-Nightly-Setup-<version>-nightly.exe` | 129,302,000 | ~123 MiB |

The installer is unsigned, so SmartScreen warns on first run; the download pages and the release
notes say that next to the link. Nightly is larger because it carries its channel marker and the
newer shared packages; a size that grows without a matching version change is worth a look, not a
blocker.

`.github/workflows/release.yml` runs the same command in its `windows` job for every stable, nightly
and preview publication. That job installs the NSIS package silently, launches the installed app for
ten seconds, runs the miniapp-catalogue and update-feed smoke, writes the installer's `.sha256`, attests
the bytes and uploads them for the build job.
The build job adds the digest to `release-manifest.json` with `--windows`; the publish job attaches
the installer and the checksum to the draft before publication, and the notes name the file.

Slop uses the same `windows` job in `.github/workflows/release.yml`, dispatched with `channel: slop`.
It runs the same `package-windows.mjs --channel slop` and the same
silent install and ten-second launch smoke, then the miniapp-catalogue and update-feed smoke, writes the
checksum and uploads the artifact; the slop
publish job attaches `Suite-Desk-Slop-Setup-<version>-slop.exe` and its `.sha256` to the slop draft.
Slop keeps its narrower proof boundary: no fresh gate, no SBOM and no attestation.

A stable publication also copies the same bytes to `Suite-Desk-Setup.exe` on the draft, the
version-free alias the Desktop table links through `releases/latest`. It writes
`Suite-Desk-Setup.exe.sha256` beside the alias, so the checksum names the file the table links. The
versioned file stays the published name and keeps its own `.sha256`; the alias exists only on stable,
so a pre-release download cannot be mistaken for it. The alias is a copy, not a second build: it is
never hashed into the manifest or attested separately.

There is no Authenticode certificate yet, so Windows SmartScreen warns on first run. Stable, nightly
and preview have no app auto-update. A packaged slop build checks its own release page and installs a
newer `Suite-Desk-Slop-Setup-*.exe` after verifying its `.sha256` and asking for a restart; the
installer stays unsigned. The release notes, the artifact README and
[Platforms](../../spec/platforms.md#4-build-and-deploy) say so. The local `release-suite.mjs` command
stays the Linux/APK workstation flow; Windows is built and published by the release workflow.

## The relay

The relay is not a shipped app any more (#315). There is no new `run.suite.sync` build and no release
of its own: the signed remote keeps the last published ref, and the superapp is the surface that will run
and show it. Its app and Flatpak build path are gone, so there is no local reproduction command and no
manifest: a channel would have been a second mailbox on the same data. The `sync-v<version>` tarball
releases it used to ship are retired; [Leave a relay
running](./leave-a-relay-running.md) has the operation guide. The build is not published; the superapp
seam that takes the relay over is
[decided in Decisions](../reference/decisions.md#retiring-the-sync-tray-app-315).

## The miniapp catalogue

The release lane builds every miniapp from the tree, then `scripts/release-index.mjs` signs one
catalogue index from the archives it built. A miniapp version names its archive bytes, because the
catalogue URL is cached as immutable. When the lane rebuilds a version that is already published and
the fresh digest matches the published digest, the miniapp is unchanged: the lane reuses the published
entry and uploads neither the archive nor its card, so an indexed-source change that leaves Help's
archive identical does not force a version bump ([#535](https://github.com/mrrnbhd/suite-apps/issues/535)).
A fresh digest that differs for that version is still refused; bump the miniapp version so the new
bytes get a new URL. The index itself is still re-signed with a new sequence and expiry, even when
every miniapp was reused.

The step reads the index the remote serves today before it signs the next one. That index may have
been published before the superapp/miniapp rename, when the entry carried the floor as `minHost`; the
reader accepts that spelling as `minSuperapp` and canonicalises over the spelling the document used,
so the published signature still verifies and `previous` names the digest of the bytes that were
actually published. A current index writes `minSuperapp`, and the entry schema stays exact.

Before anything is uploaded, the step decodes and verifies the `index.json` it just wrote with the
schema compiled into the same commit, and refuses a file the schema cannot read, a file whose digest
is not the one the release reports, or an entry naming an archive this publication does not upload.
Archives and cards go to `miniapps/`, the path new entries use, and are uploaded before the index
that names them; the older `packs/` copies an index published before the rename still points at are
left as they are and are not uploaded again.

## What a publish refuses

The publish paths stop before copying or building when any of these is true, and print every reason
they found:

1. The working tree has uncommitted changes.
2. The version in the app's `package.json` has no `## [version]` heading in its changelog.
3. `.dev/gate-status.json` does not name this commit, does not say `ok`, or came from a working-tree
   run rather than a clean export.

It does not bump a version and it does not read tags to guess one.

Slop is the recorded exception: `flatpak-remote.mjs --channel slop --merge-queue-proven` accepts the
merge queue's proof instead of `.dev/gate-status.json`, because the workflow runs on every push to
`main` and has no fresh gate to record. The flag is refused for every other channel, and a dirty tree
still refuses. [Decisions](../reference/decisions.md#slop-publishes-every-push-386) records the
choice.

## Before you publish

```sh
mise exec -- node scripts/gate.mjs --fresh      # writes .dev/gate-status.json for this commit
mise exec -- node scripts/docs-check.mjs       # if docs changed
pnpm keys status                               # the publisher key matches the pin
node scripts/flatpak-remote.mjs --target s3     # a clean dry run
node scripts/flatpak-remote.mjs --target s3 --publish
```

Packaging is not proven until the built app runs. Install the Flatpak and open a document after the
release, not before the gate.

## Build without publishing

```sh
node scripts/flatpak.mjs --app desk               # package, build, install locally
node scripts/flatpak.mjs --app canvas --no-build # reuse the unpacked tree
```

Each app has its own packaging path inside the shared script. Run the owning app's gate first; the
Flatpak script does not run it.

## Version ownership

A version has one owner: the app's entry `package.json`. It is repeated only where a format needs it
— the Flatpak appdata's newest `<release>` is what `flatpak info` shows — and the builder refuses a
build whose copy has drifted. Nothing else restates it: not this page, not a README, not a release
title. The release path reads the owner, refuses a changelog without a section for it, and stamps it
into the artifact.

| What | Where the version lives |
| --- | --- |
| Suite Desk | `superapps/desk/package.json` |
| Planner | `miniapps/planner/package.json` |
| Budget | `miniapps/budget/package.json` |
| Help | `miniapps/help/package.json` |
| Canvas | `miniapps/canvas/package.json` |
| The relay (`suite-sync`) | `services/relay/package.json` |
| Suite Go | `superapps/go/app.config.json` |
| A shared package (`@suite/*`) | `packages/<name>/package.json`; consumed as `workspace:*` |
| The Flatpak appdata | `packaging/flatpak/run.suite.<app>.metainfo.xml`; the newest `<release>` must match the owner, or `scripts/flatpak.mjs` refuses |

## Signing

The Flatpak store key signs the OSTree summary; the remote's `.flatpakrepo` carries its public half.
The relay's update key signed the retired tarball's `SHA256SUMS` and no longer signs anything the suite
ships; it and its pin are kept until they are retired deliberately. [Manage signing
keys](./manage-signing-keys.md) covers both procedures.
