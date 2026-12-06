import {
  addContact as addToBook,
  contactsFileSchema,
  learnContact,
  type NewContact,
  removeContact as removeFromBook,
  type SyncContact,
} from "@suite/sync";
import { Effect } from "effect";

import type { SyncStoreError } from "../errors.js";
import { jsonRecord } from "./codecs.js";
import { SYNC_STORE_ROOT, type SyncStoreFiles } from "./port.js";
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
 * A file this build cannot read is treated as empty rather than crashing the app. The original
 * is left alone, so a newer build can still recover it.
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

export function createContactsStore(files: SyncStoreFiles): ContactsStore & ContactsStoreEffect {
  const target = `${SYNC_STORE_ROOT}/contacts.json`;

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

  /** Add or complete a contact, and hand back the list that was written. */
  const rememberEffect = (
    contacts: readonly SyncContact[],
    input: NewContact,
  ): Effect.Effect<readonly SyncContact[], SyncStoreError> =>
    // Deferred: the book operations validate their input and can refuse, and the caller
    // awaits a promise — a throw from building the Effect would escape its `catch`.
    Effect.suspend(() => save(addToBook(contacts, input))).pipe(asWriteFailure("contacts"));

  const forgetEffect = (
    contacts: readonly SyncContact[],
    code: string,
  ): Effect.Effect<readonly SyncContact[], SyncStoreError> =>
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
    Effect.suspend(() => save(learnContact(contacts, invite, now ?? new Date()))).pipe(
      asWriteFailure("contacts"),
    );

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
