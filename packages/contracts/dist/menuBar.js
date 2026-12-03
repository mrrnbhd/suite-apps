import { z } from "zod";
import { parseWith } from "./parse.js";
/**
 * The menu-bar slot vocabulary (`S11.3`, the bridge `bridges.md` specified).
 *
 * A pack that runs inside a host does not draw a top bar. The host owns the one physical
 * bar, and the active pack publishes the material for the zones it is allowed to fill:
 * its document's name, a takeover for its own view switching, and its actions. The host
 * draws them and sends an id back when one is chosen.
 *
 * ## Descriptors are opaque, on purpose
 *
 * The host does not know what "explain" means, or "board", or "reconcile". It receives a
 * `kind` that says how to *draw* a control and an `id` that says *which* control it is,
 * and it echoes the id back. Every meaning stays in the pack.
 *
 * That is not tidiness, it is the condition for the feature the owner wants next: one
 * explain/tutorial layer that works in every app. A host that understood "toggle explain"
 * would have to learn every app's vocabulary, and a new app would need a host change to
 * be explainable. With opaque ids, an explainer walks the bar, asks each control what it
 * is (see `help`), and speaks about it — in a pack it has never seen.
 *
 * ## `help` is the seam, and it is deliberately optional
 *
 * Every control may carry `help: { title, body? }`. Nothing reads it yet. It is the one
 * field the future explainer needs that the host cannot invent, so it is in the contract
 * now: a pack author writes one sentence beside the control, and the control becomes
 * explainable without a second mechanism.
 *
 * ## What is not here
 *
 * No DOM, no React, no callbacks across the wire — only data. No icon-name registry
 * either: a `glyph` is a short string the pack chooses, and a label is always present, so
 * a control is never an unlabelled square. Free-form text is never markup.
 */
export const SUITE_MENU_SLOTS_FORMAT = "suite.menu-slots";
/** The id a host echoes back. Pack-local, dotted lower kebab-case, like a command id. */
const SLOT_ID = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*$/u;
export const MENU_SLOT_ID_MAX = 96;
export const MENU_SLOT_LABEL_MAX = 80;
export const MENU_SLOT_GLYPH_MAX = 4;
/** A short readout a control can display, such as "3 selected" or "12 items". */
export const MENU_SLOT_VALUE_MAX = 32;
/** The one extra sentence a menu row can carry under its label. */
export const MENU_SLOT_DESCRIPTION_MAX = 160;
export const MENU_SLOTS_MAX_CONTROLS = 24;
export const MENU_SLOTS_MAX_ITEMS = 60;
export function isMenuSlotId(value) {
    return (value.length > 0 && value.length <= MENU_SLOT_ID_MAX && SLOT_ID.test(value));
}
const helpSchema = z
    .object({
    title: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
    body: z.string().min(1).max(400).optional(),
})
    .strict();
const rowSchema = z
    .object({
    id: z.string().refine(isMenuSlotId, "not a menu slot id"),
    label: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
    checked: z.boolean().optional(),
    disabled: z.boolean().optional(),
    disabledReason: z.string().min(1).max(MENU_SLOT_DESCRIPTION_MAX).optional(),
    description: z.string().min(1).max(MENU_SLOT_DESCRIPTION_MAX).optional(),
    shortcut: z.string().min(1).max(24).optional(),
    separatorBefore: z.boolean().optional(),
    help: helpSchema.optional(),
})
    .strict();
const buttonSchema = z
    .object({
    id: z.string().refine(isMenuSlotId, "not a menu slot id"),
    label: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
    glyph: z.string().min(1).max(MENU_SLOT_GLYPH_MAX).optional(),
    pressed: z.boolean().optional(),
    disabled: z.boolean().optional(),
    title: z.string().min(1).max(160).optional(),
    help: helpSchema.optional(),
})
    .strict();
const tabSchema = z
    .object({
    id: z.string().refine(isMenuSlotId, "not a menu slot id"),
    label: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
    active: z.boolean(),
    help: helpSchema.optional(),
})
    .strict();
