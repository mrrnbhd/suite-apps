# Suite Go

**One mobile app for the Suite domains.** A container that opens one domain at a time, hands it a
document, and stays out of its way.

> **v0: the shell, tabs and an install path.** Scratch is the reference module that proves the
> contract in a development build. A signed miniapp installs from the catalogue or a file, opens in its
> own tab, and appears on Home through the same declaration path.
> [Planner's state](../../docs/developer/reference/go/planner.md) is where the first real domain stands.

## Why one app

The suite is three domains and a hub, and on a desktop that separation is worth paying for: separate
windows, separate files, separate update feeds. On a phone it is not. Three app store listings, three
signing pipelines, three onboarding flows and three ways to be confused about which app holds what is
a tax paid three times for a separation a phone does not need.

The thing to guard against is not the single binary, it is the single _screen_: one dashboard showing
tasks and budget envelopes together because they happen to live in the same process. So the container
keeps the domain boundaries exactly as hard as they are on the desktop. It knows how to launch a
module, hand it a document handle, and nothing else.

## Two rules

1. **The container never reads a document.** It carries bytes and a name. `.planner`, `.budget` and
   `.canvas` are shapes their own apps own.
2. **The container never learns a domain.** It routes on what a module _declares_. There is no
   `if (module.id === "planner")` anywhere in the shell, and there should never be one.

## What exists

| Area                 | State                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@suite/go` contract | Module declarations, capability routing, capture intents, superapp services, teardown isolation, the per-miniapp identity derivation and its sign guard                                                                                                                                                                                                                                                                                   |
| Shell                | Open-app tabs that persist and restore, Home with a suite mark and the verified catalogue's shadow shelf, a first-run wizard on a fresh profile or after Reset, Settings → Apps and Backup, a capture bar, pinned apps and recents; honest empty states                                                                                                                                                                            |
| Domain modules       | Scratch proves mount, document handoff, capture and teardown in development builds; no built-in domain ships in a release build                                                                                                                                                                                                                                                                                                    |
| Miniapps                | A signed miniapp installs from a file; **Browse apps** lists, installs, updates, reinstalls and removes from the operator-signed catalogue; a miniapp declaring `files` gets its own scoped store and the platform picker/share sheet; `identity.miniapp` is derived per `(publisher, miniapp)`; consent is remembered per version and capability; [Planner's state](../../docs/developer/reference/go/planner.md) records where the first real domain stands |
| Document bridge      | Document bytes cross the miniapp frame as `Uint8Array` (structured clone and a bounded transfer), not base64; file payloads keep their own format                                                                                                                                                                                                                                                                                     |
| Android              | Debug APK installs and launches on a physical device over USB; the adaptive launcher icon keeps the suite mark inside the safe zone                                                                                                                                                                                                                                                                                                |
| iOS                  | Parked: wired by convention but built nowhere, so there is no simulator artifact until the build returns                                                                                                                                                                                                                                                                                                                           |
| Sync                 | Seam designed, no transport. `ModuleSuperapp` is where it will arrive                                                                                                                                                                                                                                                                                                                                                                  |

## First run

A fresh profile opens the shared first-run wizard before the chrome. The apps step reads the
verified catalogue first: while it is loading it says so, and a refusal shows the catalogue's own
sentence with **Refresh** instead of an empty picker. It selects every **available** app (an
installed, update or unavailable row is left unchecked). The appearance step names each chosen app
with its description, publisher and verification in plain words, and only the access it can use;
it omits the access list when there is nothing to say. **Install** runs the same verified catalogue
installer and consent record the library uses, concurrently, and **Continue to Home** reveals Home.

The record is one key in the shell's profile, `suite-go:shell:first-run`: `started` once the wizard
is first shown, `done` when it finishes. A relaunch in the middle of setup keeps the wizard at the
apps step, even after a theme choice or the tabs and Screens the previous launch wrote. A keyless
profile is either fresh or an upgrade from before the wizard: documents, a chosen theme or
installed apps mark it `done` without asking again. The wizard cannot complete while the catalogue
is unknown. Reset Suite removes the key with the rest of the `suite-go:` profile, so the next
launch is a first run again.

## Backup

**Settings → Backup** writes one encrypted `.suitebackup` file through the share sheet. The adapter
(`src/superapp/backup.ts`) joins the shell's `suite-go:` key-value state, the documents in IndexedDB, the
miniapp files under `miniapp-files/` and the device key under `identity/`, then uses the shared container,
KDF and inclusion rule (`@suite/superapp-policy/backup`). The manifest records `superapp: "go"` and a Desk
bundle is refused before any store is touched; cross-superapp portability is #575 and S2.8. Installed apps
are recorded as `{id, publisher, version, capabilities}`; miniapp archives are not copied and nothing
reinstalls them automatically.

Restore uses the system file picker, decrypts and verifies in memory, shows the contents and date, and
requires an explicit replace confirmation. It saves a pre-restore bundle with its own random key; the
key is written as the matching `.key` file in the app's documents directory. If a later write fails,
Suite Go puts the previous keys, documents, miniapp files and identity back; if even that rollback fails,
restore the named pre-restore file and its key from **Settings → Backup → Choose a backup…**. The
device identity is a separate choice: turning it on replaces this device's key, and turning it off (or
restoring a bundle with no identity) keeps the current key. Two live devices with one identity can
conflict in sync. The shell reloads after a successful restore.

**Settings → Backup → Reset Suite** clears the same stores and reloads. It releases every mounted
miniapp first, then cancels the OS-scheduled reminders and removes the `suite-go:` key-value entries
(tabs, theme, density, recents, Screens, consent and the first-run flag), the IndexedDB documents,
`miniapp-files/`, the installed miniapp directories under `miniapps/` and `identity/device.json`. The app
code stays. The reload shows the first-run wizard again, gated by
`suite-go:shell:first-run`; see [First run](#first-run). The adapter is `src/superapp/reset.ts`, and a
failure returns a sentence while Settings stays usable.

## Run it

```sh
pnpm install
pnpm run doctor          # what is present, what is missing, what to run
pnpm android:install     # build, install and launch on the attached phone
pnpm android:watch       # the same, again, on every save
pnpm android:emulator --start suite-go-atd
pnpm android:eval "document.body.innerText"   # ask the running app a question
pnpm android:ax --assert                      # fail on an unnamed control
pnpm check               # lint, types, tests
```

`pnpm android:eval` is how a device gets asserted on. WebView content is invisible to
`uiautomator` and screenshot diffing only guesses, so the container's own state is read back over
DevTools: `pnpm android:eval "localStorage.getItem('suite-go:shell:list')"`.

`pnpm run doctor` exists because the failure modes here are unhelpful: a phone that is attached but
unauthorised looks exactly like one that is not attached, and Gradle reports a missing SDK component
in a stack trace whose useful sentence is twenty lines in.

## Install the APK

Suite Go ships as a **release-signed APK** attached to the rolling Suite release, in the same four
channels as the desktop superapp: `stable`, `slop`, `nightly` and `preview`. It is what you sideload
and what the owner tests; there is no Play Store build.

```sh
mise exec -- node scripts/android-release.mjs                 # stable
mise exec -- node scripts/android-release.mjs --channel slop \
  --revision "$(git rev-parse --short=7 HEAD)"                # slop, nightly or preview
mise exec -- node scripts/android-release.mjs --publish       # attach it to the rolling release
adb install -r -t superapps/go/.dev/release/suite-go-<version>.apk
```

A release build is signed by the key at `~/.config/suite/keys/suite-go-release.jks`, never by
`~/.android/debug.keystore`. `pnpm android:key status` says whether the key in hand is the one the
tree pins, and the build refuses any other certificate before it names or uploads the APK, so a
debug-signed artifact cannot become the public one.

Stable is `run.suite.go`. Each pre-release channel has its own package id — `run.suite.slop.go`,
`run.suite.nightly.go` or `run.suite.preview.go` — so stable, slop, nightly and preview install and
update side by side; a pre-release asset is `suite-go-<channel>-<version>.apk`, and a slop build adds
the commit (`suite-go-slop-<version>-<sha7>.apk`). Nightly and preview
moved from the shared `run.suite.slop.go` id, so an older nightly or preview install reinstalls once
under the new id; no app data is migrated. The rolling release also
carries stable as
[suite-go.apk](https://github.com/mrrnbhd/suite-apps/releases/latest/download/suite-go.apk),
so that URL always names the newest stable build; `suite-go-<version>.apk` remains canonical.

`pnpm android:install` stays the dev loop: it builds a debug APK signed by this machine's debug
keystore. That is a different signature from the release key, so installing a debug build over a
release build means uninstalling one of them first. [Android notes](../../docs/developer/how-to/android.md) cover
the channels, the `versionCode` rule, the keystore and the device.

## Packages

| Path                        | Owns                                                                             | Does not own                                     |
| --------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------ |
| `superapps/go/src/contract` | Module declarations, routing, superapp interfaces, teardown                          | Any domain schema, any I/O, any React at runtime |
| `src`                       | The shell: home, capture resolution, document store, Settings and the superapp theme | What any document means                          |

See [the contract](../../docs/developer/reference/go/contract.md) for what a module may do, and
[adding a domain](../../docs/developer/how-to/add-a-miniapp.md) for how little the container needs to change.

---

For the product story and the influences behind it, read
[What Suite is](../../PRODUCT.md).
