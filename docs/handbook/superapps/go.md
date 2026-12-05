---
audience: user
---

# Suite Go

Suite Go is the Android superapp. One app opens a miniapp at a time, hands it a document, and stays
out of its way. It keeps the same boundaries as Desk with fewer services: the container never reads a
document and never learns a miniapp's subject.

## Install

Download `suite-go.apk` from the rolling release page and install it over USB:

```sh
adb install -r -t suite-go.apk
```

Suite Go is not a Flatpak and does not update itself. Install a newer signed APK the same way.
[Install, update and remove](../install.md) covers the miniapp catalogue.

## What you see

- **Home** shows installed miniapps, pinned apps and recents, with named placeholders for an empty
  state.
- **Tabs** open one miniapp at a time and restore after a restart.
- **Settings → Apps** installs from the catalogue or a file and records consent per version and
  capability.
- **Settings → Backup** writes one encrypted `.suitebackup` file through the share sheet.

The [Go README](../../../superapps/go/README.md) owns the container contract and the build commands.
[The Go reference](../../developer/reference/go/surface.md) records the surface.
