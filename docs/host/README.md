---
audience: developer
---

# Host

A host installs, verifies, sandboxes, renders and updates packs. Suite Desk is the desktop host;
Suite Go is the Android container. The host owns the window chrome, the document service, the
relay supervisor and the token sheet. It never reads an app document and never learns a pack's
domain.

| Page | Answers |
| --- | --- |
| [Architecture](architecture.md) | The host, pack and relay boundaries |
| [The mini-app model](mini-app-model.md) | What Suite borrows from MiniApps and where it differs |
| [Host decisions](decisions.md) | The desktop host's binding decisions |
| [Interop](interop.md) | How a pack hands work to another pack |
| [Suite Desk](desk/surface.md) | The desktop surface brief |
| [Suite Go](go/surface.md) | The Android surface brief |
| [Sync](sync/README.md) | The relay protocol, sessions and threat model |

The app entry points are [Suite Desk's README](../../superapps/desk/README.md),
[Suite Go's README](../../superapps/go/README.md) and [the relay's README](../../services/relay/README.md).

Host chrome is `@suite/ui/chrome`; a pack imports `@suite/ui` and never the subpath.
