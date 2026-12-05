---
audience: user
---

# Suite Desk

Suite Desk is the desktop superapp and the only desktop install path. One window holds a tab per
miniapp, a Home Screen before any miniapp, and the catalogue. Each miniapp runs on its own origin in
a sandbox and sees only the documents and files you grant it.

## Install

Add the signed remote once, then install the stable build:

```sh
flatpak remote-add --user --if-not-exists --from suite https://flatpak.suite.run/suite.flatpakrepo
flatpak install --user suite run.suite.desk
```

Updates arrive through Flatpak (`flatpak update --user`); Desk does not install its own update. The
Windows installer is on the rolling release page. Stable, nightly, preview and slop install side by
side and keep separate data.

[Install, update and remove](../install.md) covers the miniapp catalogue and the retired Flatpaks.
[Channels](../../developer/reference/channels.md) owns what each channel promises.

## What you see

- **Home** opens first and lists installed miniapps, their widgets and the catalogue.
- **Tabs** keep one miniapp per tab. Restarting Desk restores them.
- **Settings → Miniapps** installs, updates, reinstalls and removes a signed miniapp. The record
  beside each entry names the publisher, key fingerprint, version, capabilities and any refusal.
- **Settings → Backup** writes one encrypted `.suitebackup` file and restores it.
- **Command Surface** is one input with Capture, Command and Search modes. It reaches only a miniapp
  that declares commands and that you allowed.

The [Desk README](../../../superapps/desk/README.md) owns the boundary, the data paths and the
development commands. [Desktop surface](../../developer/reference/desk-surface.md) records the
window's shape.
