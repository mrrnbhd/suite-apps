import { Effect } from "effect";
import { isEncryptedEnvelope, openEnvelope, sealEnvelope } from "@suite/sync";

import { ChatAtRestError } from "./errors.js";
import { CHAT_SCHEMA_VERSION } from "./schema.js";

/** The at-rest settings one conversation document is written under. */
export interface ChatAtRest {
  readonly workspaceKey: Uint8Array;
  /** Opaque workspace id; the same value the relay sees, never the conversation id. */
  readonly workspaceId: string;
  readonly publisher?: string;
}

const MINIAPP_ID = "chat";
const DEFAULT_PUBLISHER = "suite";

function atRestFailure(message: string): ChatAtRestError {
  return new ChatAtRestError({ message });
}

/**
 * Put one conversation snapshot in the minimal v2 envelope.
 *
 * The envelope is @suite/sync's; the conversation id is inside the authenticated
 * header, so a file cannot be opened as another conversation. The rest of #593
 * (passphrase and recovery wraps, unlock and migration) stays separate.
 */
export function sealConversationDocument(
  atRest: ChatAtRest,
  documentId: string,
  payload: Uint8Array,
): Effect.Effect<Uint8Array, ChatAtRestError> {
  return sealEnvelope({
    payload,
    workspaceKey: atRest.workspaceKey,
    workspaceId: atRest.workspaceId,
    documentId,
    miniappId: MINIAPP_ID,
    publisher: atRest.publisher ?? DEFAULT_PUBLISHER,
    schemaVersion: CHAT_SCHEMA_VERSION,
  }).pipe(
    Effect.mapError((error) => atRestFailure(error.message)),
  );
}

export function openConversationDocument(
  atRest: ChatAtRest,
  documentId: string,
  bytes: Uint8Array,
): Effect.Effect<Uint8Array, ChatAtRestError> {
  if (!isEncryptedEnvelope(bytes)) {
    return Effect.fail(
      atRestFailure(
        "This conversation is not in the encrypted envelope this workspace writes; it was not opened.",
      ),
    );
  }
  return openEnvelope({
    envelope: bytes,
    workspaceKey: atRest.workspaceKey,
    workspaceId: atRest.workspaceId,
    documentId,
    miniappId: MINIAPP_ID,
    publisher: atRest.publisher ?? DEFAULT_PUBLISHER,
    schemaVersion: CHAT_SCHEMA_VERSION,
  }).pipe(Effect.mapError((error) => atRestFailure(error.message)));
}
