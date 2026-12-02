---
audience: developer
---

# Host

A host installs, verifies, sandboxes, renders and updates packs. Suite Desk is the
desktop host; Suite Go is the Android container. The host owns the window chrome, the
document service, the relay supervisor and the token sheet. It never reads an app
document and never learns a pack's domain.

- [Architecture](../explanation/architecture.md)
- [The mini-app model](../explanation/mini-app-model.md)
- [Suite Desk](../../hosts/desk/README.md) · [surface brief](desk/surface.md)
- [Suite Go](../../hosts/go/README.md) · [surface brief](go/surface.md)
- [Relay](../../services/relay/README.md)

The design boundary is in [`DESIGN.md`](../../DESIGN.md); host chrome is
`@suite/ui/chrome` and is never imported by a pack.
