import { readFileSync } from "node:fs";

import { describe, expect, it } from "@effect/vitest";
import { Effect, Result } from "effect";

import { WorkspaceSchemaError } from "../errors";
import { WorkspaceDocument } from "../loro/WorkspaceDocument";
import { SCHEMA_VERSION } from "../schema";
import { decodeWorkspaceFile, encodeWorkspaceFile } from "./workspaceFile";

/**
 * The migration guarantee, exercised with files rather than with mocks.
 *
 * `workspace-v1.planner` is the shape an older Planner left on disk: schema 1, no
 * `notificationsAskedAt`. `workspace-v2.planner` is a real file this build wrote
 * before the Effect-`Schema` port. `workspace-v3.planner` is a file this build
 * writes today, so it proves the current schema opens without a migration.
 * `workspace-v4.planner` is a document a newer Planner would write. Each is opened
 * through the same decode path the app uses, so a change that stops any direction
 * from working fails here.
 */
function fixture(name: string): string {
  return readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");
}

function snapshotBytes(name: string): Uint8Array {
  const parsed = JSON.parse(fixture(name)) as { snapshot: string };
  return Buffer.from(parsed.snapshot, "base64");
}

describe("a file written by an older Planner", () => {
  it("should open, keep its records, and carry the current schema and its defaults", () => {
    const decoded = decodeWorkspaceFile(fixture("workspace-v1.planner"));
    expect(Result.isSuccess(decoded)).toBe(true);
    if (Result.isFailure(decoded)) return;

    const document = WorkspaceDocument.fromSnapshot(decoded.success);
    const snapshot = document.getSnapshot();

    expect(document.migratedFrom).toBe(1);
    expect(snapshot.meta.schemaVersion).toBe(SCHEMA_VERSION);
    expect(snapshot.settings.notificationsAskedAt).toBeNull();
    expect(snapshot.tasks).toHaveLength(1);
    expect(snapshot.tasks[0]?.title).toBe("A task written by the older app");
    expect(snapshot.projects.map((project) => project.name)).toEqual(["Fixture project"]);
  });

  it("should write the upgrade, so the next open is already current", () => {
    const decoded = decodeWorkspaceFile(fixture("workspace-v1.planner"));
    if (Result.isFailure(decoded)) throw decoded.failure;

    const upgraded = WorkspaceDocument.fromSnapshot(decoded.success);
    const written = encodeWorkspaceFile(upgraded);
    const envelope = JSON.parse(written) as { schemaVersion: number };

    expect(envelope.schemaVersion).toBe(SCHEMA_VERSION);

    const reopened = decodeWorkspaceFile(written);
    if (Result.isFailure(reopened)) throw reopened.failure;
    expect(WorkspaceDocument.fromSnapshot(reopened.success).getSnapshot().meta.schemaVersion).toBe(
      SCHEMA_VERSION,
    );
  });
});

describe("a file written by the current Planner before the port", () => {
  it("should open a real version 2 file, keep its records, and stamp schema 3", () => {
    const decoded = decodeWorkspaceFile(fixture("workspace-v2.planner"));
    expect(Result.isSuccess(decoded)).toBe(true);
    if (Result.isFailure(decoded)) return;

    const document = WorkspaceDocument.fromSnapshot(decoded.success);
    const snapshot = document.getSnapshot();

    expect(document.migratedFrom).toBe(2);
    expect(snapshot.meta.schemaVersion).toBe(SCHEMA_VERSION);
    expect(snapshot.tasks.map((task) => task.title)).toContain(
      "A task the current app wrote",
    );
    expect(snapshot.settings.notificationsAskedAt).toBeNull();
    expect(snapshot.settings.remindersEnabled).toBe(true);
  });
});

describe("a file written by the current Planner", () => {
  it("opens without a migration and keeps its records", () => {
    const decoded = decodeWorkspaceFile(fixture("workspace-v3.planner"));
    expect(Result.isSuccess(decoded)).toBe(true);
    if (Result.isFailure(decoded)) return;

    const document = WorkspaceDocument.fromSnapshot(decoded.success);
    const snapshot = document.getSnapshot();

    expect(document.migratedFrom).toBeNull();
    expect(snapshot.meta.schemaVersion).toBe(SCHEMA_VERSION);
    expect(snapshot.tasks.map((task) => task.title)).toContain("A task written by the older app");
  });
});

describe("a file written by a newer Planner", () => {
  it("should be refused by name, with both versions in the sentence", () => {
    const decoded = decodeWorkspaceFile(fixture("workspace-v4.planner"));

    expect(Result.isFailure(decoded)).toBe(true);
    if (Result.isSuccess(decoded)) return;
    expect(decoded.failure.code).toBe("unsupported-schema");
    expect(decoded.failure.message).toContain("Suite Planner schema 4");
    expect(decoded.failure.message).toContain(`up to ${SCHEMA_VERSION}`);
    expect(decoded.failure.message).toContain("newer Suite Planner");
  });

  it.effect("should be refused at the document layer too, rather than opened and overwritten", () =>
    Effect.gen(function* () {
      const refused = yield* Effect.flip(
        WorkspaceDocument.open(snapshotBytes("workspace-v4.planner")),
      );
      expect(refused).toBeInstanceOf(WorkspaceSchemaError);
      expect(refused.message).toContain("schema 4; this build understands up to 3");
    }),
  );

  it("should be refused when only the file format is newer", () => {
    const envelope = JSON.parse(fixture("workspace-v1.planner")) as Record<string, unknown>;
    const newer = JSON.stringify({ ...envelope, formatVersion: 2 });
    const decoded = decodeWorkspaceFile(newer);

    expect(Result.isFailure(decoded)).toBe(true);
    if (Result.isSuccess(decoded)) return;
    expect(decoded.failure.code).toBe("unsupported-version");
    expect(decoded.failure.message).toContain("newer Suite Planner");
    expect(decoded.failure.message).toContain("file version 2");
  });
});

describe("a new document", () => {
  it("should be born at the current schema with the field that version added", () => {
    const document = WorkspaceDocument.create();
    const snapshot = document.getSnapshot();

    expect(document.migratedFrom).toBeNull();
    expect(snapshot.meta.schemaVersion).toBe(SCHEMA_VERSION);
    expect(snapshot.settings.notificationsAskedAt).toBeNull();
  });
});
