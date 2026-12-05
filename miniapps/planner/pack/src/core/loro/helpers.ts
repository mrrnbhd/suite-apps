import type { Schema } from "effect";
import { LoroMap } from "loro-crdt";

import { decodeSync } from "../schema";

export function asMap(value: unknown): LoroMap | undefined {
  return value instanceof LoroMap ? value : undefined;
}

/**
 * Decode one stored record through its Effect `Schema`.
 *
 * This is the single place a Loro map's unknown JSON becomes a typed domain
 * record. A malformed record is a defect in a document this build wrote, not a
 * user input error, so it surfaces as a decode failure rather than being
 * silently skipped.
 */
export function readRecord<S extends Schema.Constraint>(
  schema: S,
  map: LoroMap,
): ReturnType<typeof decodeSync<S>> {
  return decodeSync(schema, map.toJSON());
}

export function writeFields(map: LoroMap, record: object, keys: readonly string[]): void {
  const values = record as Record<string, unknown>;
  for (const key of keys) {
    const value = values[key];
    if (value === undefined) continue;
    map.set(key, value);
  }
}

export function definedEntries<T extends object>(value: T): [string, unknown][] {
  return Object.entries(value).filter(([, entry]) => entry !== undefined);
}
