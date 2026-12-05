import { describe, expect, it } from "vitest";

import {
  isSupportedSchemaVersion,
  SCHEMA_REPAIRS,
  SCHEMA_VERSION,
  SUPPORTED_SCHEMA_VERSIONS,
} from "./constants.js";
import { WorkspaceDocument } from "./WorkspaceDocument.js";

/**
 * The migration chain this build ships.
 *
 * A document is not rewritten on open: every record decodes with defaults, and a
 * value an older schema allowed is repaired by its reader. The chain is
 * therefore a *list of versions this build can read* plus the repairs that make
 * an older record readable. Both are data, so a version that is added or dropped
 * is a one-line change with a test that has to follow it.
 */
describe("the schema chain", () => {
  it("ships one current version and lists every version back to the first", () => {
    expect(SCHEMA_VERSION).toBe(6);
    expect(SUPPORTED_SCHEMA_VERSIONS[0]).toBe(1);
    expect(SUPPORTED_SCHEMA_VERSIONS.at(-1)).toBe(SCHEMA_VERSION);
    // The chain has no gap: a version that cannot be read is not silently skipped.
    expect(SUPPORTED_SCHEMA_VERSIONS).toEqual(
      Array.from({ length: SCHEMA_VERSION }, (_, index) => index + 1),
    );
  });

  it("keeps the repair each version needed, named", () => {
    expect(SCHEMA_REPAIRS[6]).toBe("own-card-became-body");
    for (const version of SUPPORTED_SCHEMA_VERSIONS) {
      const repair = (SCHEMA_REPAIRS as Readonly<Record<number, string | undefined>>)[version];
      if (repair !== undefined) expect(repair.length).toBeGreaterThan(0);
    }
  });

  it("answers for a version inside and outside the chain", () => {
    expect(isSupportedSchemaVersion(1)).toBe(true);
    expect(isSupportedSchemaVersion(SCHEMA_VERSION)).toBe(true);
    expect(isSupportedSchemaVersion(0)).toBe(false);
    expect(isSupportedSchemaVersion(SCHEMA_VERSION + 1)).toBe(false);
  });
});

describe("a document's stored version", () => {
  it("reads a new document as the current schema", () => {
    const workspace = new WorkspaceDocument();
    expect(workspace.schemaVersion()).toBe(SCHEMA_VERSION);
    expect(workspace.hasSupportedSchema()).toBe(true);
  });

  it("reads a seeded document at the version this build writes", () => {
    const workspace = new WorkspaceDocument();
    workspace.ensureDefaultTypes();
    expect(workspace.schemaVersion()).toBe(SCHEMA_VERSION);
  });

  it("reports a stored version it cannot open instead of pretending", () => {
    const workspace = new WorkspaceDocument();
    workspace.doc.getMap("meta").set("schemaVersion", SCHEMA_VERSION + 1);
    workspace.doc.commit();
    expect(workspace.hasSupportedSchema()).toBe(false);
  });
});
