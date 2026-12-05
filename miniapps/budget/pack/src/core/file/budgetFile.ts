import { Result, Schema } from "effect";

import type { BudgetDocument } from "../loro/BudgetDocument";
import { SCHEMA_VERSION } from "../schema";

export const BUDGET_FILE_FORMAT = "suite.budget";
export const BUDGET_FILE_VERSION = 1;

export type BudgetFileEnvelope = {
  format: typeof BUDGET_FILE_FORMAT;
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string;
  snapshot: string;
};

export type BudgetFileErrorCode =
  | "not-json"
  | "wrong-format"
  | "unsupported-version"
  | "unsupported-schema"
  | "bad-snapshot";

export class BudgetFileError extends Schema.TaggedError<BudgetFileError>()("BudgetFileError", {
  code: Schema.Literals([
    "not-json",
    "wrong-format",
    "unsupported-version",
    "unsupported-schema",
    "bad-snapshot",
  ]),
  message: Schema.String,
}) {
  constructor(code: BudgetFileErrorCode, message: string) {
    super({ code, message });
  }
}

const envelopeSchema = Schema.Struct({
  format: Schema.Literal(BUDGET_FILE_FORMAT),
  formatVersion: Schema.Int,
  schemaVersion: Schema.Int,
  exportedAt: Schema.String,
  snapshot: Schema.String,
});

export function encodeBudgetFile(doc: BudgetDocument, now: Date = new Date()): string {
  const envelope: BudgetFileEnvelope = {
    format: BUDGET_FILE_FORMAT,
    formatVersion: BUDGET_FILE_VERSION,
    schemaVersion: doc.getMeta().schemaVersion || SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    snapshot: toBase64(doc.snapshot()),
  };
  return `${JSON.stringify(envelope, null, 2)}\n`;
}

export function decodeBudgetFile(raw: string): Result.Result<Uint8Array, BudgetFileError> {
  const parsed = Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Unknown))(raw);
  if (Result.isFailure(parsed)) {
    return Result.fail(new BudgetFileError("not-json", "The file is not valid JSON"));
  }

  const decoded = Schema.decodeUnknownResult(envelopeSchema)(parsed.success);
  if (Result.isFailure(decoded)) {
    return Result.fail(new BudgetFileError("wrong-format", "The file is not a Suite Budget export"));
  }
  const envelope = decoded.success;
  if (envelope.formatVersion > BUDGET_FILE_VERSION) {
    return Result.fail(
      new BudgetFileError(
        "unsupported-version",
        `This budget was written by a newer Suite Budget (file version ` +
          `${envelope.formatVersion}); this build understands up to ${BUDGET_FILE_VERSION}. ` +
          "Open it in a newer Suite Budget.",
      ),
    );
  }
  if (envelope.schemaVersion > SCHEMA_VERSION) {
    return Result.fail(
      new BudgetFileError(
        "unsupported-schema",
        `This budget uses Suite Budget schema ${envelope.schemaVersion}; this build understands ` +
          `up to ${SCHEMA_VERSION}. Open it in a newer Suite Budget.`,
      ),
    );
  }

  const bytes = fromBase64(envelope.snapshot);
  if (bytes === null) {
    return Result.fail(new BudgetFileError("bad-snapshot", "The budget snapshot could not be decoded"));
  }
  return Result.succeed(bytes);
}

function toBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/u.test(value) || value.length % 4 !== 0) return null;
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
