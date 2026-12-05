import { join } from "node:path";
import { isSafeMiniappId } from "@suite/miniapp/manifest";
import { isSafePublisherId, SUITE_PUBLISHER_ID } from "@suite/miniapp/trust";

/**
 * Where a publisher's miniapp keeps its storage (S2.2).
 *
 * A miniapp's install identity is `(publisher id, miniapp id)`. Documents, files and
 * the renderer session are keyed by both, so a different publisher installing
 * under the same miniapp id starts empty instead of reading the previous owner's
 * data.
 *
 * The first-party publisher keeps the pre-S2.1 path. That is a deliberate
 * compatibility exception: scoping `suite` too would move every document and
 * file a person already has, and silently orphaning them is worse than one
 * documented legacy segment that only the pinned key can reach. Every other
 * publisher gets a segment that contains its id.
 */

export const FIRST_PARTY_PUBLISHER_ID = SUITE_PUBLISHER_ID;

/**
 * The one storage segment a miniapp's data lives under.
 *
 * `suite` keeps the bare miniapp id (the old layout); another publisher is
 * `<publisher>~<miniapp-id>`. Both ids are lower-case kebab-case, so `~` cannot
 * occur in either and two pairs cannot collide.
 */
export function miniappStorageKey(publisherId: string, miniappId: string): string {
  if (!isSafePublisherId(publisherId)) throw new Error("invalid publisher id");
  if (!isSafeMiniappId(miniappId)) throw new Error("invalid miniapp id");
  return publisherId === FIRST_PARTY_PUBLISHER_ID ? miniappId : `${publisherId}~${miniappId}`;
}

/**
 * The document root for one publisher.
 *
 * The document store resolves `<container>/<miniapp>` under its root, so a
 * non-first-party publisher gets its own root under `documents/`, while the
 * first-party publisher keeps `documents/` itself.
 */
export function documentsRootFor(dataRoot: string, publisherId: string): string {
  if (!isSafePublisherId(publisherId)) throw new Error("invalid publisher id");
  return publisherId === FIRST_PARTY_PUBLISHER_ID
    ? join(dataRoot, "documents")
    : join(dataRoot, "documents", publisherId);
}

/** The path a person sees for a miniapp's documents, relative to the data root. */
export function documentScopeLabel(publisherId: string): string | null {
  if (!isSafePublisherId(publisherId)) throw new Error("invalid publisher id");
  return publisherId === FIRST_PARTY_PUBLISHER_ID ? null : publisherId;
}
