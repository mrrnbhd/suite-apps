import { Schema } from "effect";

import { iconRefSchema } from "./icons.js";
import {
  decode,
  exact,
  finite,
  fraction,
  nonEmpty,
  nonNegativeInt,
  type Parsed,
} from "./schemaSupport.js";
import { surfaceStyleSchema } from "./style.js";

export const edgeKinds = ["references", "relates-to", "tagged"] as const;
/**
 * `avoid` routes around the cards and sections a link would cross. It is one more
 * value of the path, so it is stored per link and syncs like any other; a link
 * with bends keeps its bends and the router is not consulted
 * (ADR-0052 §6).
 */
export const edgePaths = ["bezier", "straight", "step", "smoothstep", "avoid"] as const;
export const fieldKinds = [
  "text",
  "number",
  "date",
  "select",
  "multiSelect",
  "checkbox",
  "card",
  "board",
  // A card reference narrowed to a kind of card. The value is the same card id a
  // `card` field holds; `allowedTypeIds` is what makes it a media or a sketch
  // field, so the shape stays one thing and the rule stays data.
  "media",
  "sketch",
  // Composing kinds (ADR-0057):
  // a number with a presentation, a record, and an ordered repeatable.
  "rating",
  "group",
  "list",
  /**
   * A link to a highlight in a source. Its value is the closed shape `{ annotationId }` and it is written by
   * the app rather than by a reader: a card that could rewrite its own quote would disagree with the mark it
   * came from, so the anchor stays the truth and the card points at it.
   */
  "annotation",
] as const;
/**
 * The six colours a section starts with. They are the ids `DEFAULT_PALETTE` ships, so a
 * section's colour is a palette id like a card's or a link's; these are the defaults rather
 * than the vocabulary, which is why the field is a string and not this enum.
 */
export const sectionColors = ["slate", "blue", "green", "amber", "rose", "violet"] as const;
/** What a link endpoint points at. Boards and sections are identities, not types. */
export const edgeEndpointKinds = ["card", "board", "section"] as const;

export const edgeKindSchema = Schema.Literals(edgeKinds);
export const edgePathSchema = Schema.Literals(edgePaths);
export const fieldKindSchema = Schema.Literals(fieldKinds);
/** A palette swatch id, as wide as a board's `color`: a workspace palette may add its own. */
export const sectionColorSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(64),
);
export const edgeEndpointKindSchema = Schema.Literals(edgeEndpointKinds);

export const entityIdSchema = Schema.String.check(Schema.isMinLength(1));

/** A positive, finite measurement: a card or a region may be 120.5 wide. */
const positiveFinite = finite.check(Schema.isGreaterThan(0));

/** The type every card falls back to; it cannot be deleted. */
export const DEFAULT_TYPE_ID = "note";

export const positionSchema = exact(
  Schema.Struct({
    x: finite,
    y: finite,
  }),
);

/** A connection point, stored as a 0..1 fraction of the node's width/height. */
export const connectorSchema = exact(
  Schema.Struct({
    id: entityIdSchema,
    x: fraction,
    y: fraction,
  }),
);

export const boardSchema = exact(
  Schema.Struct({
    id: entityIdSchema,
    name: nonEmpty,
    /** Any palette swatch id; the six section colours are the defaults. */
    color: Schema.optional(sectionColorSchema),
    /** An icon reference, painted in the board's colour. */
    icon: Schema.optional(iconRefSchema),
    /** Replaces the live miniature inside a portal card when set. */
    coverAttachmentId: Schema.optional(entityIdSchema),
    /**
     * Kept as a template: the library offers it as a starting point, and using it
     * makes a new board (ADR-0040 — templates are duplication, not a new kind).
     */
    template: Schema.optional(Schema.Boolean),
    /**
     * Freeform labels, like a card's (ADR-0053 §6).
     * A tag never implies membership and never carries fields; the reader always
     * supplies a list, so callers never see `undefined`.
     */
    tags: Schema.Array(entityIdSchema),
    createdAt: nonNegativeInt,
    updatedAt: nonNegativeInt,
  }),
);

/** One choice of a select or multi-select field. */
export const selectOptionSchema = exact(
  Schema.Struct({
    id: entityIdSchema,
    label: nonEmpty,
    color: Schema.optional(Schema.String),
    /** Explicit order: Loro map iteration is not insertion order. */
    order: Schema.Int,
  }),
);

/**
 * A rating's presentation (ADR-0057 §1):
 * the value stays a number, so sorting, filtering and arithmetic keep working;
 * the scale top, the half steps and the icon set change only how it is drawn.
 */
