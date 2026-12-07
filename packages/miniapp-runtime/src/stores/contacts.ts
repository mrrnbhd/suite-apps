import {
  addContact as addToBook,
  contactsFileSchema,
  learnContact,
  type NewContact,
  removeContact as removeFromBook,
  type SyncContact,
} from "@suite/sync";
import { Effect } from "effect";

import { SyncStoreError } from "../errors.js";
import { jsonRecord } from "./codecs.js";
import { storePath } from "./paths.js";
import type { SyncStoreFiles } from "./port.js";
import { asWriteFailure, encodeRecord, loadRecord, writeRecord } from "./record.js";

/**
 * The people an installation knows, kept beside the workspace in that app's root.
 *
 * A contacts file is app data, not a document field and not a relay record: it never travels
 * with the workspace file and the relay never sees it. The port writes it with the same
 * temporary-file rule as every other file, so a crash leaves either the old list or the new
 * one.
 *
 * The file stays per app even though the mechanics are shared: the app passes its own root, so
 * Canvas and Planner can each make their own trust decision. Nothing here decides whether an
 * invitation is acceptable — `resolveFriendInvite` stays in the app.
 *
 * A file this build cannot read is a failure, not an empty list: a contacts file that decoded
 * to nothing would drop every saved person and forget the relay pin with them. The bytes are
 * left in place for a build that can read them, and the app tells the person which record is
 * damaged and offers to clear it.
 */
const contactsRecord = jsonRecord(contactsFileSchema, { pretty: true });

export interface ContactsStore {
  load(): Promise<readonly SyncContact[]>;
  remember(contacts: readonly SyncContact[], input: NewContact): Promise<readonly SyncContact[]>;
  forget(contacts: readonly SyncContact[], code: string): Promise<readonly SyncContact[]>;
  noteSeen(
    contacts: readonly SyncContact[],
    invite: Parameters<typeof learnContact>[1],
    now?: Date,
  ): Promise<readonly SyncContact[]>;
}

export interface ContactsStoreEffect {
  loadEffect(): Effect.Effect<readonly SyncContact[], SyncStoreError>;
  rememberEffect(
    contacts: readonly SyncContact[],
    input: NewContact,
  ): Effect.Effect<readonly SyncContact[], SyncStoreError>;
  forgetEffect(
    contacts: readonly SyncContact[],
    code: string,
  ): Effect.Effect<readonly SyncContact[], SyncStoreError>;
  noteSeenEffect(
    contacts: readonly SyncContact[],
    invite: Parameters<typeof learnContact>[1],
    now?: Date,
  ): Effect.Effect<readonly SyncContact[], SyncStoreError>;
}

/**
 * The contact book's own validation is not a write failure.
 *
 * `addToBook` refuses a mistyped code, a key that does not match its code, and a code that
 * already belongs to another device, each with a sentence written for the person holding the
 * device. That refusal says what to correct; "The contacts file could not be written." says
 * where to look, and it is the wrong place. `fromBook` carries the book's sentence through.
 */
export function createContactsStore(files: SyncStoreFiles): ContactsStore & ContactsStoreEffect {
  const target = storePath("contacts", "");

  const save = (
    contacts: readonly SyncContact[],
  ): Effect.Effect<readonly SyncContact[], SyncStoreError> =>
    Effect.suspend(() =>
      encodeRecord(contactsRecord, { version: 1, contacts: [...contacts] }),
    ).pipe(
      Effect.flatMap((bytes) => writeRecord(files, "contacts", target, bytes)),
      Effect.as(contacts),
    );

  const loadEffect = (): Effect.Effect<readonly SyncContact[], SyncStoreError> =>
    loadRecord(files, "contacts", target, contactsRecord).pipe(
      Effect.map((file) => (file === null ? [] : file.contacts)),
    );

  /** Run one book operation; its throw is the book's refusal, then the write follows. */
  const fromBook = (
    run: () => readonly SyncContact[],
    fallback: string,
  ): Effect.Effect<readonly SyncContact[], SyncStoreError> =>
    Effect.suspend(() =>
      Effect.try({
        try: run,
        // The book refuses invalid input with a sentence written for the person. That is an
        // input refusal, not a write failure: nothing was written and there is no file to
        // look at, so the message stays the book's.
        catch: (cause) =>
          new SyncStoreError(
            "contacts",
            "write",
            cause,
            cause instanceof Error && cause.message.length > 0 ? cause.message : fallback,
          ),
      }),
    ).pipe(Effect.flatMap((contacts) => save(contacts)));

  /** Add or complete a contact, and hand back the list that was written. */
  const rememberEffect = (
    contacts: readonly SyncContact[],
    input: NewContact,
  ): Effect.Effect<readonly SyncContact[], SyncStoreError> =>
    // Deferred: the book operations validate their input and can refuse, and the caller
    // awaits a promise — a throw from building the Effect would escape its `catch`.
    fromBook(() => addToBook(contacts, input), "That contact could not be added.").pipe(
      asWriteFailure("contacts"),
    );

  const forgetEffect = (
    contacts: readonly SyncContact[],
    code: string,
  ): Effect.Effect<readonly SyncContact[], SyncStoreError> =>
    // `removeFromBook` answers an unreadable code with the list unchanged rather than refusing,
    // so this needs no book refusal at all.
    Effect.suspend(() => save(removeFromBook(contacts, code))).pipe(asWriteFailure("contacts"));

  /**
   * Record what a verified invitation taught us about a contact, if the code is known.
   *
   * The clock is read when the effect runs, not when the call is made: a store cannot rely on
   * the caller's moment, and a default argument would date the record at build time.
   */
  const noteSeenEffect = (
    contacts: readonly SyncContact[],
    invite: Parameters<typeof learnContact>[1],
    now?: Date,
  ): Effect.Effect<readonly SyncContact[], SyncStoreError> =>
    fromBook(
      () => learnContact(contacts, invite, now ?? new Date()),
      "That contact could not be updated.",
    ).pipe(asWriteFailure("contacts"));

  return {
    load: () => Effect.runPromise(loadEffect()),
    remember: (contacts, input) => Effect.runPromise(rememberEffect(contacts, input)),
    forget: (contacts, code) => Effect.runPromise(forgetEffect(contacts, code)),
    noteSeen: (contacts, invite, now) => Effect.runPromise(noteSeenEffect(contacts, invite, now)),
    loadEffect,
    rememberEffect,
    forgetEffect,
    noteSeenEffect,
  };
}
