---
audience: user
---

# Superapps

A superapp is the installable environment: the window, the tab strip, the catalogue, the document
store, the trust store and the consent record. Suite ships two.

| Superapp | Platform | Install |
| --- | --- | --- |
| [Suite Desk](./desk.md) | Linux and Windows | Flatpak on Linux, installer on Windows |
| [Suite Go](./go.md) | Android | `suite-go.apk` |

Both run the same signed miniapps. A `.suiteminiapp` archive installs on either one, and a document
opens the same way. They differ in the services they serve: Desk runs the relay and the Command
Surface, Go is the phone shell.

[Install, update and remove](../install.md) is the shared install path.