export const ratingPresentationSchema = exact(
  Schema.Struct({
    /** Marks run `1..scale`. */
    scale: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 })),
    /** Half steps between whole marks (0.5, 1.5, …). */
    half: Schema.optional(Schema.Boolean),
    /** Icon set name or glyph. A string is drawn as text until the icon set lands. */
    icon: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(40))),
  }),
);

/**
 * Sub-field kinds are scalars plus a card reference. `select` and `multiSelect`
 * are left out on purpose: their options are owned by the field definition, and
 * a sub-field does not own options, so allowing them would allow a field with a
 * value nothing can label.
 */
export const subFieldKinds = ["text", "number", "date", "checkbox", "rating", "card"] as const;
export const subFieldKindSchema = Schema.Literals(subFieldKinds);

/**
 * One named member of a `group`, or the item shape of a `list`
 * (ADR-0057 §2–4).
 * Deliberately shallow: nesting stops at one level, so a sub-field has no
 * children of its own.
 */
export const subFieldSchema = exact(
  Schema.Struct({
    id: entityIdSchema,
    name: nonEmpty,
    kind: subFieldKindSchema,
    order: Schema.Int,
  }),
);

/** What a `list` repeats: the scalar item itself, or a group of sub-fields. */
export const listItemKinds = ["scalar", "group"] as const;
export const listItemKindSchema = Schema.Literals(listItemKinds);

/** A typed field owned by one type. Field ids are unique across the workspace. */
export const fieldDefinitionSchema = exact(
  Schema.Struct({
    id: entityIdSchema,
    name: nonEmpty,
    kind: fieldKindSchema,
    required: Schema.Boolean,
    order: Schema.Int,
    options: Schema.Array(selectOptionSchema),
    /**
     * How the value reads where it is shown (see `template.ts`). Absent means the
     * value alone; it is presentation only and never changes the stored value.
     */
    display: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(160))),
    /**
     * A field the app fills, which a reader may not edit.
     *
     * A decision a reader makes about their own schema — "this column is written by a template / an import / a
     * link" — so it travels in a projection and does not hide the value: a share already redacts what it does not
     * include, and a field that vanished from a shared card would read as data loss.
     */
    readOnly: Schema.optional(Schema.Boolean),
    /**
     * A `group`'s members, or a `list`'s item shape (ADR-0057 §6). For a list of
     * scalars it holds exactly one entry — the item's own kind, id `"item"` —
     * so "one entry" reads the same in both cases.
     */
    subFields: Schema.optional(Schema.Array(subFieldSchema)),
    /** For a `list`: whether each item is the scalar sub-field or a group of them. */
    itemKind: Schema.optional(listItemKindSchema),
    /** For a `rating`: the scale top, half steps and icon set. Absent means 5 marks. */
    rating: Schema.optional(ratingPresentationSchema),
    /**
     * Types the referenced card must be one of. Only meaningful on the narrowed
     * card kinds; a field that names none narrows nothing.
     */
    allowedTypeIds: Schema.optional(Schema.Array(entityIdSchema)),
  }),
);

/** A schema-bearing classification. Exactly one is primary on a card. */
export const cardTypeSchema = exact(
  Schema.Struct({
    id: entityIdSchema,
    name: nonEmpty,
    /** Collection label ("Characters"); derived from the name when absent. */
    pluralName: Schema.optional(nonEmpty),
    /** A character, drawn when the type has no icon (or the set is missing). */
    glyph: nonEmpty,
    /** An icon reference ("lucide:book"); the glyph is the fallback. */
    icon: Schema.optional(iconRefSchema),
    color: Schema.optional(Schema.String),
    /**
     * The default paint for every card of this type. A card's own style wins over
     * it, and those two are the only levels: there are no rules, no scopes and no
     * shell paint.
     */
    style: Schema.optional(surfaceStyleSchema),
    createdAt: nonNegativeInt,
    updatedAt: nonNegativeInt,
    fields: Schema.Array(fieldDefinitionSchema),
    /**
     * Cards that new cards of this type can be copied from: title, body,
     * properties, tags and connectors arrive together. References, not owned
     * copies — a trashed template simply drops out of the list (ADR-0038).
     *
     * Ordered, and the order is the whole rule: the first live template is what an
     * ordinary "new card of this type" arrives written, and the rest are offered by
     * name at creation. `templateCardId` is the single-template shape older
     * documents carry; it is read as a one-element list and never written again.
     */
    templateCardIds: Schema.optional(Schema.Array(entityIdSchema)),
    /** The pre-list shape. Read-only for compatibility; `templateCardIds` wins. */
    templateCardId: Schema.optional(entityIdSchema),
  }),
);

