import { Effect, Option, Schema } from "effect";

import type { KeyValueStore } from "@suite/miniapp-runtime";
import { ChatReadStateError, describeCause } from "./errors.js";

/**
 * What a device has read in one conversation.
 *
 * Read state is deliberately not a document field: it is one device's view, it
 * must not sync to another member, and it must not appear in an export. It lives
 * in the superapp's key-value store under a key derived from the conversation id.
 */
export const DeviceReadStateSchema = Schema.Struct({
  conversationId: Schema.NonEmptyString,
  lastReadMessageId: Schema.NonEmptyString,
  readAt: Schema.NonEmptyString,
});

export type DeviceReadState = Schema.Schema.Type<typeof DeviceReadStateSchema>;

export function readStateKey(conversationId: string): string {
  return `chat.read-state.${conversationId}`;
}

function failure(cause: unknown): ChatReadStateError {
  return new ChatReadStateError({ message: describeCause(cause) });
}

export function loadReadState(
  store: KeyValueStore,
  conversationId: string,
): Effect.Effect<Option.Option<DeviceReadState>, ChatReadStateError> {
  return Effect.gen(function* () {
    const raw = yield* Effect.tryPromise({
      try: () => store.get(readStateKey(conversationId)),
      catch: failure,
    });
    if (raw === null) return Option.none();
    const value = yield* Effect.try({
      try: (): unknown => JSON.parse(raw),
      catch: failure,
    });
    const parsed = yield* Schema.decodeUnknownEffect(DeviceReadStateSchema)(value).pipe(
      Effect.mapError((error) => new ChatReadStateError({ message: error.message })),
    );
    return Option.some(parsed);
  });
}

export function saveReadState(
  store: KeyValueStore,
  state: DeviceReadState,
): Effect.Effect<void, ChatReadStateError> {
  return Effect.gen(function* () {
    const parsed = yield* Schema.decodeUnknownEffect(DeviceReadStateSchema)(state).pipe(
      Effect.mapError((error) => new ChatReadStateError({ message: error.message })),
    );
    yield* Effect.tryPromise({
      try: () => store.set(readStateKey(parsed.conversationId), JSON.stringify(parsed)),
      catch: failure,
    });
  });
}
