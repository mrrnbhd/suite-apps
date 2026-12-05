---
audience: developer
---

# Encrypted workspace

Status: **target**. This page is normative for the encrypted-workspace format behind S6.10,
S13.5 and S13.8–S13.11; S14.5 owns the recovery kit and S14.7 owns the backup, export and sync
answers. [superapp.md](superapp.md) owns the clause IDs and the product contract.
[ledger.md](ledger.md) records that none of the encrypted workspace is implemented yet, so no page
may present it as a shipped feature.

The promise is narrow and deliberate: an installation has at most one opt-in workspace, whose
**documents** are ciphertext at rest under one passphrase and a one-time recovery kit. It is not a
vault, not full-disk encryption and not a promise about a compromised operating system. This page's
**workspace** is the at-rest key domain, not the sync workspace in S7; its `workspaceId` is not the
sync workspace id and the two are independent. An installation has at most one encrypted workspace
in the first slice. A document from a different
workspace cannot be opened here until an import and re-encryption clause exists; it is refused with
`wrong-workspace`, not silently adopted. Multiple workspaces per installation are a later clause.

## 1. What the workspace covers

| Path or thing | First slice | Why |
| --- | --- | --- |
| Superapp document envelopes (Desk `documents/`, Go's document store) | Encrypted (v2) | The user's Canvas, Planner and Budget documents. Help declares no document today |
| The document's labels inside its payload | Encrypted | A title or a name the miniapp stores in its payload is covered by the same ciphertext |
| Superapp-written document copies (`.bak`, pre-migration, temporary, quarantine) | Encrypted (v2) | A plaintext superapp copy would defeat the promise |
| Miniapp files under `files/` | Plaintext, later | A miniapp owns them and can put user content there; the gap is named in the UI |
| Caches, logs, recents, reminders, consent, publisher trust | Plaintext, later | Superapp state, not a document envelope |
| Screens and the Space document | Plaintext, later | They are superapp files in their own format, not a document envelope |
| Installed miniapp code, catalogue, relay state | Plaintext | Not user data; not in scope |
| Exports, save-as copies, miniapp backup features | Plaintext unless the encrypted backup | A person's copy leaves the workspace boundary |
| `.suitebackup` | Encrypted under the backup passphrase | A separate passphrase; see §7 |

A packed or synced installation may still contain a document in a miniapp's `files/` folder. The superapp
cannot tell user content from miniapp state, so it MUST NOT claim the whole installation is encrypted.
The enabling surface names the excluded paths in one sentence, not a footnote.

## 2. Threat model

| Threat | Covered by the first slice | How, or why not |
| --- | --- | --- |
| A lost or stolen device, powered off or before unlock | Yes | Documents are ciphertext; the key is not on disk |
| A copied document file, a cloud folder, a backup drive without the key | Yes | Without the passphrase or kit, the ciphertext does not open |
| A person who has the passphrase, the kit or an unlocked session | No | Both are bearer secrets; there is no second factor |
| Malware, a keylogger, a compromised OS, screen capture | No | The superapp process is trusted by S13.1 |
| OS swap, hibernation, crash dumps, filesystem snapshots, disk backups | No guarantee | Use OS full-disk encryption as well |
| A document shared through sync | Unchanged | Frames are sealed under the sync keys; a member can read what it is given |
| Metadata: file names, sizes, timestamps, workspace id, key id, KDF parameters, IVs | Visible | The envelope header is readable; §3.1 and §8 list the fields |
| A plaintext copy made before encryption was enabled | Not recalled | Migration only reaches files the superapp owns |
| Recovering a deleted plaintext block | Not guaranteed | Unlink is not overwrite; see §6 |
| A newer or corrupted file | Refused, not replaced | S6.4 and §3.4 |

The copy on the enabling surface says, in one sentence: a lost or stolen device, a copied file or a
cloud folder without the passphrase is protected; an unlocked session, malware or a compromised
computer is not. A surface MUST NOT summarize the feature as "secure" without that sentence.

## 3. Envelope v2

Envelope v2 keeps the v1 prefix, so one reader recognises both forms.

| Offset | Bytes | Field |
| --- | --- | --- |
| 0 | 8 | magic, ASCII `SUITEDOC` |
| 8 | 2 | envelope version, big-endian; `2` |
| 10 | 4 | header length `n`, big-endian |
| 14 | `n` | header: canonical UTF-8 JSON, keys in the order below |
| 14 + `n` | rest | one AES-256-GCM ciphertext, including the 16-byte tag |

The payload's additional authenticated data is the **payload descriptor**: the header's immutable
core, canonical JSON with exactly `cipher`, `ciphertextLength`, `documentId`, `iv`, `keyId`, `miniappId`,
`payloadChecksum`, `payloadLength`, `publisher`, `schemaVersion` and `workspaceId`, in that order. A
changed core byte — the document id, the payload IV, a length, the checksum, the workspace id — fails
authentication instead of opening under a different key.

The descriptor deliberately leaves out `kdf`, `salt`, `passphraseWrap` and `recoveryWrap`. A
passphrase change or a kit replacement rewrites those fields, and S13.9 requires that it not
re-encrypt the payload; authenticating them with the payload would force a full rewrite. They are
authenticated by their own wrap tags and contexts in §4 instead. This is the one place the format
does not authenticate the whole header with the payload, and the reason is the rewrap rule.
Decryption is byte work: the superapp verifies and decrypts the payload but MUST NOT parse it (S6.1).

### 3.1 Header fields

Keys are written in this exact order, with no whitespace, and every binary field is standard base64
with padding.

| Key | Type | Rule |
| --- | --- | --- |
| `cipher` | string | `"AES-256-GCM"` |
| `ciphertextLength` | integer | `payloadLength + 16`; checked against the bytes after the header |
| `documentId` | string | The document's id, as v1 names it |
| `iv` | base64 | 12 random bytes, unique per payload write |
| `kdf` | object | `algorithm`, `N`, `r`, `p`, `dkLen` in that order, matching the backup header |
| `keyId` | base64 | First 16 bytes of `SHA-256(workspace key)`; a routing hint and check value, never a secret or a trust decision |
| `miniappId` | string | The owning miniapp |
| `passphraseWrap` | object | `iv`, `key`: AES-256-GCM of the workspace key under the scrypt key and the passphrase context |
| `payloadChecksum` | string | `sha256:<64 lowercase hex>` over the plaintext payload, as in v1 |
| `payloadLength` | integer | Plaintext length in bytes |
| `publisher` | string | The publisher id |
| `recoveryWrap` | object | `iv`, `key`: AES-256-GCM of the workspace key under the raw recovery key and the recovery context |
| `salt` | base64 | 16 random bytes; the scrypt salt for this header's passphrase wrap. It sits outside the wrap so a rewrap can replace it without touching the payload descriptor |
| `schemaVersion` | integer | The miniapp's declared schema version |
| `workspaceId` | string | 32 lowercase hex characters: 16 random bytes, stable for the workspace |

`passphraseWrap.key` is 48 bytes (32-byte key plus tag), `recoveryWrap.key` is 48 bytes, both IVs are
12 bytes, and `salt` is 16 bytes. The GCM tag is 16 bytes and no other tag length is accepted; a
build that writes one is a new envelope version. Because `documentId` is in the payload descriptor
and in both contexts, renaming a document rewrites its whole envelope; it is not a header edit.

`payloadChecksum` is redundant with the GCM tag on a correct read. It stays because S6.1 carries it,
because it checks the plaintext a miniapp receives, and because it makes a re-encryption verifiable
without trusting the tag alone. A wrong checksum after a successful decrypt is `corrupt`.

### 3.2 Caps and counts

| Bound | Value | Where it is enforced |
| --- | --- | --- |
| Whole file | 64 MiB + 8 KiB + 30 bytes | Before read or allocate |
| Payload | 64 MiB | Before allocate or decrypt |
| Header | 8 KiB | Before parse |
| Salt | 16–64 bytes on read; writers use 16 | KDF check |
| IV | exactly 12 bytes | Header check |
| `dkLen` | exactly 32 | KDF check |
| scrypt `N` | power of two, 2^10–2^16 | KDF check |
| scrypt `r` | 1–8 | KDF check |
| scrypt `p` | 1–2 | KDF check |
| Passphrase input | 1024 UTF-8 bytes | Before scrypt |

The default KDF is scrypt `N = 2^15`, `r = 8`, `p = 1`, `dkLen = 32`, the same cost as the superapp
backup. A superapp may raise the default later; the header records what a file used, so an old file still
opens. `maxmem` is 128 MiB, so a hostile header cannot force an unbounded allocation.

### 3.3 Reader order

1. Check the whole-file size, read the prefix, and require the magic.
2. Version 1 takes the v1 plaintext path. Version 2 continues here. A greater version is
   `newer-envelope`.
3. Require `1 <= n <= 8192` and `n` fully inside the file; the remainder is the ciphertext.
4. Parse the JSON header and require exactly the fifteen keys above, with the expected types, and
   `kdf` and each wrap's keys in the order above. Parse with a duplicate-key refusal; a missing or
   extra field is `not-canonical`.
5. Re-encode the parsed values in the canonical order and require the bytes to equal the stored
   header. A different but parseable encoding, including a reordered or duplicate key, is
   `not-canonical`; one document gets one byte form, and a duplicate key cannot hide behind the
   parser.
6. Require `cipher`, the KDF bounds, the IV and salt lengths, `ciphertextLength === payloadLength + 16`
   and `ciphertextLength` equal to the bytes after the header. Rebuild the payload descriptor from
   the parsed core fields.
7. Require `documentId`, `miniappId` and `publisher` to match the document the caller asked for;
   otherwise `mismatch`. Check `schemaVersion` against the caller's ceiling; a greater one is
   `newer-schema`.
8. Resolve the key. If the workspace is unlocked and `keyId` matches the session key, use the session
   key; a different `keyId` is `wrong-workspace`. If the workspace is locked, take a passphrase or a
   recovery kit, unwrap the workspace key with the matching wrap and its context (§4), and compare
   `SHA-256(key)[0..16]` to `keyId`. A wrap that does not authenticate is `wrong-passphrase` or
   `wrong-recovery-key`; a key id that does not match is `corrupt`. A superapp records the
   `(workspaceId, keyId)` pair when it enables or first unlocks a workspace; a document that matches
   one value but not the other is `corrupt`, because the header is internally inconsistent.
9. Decrypt with the payload descriptor as AAD. A tag failure here is `corrupt`: the key already
   unwrapped, so this is tampering or damage, not a wrong secret. A changed `kdf`, `salt` or wrap
   does not reach this check; it fails the wrap that uses it, and the other wrap can still open.
10. Require the plaintext length and checksum to match the header, then hand the plaintext to the
    miniapp handle. Nothing is written on any refusal.

An **open is read-only**. A v2 open that refuses MUST NOT write, rewrite, rename or quarantine the
file; the file and its mtime stay as they were, and the refusal carries the relative `exportPath` so
the person can copy the bytes out. S6.2's quarantine is a write or repair action: the superapp stages and
verifies a replacement first, or asks the person to move the old file aside. The v1 read path still
quarantines a truncated or checksum-failing envelope; that behaviour is v1-only, and a v1 file in an
encrypted workspace is refused before it opens.

A v1 file in an encrypted workspace never reaches the v1 path: the store refuses it as
`plaintext-in-encrypted-workspace` and offers the migration. A v2 file in an installation with no
encrypted workspace is self-describing: the superapp offers to unlock it with its passphrase or kit, then
records its workspace before it opens. That is how a single copied document survives a lost
installation. If this installation already holds a different workspace, the file is `wrong-workspace`
and import is a later clause.

### 3.4 Refusal classes

Each class has one stable code, one sentence and, where the refusal is about the document's bytes,
one relative `exportPath`. A caller MUST NOT parse the sentence (S15.5). The sentence never carries an
absolute path, a key, a passphrase or an entry name; the superapp shows the relative path and offers
**Export a copy**.

| Code | When | Sentence |
| --- | --- | --- |
| `locked` | A v2 document and no session key | "This document is locked. Unlock your documents to open it." |
| `wrong-passphrase` | The passphrase wrap does not authenticate | "The passphrase is wrong, or the document was changed after it was written. Nothing was changed." |
| `wrong-recovery-key` | The recovery wrap does not authenticate | "The recovery key is wrong, or the document was changed after it was written. Nothing was changed." |
| `wrong-workspace` | Another workspace's key: the session `keyId` or the unlocked pair does not match the header | "This document belongs to a different Suite setup and cannot be opened here." |
| `corrupt` | Payload tag, length or checksum fails, or a key id disagrees after unwrap | "This document is damaged or was changed after it was written. Export a copy, or restore it from a backup. The file has not been changed." |
| `mismatch` | The header names another document or miniapp | "This file is not the document Suite was asked to open. Nothing was changed." |
| `not-canonical` | The header is parseable but not in the one canonical form | "This document's protection details are not in the form Suite writes. Update Suite, or export a copy. The file has not been changed." |
| `invalid-kdf` | KDF algorithm or parameters outside the bounds | "This document uses protection settings this version of Suite cannot read. Update Suite, or export a copy. The file has not been changed." |
| `unsupported-cipher` | A cipher other than `AES-256-GCM` | "This document uses a protection format this version of Suite does not support. Update Suite, or export a copy. The file has not been changed." |
| `newer-envelope` | Envelope version above 2 | "This document uses a newer protection format than this version of Suite understands. Update Suite, or export a copy. The file has not been changed." |
| `newer-schema` | Schema above the caller's ceiling | "This document uses a newer document format (version <N>); this version of Suite understands up to <M>. Update Suite, or export a copy. The file has not been changed." |
| `pre-envelope` | No `SUITEDOC` magic | "This document was written by an older Suite and cannot be opened here. Export a copy. The file has not been changed." |
| `plaintext-in-encrypted-workspace` | A v1 document under an encrypted workspace | "This document is not protected yet. Protect it before opening it here." |
| `migration-incomplete` | The migration marker exists | "Protection did not finish on this device. Continue it before opening documents." |
| `too-large` | A cap in §3.2 | "This document is larger than Suite will open. Export a copy. The file has not been changed." |

`newer-envelope`, `newer-schema`, `pre-envelope` and `too-large` already exist in the v1 store; the
rest are new names for the v2 path. A failure to write (a full disk, a refused rename) is the store's
existing write error, not a document refusal. A missing or extra header field is `not-canonical`.

The **format refusals** are `newer-envelope`, `newer-schema`, `unsupported-cipher`, `invalid-kdf`,
`not-canonical` and `pre-envelope`; `corrupt` and `too-large` join them on the read path. Each leaves
the file in place and carries the same relative `exportPath`, and the superapp offers **Export a copy**
alongside the specific next action. This is S6.4's export path for the v2 path. The v1 sentences
embed the relative path in the sentence; the v2 path keeps it in the field so the sentence stays
stable and no absolute path ever reaches a miniapp. The v1 store may also move a corrupt file to a
`.corrupt-` name; the v2 open path never does (S6.2).

## 4. Key hierarchy

```
passphrase ──scrypt(salt, N, r, p)──▶ Kp ──AES-GCM(iv_p, aad=passphrase context)──▶ wraps W
recovery key R ──AES-GCM(iv_r, aad=recovery context)──────────────────────────────▶ wraps W
W ──AES-GCM(iv_d, aad=payload descriptor)─────────────────────────────────────────▶ document payload
keyId = base64(SHA-256(W)[0..16])
```

- **W is random, not derived.** The superapp generates 32 bytes once per workspace from a CSPRNG. It is
  never derived from the passphrase, a device key, a workspace id or a file name.
- **One W per workspace.** Every document in one workspace uses the same W, and its header carries
  its own wraps. A document from another workspace (a different `keyId`) is `wrong-workspace`, not a
  file to adopt silently; the superapp records the `(workspaceId, keyId)` pair it enabled or unlocked.
- **The passphrase context** is the UTF-8 bytes of this object, with no whitespace and exactly this
  key order (the nested `kdf` keeps its own order):

  ```
  {"documentId":"<id>","kdf":{"algorithm":"scrypt","N":<n>,"r":<r>,"p":<p>,"dkLen":32},"miniappId":"<miniapp>","publisher":"<publisher>","salt":"<base64>","v":1,"workspaceId":"<32 hex>"}
  ```

- **The recovery context** is the same idea without the KDF and salt:

  ```
  {"documentId":"<id>","miniappId":"<miniapp>","publisher":"<publisher>","v":1,"workspaceId":"<32 hex>"}
  ```

  The separate recovery context is deliberate: if a `salt` or `kdf` field is damaged, the passphrase
  wrap fails but the kit still authenticates and recovers W. Both contexts bind a wrap to one
  document, one workspace and one wrap-scheme version, so moving a wrap between files fails. `v` is
  not the envelope version.
- **Kp is scrypt(passphrase, salt, N, r, p, 32).** The passphrase is the UTF-8 bytes of its NFC form,
  so a composed and a decomposed spelling of the same text produce one key. The salt is the header's
  top-level `salt`.
- **R is used raw.** It is 32 uniformly random bytes, so it needs no stretching; it is the AES key
  directly. Stretching a 256-bit random key would only slow recovery down.
- **The kit is one-time.** It is a small text file or printed sheet: kit format version, `workspaceId`,
  `keyId`, the superapp that wrote it, the creation date and the recovery key as 64 lowercase hex
  characters, grouped in fours for reading and read case-insensitively with spaces or hyphens
  ignored. It never contains the passphrase, W or a document. The superapp drops R once the kit is saved
  and every recovery wrap is written; showing the kit again means creating a new one, and the old kit
  stops working (§4.2).
- **`keyId` is a check value.** It lets a superapp route a document to the unlocked workspace and lets a
  test prove two documents share a key. It is not a secret and not a second key.
- **Two devices, two keys.** W is local to the installation. The same logical document synced to two
  devices can be under two different W values; that is correct for at-rest protection and unrelated
  to the sync keys. A single user-held key across devices is the portable identity in S2.8, not this.

### 4.1 What is lost

| Lost | Result | Recovery |
| --- | --- | --- |
| The passphrase, kit intact | Documents are sealed | Unlock with the kit, choose a new passphrase, rewrap every header |
| The kit, passphrase intact | Documents open | Make a new kit; the old kit stops working on every rewritten copy |
| Both | Documents in that workspace are unrecoverable | None. There is no account, escrow or server copy |
| Both, but a plaintext export or an earlier copy exists | That copy opens | Export is outside the workspace; it was never encrypted |
| One document | That document is lost | Other documents are unaffected |
| The device, but a backup or document copy and the kit survive | Restore, or copy into an installation with no encrypted workspace, then unlock with the kit | S14.7 |
| A copied document plus the passphrase or kit | That document is readable | Inherent; W is shared, so every copied document is readable too |
| A copied document with neither | Unreadable | The intended result |

Because W is shared, one leaked document plus the secret exposes every file from that workspace an
attacker can copy. Per-document keys and rotation (S7.3) are the later answer; the first slice must
say this plainly rather than imply per-file isolation.

### 4.2 Rewrap, not rekey

Changing the passphrase, replacing the kit, or recovering with the kit **rewraps**: it writes a new
salt and/or a new recovery key into every document header and leaves the payload ciphertext alone.
Replacing the kit generates a new R and rewrites every recovery wrap; the old kit then fails on every
rewrapped copy. A kit unlock is a normal unlock, and the superapp SHOULD offer a new passphrase at that
point; when the person sets one, every passphrase wrap is rewritten.

A rewrap across documents is resumable. The superapp records a marker (`state/encryption-rewrap.json`
or its platform equivalent) with the phase and the document list and rewrites each header atomically;
it confirms the change only when every header carries the new wrap. W and `keyId` do not change, and
the payload descriptor excludes `kdf`, `salt` and the wraps, so the payload tag stays valid and only
the key material is written. A crash leaves a mixed set that still unlocks from any document with either
the old or the new secret; the next unlock resumes the remaining headers. The superapp MUST NOT say the old secret no longer works before the
marker is gone.

**Copies.** A document is not one file. The superapp keeps `<name>.bak`, the pre-migration
`<name>.pre-encryption` and, after a failed write, a `.corrupt-` quarantine copy. A rewrap MUST
rewrite every copy with a readable v2 header in the same pass and list them in the marker. A
quarantine copy whose header cannot be parsed cannot be rewrapped. It is outside the guarantee and
must be deleted before the superapp says the old passphrase or kit is invalid. The superapp names it, says
that the old secret still opens that one copy, and offers the deletion; the person may keep it only
if they accept that warning. The superapp MUST NOT confirm a passphrase change or kit replacement while a
readable copy still uses the old secret and the person has not chosen to keep it. A rekey follows the
same rule.

Replacing W itself is a **rekey**: every payload must be decrypted and re-encrypted. It is a later
clause, together with per-document keys, key rotation on member removal and a keychain-held unlock.
The first slice does not write a second W.

## 5. Unlock and lock

- Unlock happens **once per session per workspace**, not per document. Opening a second document
  checks `keyId` against the session key and opens without a prompt.
- The session key is W in superapp-process memory: the Electron main process on Desk, the shell context
  on Go. It MUST NOT reach a miniapp renderer, a miniapp frame, a document, a backup, a log, a crash report
  or a Sentry-style diagnostic. A miniapp receives plaintext only through the document handle while the
  document is open, and the miniapp's own heap is outside the at-rest promise by definition.
- The passphrase is held only for the scrypt derivation. It is never persisted. A superapp SHOULD throttle
  repeated failures with a growing delay; scrypt is the main cost, not a substitute for a slow input.
- Lock first flushes and saves every open document, then drops W, closes the handles, clears
  decrypted buffers where the runtime allows and puts the chrome in a locked state. If a save cannot
  finish, the lock is refused with a sentence and the workspace stays open; losing an edit to a timer
  is not acceptable. A locked document call returns `locked`; it must not be answered with plaintext
  or an empty document.
- The superapp locks on an explicit **Lock workspace**, on superapp quit or the last window closing, after an
  idle interval the superapp records (default fifteen minutes), and on process death.
- **Desk** quits with its last window; a tray-resident build MUST NOT keep W past the idle deadline.
- **Go** keeps W across a quick background and resume while the process lives, because the threat
  model excludes an unlocked session. It measures idle from the last interaction, including time in
  the background, and on resume shows the lock screen before the miniapp draws if the interval elapsed.
  Android may kill the process at any time; process death always locks, and W is never written to
  `localStorage`, IndexedDB, a file or a notification. This is the decided behaviour, not a
  platform-dependent accident.
- A locked workspace still lists document names, miniapp ids and file sizes, because those are on disk.
  It MUST NOT show a user-entered title it persists outside the ciphertext; see §8.

## 6. Migration

Enabling encryption is an explicit action with a confirmation. It is not a background chore and it is
not reversible in this version.

1. **Preconditions.** The person enters and confirms a passphrase; the superapp records its minimum
   length and shows it. Every superapp-owned document must parse and verify. A corrupt document stops the
   flow and is named; the superapp does not create a replacement.
2. **Keys and kit first.** Generate `workspaceId`, W and R. Write the recovery kit to a location the
   person chooses (a save dialog on Desk, the share sheet on Go) and require an acknowledgement that
   it is saved. Conversion MUST NOT start before the kit is durable, because a crash after the first
   document is converted would otherwise need a key that exists only in memory.
3. **Marker.** Write `state/encryption-migration.json` with the workspace id, key id, phase and the
   document list before the first document is touched, then fsync it. It contains no key and no
   payload.
4. **Per document.** Read the v1 envelope and verify its checksum. Write a v2 envelope to a temporary
   file, flush and fsync it, decrypt it once and compare the plaintext checksum. Write the
   pre-migration copy as a v2 envelope at `<name>.pre-encryption`; convert an existing plaintext
   `.bak` into a v2 envelope in place. Rename the temporary file over the document and fsync the
   directory. The store ignores `*.pre-encryption` when listing documents, and the backup codec
   excludes it as it excludes `.bak`, so it is a rollback copy rather than a second document.
5. **Sweep.** A superapp-owned temporary or quarantine copy of a document is converted or the flow
   refuses and names it. It is never deleted while it is the only readable copy.
6. **Finish.** Remove the marker, record the workspace as enabled, leave the workspace unlocked for
   the current session and show the completed sentence. The plaintext original is gone by unlink; see
   the limit below.

The migration is resumable: each document is either v1 or v2, never a half file, and the marker makes
the next start resume before any document opens. An active migration counts as activity for the idle
timer; an explicit lock pauses it, and the next unlock resumes it from the marker. A crash between
the rename and the marker update re-runs the remaining documents; a converted document is skipped by
its version. A v2 document that
names another workspace stops the flow rather than being adopted. While the marker exists, every
document open is refused with `migration-incomplete`, so a miniapp cannot write into a partly converted
set.

**New documents** created after enabling are v2. A v1 document that appears later — a copy from
another folder, a restored per-app backup, an import — is refused with
`plaintext-in-encrypted-workspace` and offered an explicit encryption, never opened as plaintext.

**Removal is unlink, not overwrite.** Renaming over the plaintext and unlinking the old inode does not
erase blocks on journalling, copy-on-write or flash media, and the filesystem may keep a snapshot.
The superapp MUST NOT claim secure erasure. The enabling surface says so and recommends full-disk
encryption for the transition. Other copies — a cloud provider's version history, a person's backup,
an editor's temporary file — are outside the superapp's reach and are not recalled.

**Turning encryption off** is not offered in the first slice. It writes plaintext by design and
deserves its own confirmation, threat model and migration; it is a later clause. A person who wants a
plaintext copy uses export and is told what that copy is.

**Go** has no document envelope today: `superapps/go/src/superapp/documents.ts` stores a miniapp's bytes directly
in IndexedDB. Enabling on Go therefore introduces the envelope and wraps each legacy record's bytes in
v2. Its stored `title` is superapp metadata outside the payload and MUST NOT remain in the clear in an
encrypted workspace; the picker shows the document name until a miniapp reports a title, and the title
moves inside the ciphertext or is dropped. This is an implementation requirement, not a free change.

## 7. Backups, exports, sync and miniapp files

### 7.1 `.suitebackup` has two passphrases

The backup codec in `packages/superapp-runtime/src/policy/backup.ts` carries entry bytes opaquely, so the v2
envelopes travel unchanged and the entry table stays inside the bundle ciphertext. The bundle keeps
its own passphrase and format version; nothing about the outer container changes.

- **Backup passphrase** opens the bundle.
- **Workspace passphrase or recovery kit** opens the documents after the bundle is restored.
- Writing a backup does not need W: the superapp copies ciphertext and superapp state. A person who has lost
  the passphrase can still write a bundle, but it will not open without the passphrase or kit.
- Neither substitutes for the other. The restore UI asks for the bundle passphrase, shows the
  contents, restores, and then asks for the workspace passphrase before the first document opens.
  A sentence says the bundle passphrase does not unlock the documents.
- A restore onto a new device records the workspace from the restored state. A single restored
  document is self-describing (§3.3), so a missing workspace record is not a data loss.
- The pre-restore bundle of an existing encrypted root is written the same way; its random key file
  is independent, as it is today.

### 7.2 Export is plaintext

A miniapp's declared export, Canvas's exact backup, a save-as `.canvas`, `.planner` or `.budget`, CSV,
QIF and JSON are all plaintext. The miniapp receives plaintext through the handle and writes what it
writes. The superapp MUST show, at the export action, that the copy is not encrypted; the encrypted
backup is the only encrypted document copy Suite writes. Treating a plaintext export as a backup
without that sentence is the bug this clause prevents.

### 7.3 Sync is unchanged

Frames are already end-to-end encrypted under the workspace MLS group's keys, and the relay stores
sealed frames. This workspace does not change the sync key hierarchy, the frame format or the relay:
no new frame field, no new relay endpoint and no at-rest key at the relay. W is local; two devices
may use different W values for the same logical document without affecting sync.

While a workspace is locked, a miniapp is not running, so it cannot apply frames. An opt-in background
refresh MAY fetch and store sealed frames, but it MUST NOT decrypt, apply or write a document until
the workspace is unlocked. A synced document is plaintext only in memory while it is open; on disk it
is v2 on both devices.

External sync transports are out of scope here
([#594](https://github.com/mrrnbhd/suite-apps/issues/594)). A Syncthing or Nextcloud folder, or an
S3-compatible object store, would be another adapter over the
same sealed frames — not a second sync protocol and not document-file sync — and it sees sealed frames
and metadata only. This design does not choose or build one.

### 7.4 Miniapp files are later

`files/` remains plaintext in the first slice. The enabling surface and the start pages say so. A miniapp
that keeps user content there is not protected by this workspace, and the superapp MUST NOT imply it is.
Encrypting miniapp files, caches and sync state is a later decision with its own format question.

## 8. What stays visible

The header is readable by design, because a locked superapp must find the document, know its version and
route it to a workspace before it has a key. On disk a person can see: the file path and document id,
miniapp id, publisher id, schema version, plaintext and ciphertext lengths, timestamps, the workspace id,
the key id, the KDF parameters, the salt and the IVs, and the fact that the file is an encrypted
Suite document. A document copied from the same workspace can be grouped by `workspaceId` and
`keyId`.

A user-entered title is content, not routing metadata. A superapp MUST NOT persist one outside the
ciphertext. Go's current `title` field and any superapp index that copies a title need a home inside the
payload or a generic label while locked. Recents already store a document name, miniapp and open time;
that is accepted metadata, but a name the person typed is not.

## 9. Acceptance and test vectors

The vectors pin the bytes. An implementation MUST commit a test that reproduces the header, the wraps,
the ciphertext and the file hash from the inputs below, then flips each byte class in §9.2. The
expected values are from a reference run with `node:crypto`; a second implementation (Desk and Go, or
the codec and its test) that disagrees is a format bug, not a test to update.

### 9.1 Vector A — one document

| Input | Value |
| --- | --- |
| Workspace key W | base64 `AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=` (bytes `00`–`1f`) |
| Recovery key R | bytes `20`–`3f` |
| Passphrase | `correct horse battery staple` |
| Salt | bytes `40`–`4f` |
| Payload IV | bytes `50`–`5b` |
| Passphrase-wrap IV | bytes `60`–`6b` |
| Recovery-wrap IV | bytes `70`–`7b` |
| Workspace id | hex `808182838485868788898a8b8c8d8e8f` |
| Publisher / miniapp / document | `suite` / `canvas` / `Test Canvas` |
| Schema version | `6` |
| Payload | UTF-8 `{"format":"suite.canvas","text":"vector"}` (41 bytes) |

Expected:

| Value | Result |
| --- | --- |
| `keyId` | `Yw3NKWbEM2aRElRIu7JbTw==` |
| scrypt Kp | `qpNNYiIq1YEA2hVx7tTorUJZJOOlZ7KxxfUwq4UPNX4=` |
| `passphraseWrap.key` | `sSO2Q/8QGMkAJYtmsu6pRmrRK81wLPMNpek/2NCkbFiLiCH09T1f+XnfF/jA9/qC` |
| `recoveryWrap.key` | `aX9gaNOtwVkgEipLZP8OHHha0rwdDXbo2fh7U8hyhwJC99xeRbogrWknk47IIxL+` |
| `payloadChecksum` | `sha256:6fe137893b793f53b5e40b55eed3b78b1d1345dd9128d7634390c2b15f078c30` |
| Header length | 674 bytes |
| Header SHA-256 | `0d04f5cdbb9dc1c0176bc33e87743d1c3c400aa5ac6d43c81efd15832aeeb20f` |
| Payload descriptor SHA-256 | `1915408326986751a95d9566a93cdd2748d57626741b0dc4f6e04233f7691a3b` |
| Ciphertext SHA-256 | `00676c8f17e871724390e158ba75d32cc6b58f3266d778eff6007acd819a54e9` |
| File length | 745 bytes |
| File SHA-256 | `77e02105d8f298abe5f297c4cb035ea3546aa02d89941963e6f1859348fa8f4d` |

The header is exactly:

```json
{"cipher":"AES-256-GCM","ciphertextLength":57,"documentId":"Test Canvas","iv":"UFFSU1RVVldYWVpb","kdf":{"algorithm":"scrypt","N":32768,"r":8,"p":1,"dkLen":32},"keyId":"Yw3NKWbEM2aRElRIu7JbTw==","miniappId":"canvas","passphraseWrap":{"iv":"YGFiY2RlZmdoaWpr","key":"sSO2Q/8QGMkAJYtmsu6pRmrRK81wLPMNpek/2NCkbFiLiCH09T1f+XnfF/jA9/qC"},"payloadChecksum":"sha256:6fe137893b793f53b5e40b55eed3b78b1d1345dd9128d7634390c2b15f078c30","payloadLength":41,"publisher":"suite","recoveryWrap":{"iv":"cHFyc3R1dnd4eXp7","key":"aX9gaNOtwVkgEipLZP8OHHha0rwdDXbo2fh7U8hyhwJC99xeRbogrWknk47IIxL+"},"salt":"QEFCQ0RFRkdISUpLTE1OTw==","schemaVersion":6,"workspaceId":"808182838485868788898a8b8c8d8e8f"}
```

The payload descriptor is exactly:

```
{"cipher":"AES-256-GCM","ciphertextLength":57,"documentId":"Test Canvas","iv":"UFFSU1RVVldYWVpb","keyId":"Yw3NKWbEM2aRElRIu7JbTw==","miniappId":"canvas","payloadChecksum":"sha256:6fe137893b793f53b5e40b55eed3b78b1d1345dd9128d7634390c2b15f078c30","payloadLength":41,"publisher":"suite","schemaVersion":6,"workspaceId":"808182838485868788898a8b8c8d8e8f"}
```

The passphrase context is exactly:

```
{"documentId":"Test Canvas","kdf":{"algorithm":"scrypt","N":32768,"r":8,"p":1,"dkLen":32},"miniappId":"canvas","publisher":"suite","salt":"QEFCQ0RFRkdISUpLTE1OTw==","v":1,"workspaceId":"808182838485868788898a8b8c8d8e8f"}
```

The recovery context is exactly:

```
{"documentId":"Test Canvas","miniappId":"canvas","publisher":"suite","v":1,"workspaceId":"808182838485868788898a8b8c8d8e8f"}
```

The file begins `5355495445444f430002000002a27b22636970686572223a224145532d323536`.

### 9.2 Refusal vectors

| Vector | Change | Expected |
| --- | --- | --- |
| Wrong passphrase | Derive Kp from `wrong passphrase` | `wrong-passphrase`; no payload |
| Tampered payload | Flip one byte of the ciphertext | `corrupt`; no payload |
| Tampered core header | Change one hex digit of `payloadChecksum` | `corrupt` from the descriptor AAD; no payload |
| Moved wrap | Use the passphrase wrap with `documentId` = `Other Canvas` in the passphrase context | `wrong-passphrase` |
| Wrong kit | Use R = bytes `00`–`1f` | `wrong-recovery-key` |
| Canonical form | Reorder `miniappId` before `keyId` | `not-canonical`; no payload |
| Duplicate key | Add a second `payloadLength` | `not-canonical`; no payload |
| Newer envelope | Set version to 3 | `newer-envelope`; file untouched |
| Plaintext in workspace | Put a v1 envelope in an encrypted workspace | `plaintext-in-encrypted-workspace`; file untouched |
| Wrong workspace | Open a document with another workspace's `keyId` | `wrong-workspace` before decrypt; no payload |
| Inconsistent pair | While unlocked, the same `keyId` with a changed `workspaceId` | `corrupt`; the descriptor no longer authenticates |
| Changed salt | Replace `salt` with bytes `90`–`9f` | The passphrase path is `wrong-passphrase`; the recovery wrap and the payload still open, so the kit recovers |
| Changed passphrase wrap | Change one byte of `passphraseWrap.key` | `wrong-passphrase`; the recovery wrap and the payload still open |
| Changed recovery wrap | Change one byte of `recoveryWrap.key` | `wrong-recovery-key`; the passphrase wrap and the payload still open |

A test also proves the two refusals write nothing: compare the file's bytes and mtime before and after
the failed open.

A positive vector proves the rewrap rule. Use salt `90`–`9f` and the passphrase `a new passphrase`,
derive a new Kp, and encrypt the same W with the same passphrase-wrap IV under the new passphrase
context. Only `salt` and `passphraseWrap` change; the payload descriptor, payload ciphertext and
recovery wrap stay as they are. Expected: Kp `TvqpfnJxfxahgvhWsAhFW53BzCqREBTRgq6ulswotVU=` and
`passphraseWrap.key` `3xQ3W3VZMBfQaBefGztnF+we1LGXe2ZkTX38vw39u3672GAOii3T69ox8xpWHsE+`. The payload
still authenticates, the new passphrase opens the wrap, the old passphrase fails, and the recovery
wrap still opens with R. A format that authenticates the wraps with the payload cannot pass this
vector.

### 9.3 Implementation slices

1. **Codec.** One shared module owns prefix, header, canonical form, wraps, kit encoding and the
   vectors; pure bytes in and out, with injectable randomness. It is the only place the format lives.
2. **Desk store.** `superapps/desk/src/documents.ts` reads and writes v2, implements the session key,
   lock state, refusal classes and the encrypted `.bak`/quarantine rule. v1 keeps reading.
3. **Desk surface.** Enable, passphrase confirmation, kit save, unlock, lock, idle, the excluded-path
   sentence and the "what is lost" copy.
4. **Desk migration.** The marker, the pre-migration copy, the sweep, resume, and the corrupt-document
   refusal.
5. **Go.** Adopt the envelope for the IndexedDB store, migrate legacy bytes, move or drop the plaintext
   title, deliver the kit through the share sheet, and implement the background/resume rule.
6. **Backup and docs.** Two-passphrase restore, the export warning, and the ledger flip from `Absent`
   to `Partial` or `Implemented` with evidence. No miniapp changes: a miniapp still receives plaintext
   through the same handle.

### 9.4 What a device pass must prove

On Desk and on Go, by hand, with a build from the slice:

- Enable on a workspace with existing documents. Every superapp-owned document starts `SUITEDOC` version 2
  and contains no known plaintext phrase. The pre-migration copy is v2 and the plaintext original is
  gone.
- Kill the process during migration; restart; the migration resumes and no document opens as a fresh
  one.
- A wrong passphrase refuses with the sentence and changes nothing.
- A flipped ciphertext byte refuses as `corrupt`; the original file and its mtime are unchanged.
- Copy one encrypted document to a second profile or device with no encrypted workspace; it opens
  with the passphrase alone, and with the kit alone; an installation that already has another
  workspace refuses it as `wrong-workspace`.
- Recover with the kit, set a new passphrase, and prove the old passphrase now fails on the live
  document, its `.bak` and its `.pre-encryption` copy, and the payload bytes are unchanged. A
  quarantine copy that cannot be rewrapped is named and either deleted by the person or left with the
  warning that the old secret still opens it.
- Restore a backup on a fresh install: the bundle passphrase is asked first, the workspace passphrase
  second, and skipping either refuses without writing.
- Lock by idle, by the explicit action and by the Go background rule. The miniapp shows the locked state,
  not plaintext, and the lock screen precedes the first miniapp frame.
- `grep -a` the data root for a phrase from a known document; there is no hit outside the ciphertext.
- An exported `.canvas`, `.planner` or `.budget` is plaintext and the export surface said so.
- A `.suitebackup` alone, with the bundle passphrase but not the workspace passphrase, yields no
  document plaintext.

Until those pass, the ledger stays `Absent`, the spec's promise is a target, and no start page may
say the feature is available.

## 10. The person's experience

The screen flow and copy are owned by [the recovery UX brief](../developer/explanation/encryption-recovery.md). It
covers enabling, the recovery kit, unlock, migration and the error states in the person's words; the
technical terms in this page never reach the person. The implementation and review slices load
`impeccable` before UI work, and the brief is the agreed starting point, not code.

The user-facing name is **Document protection**. The spec keeps the technical name **encrypted
workspace**; a surface MUST NOT use "workspace", "cipher", "AES" or "scrypt" in front of the person,
and "key" only in "recovery key". The five parts are an offer with the promise and its limits, one
passphrase with a confirm, the one-time kit with a test, the migration with real progress and the
no-plaintext answer, and the unlock/recovery path with a truthful unrecoverable state.

A change to a factual claim in the copy — what is protected, what is not, what is lost — is a change
to S13.5, S13.8 or S13.9 first, and the copy follows. The error sentences in §3.4 are the source for
the error states; the brief gives the next action, not the code.
