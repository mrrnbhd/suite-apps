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
`documents`, `files`, `relay` and `commands`. It does not ask for notifications, and it runs on Desk only
for now. Suite Go serves neither relay nor commands. The `files` grant is Chat's own scoped folder and the person-consented file picker. The identity
private key, contacts, workspace id and sync position live in that folder, never in browser storage;
export and import use the picker.

## Pair

Pairing uses the same friend code, friend link and invitation as the rest of Suite. Chat does not have an
account and does not search a directory. A conversation is one document and one grant: the people who hold
it can read it, and there is no separate group key to manage in this slice.

Open **Pair** from the Chat header. The surface shows this device's friend code, a copyable link and a QR
that carries the same link. Add the other person before opening their invitation:

1. On the device that already has the conversation, open **Pair** and copy the code, link or QR.
2. On the other device, open **Pair**, type or scan that code in **Friend code or link**, give the person a
   name and choose **Add**.
3. On the first device, connect a relay in **Relay** first. Then open **Pair**, choose **Make an
   invitation**, and send the one-use link it shows.
4. On the other device, paste the link into **Join with an invitation** and choose **Join**.

The invitation is shown while it waits. When the other device appears and the conversation arrives, Chat
closes the wait and adds the conversation to the list. An invitation expires after a day and works once. A
refused or expired link says what happened; ask for a fresh invitation rather than reusing the old one.

If you already know the person's code, you can add it before either device has a relay. The optional link
and QR carry the public key, so a scan completes the contact in one step.

## Relay

**Relay** sets the one address this installation uses. A relay on this machine may use a `ws://` address;
anything else needs `wss://` and the certificate fingerprint the relay prints at startup. The surface shows
the same honest state as the pill: **Offline**, **Connecting**, **Synced** or **Sync gap**. **Disconnect**
returns Chat to local only and keeps every document on this device.

Chat runs with no relay configured. The surface says **Local only**; the conversation list, thread,
composer, export and import all keep working. Nothing is queued at a service you did not choose.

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

Open **Files** from the Chat header. **Export conversation…** writes the open conversation as
`suite.chat.conversation` JSON to a destination you choose. **Import conversation…** opens one of those
files as a new conversation on this device.

Export is plaintext: it leaves this device's own store, so store it where you would store any other
readable copy. This build does not encrypt the conversation at rest; the `files` grant holds the
conversation and the sync identity as plaintext in the superapp's scoped store.

The export carries the conversation, not the installation's workspace id or identity key. Importing on
another device is a local copy under that device's own workspace, not a pairing. Importing on the same
device gives the copy a new conversation id, so the list never holds two conversations with one id.
Import reads and checks the whole file before it creates anything. A refused file explains the reason,
usually a newer schema, a damaged document, an id already present or one that is not a Chat
conversation, and leaves the open conversation untouched.

The minimal encrypted envelope v2 exists in `src/atRest.ts`, but this build does not supply a workspace
key. The conversation document, the identity private key, contacts and the workspace id are therefore
plaintext in the superapp's scoped store. The full encrypted workspace in
[#593](https://github.com/mrrnbhd/suite-apps/issues/593), including passphrase and recovery wraps,
unlock and migration, is not part of this slice.

## Limits

- One device per member in this slice. The frame path does not assume only two members.
- No attachments, presence, typing indicator, calls, group administration or notification delivery.
- No account, directory or telemetry. The friend code is the only way to meet another device.
- A compromised device or an unlocked session is outside the threat model. The relay sees metadata and
  timing even when it cannot read the messages.

The [superapp specification](../../spec/superapp.md) owns the sync and encryption clauses. The
[Chat README](../../../miniapps/chat/pack/README.md) owns the development commands and code layout.
