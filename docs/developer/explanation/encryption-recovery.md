---
audience: developer
---

# Document protection: recovery UX

Status: **design brief**. This is the agreed shape and copy for the encrypted-workspace screens behind
S13.8–S13.11. It is not code. The implementation and review slices load `impeccable` before they build
or review UI; this page is the brief they start from.

## The job

A person turns protection on for their documents, or comes back to open them. They may be anxious,
may have forgotten a passphrase, and should never need to understand a key hierarchy, a cipher or a
workspace.
The flow gives one job per screen: explain the trade, take one passphrase with a confirm, make the kit
durable, then get out of the way. Every screen has one primary action and a visible way back.

The person's words are **protect**, **lock**, **unlock**, **passphrase**, **recovery kit** and
**recovery key**. The
technical words — encrypted workspace, workspace key, AES-256-GCM, scrypt — stay in
[the spec](../../spec/encryption.md). The setting is **Document protection**, never "encryption" or
"vault" in the person's view.

## 1. Enabling protection

Entry is **Settings → Document protection**, a page rather than a modal on first run. "Not now" leaves
everything exactly as it is. The person may read the trade before committing, and nothing about the
app is blocked while protection is off.

### 1a. The offer

> **Protect your documents**
>
> Your Canvas, Planner and Budget documents will be locked on this device. If someone copies a file,
> takes the device, or opens a cloud folder, they will need your passphrase or recovery kit to read
> them.
>
> **It does not protect:**
> - a session you leave unlocked;
> - malware or a compromised computer;
> - app files, caches, logs or the home screen layout.
>
> **You will need:** a passphrase you can remember, and a recovery kit saved somewhere else.

Primary: **Set up protection**. Secondary: **Not now**.

The excluded list is three short rows, not a paragraph or a footnote. It is the same promise as
S13.5 and S13.8, in the person's words.

### 1b. The passphrase

> **Create a passphrase**
>
> You will enter it once each time you open Suite. Use at least 12 characters; a phrase of a few
> words you can remember is easier and stronger than a short password.
>
> Passphrase
> Confirm passphrase
>
> Suite cannot reset this passphrase.

Primary: **Continue**. Secondary: **Back**. A show/hide control sits inside the field and has an
accessible name. The only inline rule is Suite's real minimum ("Use at least 12 characters"); a short
value gets "Use at least 12 characters" and focus returns to the field. No character-class checklist,
no shaming strength meter, no rule Suite does not enforce.

### 1c. The recovery kit

> **Save your recovery kit**
>
> The kit is the only way back if you forget your passphrase. Save it somewhere away from this device:
> a password manager, a USB stick, or a printed copy in a safe place. Keep it offline if you can, and
> never keep it only in the same cloud folder as your documents.
>
> [Save recovery kit]  [Print]
>
> `suite-recovery-kit-2026-12-03.txt`  Saved
>
> [ ] I have saved my recovery kit
>
> **Test your kit**
>
> If you lose both the passphrase and the kit, your documents on this device cannot be recovered.
> Suite has no account or server that can reset them.

Primary: **Turn on protection**, disabled until the checkbox is ticked. "Test your kit" opens a small
sheet with two ways to prove the kit is real:

- **Choose the saved file** (Desk or Go, where the system has a file picker): Suite reads it and
  checks that it belongs to your documents.
- **Type the recovery key** (a printed copy, or a device without a file picker): a field that
  accepts the 64 characters, spaces and paste.

Success: "Your kit matches your documents." Failure: "That kit does not match your documents. Save
the kit again before you continue." The test is local; nothing is uploaded.

The kit is shown once. The screen says: "You will not see this kit again. You can replace it later
from Document protection." Replacing it is a new kit; the old one stops working, except for a damaged
copy Suite cannot update, which it names for you.

**Turn on protection** starts the migration in §4.

## 2. The recovery kit

The kit has a permanent home in **Document protection → Your recovery kit**, so the explanation does
not vanish after setup.