const navControlSchema = z.discriminatedUnion("kind", [
    z
        .object({
        kind: z.literal("menu"),
        id: z.string().refine(isMenuSlotId, "not a menu slot id"),
        label: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
        items: z.array(rowSchema).max(MENU_SLOTS_MAX_ITEMS),
        help: helpSchema.optional(),
    })
        .strict(),
    z
        .object({
        kind: z.literal("tabs"),
        id: z.string().refine(isMenuSlotId, "not a menu slot id"),
        label: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
        items: z.array(tabSchema).max(MENU_SLOTS_MAX_ITEMS),
        help: helpSchema.optional(),
    })
        .strict(),
    z
        .object({
        kind: z.literal("toggle"),
        id: z.string().refine(isMenuSlotId, "not a menu slot id"),
        label: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
        pressed: z.boolean(),
        glyph: z.string().min(1).max(MENU_SLOT_GLYPH_MAX).optional(),
        value: z.string().min(1).max(MENU_SLOT_VALUE_MAX).optional(),
        tone: z.enum(["quiet", "ok", "warn", "danger"]).optional(),
        disabled: z.boolean().optional(),
        disabledReason: z.string().min(1).max(MENU_SLOT_DESCRIPTION_MAX).optional(),
        title: z.string().min(1).max(160).optional(),
        help: helpSchema.optional(),
    })
        .strict(),
    z
        .object({
        kind: z.literal("buttons"),
        id: z.string().refine(isMenuSlotId, "not a menu slot id"),
        items: z.array(buttonSchema).max(MENU_SLOTS_MAX_ITEMS),
        help: helpSchema.optional(),
    })
        .strict(),
    z
        .object({
        kind: z.literal("segmented"),
        id: z.string().refine(isMenuSlotId, "not a menu slot id"),
        label: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
        value: z.string().refine(isMenuSlotId, "not a menu slot id"),
        options: z
            .array(z
            .object({
            id: z.string().refine(isMenuSlotId, "not a menu slot id"),
            label: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
        })
            .strict())
            .min(1)
            .max(MENU_SLOTS_MAX_ITEMS),
        help: helpSchema.optional(),
    })
        .strict()
        .refine((control) => control.options.some((option) => option.id === control.value), "segmented value must match one of the declared options"),
]);
const statusSchema = z
    .object({
    id: z.string().refine(isMenuSlotId, "not a menu slot id"),
    label: z.string().min(1).max(MENU_SLOT_LABEL_MAX),
    tone: z.enum(["quiet", "ok", "warn", "danger"]),
    title: z.string().min(1).max(160).optional(),
    help: helpSchema.optional(),
})
    .strict();
const menuSlotsSchema = z
    .object({
    format: z.literal(SUITE_MENU_SLOTS_FORMAT),
    title: z.string().min(1).max(200).nullable(),
    titleMenu: z.array(rowSchema).max(MENU_SLOTS_MAX_ITEMS).optional(),
    navigation: z.array(navControlSchema).max(MENU_SLOTS_MAX_CONTROLS),
    actions: z.array(buttonSchema).max(MENU_SLOTS_MAX_CONTROLS),
    status: statusSchema.optional(),
})
    .strict();
/**
 * Parse what a pack published. A pack is not trusted, so this runs at the boundary.
 *
 * The shape is small and the whole object is replaced on every publish, so a rejected
 * publish leaves the previous slots in place rather than half-applying a broken one.
 */
export function parseMenuSlots(value) {
    return parseWith(menuSlotsSchema, value);
}
export function isMenuSlotAction(value) {
    if (typeof value !== "object" || value === null)
        return false;
    const record = value;
    if (typeof record.id !== "string" || !isMenuSlotId(record.id))
        return false;
    if (record.item === undefined)
        return true;
    return typeof record.item === "string" && isMenuSlotId(record.item);
}
/** An empty publish: the bar keeps only the host's own zones. */
export function emptyMenuSlots() {
    return {
        format: SUITE_MENU_SLOTS_FORMAT,
        title: null,
        navigation: [],
        actions: [],
    };
}
//# sourceMappingURL=menuBar.js.map