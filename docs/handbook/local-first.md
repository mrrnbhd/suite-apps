---
audience: user
---

# Local-first

Local-first software treats the copy on your device as the primary copy. Servers may exist, but they
hold secondary copies that help with access from other devices. The term and its seven ideals come
from Ink & Switch's 2019 essay, [Local-first software: you own your data, in spite of the
cloud](https://www.inkandswitch.com/essay/local-first/).

The seven ideals are a useful yardstick because they separate claims that are often bundled together.
Suite meets some fully, some partially, and the difference is recorded here rather than implied by a
slogan.

| Ideal | Where Suite stands |
| --- | --- |
| **1. No spinners** | Met. Documents are local CRDTs; an edit does not wait for a server. |
| **2. Not trapped on one device** | Partial. Canvas and Planner sync through a relay the user runs, and a second device joins with a single-use invitation from the Sync dialog. Budget has no network client. |
| **3. The network is optional** | Met. The apps open and edit offline. Budget has no network client at all. |
| **4. Seamless collaboration** | Partial. Canvas has live presence and collaborative editing. Collaboration is a foreground session; a device may be signalled, but it is never woken to accept document data or a write. |
| **5. The Long Now** | Met. Files are user-owned and exportable, the licence is MIT, and the project operates no document, sync, identity, telemetry or account service. The signed Flatpak store is distribution only. An older file opens and is migrated; a newer one is refused by name instead of being corrupted ([the policy](../developer/reference/file-formats.md#opening-a-file-another-version-wrote)). |
| **6. Security and privacy by default** | Partial. There is no account, no telemetry and no project-operated document, sync or identity service. Document files are not encrypted at rest yet: an opt-in encrypted workspace is specified in [the encrypted-workspace spec](../spec/encryption.md) and marked absent in the [ledger](../spec/ledger.md), and the encrypted `.suitebackup` is the only encrypted copy of a document Suite writes today. The sync relay's TLS is a pinned self-signed certificate, so the relay still sees its metadata. |
| **7. Ownership and control** | Met. A document is a file the user owns and can copy, back up or export. Apps install and uninstall without an account. |

## What "partial" means in practice

The limits are deliberate and recorded, not marketing gaps:

- **Sync is per app.** The protocol and server exist, and Canvas and Planner clients can converge
  through them; a second device joins with a single-use invitation the owner mints in the Sync dialog.
  Budget still opens one file on one machine. [The sync pages](../developer/reference/sync/README.md) have the
  protocol detail; [Status](../developer/reference/status.md) has the per-subsystem picture.
- **No silent data wake.** A push may signal a notification or a wake hint, and an opt-in background
  refresh may pull frames; correctness never depends on it. See
  [the superapp spec](../spec/superapp.md#7-sync-sharing-and-cloud-peers) and
  `docs/developer/reference/go/decisions.md`.
- **Identity is per install.** The superapp's device key derives a per-miniapp key, but there is no user-held
  portable key yet (S2.8), so Desk and Go are two identities.
  [Decisions](../developer/reference/decisions.md#local-first-auth-take-the-derivation-not-the-protocol) records
  the derivation shape we will build on; it is not an account and no server holds it.
- **The sync relay is not the shipped security model.** It stores sealed frames it cannot read and,
  off loopback, serves TLS with a self-signed certificate the app pins; it still binds to loopback by
  default and sees the metadata the threat model accepts.
  See `docs/developer/reference/sync/decisions.md`.
- **Files are not encrypted at rest yet.** A `.canvas`, `.planner` or `.budget` file is readable by
  anyone who has it. The design is an opt-in encrypted workspace: a passphrase, a one-time recovery
  kit, and documents written as AES-256-GCM ciphertext ([the spec](../spec/encryption.md)). When it
  ships it will protect a document on a lost or stolen device, a copied file and a cloud folder
  without the key; it will not protect an unlocked session, malware or a compromised computer, and it
  will not hide file names, sizes or timestamps. The [ledger](../spec/ledger.md) marks it absent, and
  the encrypted `.suitebackup` is the only encrypted document copy available today.
- **Longevity is a property of the format, not a promise about future versions.** Each file carries a
  format and schema version. Opening a newer file in an older app is not supported.

The product rule that follows: when a feature would make a document depend on a service, the
explanation has to say so. A local-first claim that is only true in the demo is not a claim the docs
may make.

## Reading

- [Status](../developer/reference/status.md) for the subsystem-by-subsystem picture.
- [The miniapp model](../developer/explanation/miniapp-model.md) for the superapp model and what it borrows from MiniApps.
- [Architecture](../developer/explanation/architecture.md) for where documents live and which process may write them.