> **Your recovery kit**
>
> It is the only way back if you forget your passphrase. Suite cannot recover it for you.

**What to do with it**

- Save the file away from this device, where you keep important papers or in a password manager.
- A printed copy works. Keep it somewhere a thief is unlikely to find it.
- Keep it offline if you can, and never keep it only in the same cloud folder as your documents. A
  cloud copy is only as safe as that account.
- If you replace the kit, the old one stops working on every copy Suite can update. A damaged copy it
  cannot update is named for you.

**How to test it**

> Open **Document protection → Test recovery kit**. Choose the saved file, or type the key from a
> printed copy. Suite checks it on this device and tells you whether it matches your documents.

Test once after saving, and again after moving the file to its long-term place. A kit that has never
been opened is a guess.

**If both are lost**

> If you lose both the passphrase and the recovery kit, the documents on this device cannot be
> opened again. Suite has no account, no reset and no server copy. The locked files stay on the device
> until you remove them. A copy you exported earlier is not locked and still opens.

No "contact support" and no "we will try". There is no such path.

## 3. Unlock

The lock screen is the first thing a returning person sees. It is one field, one primary action and
one way out.

> **Unlock your documents**
>
> Your documents are locked on this device. Enter your passphrase to open them.
>
> Passphrase
>
> [Unlock]
>
> Forgot your passphrase?

The document list may show names, because they are on disk. Content, titles an app stores in the
document and previews stay hidden.

**Forgot your passphrase?** goes to the kit path:

> **Use your recovery kit**
>
> You will need the kit you saved when you turned on protection.
>
> Recovery key
>
> [Choose a kit file]  [Open my documents]
>
> I don't have my kit

After a kit unlock, the person lands on:

> **Your documents are open.**
>
> Set a new passphrase so you can unlock next time.
>
> New passphrase
> Confirm new passphrase
>
> [Save new passphrase]

After the change:

> **You're back in.**
>
> Your new passphrase works. Use it the next time you open Suite.
>
> Your recovery kit still opens these documents. If you are not sure where the old one is, replace it
> from Document protection.

**What happens now:** your new passphrase is the one to use; the old passphrase stops working on
every copy Suite can update when the change finishes; the kit you used still works until you replace
it. Suite also updates the locked
copies it keeps of your documents. If a damaged copy cannot be updated, Suite says so and offers to
remove it. Until it is gone, your old passphrase or kit can still open that one copy. Your documents
themselves are not changed; only the lock is replaced. If the change is interrupted, the next unlock
finishes it.

**I don't have my kit** goes to the truthful dead end:

> **These documents cannot be opened**
>
> Suite has no account or server that can reset your passphrase or recovery kit. The documents on this
> device stay locked.
>
> If you find the kit later, you can come back and try it.

Actions: **Keep the locked files** (close) and **Remove them and start over** (destructive). The
destructive action names the documents and requires a second confirmation; it never pretends to
"reset" them. "Start over" removes the locked files and creates a new, empty protection setup. It
does not recover anything.

## 4. Existing documents

> **Protecting your documents**
>
> Suite is locking each document on this device. Keep Suite open until this finishes. If it stops, it
> will continue where it left off.
>
> 3 of 12 documents
> [progress bar]

The current document name is optional and wraps; the count is the source of truth. While this runs,
opening a document shows "Suite is finishing a change. Keep it open." rather than a blank pane. On
completion:

> **Your documents are protected.**
>
> New documents will be protected automatically.

Primary: **Done**.

The answer about readable copies is on this screen, before "Done":

> The readable originals on this device have been replaced. Suite keeps a locked copy from before the
> change in case something goes wrong. A copy you made earlier, a cloud provider's version history, or
> a backup of the whole device can still contain the readable version.

The copy does not promise that deleted bytes are gone, and there is no hidden second copy. Suite
keeps a locked copy from before the change; the person only needs to know it exists and that it is
locked.

If the process stops, the next start shows:

> **Protection stopped before it finished.**
>
> Continue to lock the remaining documents. Your documents are not all protected yet.

