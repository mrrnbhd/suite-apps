import { Result, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  anchorRectSchema,
  annotationAuthorSchema,
  annotationPartSchema,
  annotationStyleSchema,
} from "./annotations.js";
import { layoutPlanPlacementSchema, layoutPlanSchema, layoutPlanSizeSchema } from "./layoutPlan.js";
import { placementMoveSchema } from "./loro/model.js";
import {
  boardSchema,
  cardSchema,
  cardTypeSchema,
  connectorSchema,
  fieldDefinitionSchema,
  graphEdgeSchema,
  placementSchema,
  positionSchema,
  ratingPresentationSchema,
  sectionSchema,
  selectOptionSchema,
  subFieldSchema,
  tagSchema,
} from "./schema.js";
import { decodeResult, exact } from "./schemaSupport.js";
import { edgeStyleSchema, paletteSwatchSchema, surfaceStyleSchema } from "./style.js";
import { targetSchema } from "./target.js";
import { tourStepViewportSchema, tutorialStepSchema } from "./tutorial.js";
import {
  savedViewSchema,
  viewCollectionSchema,
  viewContextSchema,
  viewGroupByFieldSchema,
  viewLensSchema,
  viewQuerySchema,
  viewRenderSchema,
} from "./views.js";
import {
  workspaceFileAttachmentSchema,
  workspaceFileManifestSchema,
  workspaceFileSchema,
} from "./workspaceFile.js";
import { workspaceTemplateSchema } from "./workspaceTemplate.js";

/**
 * Every exported object schema is exact on its own.
 *
 * Effect's decoder strips an undeclared key by default, so a schema not wrapped
 * in `exact` accepts a document with a field it does not declare and quietly
 * drops it. That is the third port in a row to leave strictness in a helper
 * (#649, #653, this one): a caller reaching for `decodeUnknownSync` rather than
 * the project's own `decode` got a lenient answer, and a newer document's field
 * vanished on the next save.
 *
 * The table below is the test. Each entry is one exported schema with a value it
 * accepts; the test adds a field the schema does not declare and expects the
 * refusal, so a schema that starts stripping fails on its own row and the
 * failure names it.
 */

type Row = readonly [name: string, schema: Schema.Constraint, sample: unknown];

const CARD = {
  id: "card-1",
  createdAt: 0,
  updatedAt: 0,
  connectors: [],
  typeIds: ["note"],
  primaryTypeId: "note",
  tags: [],
  properties: {},
};

