import { Result, Schema } from "effect";

import { decodeResult, finite, nonEmpty, withDefault } from "../graph/schemaSupport.js";

/**
 * Owns JSON Canvas (`.canvas`), the format Obsidian writes and jsoncanvas.org
 * specifies at version 1.0: `nodes` with an id, a type, real geometry and an
 * optional colour, and `edges` naming the nodes they join.
 *
 * Unknown node or edge keys are allowed through and ignored, so a canvas written
 * by a newer Obsidian imports instead of failing.
 */

export const canvasNodeTypes = ["text", "file", "link", "group"] as const;
export const canvasSides = ["top", "right", "bottom", "left"] as const;

export const canvasNodeSchema = Schema.Struct({
  id: nonEmpty,
  type: Schema.Literals(canvasNodeTypes),
  x: finite,
  y: finite,
  width: finite.check(Schema.isGreaterThan(0)),
  height: finite.check(Schema.isGreaterThan(0)),
  /** Obsidian's preset ("1".."6") or a hex colour. */
  color: Schema.optional(nonEmpty),
  /** The Markdown a `text` node holds. */
  text: Schema.optional(Schema.String),
  /** The vault path a `file` node points at. */
  file: Schema.optional(Schema.String),
  /** A heading or block inside that file, when the node links into it. */
  subpath: Schema.optional(Schema.String),
  /** The address a `link` node opens. */
  url: Schema.optional(Schema.String),
  /** A group's title. */
  label: Schema.optional(Schema.String),
});

export const canvasEdgeSchema = Schema.Struct({
  id: nonEmpty,
  fromNode: nonEmpty,
  toNode: nonEmpty,
  fromSide: Schema.optional(Schema.Literals(canvasSides)),
  toSide: Schema.optional(Schema.Literals(canvasSides)),
  color: Schema.optional(nonEmpty),
  label: Schema.optional(Schema.String),
});

export const canvasFileSchema = Schema.Struct({
  nodes: withDefault(Schema.Array(canvasNodeSchema), []),
  edges: withDefault(Schema.Array(canvasEdgeSchema), []),
});

export type CanvasNode = Schema.Schema.Type<typeof canvasNodeSchema>;
export type CanvasEdge = Schema.Schema.Type<typeof canvasEdgeSchema>;
export type CanvasFile = Schema.Schema.Type<typeof canvasFileSchema>;

export type CanvasParseResult = { ok: true; canvas: CanvasFile } | { ok: false; reason: string };

/** Reads a `.canvas` file, naming why it could not be read when it cannot. */
export function parseCanvas(text: string): CanvasParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      reason: `The canvas is not valid JSON (${error instanceof Error ? error.message : String(error)}).`,
    };
  }
  const parsed = decodeResult(canvasFileSchema, json);
  if (Result.isFailure(parsed)) {
    // Effect names the failing path in the message; the first `at [...]` is the
    // deepest one, which is the field a person can look at.
    const where = /at \[([^\]]*)\]/u.exec(parsed.failure.message)?.[1] ?? "";
    const named = where.replaceAll('"', "").replaceAll(",", ".");
    return {
      ok: false,
      reason:
        named.length === 0
          ? "The canvas does not match JSON Canvas 1.0."
          : `The canvas does not match JSON Canvas 1.0 at ${named}.`,
    };
  }
  return { ok: true, canvas: parsed.success };
}
