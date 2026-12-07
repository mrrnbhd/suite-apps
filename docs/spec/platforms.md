---
audience: developer
---

# Platform support specification

Status: draft 0.2. Target matrix. Today Linux Flatpak, Android APK and an unsigned Windows x64
installer are the public forms; macOS remains a build/test target until signing exists.
`.github/workflows/nightly.yml` builds the Windows installer and zip, and unsigned macOS arm64
zips of Suite Desk at 02:00 UTC and on dispatch, attests an SBOM and provenance for each, and keeps
the macOS artifact as a 14-day test artifact. It publishes nothing. The Windows installer is the same file the rolling
release attaches; it is unsigned, so SmartScreen warns, and stable, nightly and preview have no
auto-update. A packaged slop build checks its own `suite-slop-*` release page and installs a newer
unsigned installer after a checksum check and a confirmation. The same run builds the iOS simulator app from the
committed `superapps/go/ios` project with Swift Package Manager and no signing identity; an iOS device
build needs Apple signing and stays out of the matrix. The delivery contract is
[delivery.md](delivery.md); the pipeline is [ci.md](ci.md).

## 1. What a tier means

- **Tier 1 — shipped.** Built, tested, published and supported. A regression blocks a release.
- **Tier 2 — built and smoke-tested.** Artifact exists for testing or pre-release review; not a
  public support promise. A regression blocks the platform job, not the whole release.
- **Tier 3 — build-only.** Compiles, may be untested; no artifact promise. A failure is reported, not
  release-blocking.

A platform is not “supported” because a build exists. It is supported when the tier says it is
published and tested.

## 2. Matrix

| Platform | Form | Tier | Build runner | Test | Distribution |
| --- | --- | --- | --- | --- | --- |
| Linux x86_64 | Flatpak | 1 | `ubuntu-latest` | Full gate, e2e, clean install | Own Flatpak remote |
| Android arm64 | APK | 1 | `ubuntu-latest` | Unit, install; a device smoke is a person's pass | GitHub release |
| Linux aarch64 | Flatpak | 2 | `ubuntu-24.04-arm` | Build, install smoke | Test remote; publish when the remote carries it |
| Android x86_64 | APK | 2 | `ubuntu-latest` | Local emulator | Test only |
| Windows x64 | Unsigned NSIS installer | 1 | `windows-latest` | Build, silent install, launch smoke | GitHub release, beside the Flatpak |
| macOS arm64 | Unsigned zip/dmg | 2 | `macos-latest` | Build, Electron smoke | Test artifact only |
| iOS simulator | Simulator app | 2 | `macos-latest` | Build; a simulator smoke is a person's pass | Test artifact only |
| Windows arm64 | Unsigned zip | 3 | `windows-11-arm` | Build-only | None |
| macOS Intel | Unsigned zip | 3 | `macos-15-intel` | Build-only | None |
| iOS device | — | 3 | Future | Future | Apple signing/TestFlight later |

**P2.1** The current public surface is exactly three rows: Linux x86_64 Flatpak, Android arm64 APK
and the Windows x64 installer. The rest are verification targets. A test artifact is never presented
as a stable download.

**P2.2** The Android APK is universal until ABI splits are proven. Tier 1 means arm64-v8a devices;
x86_64 is the emulator; 32-bit ARM is best-effort and may be dropped.

**P2.3** A platform matrix job is informative when its tier is 2 or 3. A Tier 1 failure fails the
release. A Tier 2 failure opens an issue and blocks that platform's artifact, not the Linux release.

## 3. Lifecycle

