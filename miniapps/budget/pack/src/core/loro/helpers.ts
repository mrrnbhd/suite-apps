import type { Schema } from "effect";
import { LoroMap } from "loro-crdt";

import { decodeSync, type Mutable } from "../schema";

export function asMap(value: unknown): LoroMap | undefined {
  return value instanceof LoroMap ? value : undefined;
}

export function readRecord<S extends Schema.Constraint>(
  schema: S,
  map: LoroMap,
): Mutable<Schema.Schema.Type<S>> {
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