Primary: **Continue**. There is no "start fresh" option here; Suite resumes the same migration.

## 5. Error states

Every message says what happened, what is safe, and what to do next. The stable refusal codes live in
the spec; they are for the code and the log, and the person never sees them.

| State | Copy | Next action |
| --- | --- | --- |
| Wrong passphrase | "That passphrase did not unlock your documents. Check it and try again, or use your recovery kit." | The field stays focused; **Try again** and **Use my kit** |
| Throttled attempts | "Wait a few seconds, then try again." | The field is disabled until the wait ends, with the remaining seconds spoken, not counted down in color |
| Wrong recovery key | "That recovery key does not match your documents. Check the kit you saved and try again." | **Try the passphrase** / **Choose another kit file** |
| Not a kit | "This file is not a Suite recovery kit." | **Choose another file** |
| A damaged document | "One document could not be opened. It was changed or damaged after it was saved. Your other documents still open. Suite did not move or change it." | **Open the other documents** / **Export a copy** / **Show the file** / **Restore from a backup** |
| Migration interrupted | "Protection stopped before it finished. Continue to lock the remaining documents." | **Continue** |
| Locked | "Your documents are locked. Unlock to open them." | **Unlock** |
| Newer document | "This document was made with a newer Suite. Update Suite to open it, or export a copy. The file has not been changed." | **Update Suite** / **Export a copy** / **Close** |
| Unsupported format | "This document is not in a form this version of Suite can read. Update Suite, or export a copy. The file has not been changed." | **Update Suite** / **Export a copy** / **Close** |

A damaged document is isolated: one bad file does not lock the person out of the rest. If the first
document Suite tries is damaged, it tries the others before it shows this message.

## 6. Copy and interaction rules

- **One name for each thing.** Protect, lock, unlock, passphrase, recovery kit, recovery key,
  documents. Never "encrypt", "workspace", "key" on its own, "cipher", "vault", "AES", "scrypt",
  "KDF" or "code" in the person's copy.
- **One primary action per screen.** The secondary is a way back, not a second commitment. A
  destructive action names the object and the consequence, never "Yes" or "OK".
- **Consequences before the action.** The passphrase loss and the kit loss are on the screens where
  the person can still change course, not after the fact.
- **No security theater.** No padlock illustrations, no "military-grade", no fake strength score, no
  timer on setup, no auto-dismissing error.
- **No dead ends.** Every error has a next action; every lock screen has "Forgot your passphrase?";
  the unrecoverable state offers keeping the files or removing them by name.
- **Progress is real.** Suite counts the documents as it converts them; no invented percentage. An
  unknown wait says what is happening, not a spinner slogan.
- **Accessibility.** Labels above fields; show/hide passphrase with an accessible name; the recovery
  key field accepts paste and spaces; errors are announced and focus moves to the field; 44px targets;
  16px body; works at 200% zoom; no state carried by color alone; document names and long translations
  wrap without clipping.
- **Build from the shared kit.** `@suite/ui` Dialog, Field, Button, Notice and Progress; no local
  palette, type step, radius or shadow. The chrome owns the window; these screens do not invent one.
- **Opt-in only.** No modal on first run, no blocked app, no repeated nag. A person who says "Not now"
  sees the setting again only if they open it.

## 7. What the slices must do

The implementation and review slices load `impeccable` before UI work. The brief is the agreed
direction; it is not a substitute for the screen work.

- Every screen carries a story, an axe-green render, a `play` test where it interacts and a local
  screenshot, as the repository's design rules require.
- The flows are tested with a real saved kit, a printed kit, one document, no documents, many
  documents, a long document name, 200% zoom and a screen reader.
- A change to a factual claim — what is protected, what is not, what is lost — goes back to S13.5,
  S13.8 and S13.9 before the copy changes.
- The kit test and the unlock path are the two places a mistake costs data; their tests get the most
  attention, including the wrong-kit and interrupted passphrase-change cases.

The screens are not built in the design PR. This page is the handoff.
