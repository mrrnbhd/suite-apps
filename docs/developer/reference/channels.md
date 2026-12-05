---
audience: developer
---

# Channels

A channel is a product promise. The build on a card is not only newer or older: its channel says what
it has survived and what a person may rely on. A channel with no check at its boundary is just a name,
so the checks are part of the definition.

Channels belong to the **superapp**: Suite Desk on the desktop and Suite Go on mobile. A miniapp is not
on a channel. When it ships it carries a signed version, and the superapp updates it version by version.

Linux desktop builds ship as Flatpaks, except Suite Planner, Suite Budget and Suite Help, which ship
as signed miniapps installed from the Desk catalogue. Suite Go ships as a release-signed Android APK on the same four
channels.
`run.suite.sync` was the last relay Flatpak: it had a tray app for a desktop and the same app's CLI
for a machine with no display, and it is retired as a shipped artifact (#315). The forms differ in
**who owns the installed files**, and that decides who may update them.

| Form | Built for | Who owns the files | Updates arrive by | Root |
| --- | --- | --- | --- | --- |
| Flatpak | Suite Desk and Canvas | Flatpak, inside a sandbox | an OSTree remote | no for `--user` |
| Signed miniapp | Suite Planner, Suite Budget and Suite Help (install from the Desk catalogue) | the superapp, under its data root | the miniapp catalogue | no |
| Release APK | Suite Go | the person, through `adb` or the file manager | the person installs the next APK | no |

There is no AppImage, Arch package, `deb`, `rpm` or `snap`. Help ships as a signed miniapp, and Suite Go
has no Play Store listing.

## The four channels

| Channel | The promise |
| --- | --- |
| `slop` | The intentionally silly session channel. It is today's work: it may be broken, incomplete, or change shape without notice, and it promises only that it is the build being worked on. |
| `nightly` | It builds and runs from the current main line. It is still unstable. |
| `preview` | It is shaped as it will ship: reviewed, documented, and with no irreversible step left in it. |
| `stable` | It is a release: versioned, supported, and the default a person is offered. |

`canary` and `beta` were the old channel names. They are not aliases: the scripts refuse them, so a
stale command fails where it is typed instead of publishing under a name the model no longer has.

## Product maturity is separate

A channel says what a build has survived. Product maturity says what the product is ready for. They
are different questions, and a stable-channel build can still be labeled `alpha`.

| Maturity | What it means |
| --- | --- |
| `pre-alpha` | The core loop exists and still changes shape between releases. |
| `alpha` | The core loop works and its envelope is fixed; surfaces are still being built. |
| `beta` | It is shaped as it will ship, with room left for polish and the manual passes. |
| `1.0` | The support promise is written and the product is expected to stay compatible. |

Maturity is a label on the product, not a gate the build passes. A person reads both labels: the
channel answers "how much has this build been through?" and the maturity answers "how finished is the
thing this build is a version of?"

## The three boundaries

A build enters a channel by passing the boundary below it. Passing is a decision someone makes; the
checks are the evidence, not an automatic promotion.

| Boundary | The question | What the check requires |
| --- | --- | --- |
| `slop` → `nightly` | Does it work? | The gate is green at `--fresh`; the artifact installs; the app launches; an existing document opens without requiring a new document migration. |
| `nightly` → `preview` | Is it shaped right? | A person reviews it; the docs and the decision record describe it; nothing the build writes is irreversible. |
| `preview` → `stable` | Is it a release? | The version is bumped in the file that owns it; the release criteria hold; the support promise is written. |

`slop` is deliberately the odd one out. It is the session channel, named for the kind of work it
carries, and it is allowed to be smaller and sillier than the rest. That is a promise about scope, not
an excuse to skip a check at the next boundary.

## Slop publication

Slop is a publication, not a per-push trigger. An operator dispatches
[`release.yml`](../../../.github/workflows/release.yml) with `channel: slop` after a commit lands on
`main`; the merge queue is its proof, so the release workflow builds and publishes without a fresh
gate.

The page is one build, tagged `suite-slop-<YYYY.MM.DD>-<sha7>` and marked *pre-release*. Its title
and body name the commit, and so does the Suite Go APK's file name
(`suite-go-slop-<version>-<sha7>.apk`). The Windows installer is named by channel and version only
(`Suite-Desk-Slop-Setup-<version>-slop.exe`); the page, not the file name, carries the commit. A
second run for the same commit is a no-op, not a moved tag. A burst of pushes builds only the tip.

The proof boundary is written on the page, because it is narrower than the next boundary up:

- **Merge-queue-proven, not full-gate-proven.** The merge queue already ran the checks the change
  could break. Slop does not run the fresh gate, e2e, a clean install, an SBOM or attestations.
- **No miniapp index.** The signed catalogue is a stable and nightly fact; a slop build publishes only
  its own Flatpak refs and its page.
- **Never Latest, never stable.** Slop publishes `run.suite.slop.desk` on branch `slop` and
  `run.suite.slop.go`; it does not move the stable refs, GitHub's Latest release or another channel's
  page.
- **Kept for seven.** The seven newest slop pages and their tags stay; older ones are pruned. Slop is
  a session channel, not history, and stable remains the artifact a person keeps.

That is why a slop build is not a release candidate. It promises only that it is the build being
worked on; `nightly` is where "it builds and runs from `main`" is proven.

## What "unstable" does not mean

`unstable` is not a channel and not a colour between `slop` and `nightly`. `slop` already is unstable.
A build does not move up by being called unstable, and no boundary checks for it.

Unstable does not mean unverified. A Flatpak channel verifies the signed OSTree summary with the store
key, and the relay's checksum list was signed with the update key.

Unstable does not mean shared. A pre-release runs under its channel's own id and profile, in that
channel's data root, and cannot write a stable document. Pre-release documents below state the
mapping.

## The superapp is the unit

Suite Desk and Suite Go each carry one channel for the whole product. Canvas, Planner, Budget and Help
are miniapps: they do not get a channel of their own, because their installed form is a miniapp with a
signed version. A miniapp update is a version update, not a channel move.

- **Suite Desk** is the desktop superapp and the superapp that opens miniapps.
- **Suite Desk on Windows** carries the same channel as the Flatpak, with a channel-scoped app id,
  product name, Start-menu entry, installer file and runtime data root: `run.suite.desk` and
  `%APPDATA%\Suite Desk` on stable, `run.suite.<channel>.desk` and `%APPDATA%\Suite Desk <Channel>`
  on a pre-release. Every channel, slop included, has a Windows installer; the installer is unsigned,
  so SmartScreen warns and a channel is changed by installing that channel's installer. A packaged
  slop build checks its own release page and updates itself after a checksum check and a
  confirmation; stable, nightly and preview have no app auto-update. Stable and a pre-release install,
  run and keep their data side by side.
- **Suite Go** is the mobile superapp and the container that opens domains as miniapps.
- **Miniapps** carry a signed version, a contract version and a hash-pinned file set. They do not carry a
  channel.
- **Retired apps.** Canvas, Planner, Budget and Help have retired their shells and Flatpak builds;
  their miniapps are the install paths and their last Flatpak artifacts stay installable. Canvas is no
  longer a separate Flatpak release lane.
- **Sync is retired as a shipped app.** `run.suite.sync` is not a superapp and carries no channel; it
  gets no new build, and the signed remote keeps the last published ref for anyone who already has it.
  The superapp is the surface that carries sync state as the relay becomes a superapp capability
  ([#315](https://github.com/mrrnbhd/suite-apps/issues/315)).

Retiring is about the build path, not deletion: a person can still install the last stable artifact,
and the history stays. No new `slop`, `nightly` or `preview` build is published for a retired app,
and there is no factory session build left because no frozen shell remains.

## Distribution

The channel is carried by the distribution. A build does not flip a switch inside the app; the id, the
branch and the data folder are what make a channel.

| Build | Form | What carries the channel | Data |
| --- | --- | --- | --- |
| Suite Desk, stable | Flatpak | `run.suite.desk` on the remote's default branch | the superapp's own data root |
| Suite Desk, pre-release | Flatpak | `run.suite.<channel>.desk` on the `<channel>` branch | that channel's data root |
| Suite Desk, stable | NSIS installer | `run.suite.desk`, the `Suite Desk` product name and app id | `%APPDATA%\Suite Desk` |
| Suite Desk, pre-release | NSIS installer | `run.suite.<channel>.desk`, the channel product name and app id | `%APPDATA%\Suite Desk <Channel>` |
| Suite Go, stable | Release APK | the package id `run.suite.go` | the app's own data |
| Suite Go, pre-release | Release APK | the package id `run.suite.<channel>.go` | that app's own data |
| Retired app | Flatpak | the last stable ref; no new channel is published | `Documents/Suite/<App>` |

On Linux and Android each channel is its own id, branch and data root. Stable is `run.suite.desk` on
Desk and `run.suite.go` on Go; slop, nightly and preview are `run.suite.<channel>.desk` and
`run.suite.<channel>.go`. Four ids mean four installs, so stable, slop, nightly and preview can be
installed and updated side by side. On Windows the installer, app id, shortcut and runtime data root
are channel-scoped too: the build writes the channel into the packaged app's metadata, and the superapp
names itself "Suite Desk" on stable or "Suite Desk Slop", "Suite Desk Nightly" or "Suite Desk
Preview" on a pre-release before Electron resolves `userData`. The ids were not always
separate: slop had already carried its own id, while nightly and preview moved from a shared
`run.suite.slop` id (#380), so an install made before that change reinstalls once under the new id.
No pre-release data is migrated: the new id starts with an empty data root, and the old one is not
copied or renamed.

The Desk rename is a second fresh start. `run.suite.desk` and its slop, nightly and preview ids are a
new application identity, not an update of `run.suite.shell`: an existing install does not update into
them. The new id opens an empty data root, `~/.var/app/run.suite.shell` is ignored, and the owner may
remove it. The old refs are retired by a one-time fresh-start wipe of the signed remote and are not
rebuilt.

On Linux and Android, data is keyed by id, so every channel has a separate tree. On Desk that tree
is the Flatpak sandbox under `~/.var/app/<id>`; Go has its own app data. On Windows the app name is
the key: Electron derives `%APPDATA%\<product name>`, so stable stays at `%APPDATA%\Suite Desk` and
each pre-release gets its channel's folder beside it.

Flathub carries stable only. It builds a manifest a reviewer accepts and publishes the stable id; it is
not a superapp for pre-release builds, and it cannot carry slop. The pre-release channels therefore live
on the self-hosted OSTree remote, where the branch names the channel. Flathub could later carry the
stable id as a second distribution; it is not the pre-release superapp.

## Pre-release documents

A pre-release install is its own identity, not a second window on the stable data. Stable Desk keeps
`~/.var/app/run.suite.desk`; each pre-release channel keeps its own sandbox, so a preview build
cannot open slop data. On Windows, stable keeps `%APPDATA%\Suite Desk` and each pre-release keeps
`%APPDATA%\Suite Desk <Channel>`. Stable Go keeps its app data under `run.suite.go`, and each
pre-release package id has its own.

A frozen app's pre-release build used to be the exception, because it was local rather than a shipped
channel. Every frozen shell is retired now, so the superapp is the only pre-release install and there is
no session build to describe. Canvas, Planner, Budget and Help keep their last Flatpaks as import
sources, and their miniapps import the document.

Documents are copy-on-open. A pre-release opens a copy in its own folder rather than editing the
stable file in place, and it does not migrate that file. Exporting back is explicit and refuses the
stable folder rather than overwriting it; it is not a merge.

A pre-release registers no stable MIME type and no `suite://` handler, so a double-clicked `.canvas`
or a `suite://` link still reaches the stable app. A channel is opened from its card.

## Flatpak

**Flatpak owns a Flatpak deployment; the superapp owns its miniapps.**

The superapp is the Flatpak. Flatpak installs, updates and removes it, and no Suite process writes into a
deployment or replaces it. A person uses the one `flatpak install` line the release page prints, and
`flatpak update --user` for every installed ref. Canvas, Planner, Budget and Help are the exceptions:
their last Flatpak refs stay installed and updatable, and their signed miniapps are the install paths
from now on.

Suite Desk is the only manifest left. Canvas's, Planner's, Budget's and Help's manifests and launchers
went with their shells, and the retired `run.suite.sync` manifest went with its app; every last artifact
stays on the remote:

```
packaging/flatpak/run.suite.desk.yml
```

The manifest packages the unpacked build `package:dir` produced, using zypak from
`org.electronjs.Electron2.BaseApp`. The wrapper, `.desktop`, `.metainfo.xml` and hicolor icons live
beside the manifest.

The commit carries no build-only tools: the BaseApp's asar patchers
(`/bin/patch-desktop-filename` and `/bin/patch-electron-desktop-filename`) are cleaned from `/app`
because only `build-commands` ever runs them. It also carries one Chromium locale, `en-US.pak`.
Nothing in the repository has an i18n framework or a translated string, so electron-builder keeps only
`en-US` (`electronLanguages`) and drops the other 54 `locales/*.pak`, about 7.5 MiB per app.

```sh
node scripts/flatpak.mjs                       # Canvas: package, build, publish, install
node scripts/flatpak.mjs --app desk             # the superapp, same path
node scripts/flatpak.mjs --app canvas --no-build   # reuse release/linux-unpacked
node scripts/flatpak.mjs --app desk --channel slop    # the slop id on branch slop
flatpak run run.suite.slop.desk
```

Budget and Help are not in that list and the builder no longer knows them:
`node scripts/flatpak.mjs --app budget` and `--app help` report an unknown app. Their last Flatpak
artifacts stay on the remote; install their signed miniapps from the Desk catalogue instead.

Canvas stays the default so an existing habit keeps working. The script exports to
`~/suite-flatpak/repo`, adds it as the user remote `suite-local`, and installs from that remote, so
`flatpak update` is the real update path.

A deployment updates from the remote it was installed from: Flatpak reads its own `origin`, so a copy
from `suite-local` is not measured against the public `suite` store. The superapp does not compare commits
or offer an update button; `flatpak update --user` is the path for every Flatpak.

A stable Canvas reaches one documents folder and nothing broader; Planner's, Budget's and Help's last
Flatpaks had the same grant, so a person can export a document from them:

```
--filesystem=xdg-documents/Suite:create
```

Canvas writes `Documents/Suite/Canvas`, and Planner's and Budget's last Flatpaks wrote
`Documents/Suite/Planner` and `Documents/Suite/Budget`; `:create` lets a first launch make the folder.
Canvas also has `--share=network` because it syncs a workspace with the other devices in it. Budget had
no network permission: it has no bank sync, no updater and no other client. The Planner and Budget
miniapps read the export through the superapp's file picker, not a filesystem grant.

The last `run.suite.sync` build was the one app granted no documents folder at all. Its sandbox had
`--share=network` because it is the relay other devices connect to,
`--talk-name=org.kde.StatusNotifierWatcher` for its tray item, and one superapp path,
`--filesystem=xdg-config/autostart:create`, for the single autostart entry it wrote when a person
asked. Its store and certificate pair live in the app's own data directory. A superapp that runs the relay
keeps the same "no documents grant" rule.

The `.desktop` file is named for the Flatpak id, and each app's `desktopName` is that id, so Wayland
associates the window with the entry and keeps its icon. Planner's, Budget's and Canvas's retired
builds followed that rule or the older name; no app shell is left to carry either. The retired
session build used to reuse the stable manifest's runtime while replacing its documents grant; no
session build remains. The superapp has no documents
grant at all, so its channel's id and sandbox are what keep its data apart. Either way the generated files carry the channel's own
id, desktop entry, metainfo and icon names.

### The relay's last Flatpak

The last published `run.suite.sync` build stays on the signed remote, but it is no longer built here
(#315): its app, manifest and `node scripts/flatpak.mjs --app sync` path are gone. The last app had two
entry points inside the one sandbox:

```sh
flatpak run run.suite.sync                                  # tray app and window
flatpak run --command=suite-sync run.suite.sync serve …     # the relay without a window
```

The second is a launcher that runs the app's own binary with `ELECTRON_RUN_AS_NODE=1`, because the
base app carries no Node runtime. It shipped no `suite.app.json`, so it had no channel: a channel would
have been a second mailbox on the same data. The tray is not the target surface; the relay becomes a
superapp capability, and
[Decisions](./decisions.md#retiring-the-sync-tray-app-315) records the two shapes still
owed.

### Suite Desk as a Flatpak

`node scripts/flatpak.mjs --app desk` builds `run.suite.desk` as **Suite Desk**, from the same unpacked
tree and zypak base. Its sandbox is the narrow one: `--share=ipc`, `--share=network`, Wayland with an
X11 fallback, and `--device=dri`. The network namespace is there because a miniapp with the `network`
capability runs inside the superapp's sandbox; the per-miniapp session policy and that capability still
decide whether a miniapp may reach HTTPS or WSS. It has no `--talk-name=org.freedesktop.Flatpak` and no
superapp filesystem grant, because the superapp is not the package manager: it installs miniapps into its own
data directory, `~/.var/app/run.suite.desk`, and the picker and links go through the document and
desktop portals. The relay runs as a `worker_threads` thread inside the superapp, with
`@suite/sync-server` shipped in the app's asar. It is not a second Electron process: the Flatpak base
carries no Node runtime, and the zypak-wrapped superapp binary cannot serve as one (`ELECTRON_RUN_AS_NODE`
made zypak abort on a missing session bus, and the packaged superapp fuses `runAsNode` off).
Its desktop entry claims `x-scheme-handler/suite`, and the app claims the scheme at runtime, so a
`suite://` link reaches the superapp after Start's retirement. The superapp has no `suite.app.json`, so a
pre-release is generated by rewriting this manifest rather than reading a second one; `--channel` is
accepted for Suite Desk, as [Pre-release channels](#pre-release-channels) describes.

```sh
flatpak install --user suite run.suite.desk
```

**OSTree owns updates inside Flatpak.** The sandbox sets `FLATPAK_ID`, and Canvas and Planner's and
Budget's last Flatpaks then skip their own update check and write a "not checked" report instead of
offering a download. `flatpak update` replaces the deployment. There is no second copy or rollback
version.

`scripts/store-key.sh` makes the store's signing key once. When it has run, `flatpak.mjs` signs the
repository summary, exports the public key beside the fingerprint in `~/suite-flatpak`, and adds the
remote with `--gpg-import`, so every later `flatpak install` and `flatpak update` verifies what it
downloads. A remote that an earlier run added unsigned is switched to verification on the next run.
Without a key the remote is added with `--no-gpg-verify`, which is for local testing only, and the
script says so.

## The signed remote

The same signed repository is published to the public store at
<https://flatpak.suite.run/>, so another machine installs and updates the superapp and the apps without
building them. The store is a private S3 bucket read through CloudFront with an ACM certificate; DNS
is at Cloudflare. [`scripts/lib/flatpakRemote.mjs`](../../../scripts/lib/flatpakRemote.mjs) owns the URL,
the S3 cache classes and the invalidation paths.

`node scripts/flatpak-remote.mjs` is a dry run. It prints the branch, the refs and the bytes it would
publish, and refuses a dirty tree or a HEAD that `.dev/gate-status.json` does not prove, with the same
rule the gate uses. With `--publish` it first merges the refs already on the bucket, then runs
`flatpak build-update-repo --generate-static-deltas --gpg-sign=<store key>` on
`~/suite-flatpak/repo`, verifies the fresh summary in a throwaway Flatpak installation, writes
`~/suite-flatpak/suite.flatpakrepo`, and publishes the same bytes. It never builds a second
repository. Publication copies bytes and commits nothing, so the gate proof stays on HEAD. The merge
is [one summary names every channel](#one-summary-names-every-channel).

Both `flatpak.mjs` and the publisher pass `--generate-static-deltas`, so `~/suite-flatpak/repo`
carries a `deltas/` tree and its `delta-indexes/`: an update from one build to the next downloads the
objects that changed instead of the whole ref. A delta is named for the pair of commits it joins and
an index for the commit it describes, so a name never describes different bytes, and a client asks
for the index before the superblock. Deltas for the `Debug` runtime are skipped
(`--static-delta-ignore-ref=run.suite.*.Debug`, matched against the ref's app id): it is `autodelete`
and `no-autodownload`, so no client ever fetches one.

The public store is the path a person installs from:

```sh
node scripts/flatpak-remote.mjs --target s3              # dry run: every aws command
node scripts/flatpak-remote.mjs --target s3 --publish    # upload, then invalidate CloudFront
```

`--target s3` needs `SUITE_FLATPAK_S3_BUCKET` and `SUITE_FLATPAK_CLOUDFRONT_DISTRIBUTION` (or
`--bucket` and `--distribution`), and `--publish` also needs the `aws` CLI on `PATH`; it refuses
without them. The upload syncs `objects/`, `refs/`, `summaries/`, `deltas/` and `delta-indexes/` with
`Cache-Control: public,max-age=31536000,immutable`, and copies `config`, `summary`, `summary.sig`,
`summary.idx`, `summary.idx.sig` and `suite.flatpakrepo` with `Cache-Control: no-cache`. The object
trees never pass `--delete`: OSTree objects, static deltas and delta indexes are content-addressed, so
an old one is harmless and a client may still be fetching it. `summaries/` is the cached-summary tree
an OSTree client fetches after reading `summary.idx`; publishing the index without it fails the client
with a 403. `config` is the first name an OSTree client fetches, and a bucket that never received it answers 403
for every install however correct the summary beside it is. After the upload it invalidates those
paths, because they are the only names that change between publications; a new delta is a new path, so
nothing invalidates it.

### One summary names every channel

The public remote is one OSTree repository and one `summary`, and every channel writes it. A
publication therefore does not sign from the local repository alone: with `--target s3 --publish` it
first copies `refs/` and the metadata subset of `objects/` (`*.commit`, `*.commitmeta`,
`*.commitmeta2`, `*.dirtree`, `*.dirmeta`) from the bucket into the repository `flatpak.mjs` built,
then signs a summary naming every ref the refs tree holds. The refs this build made are written back
after the copy, so the merge cannot replace the branch being published with the previous commit; the
signed summary names the new build. The refs this run did not build are its **foreign refs**; a
nightly publication keeps stable and preview this way instead of replacing them.

After signing, the publisher reads the refs the new summary advertises and refuses to upload when a
merged ref is missing. A summary that omits a ref hides an install whose ref and objects are still in
the bucket even though nothing else is wrong. A first publication has no refs to merge, and
`--no-merge-published` is the deliberate override for a bucket whose refs should go away; a normal
channel publication never needs it.

When a foreign ref exists, `flatpak build-update-repo` runs with `--no-update-appstream`: the foreign
tree is not local, so appstream cannot be regenerated, and the `appstream` ref merged from the bucket
is preserved rather than replaced. A newly published channel is therefore not in the appstream
metadata a software centre shows until a later publication regenerates it; `flatpak install` and
`flatpak update` read the signed summary, so the channel still installs and updates. Static deltas are
skipped for each foreign app id (`--static-delta-ignore-ref=<app-id>`), because a delta needs the build
this run did not produce.

`suite-dev` stays the local test remote, at:

```
http://10.28.20.200:8088/
```

```sh
node scripts/flatpak-remote.mjs --target lan --publish
```

That path rsyncs the repository to `suite-dev:/home/aurora/flatpak/repo`. The superapp runs
`suite-flatpak-http.service`, a systemd user unit whose source is
[`scripts/suite-flatpak-http.service`](../../../scripts/suite-flatpak-http.service). It serves only that
directory, on port 8088, and nothing else on the superapp uses either. `loginctl enable-linger` keeps the
user manager — and with it the unit — alive between SSH sessions. The gate's transient `suite-gate-*`
units and `~/ci` are separate and untouched by a publication.

Add the public remote and install:

```sh
flatpak remote-add --user --if-not-exists --from suite \
  https://flatpak.suite.run/suite.flatpakrepo
flatpak install --user suite run.suite.desk
flatpak update --user
```

The `.flatpakrepo` file embeds the store's public key in `GPGKey=`, so `remote-add --from` imports it
and `flatpak` verifies the summary from the first fetch. `flatpak remote-ls suite` lists the apps and
branches the remote offers.

The superapp and the stable apps are on `master`, which the file names as `DefaultBranch`, so the command
above needs no branch. Publishing a pre-release channel writes the same repository on branch `slop`,
`nightly` or `preview`; the default branch stays `master`, so adding a channel does not change what a
stable install resolves to. Install a pre-release explicitly:

```sh
flatpak install --user suite run.suite.nightly.desk//nightly
```

`flatpak remote-ls suite` lists the stable refs and every pre-release branch the remote carries. The
script refuses a branch the repository does not carry instead of inventing one.

### Pre-release channels

The id and the branch both name the channel, so a pre-release installs beside stable and updates on
its own branch. Slop keeps its Go id and uses `run.suite.slop.desk` on the desktop.

```sh
node scripts/flatpak.mjs --app desk --channel nightly
flatpak install --user suite-local run.suite.nightly.desk//nightly
flatpak run run.suite.nightly.desk
```

`--channel` accepts `slop`, `nightly` or `preview`; `canary`, `beta` and anything else is refused
before the build. The superapp is the only app with a pre-release build now: Canvas, Planner, Budget and
Help have none, their Flatpak builds are retired, and their miniapps carry signed versions instead.
Suite Desk carries a channel too: `run.suite.<channel>.desk` on the same
three branches, with its data in the channel's Flatpak sandbox rather than a `Documents/Suite Slop`
folder. Sync refuses `--channel`: it is not a superapp.

The generated manifest uses `run.suite.<channel>.<app>` for the app id, command, desktop file and
icon name, and `NoDisplay=false` keeps the card visible beside stable. Its desktop entry carries **no**
`MimeType` line and **no** `x-scheme-handler/*`, so it registers neither the stable documents nor
`suite://`; stable keeps both. The superapp rewrites its own manifest for the channel instead of reading a
`suite.app.json`, and an installed build whose manifest still carries the older `slop.<app>` id is read
as a pre-release too; nothing writes that form any more. The packaging script
also writes a `suite.channel.json` beside it; no app reads that file yet, so the id is what carries
the pre-release identity.

The public store is HTTPS: CloudFront serves the private bucket through an ACM certificate, so the
first fetch of `suite.flatpakrepo` and every later object is protected in transit. The local test
remote is plain HTTP because no certificate exists on `suite-dev`; a machine on the lab network can
read that traffic, deny service or stall an update. Neither transport can substitute software: the
summary is GPG-signed with the store key, and every object is named by a content hash inside the
signed summary. On the local test remote the first fetch of `suite.flatpakrepo` is the one unprotected
step, because it carries the public key an attacker on the path could replace. Treat it as a lab
store, and compare its `GPGKey` with `~/suite-flatpak/suite-store.gpg` on the publisher when the
network is not trusted.

Slop is dispatched, not pushed: an operator runs `release.yml` with `channel: slop` against a commit
on `main`. The pipeline builds `run.suite.slop.desk` on branch `slop`, publishes that branch to the
signed remote, and creates the page `suite-slop-<YYYY.MM.DD>-<sha7>`. It is merge-queue-proven, not
full-gate-proven: it has no fresh gate, e2e, clean install, SBOM, attestation or miniapp index, so the
page says so.
`flatpak-remote.mjs --channel slop --merge-queue-proven` is the only way the publisher accepts that
boundary; every other channel still needs `.dev/gate-status.json`, and a dirty tree still refuses. A
second run for the same commit is a no-op. The seven newest slop pages stay and older ones are
pruned. Stable refs and every other branch are merged into the same summary as before, so a slop
publication never moves them. [Slop publication](#slop-publication) states the promise.

The signed local store has been exercised end to end: a second published commit is what
`flatpak update --user` deploys. No Suite process reads or writes a deployment to decide that.

`XDG_DATA_HOME` decides which Flatpak installation is visible. A tool that points it at a per-session
directory, such as Orca, hides the real user installation; run with
`XDG_DATA_HOME=$HOME/.local/share` to see it.

## The relay

The relay is no longer a shipped app (#315). `run.suite.sync` stopped being the install path: no new
build is published, the signed remote keeps the last published ref for a person who already has it,
and the tray app is not the target surface. `services/relay` stays in the repository as the protocol, the
client library and the relay implementation, and its gate row still runs.

The last published app had two entry points, recorded under
[the relay's last Flatpak](#the-relays-last-flatpak); the headless one is what a relay operator still
uses. The superapp's tray absorbs the tray app's states and controls, and the superapp's shape for the relay
is still owed ([Decisions](./decisions.md#retiring-the-sync-tray-app-315)).

[Leave a relay running](../how-to/leave-a-relay-running.md) is the operation guide. A relay's reach was a stored choice in the
app: loopback by default, the machine's tailnet when Tailscale is running, or the whole network after
a confirmation. `SUITE_SYNC_BIND` overrides the bind for a test or a superapp unit. The superapp seam that
owns the relay decides how that choice is stored and shown next.

The last build is no longer reproducible from a checkout: its app and Flatpak path are gone, and the
signed remote is the only place the ref remains. The `sync-v<version>` tarball releases are retired
too: they remain downloadable history, and nothing in this repository builds, signs or documents one as
an install path any more.

## Android APK

Suite Go ships as an APK attached to the rolling `suite-YYYY.MM.DD` release, in the same four channels
as the desktop superapp. It is an `assembleRelease` build signed by the Suite Android release key, not
by a build machine's debug keystore. There is no Play Store listing.

| Channel | Asset | Package id |
| --- | --- | --- |
| `stable` | `suite-go-<version>.apk` | `run.suite.go` |
| `slop` | `suite-go-slop-<version>-<sha7>.apk` | `run.suite.slop.go` |
| `nightly` | `suite-go-nightly-<version>.apk` | `run.suite.nightly.go` |
| `preview` | `suite-go-preview-<version>.apk` | `run.suite.preview.go` |

Every asset has a `.sha256` beside it. Stable also uploads the same bytes as `suite-go.apk`, the
stable name [Suite Go's README](../../../superapps/go/README.md#install-the-apk) links through
`releases/latest`; the versioned asset stays the published name. A pre-release has no stable alias, so a
channel download cannot be mistaken for the stable one. A slop asset also names the commit, because
each slop page is one build: a second merge on the same day must not overwrite the first.

On Android, every channel is a package id with its own data tree, so stable, slop, nightly and preview
install and update side by side. Nightly and preview moved from the shared `run.suite.slop.go` id, so
an install made before the change reinstalls once under the new id; no app data is migrated. The
channel is in the display and version name, so a person can tell the installed build apart.

`versionCode` is derived from the one number in `superapps/go/app.config.json`; the rule and the identity
table live in [Android](../how-to/android.md#the-four-channels).

```sh
mise exec -- pnpm android:key status                     # is the release key the pinned one?
mise exec -- node scripts/android-release.mjs             # stable, build and name the APK
mise exec -- node scripts/android-release.mjs --channel slop \
  --revision "$(git rev-parse --short=7 HEAD)"            # a slop build for one commit
mise exec -- node scripts/android-release.mjs --publish   # attach it to the rolling release
```

`scripts/android-release.mjs` builds, verifies the APK's certificate against the pinned fingerprint,
checks the package id and `versionCode` with `aapt`, then names and checksums the artifact. It
refuses a debug-signed or mislabelled APK, so a debug build is a dev-loop path and never a public
artifact. `--publish` attaches the asset to the rolling release while that release is a draft, after
`release-status.mjs --draft` has created it; `release-status.mjs --publish` then publishes the drafts.
No device or emulator is involved.

The keystore, its password file, the fingerprint pin and the rotation order are in [Android
notes](../how-to/android.md#release-signing-and-channels) and [Manage signing keys](../how-to/manage-signing-keys.md#android-release-keystore).

## Windows installer

Suite Desk on Windows ships an unsigned per-user NSIS installer for x64, attached to the rolling
release in the same four channels. The installer is built from the same commit and channel as the
Flatpak and carries a channel-scoped application identity: `run.suite.desk` on stable and
`run.suite.<channel>.desk` on a pre-release. The identity also names the Start-menu entry and the
installer file.

| Channel | Asset | Application id |
| --- | --- | --- |
| `stable` | `Suite-Desk-Setup-<version>.exe` | `run.suite.desk` |
| `slop` | `Suite-Desk-Slop-Setup-<version>-slop.exe` | `run.suite.slop.desk` |
| `nightly` | `Suite-Desk-Nightly-Setup-<version>-nightly.exe` | `run.suite.nightly.desk` |
| `preview` | `Suite-Desk-Preview-Setup-<version>-preview.exe` | `run.suite.preview.desk` |

Every asset has a `.sha256` beside it. Stable also uploads the same bytes as `Suite-Desk-Setup.exe`,
the version-free name the release tables link through `releases/latest`; the versioned file stays the
published name. A pre-release has no stable alias, so a channel download cannot be mistaken for the
stable one. `release.yml` builds stable, nightly, preview and the slop installer.
There is no Authenticode certificate, so SmartScreen warns on first run. Stable, nightly and preview
have no app auto-update; a packaged slop build checks its own release page for the newest
`suite-slop-*` installer, verifies the `.sha256`, and installs it after a confirmation. The installer
stays unsigned and the checksum proves the bytes, not their author.

The runtime is channel-scoped too. `package-windows.mjs` writes the channel into the packaged app's
own metadata (`suiteChannel`), and the superapp names itself before Electron resolves `userData`: "Suite
Desk" on stable, or "Suite Desk Slop", "Suite Desk Nightly" or "Suite Desk Preview" on a pre-release.
The About panel uses the same name. So a pre-release opens `%APPDATA%\Suite Desk <Channel>` and stable
stays at `%APPDATA%\Suite Desk`; no data is migrated, and stable's profile does not move. The marker
is not a security boundary: it only selects the local profile.

## Miniapps and cards

Canvas, Planner, Budget and Help build as signed `.suiteminiapp` archives, and the release index job
stages all four. Each manifest declares `"platforms": ["desktop", "mobile"]`: the desktop build is
unchanged, and Suite Go serves `documents`, `files`, `storage`, `recents`, `notifications` and
`network`, so all four miniapps are available there. Help asks for no capability and is available
immediately. The superapp's catalogue is what refuses an uninstallable miniapp, and its sentence names the
missing capability.

A miniapp build also writes a **card sidecar** beside the archive:

```
miniapps/canvas-0.1.13.suiteminiapp
miniapps/canvas-0.1.13.card.json
```

The card URL is the archive URL with `.suiteminiapp` replaced by `.card.json`, in the same `/miniapps/`
directory. The signed `index.json` entry does **not** gain a field for it: a stable superapp with the
strict entry parser keeps reading the index, and a superapp that has verified an entry can derive the
card URL and fetch it for an uninstalled shadow tile without downloading the archive.

New entries and their archives live under `/miniapps/`; the release uploads them before the index that
names them and does not keep a second copy under the older `/packs/` path. An index published before
the superapp/miniapp rename is still read — it names its archive under `/packs/` and carries the
superapp floor as `minHost` — but those bytes are the store's history, not something a new publication
re-uploads. The parser accepts `minHost` as `minSuperapp` and canonicalises over the spelling the
document used, so the published signature keeps verifying; a corrected index writes `minSuperapp`.

The card is one JSON object, format `suite.miniapp.card`, version `1`:

| Field | What it is |
| --- | --- |
| `format`, `version` | `"suite.miniapp.card"` and the card format version, `1`. |
| `id`, `miniappVersion` | The miniapp id and the archive version the card describes. |
| `name`, `description` | The catalogue name and the manifest's one-line description. |
| `shelf` | The suite Home order: Canvas 1, Planner 2, Budget 3, Help 4. |
| `icon` | A base64 `data:image/svg+xml` or `data:image/png` URI. |

Every card uses the app's own artwork at `miniapps/<app>/assets/icon.svg`
([Canvas](../../../miniapps/canvas/assets/icon.svg), [Planner](../../../miniapps/planner/assets/icon.svg),
[Budget](../../../miniapps/budget/assets/icon.svg), [Help](../../../miniapps/help/assets/icon.svg)). The build places each drawing on one
suite tile — the same size, radius and near-black background for all four — so a glyph written
`fill="#fff"` reads on a light page. Help paints an opaque square of its own; the tile replaces that
square rather than nesting one background inside another, and the app's file is left untouched.
`@suite/miniapp` owns the card shape, parser and URL helper, so the phone reads the same contract as the
release build. A card is presentation only and is not signed. The archive's publisher signature and
file hashes remain the proof, and the catalogue entry is what a superapp verifies before it offers an
install. `scripts/release-index.mjs` uploads every archive, then its card, then the detached index
signature, and writes `index.json` last; a build whose archive has no card fails before anything is
published.

## Platforms

Linux ships a Flatpak, Android has release-signed APKs on the rolling release, and Windows ships an
unsigned installer. All three carry the four channels. macOS is configured but has no signing identity
and no public download, so there is nothing to install from it. A miniapp's `platforms` declaration is
what a superapp compares with its own kind and served capabilities; it does not create a build that does
not exist.

## The signature

Flatpak is the only desktop distribution, so the OSTree summary is the app-side signature boundary.

| Form | What is signed | Key | How it is verified |
| --- | --- | --- | --- |
| Flatpak | the OSTree summary | the store key, public half in the `.flatpakrepo` | `flatpak install` and `flatpak update` verify the summary and every object's content hash. |
| Release APK | the APK | the Android release certificate | Android compares it with the installed app's certificate before accepting an update. |
| Miniapp | the manifest core and every file hash | the miniapp signing key, public half pinned in the superapp | the superapp verifies the signature and hashes before it installs or runs a miniapp. |

A pre-release channel adds no third signature scheme. It is another branch under the same signed
summary. A miniapp adds a different boundary: it signs its manifest and hashes every file when it is
built ([Build a miniapp](../how-to/commands.md#build-a-miniapp)). The retired relay was the same kind of artifact as
the other Flatpaks: `run.suite.sync` is still on the same signed remote, and it gets no new build.
The retired tarball was the exception, and its `SHA256SUMS` was signed with the update key. That key
now signs nothing the suite ships; the key and its pin are kept until they are retired deliberately.
[Manage signing keys](../how-to/manage-signing-keys.md) states the procedures.

## What a channel cannot undo

Installing and uninstalling a channel is reversible, apart from the documents: remove the build and the
machine is where it was. These steps are not.

- **A newer document does not open in an older build.** A schema migration is one-way; a lower channel
  refuses the file rather than downgrading it. [File formats](./file-formats.md#opening-a-file-another-version-wrote)
  records the rule.
- **A copied document diverges once edited.** Copy-on-open makes the channel's copy its own document;
  export back refuses the stable folder rather than overwriting it, and is not a merge.
- **Removing the pre-release data deletes the pre-release documents.** The superapp removes the channel's
  data directory only after a confirmation; the stable folder is never in that path.
- **A store-key rotation does not reach an installed remote.** The remote carries the public half
  Flatpak verifies; a new store key needs the remote re-added with the new `.flatpakrepo` before a
  later update can verify.

## The badge

A channel badge is a promise, and it is persistent: a screenshot of the window shows which build is
running, and a restart does not remove it. It commits to four things:

- the build is that channel, not "newer than stable";
- it writes that channel's data root, separate from stable and from every other channel;
- an update moves within the channel and never across it;
- removing it leaves the stable documents alone.

A first run names the risk and the removal path in words, because a badge is not a warning. A stable
card has no badge: stable is the default and the baseline the others are compared to.

## Reading

- [Status](./status.md) for what ships today and which apps are miniapps.
- [File formats](./file-formats.md) for how a newer document is refused.
- [Release](../how-to/release.md) for the build and publish commands.
- [Keys](../how-to/manage-signing-keys.md) for the store, miniapp and Android keys.
- [Android](../how-to/android.md) for the APK channels and the release keystore.
- [Architecture](../explanation/architecture.md) for why the desktop superapp is separate from the miniapps.