| Component | Current line | Policy |
| --- | --- | --- |
| Electron | [The apps' `package.json`](../../superapps/desk/package.json) | Latest three stable majors; 8-week cadence; upgrade within two majors of current |
| Node.js | [`engines` in the root `package.json`](../../package.json) | Active/Maintenance LTS; plan the next LTS before the current one leaves maintenance |
| Flatpak runtime | [The Desk manifest](../../packaging/flatpak/run.suite.desk.yml) | Two-year lifecycle; review annually and upgrade before security-only |
| Android SDK | [`variables.gradle`](../../superapps/go/android/variables.gradle) | Target the current API; revisit minSdk when device data supports a higher floor |
| macOS | Electron's current minimum | Unsigned builds; notarization later |
| Windows | Electron's current minimum | Unsigned builds; Authenticode later |
| iOS | The simulator runtime bundled with Xcode | Simulator only; device support later |

**P3.1** A version is never restated in prose as a promise; the table names the current line and the
policy. The exact version lives in `package.json`, the Gradle files or the manifest.

**P3.2** A runtime upgrade is a normal PR with a gate run. A platform EOL is an issue, not a surprise.

**P3.3** Electron and Node upgrades are separate changes. Do not combine a runtime bump with a feature.

## 4. Build and deploy

**Linux.** `ubuntu-latest` builds the Electron app and the Flatpak. The Flatpak identity is stable or
pre-release, and the channel is the branch. Publish to the signed OSTree remote; verify with a clean
`flatpak install`.

**Android.** `ubuntu-latest` runs the Gradle release build. The release key signs stable and
pre-release; the certificate digest is pinned. Publish the APK and checksum to GitHub Releases.
A device or emulator smoke is a person's pass; no remote device lane runs one.

**Windows.** `windows-latest` runs the Electron build unsigned. The release artifact is a per-user
NSIS installer with its own channel identity (`run.suite.desk`, or `run.suite.<channel>.desk` on a
pre-release), a Start-menu entry and a checksum beside it. Every channel ships one: `release.yml`
builds stable, nightly, preview and slop. There is no Authenticode
signing and no Authenticode, so SmartScreen warns on first run and the release notes say so. Stable,
nightly and preview have no app auto-update. A packaged slop build checks its own release page for a
newer `Suite-Desk-Slop-Setup-*.exe`, verifies the `.sha256` beside it, and installs it after a
confirmation; the installer stays unsigned. The platform matrix also keeps an unsigned zip for its
launch test. The installer is built in its own
job, attested on the release channels, and attached to the rolling draft before publication; slop
attaches it to its own page without an SBOM or attestation.

**macOS.** `macos-latest` (arm64) builds unsigned. The artifact is a zip or dmg with a README that
says Gatekeeper will block it until the person allows it. No notarization, no auto-update, no public
stable. Use `macos-15-intel` only when a build needs more than 3 CPU/7 GB.

**iOS.** `macos-latest` builds the simulator app; a person runs it on a simulator. No device build, no
TestFlight, no App Store. A device target is a future Apple-signing decision.

**Remote device lanes.** None. The Android emulator and the iOS simulator run on a person's machine
when a release needs that pass; the repository holds no device provider configuration and no
GitHub App check for one. A cloud device lane is a future decision, and its cost is the reason it
was retired once already.

**P4.1** A mobile proof of changes is a person's pass, recorded where the change needs it. It is not
a workflow job and not a required check.

**P4.2** A macOS or iOS test artifact attaches to a draft or pre-release with its checksum; it is
never presented as a stable download. The Windows installer is a shipped row on all four channels: it
attaches to the draft with its checksum, and on stable, nightly and preview the release manifest
carries its digest and the Windows job's provenance attestation names the bytes. Slop attaches the
installer and checksum only. Unsigned means SmartScreen will warn; the release notes and README say
so.

## 5. Test coverage

| Tier | Required evidence |
| --- | --- |
| 1 | Unit, typecheck, build, e2e on the affected app, clean install, signature check (on Windows: the SHA-256 in the release manifest and the build provenance attestation; Authenticode is not available yet) |
| 2 | Build, unit/smoke, launch and one happy path; a mobile device pass is a person's |
| 3 | Build only; failure reported with the exact error |

**P5.1** A Tier 1 platform with no install test is not Tier 1. A Tier 2 platform with no launch test
is not Tier 2.

**P5.2** Accessibility, reduced motion and keyboard paths are superapp properties, not per-platform
afterthoughts. A platform that cannot meet them is Tier 3 until it can.

## 6. Upgrade cadence

- Monthly: review Electron/Node/Flatpak/Android support lines; open an issue for anything within one
  major of EOL.
- Quarterly: run the full matrix including Tier 2/3; update this table.
- Per release: verify the Tier 1 install paths and the APK certificate.
- Per year: review Flatpak runtime and Android target; plan the upgrade.

## 7. Non-goals

- No Apple Developer ID, notarization, App Store or TestFlight in v1.
- No Windows auto-update outside the slop channel, and no Authenticode, MSIX or Store listing in v1;
  the installer is unsigned.
- No public unsigned macOS download presented as stable.
- No iOS device build without an Apple signing decision.
- No Flathub pre-release or Play Store listing.