/**
 * Type names are singular wherever one card is labelled; collection labels need a
 * plural. An explicit plural wins, and the fallback stays deliberately naive
 * ("-es" after a sibilant, otherwise "-s") so the field can stay optional.
 */
export function typePluralName(type: { name: string; pluralName?: string | undefined }): string {
  const explicit = type.pluralName?.trim();
  if (explicit) return explicit;
  const name = type.name.trim();
  if (!name) return name;
  return /(?:s|x|z|ch|sh)$/i.test(name) ? `${name}es` : `${name}s`;
}

/** A freeform label with no schema, used for retrieval only. */
export const tagSchema = exact(
  Schema.Struct({
    id: entityIdSchema,
    name: nonEmpty,
    color: Schema.optional(Schema.String),
    createdAt: nonNegativeInt,
  }),
);

/**
 * A property value. The field definition decides how to read it: text/date/
 * select/card/board are strings, number and rating are numbers, checkbox is a
 * boolean, multi-select is the list of selected option ids, a `group` is a
 * record keyed by sub-field id and a `list` is an array of its item kind
 * (ADR-0057). A `card`
 * value is a card id that may point at a card that no longer exists; it renders
 * as unavailable rather than failing validation. A `board` value is likewise a
 * board id: the same soft rule applies, so a deleted board leaves the card
 * readable.
 *
 * The type is recursive because a composite value nests one level. The schema
 * accepts any depth of well-formed scalars — the depth rule (one level, a
 * `list` of `group`s of scalars) belongs to the writer, which knows the field
 * definition and can name the offending sub-field.
 */
export type PropertyValue =
  | string
  | number
  | boolean
  | PropertyValue[]
  | { [subFieldId: string]: PropertyValue };

const scalarPropertyValueSchema: Schema.Constraint = Schema.Union([
  Schema.String,
  finite,
  Schema.Boolean,
  Schema.Array(Schema.String),
]);
const nestedPropertyValueListSchema: Schema.Constraint = Schema.Array(
  Schema.suspend(() => propertyValueSchema),
);
const nestedPropertyValueRecordSchema: Schema.Constraint = Schema.Record(
  Schema.String,
  Schema.suspend(() => propertyValueSchema),
);

export const propertyValueSchema: Schema.Schema<PropertyValue> = Schema.suspend(() =>
  Schema.Union([
    scalarPropertyValueSchema,
    nestedPropertyValueListSchema,
    nestedPropertyValueRecordSchema,
  ]),
) as Schema.Schema<PropertyValue>;

const cardBase = {
  id: entityIdSchema,
  createdAt: nonNegativeInt,
  updatedAt: nonNegativeInt,
  connectors: Schema.Array(connectorSchema),
  /** Soft delete: set when the card is in the trash, cleared on restore. */
  deletedAt: Schema.optional(Schema.NullOr(nonNegativeInt)),
};

/**
 * A card is a workspace-level object: it owns its content, type membership,
 * tags and property values, and exists independently of any board.
 */
export const cardSchema = exact(
  Schema.Struct({
    ...cardBase,
    /** Merge-safe membership; the primary type is first in the materialised list. */
    typeIds: Schema.Array(entityIdSchema).check(Schema.isMinLength(1)),
    primaryTypeId: entityIdSchema,
    tags: Schema.Array(entityIdSchema),
    properties: Schema.Record(Schema.String, propertyValueSchema),
    /** Paint for the card on the canvas (ADR-0051). */
    style: Schema.optional(surfaceStyleSchema),
    /**
     * This card's own icon, overriding its type's. Absent means "inherit"; the
     * two are the only levels, so there is no cascade to reason about.
     */
    icon: Schema.optional(iconRefSchema),
    /** Draw no icon at all, even though the type has one. */
    iconHidden: Schema.optional(Schema.Boolean),
  }),
);

/** Where a card sits on a board. One placement per (board, card) pair. */
export const placementSchema = exact(
  Schema.Struct({
    boardId: entityIdSchema,
    cardId: entityIdSchema,
    x: finite,
    y: finite,
    /** Stacking order within the board; higher paints above lower. Fractional, so a reorder writes one placement instead of renumbering the stack. */
    z: finite,
    createdAt: nonNegativeInt,
    /** Resized card dimensions in flow units; unset means the card's natural size. */
    width: Schema.optional(positiveFinite),
    height: Schema.optional(positiveFinite),
  }),
);

