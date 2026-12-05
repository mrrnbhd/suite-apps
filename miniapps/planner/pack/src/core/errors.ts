import { Schema } from "effect";

/**
 * Planner's typed failures.
 *
 * A missing record is a value on the error channel, not a thrown `Error`; the
 * document boundary is the one place that unwraps it for a synchronous renderer
 * call. A newer schema is a refusal with both versions named, which is the whole
 * product of the version number.
 */

export class TaskNotFoundError extends Schema.TaggedError<TaskNotFoundError>()(
  "TaskNotFoundError",
  {
    taskId: Schema.String,
    message: Schema.String,
  },
) {}

export class ProjectNotFoundError extends Schema.TaggedError<ProjectNotFoundError>()(
  "ProjectNotFoundError",
  {
    projectId: Schema.String,
    message: Schema.String,
  },
) {}

export class TagNotFoundError extends Schema.TaggedError<TagNotFoundError>()("TagNotFoundError", {
  tagId: Schema.String,
  message: Schema.String,
}) {}

export class EventNotFoundError extends Schema.TaggedError<EventNotFoundError>()(
  "EventNotFoundError",
  {
    eventId: Schema.String,
    message: Schema.String,
  },
) {}

export class FocusSessionNotFoundError extends Schema.TaggedError<FocusSessionNotFoundError>()(
  "FocusSessionNotFoundError",
  {
    sessionId: Schema.String,
    message: Schema.String,
  },
) {}

export class DayNotFoundError extends Schema.TaggedError<DayNotFoundError>()("DayNotFoundError", {
  dateKey: Schema.String,
  message: Schema.String,
}) {}

export class WorkspaceSchemaError extends Schema.TaggedError<WorkspaceSchemaError>()(
  "WorkspaceSchemaError",
  {
    found: Schema.Int,
    supported: Schema.Int,
    message: Schema.String,
  },
) {}

export class WorkspaceDocumentError extends Schema.TaggedError<WorkspaceDocumentError>()(
  "WorkspaceDocumentError",
  {
    message: Schema.String,
  },
) {}

export function taskNotFound(taskId: string): TaskNotFoundError {
  return new TaskNotFoundError({ taskId, message: `Task ${taskId} does not exist` });
}

export function projectNotFound(projectId: string): ProjectNotFoundError {
  return new ProjectNotFoundError({
    projectId,
    message: `Project ${projectId} does not exist`,
  });
}

export function tagNotFound(tagId: string): TagNotFoundError {
  return new TagNotFoundError({ tagId, message: `Tag ${tagId} does not exist` });
}

export function eventNotFound(eventId: string): EventNotFoundError {
  return new EventNotFoundError({ eventId, message: `Event ${eventId} does not exist` });
}

export function focusSessionNotFound(sessionId: string): FocusSessionNotFoundError {
  return new FocusSessionNotFoundError({
    sessionId,
    message: `Focus session ${sessionId} does not exist`,
  });
}

export function dayNotFound(dateKey: string): DayNotFoundError {
  return new DayNotFoundError({ dateKey, message: `Day ${dateKey} is not a map` });
}

export function workspaceSchemaError(found: number, supported: number): WorkspaceSchemaError {
  return new WorkspaceSchemaError({
    found,
    supported,
    message:
      `This workspace uses Suite Planner schema ${found}; this build understands up to ` +
      `${supported}. Open it in a newer Suite Planner.`,
  });
}

export function workspaceDocumentError(cause: unknown): WorkspaceDocumentError {
  return new WorkspaceDocumentError({
    message: cause instanceof Error ? cause.message : String(cause),
  });
}
