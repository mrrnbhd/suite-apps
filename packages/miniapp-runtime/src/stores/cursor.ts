import { Effect, Schema } from "effect";

import type { SyncStoreError } from "../errors.js";
import { jsonRecord } from "./codecs.js";
import { storePath } from "./paths.js";
import type { SyncStoreFiles } from "./port.js";
import { asWriteFailure, encodeRecord, loadRecord, removeRecord, writeRecord } from "./record.js";

/**
 * How far this device has caught up, as the relay numbered it.
 *
 * A relay assigns each stored frame a position and hands frames out in that order. The
 * position is the only thing a catch-up request can mean: a count of frames held in this
 * process starts at zero on every launch, drifts when a frame is replayed, and says nothing
 * after the relay has dropped what came before it.
 *
 * So the last applied position is written here, beside the group state, and a reconnect asks
 * for the frames after it. This is a cursor, not a document version: it names an offset in the
 * relay's log and never travels inside a frame.
 *
 * A workspace that has never applied a frame has no cursor, which is distinct from a cursor of
 * `0`: the first means "ask from the start", the second means "frame 0 is already applied".
 * A missing file is not an error.
 */
const StoredCursor = Schema.Struct({
  version: Schema.Literal(1),
  /** The index of the last frame applied, as the relay numbered it. */
  index: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
});

const cursorRecord = jsonRecord(StoredCursor);

/**
 * The `Promise` shape the miniapps already await.
 *
 * Each method is a `runPromise` edge over the `…Effect` beside it, the adapter #666 used. The
 * two miniapps that call these were not converted in this slice; the Effect form is what the
 * converted lifecycle uses, and converting the call sites is the miniapps' own pass.
 */
export interface CursorStore {
  load(): Promise<number | null>;
  save(index: number): Promise<void>;
  /** Drop a cursor, for a workspace this device is no longer part of. */
  clear(): Promise<void>;
}

/** The same store, with `SyncStoreError` on the error track. */
export interface CursorStoreEffect {
  loadEffect(): Effect.Effect<number | null, SyncStoreError>;
  saveEffect(index: number): Effect.Effect<void, SyncStoreError>;
  clearEffect(): Effect.Effect<void, SyncStoreError>;
}

export function createCursorStore(
  files: SyncStoreFiles,
  workspaceId: string,
): CursorStore & CursorStoreEffect {
  const target = storePath("cursor", workspaceId);

  const loadEffect = (): Effect.Effect<number | null, SyncStoreError> =>
    loadRecord(files, "cursor", target, cursorRecord).pipe(
      Effect.map((record) => record?.index ?? null),
    );

  /** A cursor is a relay position: a negative or fractional one cannot name a frame. */
  const saveEffect = (index: number): Effect.Effect<void, SyncStoreError> =>
    Effect.suspend(() =>
      !Number.isInteger(index) || index < 0
        ? Effect.void
        : encodeRecord(cursorRecord, { version: 1, index }).pipe(
            Effect.flatMap((bytes) => writeRecord(files, "cursor", target, bytes)),
            asWriteFailure("cursor"),
          ),
    );

  const clearEffect = (): Effect.Effect<void, SyncStoreError> =>
    removeRecord(files, "cursor", target);

  return {
    load: () => Effect.runPromise(loadEffect()),
    save: (index) => Effect.runPromise(saveEffect(index)),
    clear: () => Effect.runPromise(clearEffect()),
    loadEffect,
    saveEffect,
    clearEffect,
  };
}
