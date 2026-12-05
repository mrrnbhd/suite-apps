---
audience: user
---

# Back up and restore a Suite installation

A Suite superapp can write one encrypted `.suitebackup` file that carries an entire installation:
documents, app files, Screens, grants, theme and settings, and — when you choose to include it — the
device identity. Move that file to another machine running the same superapp and restore it there. A Desk
bundle does not restore on Suite Go, and a Go bundle does not restore on Desk; cross-superapp restore is
not built yet (#575, S2.8).

The backup is a convenience, not the only copy. Each app still writes its own document files, and
those remain the fallback if a bundle will not open.

## Write a backup

Open **Settings → Backup**. Enter a passphrase twice and choose **Export a backup**. Use **Show** to
check a field; **Hide** puts it back.

- On Suite Desk, a save dialog names the file `suite-backup-YYYY-MM-DD.suitebackup`.
- On Suite Go, the file is offered in the share sheet so you can save it where you choose.

The passphrase is not stored anywhere and cannot be recovered. A longer passphrase is the only thing
protecting the file if it lands in a cloud folder. Suite writes the file in one step, so an interrupted
export does not leave a half-written backup under the real name.

The bundle contains:

- every superapp document, including the opaque miniapp payload;
- the miniapp file store;
- the publisher trust store, consent answers and revocation advisories;
- every Screen and the Screen index;
- the device identity, so miniapp identities and sync membership survive;
- the theme choice, recents, reminders and the space document;
- the list of installed apps as `{id, publisher, version, capabilities}`.

It deliberately leaves out caches, downloaded miniapp archives, the installed miniapp code, relay state,
logs, development miniapps, lock files, temporary files and `*.corrupt-*` or quarantine copies. The
installed-app list is a record for you; Suite does not reinstall the code automatically. After a Desk
restore the installed apps are gone from this device, so install them again from the catalogue.

## Restore a backup

Open **Settings → Backup → Choose a backup…**, pick the file, and enter its passphrase. Suite decrypts
the bundle and shows what it holds and when it was written before changing anything.

A restore replaces the Suite data on this device. Suite requires a separate confirmation for that, and
writes a pre-restore backup of the current data first. That copy has its own random key, saved beside
it as a `.key` file; the passphrase you typed for the incoming bundle does not open it. A failure
before the swap leaves the old data in place. If the swap cannot finish, Suite closes and the old data
is left at its replaced path; the next start puts it back. If that cannot finish either, restore the
pre-restore bundle with the passphrase from its `.key` file.

If the bundle carries the device identity, the identity is a separate choice with its own sentence:
turn it on to replace this device's key with the one in the backup, or leave it off to keep this
device's current key. If this device has no key, leaving it off makes a new one. Two live devices with
one identity can conflict in sync, so turn it on only for the device you are moving to. A restore
restarts the superapp.

On Suite Desk the pre-restore file is written beside the data root as
`suite-pre-restore-<timestamp>.suitebackup`, with its key as the matching `.key` file. On Suite Go both
files are written to the app's documents directory and named in the notice. If a Go restore fails
partway, Suite Go puts the previous data back; if that also fails, choose the pre-restore file from
**Settings → Backup → Choose a backup…** and enter the passphrase from its `.key` file. On Desk, if a
failed swap leaves the old root at its replaced path, start Suite again so it restores that tree. If
both the data root and the replaced tree are missing, Suite restores the pre-restore bundle
automatically; if that also fails, it shows the bundle and key paths and stops instead of opening an
empty installation. Keep those files: they are the copy to restore.

## Reset an installation

**Settings → Backup → Reset Suite** returns a superapp to its first-run state. It is for testing the
start wizard and for repairing a profile, not for tidying up: it removes this device's documents,
app files, consent and publisher trust, Screens, theme and settings, recents, reminders, installed
apps and the device identity. The app code stays installed. Nothing is uploaded, and there is no
recovery unless you exported a backup first.

Export a backup from the same section before resetting if the data matters. Then open **Reset
Suite**, read the list, tick the acknowledgement and choose **Reset Suite**. The destructive button
stays disabled until the acknowledgement is ticked, and **Cancel** returns to Settings without
changing anything. If the wipe fails, Suite shows the sentence in place and Settings stays usable;
in the rare case the previous data cannot be put back, Suite closes and restores it on the next
start.

On Suite Desk the data root is moved aside to `<dataRoot>.reset-<timestamp>` and a fresh empty root
is created before the old tree is removed, so a failed reset leaves the previous data reachable. A
crash between the two steps is undone on the next start. Suite Desk then relaunches into the wizard.

Suite Go clears its `suite-go:` state, documents, miniapp files, installed apps, OS-scheduled reminders
and device key, then reloads. The first-run flag is part of that state, so the reload shows the
first-run wizard: no installed apps, no documents and no theme choice until the person chooses them.

## Per-app copies

These still work and need no passphrase.

### Canvas

- The workspace is one `.canvas` file in `~/Documents/Suite/Canvas`. Images used in cards travel inside
  the file.
- Copy the file to wherever you keep backups. To restore, put it back and open it.
- Canvas can also write an exact backup (restores byte-for-byte) and a readable JSON or Markdown export.
  A readable export is for reading and archiving, not for restoring.

### Planner

- The workspace is `workspace.planner` in `~/Documents/Suite/Planner`, with one rolling backup
  (`workspace.backup.planner`) and a temporary file used for the atomic rename.
- Copy the main file. A file opened from another folder keeps its own name, and its backup and
  temporary file use that name.

### Budget

- The miniapp keeps budgets in the superapp's document store. Export a `.budget` file for a copy and import it
  to restore.
- The last Budget Flatpak kept a `.budget` file in `~/Documents/Suite/Budget` with seven daily backups
  under `.backups/`, plus `library.json` and `recovered/` in the application directory. Those files are
  import sources now; no new build writes them.
- Budget can export CSV, QIF, native JSON or another `.budget`. Use the export when another program
  needs to read the data.

## Restore one app's file

1. Close the app that owns it.
2. Replace the damaged file with the copy, or open the copy from its new location.
3. Open the app and check the document.

The retired Budget shell never overwrote a damaged file: it tried the newest backup, then opened
recovery mode with a copy in `recovered/`. The miniapp refuses an import it cannot decode and leaves the
source file where it was.

## Moving to another machine without a bundle

Copy the document to `~/Documents/Suite/<App>` on the other machine and open it; for Suite Budget,
import the `.budget` file in the miniapp. Do not copy two different documents that happen to share a name
over each other.

If the document is synced, both copies carry the same sync workspace id. Two copies of one workspace
are two local replicas of one sync unit, not two independent documents. Stop the sync connection before
using a copy as an independent backup.

## Encryption

A `.suitebackup` file is encrypted with AES-256-GCM and a key derived from your passphrase. The entry
names are inside the ciphertext. A wrong passphrase and a changed file both refuse the whole bundle,
and nothing is written.

An app's own `.canvas`, `.planner` or `.budget` file is not encrypted yet. Anyone with it can read it.
An opt-in encrypted workspace is specified in [the encrypted-workspace spec](../spec/encryption.md)
and marked absent in the [ledger](../spec/ledger.md); until it ships, use OS disk encryption and treat
a copy in a cloud folder as readable by that provider.

When that workspace ships, a backup will need **two passphrases**, and they will not be
interchangeable. The backup passphrase opens the `.suitebackup` file; the workspace passphrase or its
one-time recovery kit opens the documents inside it. A restore on a new device will ask for the backup
passphrase first and the workspace passphrase second. The bundle carries the encrypted documents
unchanged, so the bundle and its passphrase without the workspace passphrase are not a readable
backup. A document exported from an app, or saved as `.canvas`, `.planner` or `.budget`, is plaintext,
and the export surface will say so.

The encrypted backup is the only encrypted document copy Suite writes today.
