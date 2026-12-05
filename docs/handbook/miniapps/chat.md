---
audience: user
---

# Chat

Chat is a text conversation for two people, built for groups later. It opens and sends offline. A relay
carries changes to the other device when one is available, and the relay is never the only copy.

Chat is not published yet. The source in this tree has the conversation document, pairing, sealed frames,
reconnect and backfill, and a minimal encrypted-at-rest envelope. The conversation surface is the miniapp
entry in `miniapps/chat`.

## Install

Install **Suite Chat** from the superapp catalogue, or open its `.suiteminiapp` file directly. The archive
is signed, so the superapp refuses one whose files or signature do not match the manifest. Chat asks for
`documents`, `relay` and `commands`. It does not ask for `files` or notifications, and it runs on Desk only
for now. Suite Go serves neither relay nor commands.

## Pair

Pairing uses the same friend code, friend link and invitation as the rest of Suite. Add the other person's
code in the superapp's contacts surface first, then open their invitation. Chat does not have an account and
does not search a directory. A conversation is one document and one grant: the people who hold it can read
it, and there is no separate group key to manage in this slice.

An invitation expires and works once. If somebody sends a fresh one, add the new invitation rather than
reusing the old link.

## Offline use

Open Chat with no relay reachable. The conversation list and thread still read from this device, and the
composer still sends. A message is written to the document first. The connection pill says **Offline**;
that is a transport state, not a claim that the message is lost.

When a relay comes back, Chat reconnects from its saved position and asks for the frames it missed. A frame
that was already applied is ignored. If the relay has dropped frames the device still needs, Chat says
**Sync gap** and names the missing position. It does not skip the gap and call the conversation current.

## What syncs, and when

Each conversation has one MLS group. Every change is sealed with MLS before it leaves the device, and the
relay stores and numbers the sealed frames. Reconnect, backfill and replay are part of the frame path.

A local edit is never blocked by the network. The record on this device is the one the thread reads. Sync
catches up in the background and the connection pill changes to **Synced** when the relay has answered.

## What the relay can see

The relay sees an opaque workspace id, device id, epoch, frame kind, size, sequence number and arrival time.
It does not see the conversation id, its title, a member name or a message body. The document and the
message text stay inside the sealed frame.

The relay also stores the signed role records, invitations, pinned keys and removals it needs to decide who
may post. Those are public metadata. Removing a member rotates the group for later frames, but a copy
already made cannot be recalled. The UI says so when a device is removed.

## Export and import

Export writes the conversation as `suite.chat.conversation` JSON. Import opens that file as a new
conversation on this device. Export is plaintext: it leaves the encrypted workspace boundary, so store it
where you would store any other readable copy.

At rest, a conversation can be written in the minimal encrypted envelope v2 when a workspace key is
supplied. The full encrypted workspace in [#593](https://github.com/mrrnbhd/suite-apps/issues/593),
including passphrase and recovery wraps, unlock and migration, is not part of this slice.

## Limits

- One device per member in this slice. The frame path does not assume only two members.
- No attachments, presence, typing indicator, calls, group administration or notification delivery.
- No account, directory or telemetry. The friend code is the only way to meet another device.
- A compromised device or an unlocked session is outside the threat model. The relay sees metadata and
  timing even when it cannot read the messages.

The [superapp specification](../../spec/superapp.md) owns the sync and encryption clauses. The
[Chat README](../../../miniapps/chat/pack/README.md) owns the development commands and code layout.
