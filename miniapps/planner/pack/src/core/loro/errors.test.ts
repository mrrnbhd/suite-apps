import { describe, expect, it } from "@effect/vitest";

import {
  EventNotFoundError,
  FocusSessionNotFoundError,
  ProjectNotFoundError,
  TagNotFoundError,
  TaskNotFoundError,
} from "../errors";
import { WorkspaceDocument } from "./WorkspaceDocument";

const now = new Date("2026-01-05T09:00:00.000Z");

function workspace(): WorkspaceDocument {
  return WorkspaceDocument.create({ now });
}

describe("typed not-found errors", () => {
  it("refuses to update a task that is not in the document", () => {
    expect(() => workspace().updateTask("task_missing", { title: "x" }, now)).toThrow(
      TaskNotFoundError,
    );
  });

  it("refuses to update a project or tag that is not in the document", () => {
    expect(() => workspace().updateProject("project_missing", { name: "x" })).toThrow(
      ProjectNotFoundError,
    );
    expect(() => workspace().updateTag("tag_missing", { name: "x" })).toThrow(TagNotFoundError);
  });

  it("refuses to update an event that is not in the document", () => {
    expect(() => workspace().updateEvent("event_missing", { title: "x" }, now)).toThrow(
      EventNotFoundError,
    );
  });

  it("refuses to update a focus session that is not in the document", () => {
    expect(() =>
      workspace().updateFocusSession("focus_missing", { plannedMinutes: 30 }),
    ).toThrow(FocusSessionNotFoundError);
  });
});
