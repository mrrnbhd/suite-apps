---
audience: developer
---

# Sync

Suite sync lets two or more devices converge on one document through a relay a person runs. The
relay stores sealed frames and the signed records it needs to admit them; it holds no document key
and cannot read, merge or describe a document. This section covers the protocol, its session type,
the key hierarchy, the threat model and the superapp capability an app uses.

## Pages

- [The sync protocol](./protocol.md) — identity, membership, frames, the transport and the invariants.
- [The protocol as a session type](./sessions.md) — the same conversation with the epoch rule built in.
- [The blind relay](./blind-relay.md) — keys, the frame log, revocation, wakes and the demo exit.
- [Threat model](./threat-model.md) — assets, actors, mitigations and accepted limits.
- [The sync capability](./capability.md) — what a superapp offers an app or a miniapp, and the failure shape.
- [Decisions](./decisions.md) — the rules that bind the relay and its clients.
- [Planner's state](../go/planner.md) — the first miniapp to sync through the superapp.
- [The module contract](../go/contract.md) — the reserved `sync` row on Go.
- [Leave a relay running](../../how-to/leave-a-relay-running.md) — run and back up a relay on a machine you own.

The pair handshake that admits a second device is in [the pairing note](../go/pairing.md).

## Two devices in one workspace

The workspace id lives in the document file, so the joining device needs a copy of the document
before it can join. The shape is: copy the document to the second device, share the workspace on
the first device to get an invitation, then join with that invitation. The invitation is single
use; the relay spends it on the first key package and pins that device's key. The second device
shows `waiting` until the first device admits it, then receives a welcome and a snapshot.

A restart of the relay does not lose the document. Each device asks for the frames after the last
index it applied, and the relay replays them from its log. Presence arrives live and is never
written into the document.

## Limits

The relay stores ciphertext, so it can be replaced and the document stays a file the app owns. It
also cannot push: a device with the app closed learns nothing until it opens. Frames older than the
retention window, 30 days by default, are dropped, so a device away longer needs a snapshot from a
peer. TLS is pinned by fingerprint rather than issued by an authority. The [threat model](./threat-model.md)
lists the metadata the relay still sees.
