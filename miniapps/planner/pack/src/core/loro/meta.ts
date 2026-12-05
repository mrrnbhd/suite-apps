import { Effect } from "effect";
import type { LoroDoc } from "loro-crdt";

import { workspaceSchemaError, WorkspaceSchemaError } from "../errors";
import { createId } from "../ids";
import { SCHEMA_VERSION, type WorkspaceMeta, workspaceMetaSchema } from "../schema";
import { ROOTS } from "./constants";
import { readRecord } from "./helpers";

export { WorkspaceSchemaError };

export function initializeMeta(doc: LoroDoc, now: Date = new Date()): WorkspaceMeta {
  const map = doc.getMap(ROOTS.meta);
  if (map.get("workspaceId") === undefined) {
    map.set("workspaceId", createId("workspace"));
    map.set("schemaVersion", SCHEMA_VERSION);
    map.set("createdAt", now.toISOString());
  }
  return readMeta(doc);
}

/**
 * Bring a document up to this build's schema, or refuse it.
 *
 * The chain is additive by rule. Schema 2 only added a nullable settings field;
 * schema 3 is the Effect-`Schema` writer, so it fills any settings a document
 * written before that port left out and stamps the version. A migration that
 * has to rewrite a record belongs here, and the fixture test that opens a real
 * version 1 and a real version 2 file is what proves each step runs.
 *
 * The write happens on open, before the renderer sees the document, so the stamp
 * is never something some code paths remember and others do not.
 */
export function ensureCurrentSchema(
  doc: LoroDoc,
): Effect.Effect<number | null, WorkspaceSchemaError> {
  return Effect.gen(function* () {
    const map = doc.getMap(ROOTS.meta);
    const stored = map.get("schemaVersion");
    const found = typeof stored === "number" ? stored : 0;

    if (found > SCHEMA_VERSION) {
      return yield* workspaceSchemaError(found, SCHEMA_VERSION);
    }

    const upgradedFrom = found < SCHEMA_VERSION ? found : null;

    if (found < 2) {
      const settings = doc.getMap(ROOTS.settings);
      // An empty settings map is filled with every default by `ensureSettings`, which includes the
      // new field. A map that already has settings only needs the field schema 2 added.
      if (settings.size > 0 && settings.get("notificationsAskedAt") === undefined) {
        settings.set("notificationsAskedAt", null);
      }
    }

    if (found < 3) {
      // Schema 3 is the first writer to decode every record with Effect `Schema`.
      // A version 2 document already has the record shape; ensuring the settings
      // map is complete is the one write the upgrade needs before the stamp.
      const settings = doc.getMap(ROOTS.settings);
      if (settings.size > 0 && settings.get("remindersEnabled") === undefined) {
        settings.set("remindersEnabled", true);
      }
    }

    if (stored !== SCHEMA_VERSION) {
      map.set("schemaVersion", SCHEMA_VERSION);
      doc.commit();
    }

    return upgradedFrom;
  });
}

export function readMeta(doc: LoroDoc): WorkspaceMeta {
  return readRecord(workspaceMetaSchema, doc.getMap(ROOTS.meta));
}
