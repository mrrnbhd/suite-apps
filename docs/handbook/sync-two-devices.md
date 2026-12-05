---
audience: user
---

# Sync two devices

The sync relay is run by a person, not by the project. This walkthrough runs one locally and connects
two Canvas clients to it. It proves the transport; it is not the shipped security model.

> The relay stores sealed frames it cannot read, plus the signed roles, invitations, pinned keys and
> removals it needs to admit them. It serves `ws://` on `127.0.0.1` by default; a relay other devices
> reach uses `wss://` with a self-signed certificate the app pins by SHA-256.

## What you need

- This repository, with dependencies installed.
- A built sync server.
- Two Canvas desktop instances: separate data directories, or two machines.

## The shape

1. Run the relay: build the checkout and run the headless CLI against a store directory. There is no
   app to install any more; the relay is a superapp capability and its headless CLI is the operator path
   ([Leave a relay running](../developer/how-to/leave-a-relay-running.md)).
2. Open the document in Canvas desktop and press **Share** in the Sync dialog.
3. Give a second device a copy of the `.canvas` file and an invitation link from the first device.
   The link carries a signed envelope naming the inviter, and the joining app resolves that name
   against its own contacts.
4. Press **Join** on the second device. A known contact connects without a second certificate
   question; an unknown code is refused with the code to add, so add it and press Join again. The
   friend code and contact list are described in
   [Canvas's Sync status](../../miniapps/canvas/handbook/chrome/sync-status.md).
5. Edit a card in one; watch it arrive in the other.

The shape of that run, from sharing a workspace to admitting a second device, is in
[the sync section](../developer/reference/sync/README.md). The protocol and the frame store are in
[the sync protocol](../developer/reference/sync/protocol.md).

## What to look for

- `GET /health` reports two clients.
- The title bar no longer says "Local only".
- A card created in one client appears in the other.
- Restarting the relay keeps the frames and their positions; clients reconnect and catch up.

## What this does not prove

- Transport is pinned, not authority-issued. This walkthrough stays on loopback `ws://`; a reachable
  relay uses `wss://` with a self-signed certificate and the app pins its SHA-256 fingerprint. A
  network attacker cannot read the header or timing of a pinned connection, but can still drop it,
  and the relay still sees that metadata.
- The relay sees metadata: workspace and device ids, epoch, kind, size and timing, plus the signed
  roles, invitations, pinned keys and removals. See [the threat model](../developer/reference/sync/threat-model.md).
- No background delivery. Both clients are open and connected.

The store is described in [the blind relay record](../developer/reference/sync/blind-relay.md).