const rows: readonly Row[] = [
  // The workspace-file envelope and its parts.
  [
    "workspaceFileSchema",
    workspaceFileSchema,
    {
      kind: "suite.canvas",
      version: 3,
      schemaVersion: 6,
      exportedAt: "2026-12-05T00:00:00.000Z",
      workspaceId: "ws-1",
      document: "AA==",
      manifest: { boards: 1, cards: 1, types: 1, tags: 0 },
      attachments: {},
    },
  ],
  [
    "workspaceFileManifestSchema",
    workspaceFileManifestSchema,
    { boards: 1, cards: 1, types: 1, tags: 0 },
  ],
  [
    "workspaceFileAttachmentSchema",
    workspaceFileAttachmentSchema,
    { mime: "image/png", name: "", width: 8, height: 8, data: "AA==" },
  ],
  // The graph records.
  ["positionSchema", positionSchema, { x: 0, y: 0 }],
  ["connectorSchema", connectorSchema, { id: "c1", x: 0.5, y: 0.5 }],
  ["boardSchema", boardSchema, { id: "b1", name: "Home", tags: [], createdAt: 0, updatedAt: 0 }],
  ["selectOptionSchema", selectOptionSchema, { id: "o1", label: "One", order: 0 }],
  ["ratingPresentationSchema", ratingPresentationSchema, { scale: 5 }],
  ["subFieldSchema", subFieldSchema, { id: "f1", name: "Field", kind: "text", order: 0 }],
  [
    "fieldDefinitionSchema",
    fieldDefinitionSchema,
    { id: "f1", name: "Field", kind: "text", required: false, order: 0, options: [] },
  ],
  [
    "cardTypeSchema",
    cardTypeSchema,
    {
      id: "note",
      name: "Note",
      glyph: "N",
      createdAt: 0,
      updatedAt: 0,
      fields: [],
    },
  ],
  ["tagSchema", tagSchema, { id: "t1", name: "Reading", createdAt: 0 }],
  ["cardSchema", cardSchema, CARD],
  [
    "placementSchema",
    placementSchema,
    { boardId: "b1", cardId: "c1", x: 0, y: 0, z: 0, createdAt: 0 },
  ],
  [
    "sectionSchema",
    sectionSchema,
    {
      id: "s1",
      boardId: "b1",
      title: "Region",
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      z: 0,
      tags: [],
      createdAt: 0,
      updatedAt: 0,
    },
  ],
  [
    "graphEdgeSchema",
    graphEdgeSchema,
    {
      id: "e1",
      boardId: "b1",
      source: "c1",
      target: "c2",
      kind: "references",
      path: "bezier",
      bidirectional: false,
      createdAt: 0,
      updatedAt: 0,
    },
  ],
  // Paint.
  ["edgeStyleSchema", edgeStyleSchema, { paint: "solid" }],
  [
    "paletteSwatchSchema",
    paletteSwatchSchema,
    {
      id: "blue",
      name: "Blue",
      light: "#3b82f6",
      dark: "#60a5fa",
      inkLight: "ink",
      inkDark: "surface-strong",
    },
  ],
  ["surfaceStyleSchema", surfaceStyleSchema, { shape: "pill" }],
  // A target, a tour.
  ["targetSchema", targetSchema, { kind: "card", id: "c1" }],
  ["tourStepViewportSchema", tourStepViewportSchema, { x: 0, y: 0, zoom: 1 }],
  ["tutorialStepSchema", tutorialStepSchema, { targets: [{ kind: "card", id: "c1" }] }],
  // Views.
  ["viewGroupByFieldSchema", viewGroupByFieldSchema, { field: "status" }],
  ["viewLensSchema", viewLensSchema, { fade: true }],
  ["viewCollectionSchema", viewCollectionSchema, { mode: "list" }],
  ["viewRenderSchema", viewRenderSchema, { layout: "graph-2d" }],
  [
    "viewQuerySchema",
    viewQuerySchema,
    {
      typeIds: [],
      tagIds: [],
      sectionIds: [],
      scope: "all",
      groupBySection: false,
      order: "relevance",
    },
  ],
  ["viewContextSchema", viewContextSchema, { cardIds: [] }],
  [
    "savedViewSchema",
    savedViewSchema,
    {
      id: "v1",
      name: "Recent",
      position: 0,
      query: {
        typeIds: [],
        tagIds: [],
        sectionIds: [],
        scope: "all",
        groupBySection: false,
        order: "relevance",
      },
    },
  ],
  // Highlights.
  ["anchorRectSchema", anchorRectSchema, { x: 0, y: 0, width: 1, height: 1 }],
  [
    "annotationPartSchema",
    annotationPartSchema,
    { id: "p1", start: 0, end: 3, target: { kind: "title" } },
  ],
  ["annotationAuthorSchema", annotationAuthorSchema, { name: "Dana" }],
  [
    "annotationStyleSchema",
    annotationStyleSchema,
    { id: "style-1", name: "Important", color: "#f5d90a", order: 0 },
  ],
  // Layout and the portal move.
  [
    "layoutPlanPlacementSchema",
    layoutPlanPlacementSchema,
    { boardId: "b1", cardId: "c1", x: 0, y: 0 },
  ],
  ["layoutPlanSizeSchema", layoutPlanSizeSchema, { width: 10, height: 10 }],
  ["layoutPlanSchema", layoutPlanSchema, { boards: ["b1"], placements: [] }],
  ["placementMoveSchema", placementMoveSchema, { cardId: "c1", x: 0, y: 0 }],
  // A template.
  [
    "workspaceTemplateSchema",
    workspaceTemplateSchema,
    {
      id: "one",
      name: "One",
      description: "One board",
      version: 1,
      boards: [{ name: "Home", sections: [] }],
    },
  ],
];

describe("every exported object schema refuses an undeclared key", () => {
  it("has a row for each shape family this test knows about", () => {
    expect(rows.length).toBeGreaterThanOrEqual(30);
  });

  for (const [name, schema, sample] of rows) {
    it(`${name} accepts its sample, then refuses an extra field`, () => {
      expect(Result.isSuccess(decodeResult(schema, sample)), `${name} sample`).toBe(true);

      const extra = { ...(sample as Record<string, unknown>), notAFieldTheSchemaDeclares: 1 };
      expect(Result.isFailure(decodeResult(schema, extra)), `${name} extra key`).toBe(true);
    });
  }

  it("refuses an extra field inside a nested record, not only at the top level", () => {
    // `exact` forces onExcessProperty on the whole parse, so a nested struct must
    // refuse too. Without that, a schema could be exact at the outside and still
    // drop a newer field one level down.
    const placement = {
      boardId: "b1",
      cardId: "c1",
      x: 0,
      y: 0,
      z: 0,
      createdAt: 0,
      notAFieldTheSchemaDeclares: 1,
    };
    const nestedInCard = {
      ...CARD,
      connectors: [{ id: "c", x: 0.5, y: 0.5, notAFieldTheSchemaDeclares: 1 }],
    };
    expect(Result.isFailure(decodeResult(placementSchema, placement))).toBe(true);
    expect(Result.isFailure(decodeResult(cardSchema, nestedInCard))).toBe(true);
  });

  it("proves the refusal is `exact`'s: a bare struct still strips", () => {
    const bare = Schema.Struct({ id: Schema.String });
    const lenient = decodeResult(bare, { id: "a", extra: 1 });
    expect(Result.isSuccess(lenient)).toBe(true);
    if (Result.isSuccess(lenient)) expect(lenient.success).toEqual({ id: "a" });
    expect(Result.isFailure(decodeResult(exact(bare), { id: "a", extra: 1 }))).toBe(true);
  });
});