/**
 * A labeled region on one board. Sections never own cards: membership is
 * derived from placement geometry, so deleting a section cannot delete one.
 */
export const sectionSchema = exact(
  Schema.Struct({
    id: entityIdSchema,
    boardId: entityIdSchema,
    title: Schema.String,
    x: finite,
    y: finite,
    width: positiveFinite,
    height: positiveFinite,
    /** Ordering among overlapping sections; cards always paint above all of them. */
    z: finite,
    color: Schema.optional(sectionColorSchema),
    /** An icon reference, painted beside the section's title. Optional and additive. */
    icon: Schema.optional(iconRefSchema),
    /** Link attachment points, like a card's; a section can be a link endpoint. */
    connectors: Schema.optional(Schema.Array(connectorSchema)),
    /** Freeform labels (ADR-0053 §6); a queryable grouping, never a membership rule. */
    tags: Schema.Array(entityIdSchema),
    /** Whether the section automatically shrinks/fits to its member cards. Defaults to true. */
    shrinkToFit: Schema.optional(Schema.Boolean),
    createdAt: nonNegativeInt,
    updatedAt: nonNegativeInt,
  }),
);

export const graphEdgeSchema = exact(
  Schema.Struct({
    id: entityIdSchema /** Links belong to the board they were drawn on. */,
    boardId: entityIdSchema,
    source: entityIdSchema,
    target: entityIdSchema,
    /** What `source` names. Absent means a card, so older documents stay valid. */
    sourceKind: Schema.optional(edgeEndpointKindSchema),
    /** What `target` names. Absent means a card. */
    targetKind: Schema.optional(edgeEndpointKindSchema),
    /** Connector ids the link attaches to, when it was drawn between connectors. */
    sourceConnector: Schema.optional(entityIdSchema),
    targetConnector: Schema.optional(entityIdSchema),
    kind: edgeKindSchema,
    /** How the link is drawn between its two connectors. */
    path: edgePathSchema,
    /** Renders an arrowhead at both ends when true. */
    bidirectional: Schema.Boolean,
    label: Schema.optional(Schema.String),
    /** Where the label sits along the path, 0..1; absent means the middle. */
    labelOffset: Schema.optional(fraction),
    /**
     * Manual route, in flow coordinates **relative to the source anchor**, so a
     * moved endpoint translates the whole route instead of stranding the bends.
     * Every path style renders these (ADR-0052).
     */
    bends: Schema.optional(Schema.Array(positionSchema).check(Schema.isMaxLength(24))),
    /** Paint order against the cards. Absent means beneath, the safe default (ADR-0048). */
    layer: Schema.optional(Schema.Literals(["below", "above"])),
    /** Stroke paint for the link (ADR-0051). */
    style: Schema.optional(surfaceStyleSchema),
    createdAt: nonNegativeInt,
    updatedAt: nonNegativeInt,
  }),
);

export type Connector = Parsed<typeof connectorSchema>;
export type Board = Parsed<typeof boardSchema>;
export type Card = Parsed<typeof cardSchema>;
export type CardType = Parsed<typeof cardTypeSchema>;
export type Tag = Parsed<typeof tagSchema>;
export type FieldDefinition = Parsed<typeof fieldDefinitionSchema>;
export type FieldKind = typeof fieldKindSchema.Type;
export type SubField = Parsed<typeof subFieldSchema>;
export type SubFieldKind = typeof subFieldKindSchema.Type;
export type ListItemKind = typeof listItemKindSchema.Type;
export type RatingPresentation = Parsed<typeof ratingPresentationSchema>;
export type SelectOption = Parsed<typeof selectOptionSchema>;
export type Placement = Parsed<typeof placementSchema>;
export type Section = Parsed<typeof sectionSchema>;
/** One of the six shipped colour ids, for the token tables that must stay exhaustive. */
export type SectionColor = (typeof sectionColors)[number];
export type GraphEdge = Parsed<typeof graphEdgeSchema>;
export type EdgeKind = typeof edgeKindSchema.Type;
export type EdgePath = typeof edgePathSchema.Type;
export type EdgeEndpointKind = typeof edgeEndpointKindSchema.Type;

/** A card a writer just built: its own invariants, so a refusal is a defect. */
export function parseCard(value: unknown): Card {
  return decode(cardSchema, value);
}
