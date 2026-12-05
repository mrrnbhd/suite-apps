import { Result, Schema } from "effect";

import type { WorkspaceDocument } from "../loro/WorkspaceDocument";
import { SCHEMA_VERSION } from "../schema";

export const WORKSPACE_FILE_FORMAT = "suite.planner";
export const WORKSPACE_FILE_VERSION = 1;

const envelopeSchema = Schema.Struct({
  format: Schema.Literal(WORKSPACE_FILE_FORMAT),
  formatVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  schemaVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  exportedAt: Schema.String,
  snapshot: Schema.String,
});

export type WorkspaceFileEnvelope = Schema.Schema.Type<typeof envelopeSchema>;

export type WorkspaceFileErrorCode =
  | "not-json"
  | "wrong-format"
  | "unsupported-version"
  | "unsupported-schema"
  | "bad-snapshot";

export class WorkspaceFileError extends Schema.TaggedError<WorkspaceFileError>()(
  "WorkspaceFileError",
  {
    code: Schema.Literals([
      "not-json",
      "wrong-format",
      "unsupported-version",
      "unsupported-schema",
      "bad-snapshot",
    ]),
    message: Schema.String,
  },
) {}

function fileError(code: WorkspaceFileErrorCode, message: string): WorkspaceFileError {
  return new WorkspaceFileError({ code, message });
}

export function encodeWorkspaceFile(doc: WorkspaceDocument, now: Date = new Date()): string {
  const envelope: WorkspaceFileEnvelope = {
    format: WORKSPACE_FILE_FORMAT,
    formatVersion: WORKSPACE_FILE_VERSION,
    schemaVersion: doc.getMeta().schemaVersion || SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    snapshot: toBase64(doc.snapshot()),
  };
  return `${JSON.stringify(envelope, null, 2)}\n`;
}

/**
 * Decode an imported workspace file.
 *
 * The JSON, the envelope and the snapshot are three untrusted boundaries; each is
 * decoded once and a failure names the boundary rather than surfacing a parser
 * message. A newer file or schema is refused with both versions in the sentence.
 */
export function decodeWorkspaceFile(
  raw: string,
): Result.Result<Uint8Array, WorkspaceFileError> {
  const parsed = Result.try({
    try: (): unknown => JSON.parse(raw),
    catch: () => fileError("not-json", "The file is not valid JSON"),
  });
  if (Result.isFailure(parsed)) return Result.fail(parsed.failure);

  // Exact on purpose: this envelope is the one direct schema decode in the document
  // path, so a field this build does not know is a refusal rather than a silent
  // pass-through that a later writer would drop.
  const decoded = Schema.decodeUnknownResult(envelopeSchema)(parsed.success, {
    onExcessProperty: "error",
  });
  if (Result.isFailure(decoded)) {
    return Result.fail(
      fileError("wrong-format", "The file is not a Suite Planner workspace file"),
    );
  }

  const envelope = decoded.success;
  if (envelope.formatVersion > WORKSPACE_FILE_VERSION) {
    return Result.fail(
      fileError(
        "unsupported-version",
        `This workspace was written by a newer Suite Planner (file version ` +
          `${envelope.formatVersion}); this build understands up to ${WORKSPACE_FILE_VERSION}. ` +
          "Open it in a newer Suite Planner.",
      ),
    );
  }

  if (envelope.schemaVersion > SCHEMA_VERSION) {
    return Result.fail(
      fileError(
        "unsupported-schema",
        `This workspace uses Suite Planner schema ${envelope.schemaVersion}; this build ` +
          `understands up to ${SCHEMA_VERSION}. Open it in a newer Suite Planner.`,
      ),
    );
  }

  return Result.try({
    try: () => fromBase64(envelope.snapshot),
    catch: () =>
      fileError("bad-snapshot", "The workspace snapshot could not be decoded"),
  });
}

function toBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
