import { Result } from "effect";
import { LoroDoc } from "loro-crdt";
import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION } from "./loro/constants.js";
import { STRUCT_KEYS } from "./loro/keys.js";
import { WorkspaceDocument } from "./loro/WorkspaceDocument.js";
import { buildWorkspaceFile, tryReadWorkspaceFile, type WorkspaceFile } from "./workspaceFile.js";

/**
 * A document written by a newer build is refused, never opened.
 *
 * The envelope's schema version was checked and the document's own `meta` was
 * not, so a file whose envelope said 6 and whose Loro meta said 7 opened, and
 * `ensureDefaultTypes` then stamped it down to 6 on the next boot. That is the
 * same class found in Budget (#642) and Planner (#651): a newer document
 * silently relabelled, with the fields this build does not know about gone on
 * the next save.
 *
 * The rule these tests pin is Budget's: the schema a file claims is the
 * **highest** version either declaration names, and a version this build cannot
 * read is refused before the document is handed to any caller. That is the only
 * rule that both refuses a downgrade and still opens the files this build itself
 * writes — Canvas stamps the envelope with its own version, so a document whose
 * content is at 4 legitimately has an envelope at 6.
 */

/** A real `.canvas` envelope whose document carries a chosen meta schema version. */
function envelope(
  metaSchemaVersion: number,
  envelopeSchemaVersion = SCHEMA_VERSION,
): WorkspaceFile {
  const workspace = new WorkspaceDocument();
  const board = workspace.ensureBoard();
  workspace.createCard({ id: "c1", boardId: board.id, position: { x: 0, y: 0 } });
  // Write the version the Loro meta claims, without asking the facade to stamp it.
  workspace.doc.getMap(STRUCT_KEYS.meta).set("schemaVersion", metaSchemaVersion);
  workspace.doc.commit();

  const file = buildWorkspaceFile({
    workspaceId: "ws-newer",
    snapshot: new Uint8Array(workspace.exportSnapshot()),
    manifest: { boards: 1, cards: 1, types: 1, tags: 0 },
    exportedAt: "2026-12-05T00:00:00.000Z",
  });
  return { ...file, schemaVersion: envelopeSchemaVersion };
}

/** The stored snapshot, decoded the way a caller that ignored the refusal would. */
function snapshotOf(file: WorkspaceFile): Uint8Array {
  const bytes = atob(file.document);
  return Uint8Array.from(bytes, (character) => character.charCodeAt(0));
}

describe("a document whose own meta claims a newer schema", () => {
  it("is refused, not opened, even when the envelope says the current version", () => {
    const file = envelope(SCHEMA_VERSION + 1);
    // The envelope is the version this build writes; only the Loro meta is newer.
    expect(file.schemaVersion).toBe(SCHEMA_VERSION);

    const result = tryReadWorkspaceFile(JSON.stringify(file));

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.kind).toBe("newer-schema");
      // The sentence names both the version the file claims and the one this build reads.
      expect(result.failure.message).toContain(`${SCHEMA_VERSION + 1}`);
      expect(result.failure.message).toContain(`${SCHEMA_VERSION}`);
    }
  });

  it("leaves the refused document's stored version untouched: nothing is down-stamped", () => {
    const file = envelope(SCHEMA_VERSION + 1);

    const result = tryReadWorkspaceFile(JSON.stringify(file));
    expect(Result.isFailure(result)).toBe(true);

    // The failure being reproduced is a boot that imports the snapshot and then stamps
    // `schemaVersion` to 6. Reopening the stored snapshot must still say 7.
    const reopened = new WorkspaceDocument(LoroDoc.fromSnapshot(snapshotOf(file)));
    expect(reopened.schemaVersion()).toBe(SCHEMA_VERSION + 1);
    expect(reopened.hasSupportedSchema()).toBe(false);
  });

  it("refuses a newer version whichever declaration carries it", () => {
    // Meta ahead of the envelope: the newer number is the one inside the document.
    const metaAhead = tryReadWorkspaceFile(JSON.stringify(envelope(SCHEMA_VERSION + 1)));
    expect(Result.isFailure(metaAhead)).toBe(true);

    // Envelope ahead of the meta: the one already checked keeps working.
    const envelopeAhead = tryReadWorkspaceFile(
      JSON.stringify(envelope(SCHEMA_VERSION, SCHEMA_VERSION + 1)),
    );
    expect(Result.isFailure(envelopeAhead)).toBe(true);
  });

  it("cannot let either declaration hide a newer version from the check", () => {
    // Both are refused, so a file cannot slip a newer schema past the reader by
    // naming the current one in the other declaration.
    for (const [meta, envelopeVersion] of [
      [SCHEMA_VERSION + 1, SCHEMA_VERSION],
      [SCHEMA_VERSION, SCHEMA_VERSION + 1],
      [SCHEMA_VERSION + 1, SCHEMA_VERSION + 1],
    ] as const) {
      const result = tryReadWorkspaceFile(JSON.stringify(envelope(meta, envelopeVersion)));
      expect(Result.isFailure(result)).toBe(true);
    }
  });

  it("still opens a current document whose two declarations agree", () => {
    const result = tryReadWorkspaceFile(JSON.stringify(envelope(SCHEMA_VERSION)));
    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.success.workspace.schemaVersion()).toBe(SCHEMA_VERSION);
      expect(result.success.workspace.hasSupportedSchema()).toBe(true);
    }
  });

  it("opens the file this build itself writes: an older document under a current envelope", () => {
    // Canvas stamps the envelope with its own version while the content keeps its
    // own, so this pair is what a legitimate export of an older document looks like.
    const result = tryReadWorkspaceFile(JSON.stringify(envelope(SCHEMA_VERSION - 1)));
    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.success.workspace.schemaVersion()).toBe(SCHEMA_VERSION - 1);
      expect(result.success.workspace.hasSupportedSchema()).toBe(true);
    }
  });

  it("opens a document that recorded no version of its own", () => {
    // A file from before the document kept a version: the envelope is the only claim.
    const workspace = new WorkspaceDocument();
    workspace.ensureBoard();
    workspace.doc.getMap(STRUCT_KEYS.meta).delete("schemaVersion");
    workspace.doc.commit();
    const file = buildWorkspaceFile({
      workspaceId: "ws-unversioned",
      snapshot: new Uint8Array(workspace.exportSnapshot()),
      manifest: { boards: 1, cards: 0, types: 1, tags: 0 },
    });
    const result = tryReadWorkspaceFile(JSON.stringify(file));
    expect(Result.isSuccess(result)).toBe(true);
  });
});

describe("the document facade's own check", () => {
  it("reads a stored version above the chain as unsupported rather than as current", () => {
    const workspace = new WorkspaceDocument();
    workspace.doc.getMap(STRUCT_KEYS.meta).set("schemaVersion", SCHEMA_VERSION + 1);
    workspace.doc.commit();
    expect(workspace.schemaVersion()).toBe(SCHEMA_VERSION + 1);
    expect(workspace.hasSupportedSchema()).toBe(false);
  });
});
