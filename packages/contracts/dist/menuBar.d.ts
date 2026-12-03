import { z } from "zod";
import { type ContractParse } from "./parse.js";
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
export declare const SUITE_MENU_SLOTS_FORMAT = "suite.menu-slots";
export declare const MENU_SLOT_ID_MAX = 96;
export declare const MENU_SLOT_LABEL_MAX = 80;
export declare const MENU_SLOT_GLYPH_MAX = 4;
/** A short readout a control can display, such as "3 selected" or "12 items". */
export declare const MENU_SLOT_VALUE_MAX = 32;
/** The one extra sentence a menu row can carry under its label. */
export declare const MENU_SLOT_DESCRIPTION_MAX = 160;
export declare const MENU_SLOTS_MAX_CONTROLS = 24;
export declare const MENU_SLOTS_MAX_ITEMS = 60;
export declare function isMenuSlotId(value: string): boolean;
/**
 * The one sentence a future explainer reads.
 *
 * `title` says what the control is ("Explain mode"); `body` says what it does to the
 * document ("Gathers what you have selected into a context you can talk about"). The
 * sentence rule is the handbook's: address the reader, name the effect, no protocol words.
 */
export interface MenuHelp {
    readonly title: string;
    readonly body?: string;
}
/**
 * One row in a dropdown: a command, or a choice that is on or off.
 *
 * `separatorBefore` is how a menu groups itself without the host inventing sections, and
 * `checked` is how an exclusive choice reports the current value. A row with `checked`
 * and no `disabled` is a live choice; a row with neither is a command.
 */
export interface MenuRow {
    readonly id: string;
    readonly label: string;
    readonly checked?: boolean;
    readonly disabled?: boolean;
    /**
     * Why the row cannot be used, in the pack's own words.
     *
     * A disabled row that says nothing is a dead control; this is how a pack answers "why is
     * this greyed out" without the host having to guess.
     */
    readonly disabledReason?: string;
    /** A second line under the label, in the pack's words, when the label is terse. */
    readonly description?: string;
    readonly shortcut?: string;
    readonly separatorBefore?: boolean;
    readonly help?: MenuHelp;
}
/** A pressable control the bar draws as a button, with or without a glyph. */
export interface MenuButton {
    readonly id: string;
    /** The accessible name. Always present, so a glyph-only button is still readable. */
    readonly label: string;
    /** A short text glyph, at most a few characters. Not an icon name. */
    readonly glyph?: string;
    readonly pressed?: boolean;
    readonly disabled?: boolean;
    /** A longer hover sentence, when `label` is too terse for one. */
    readonly title?: string;
    readonly help?: MenuHelp;
}
/** A tab-like choice inside a takeover row. `active` marks the one being shown. */
export interface MenuTab {
    readonly id: string;
    readonly label: string;
    readonly active: boolean;
    readonly help?: MenuHelp;
}
/**
 * One control in the takeover row.
 *
 * The five kinds are the union of what Canvas, Planner and Budget draw plus the readouts a
 * richer bar needs: a dropdown (`Canvas`'s board switcher, `Planner`'s view menu), a tab row
 * (Canvas's open boards), a toggle (a mode, with an optional value), a group of icon buttons
 * (undo/redo, history, outline, views), and a segmented readout for a small closed set.
 */
export type MenuNavControl = {
    readonly kind: "menu";
    readonly id: string;
    readonly label: string;
    readonly items: readonly MenuRow[];
    readonly help?: MenuHelp;
} | {
    readonly kind: "tabs";
    readonly id: string;
    /** The tablist's accessible name, e.g. "Open boards". Never the host's word. */
    readonly label: string;
    readonly items: readonly MenuTab[];
    readonly help?: MenuHelp;
} | {
    readonly kind: "toggle";
    readonly id: string;
    readonly label: string;
    readonly pressed: boolean;
    readonly glyph?: string;
    /** A short value shown beside the label, such as "3 selected". */
    readonly value?: string;
    /** A role name for the value's ink, never a colour. */
    readonly tone?: MenuStatus["tone"];
    readonly disabled?: boolean;
    readonly disabledReason?: string;
    readonly title?: string;
    readonly help?: MenuHelp;
} | {
    readonly kind: "buttons";
    readonly id: string;
    readonly items: readonly MenuButton[];
    readonly help?: MenuHelp;
} | {
    readonly kind: "segmented";
    readonly id: string;
    /** The group's accessible name, e.g. "Group by". */
    readonly label: string;
    /** The id of the option currently chosen. */
    readonly value: string;
    readonly options: readonly {
        readonly id: string;
        readonly label: string;
    }[];
    readonly help?: MenuHelp;
};
/**
 * A short state readout, such as Budget's unsaved-changes warning.
 *
 * `tone` is the only styling hint the host accepts, and it is a role name, not a colour.
 */
export interface MenuStatus {
    readonly id: string;
    readonly label: string;
    readonly tone: "quiet" | "ok" | "warn" | "danger";
    readonly title?: string;
    readonly help?: MenuHelp;
}
/**
 * Everything a hosted pack publishes for the bar.
 *
 * A pack publishes this object whole, on every change, rather than patching a zone. One
 * shape with one owner is easier to reason about than four partial updates that can
 * arrive out of order, and the payload is small: a bar has a handful of controls.
 */
export interface MenuSlots {
    readonly format: typeof SUITE_MENU_SLOTS_FORMAT;
    /** The open document's name, or null when the pack has no document. */
    readonly title: string | null;
    /** A menu on the title: the pack's document switcher, when it has one. */
    readonly titleMenu?: readonly MenuRow[];
    /** The takeover row, left to right. */
    readonly navigation: readonly MenuNavControl[];
    /** The pack's own actions, drawn before the host's controls. */
    readonly actions: readonly MenuButton[];
    /** A state readout, drawn with the actions. */
    readonly status?: MenuStatus;
}
declare const menuSlotsSchema: z.ZodObject<{
    format: z.ZodLiteral<"suite.menu-slots">;
    title: z.ZodNullable<z.ZodString>;
    titleMenu: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
        checked: z.ZodOptional<z.ZodBoolean>;
        disabled: z.ZodOptional<z.ZodBoolean>;
        disabledReason: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
        shortcut: z.ZodOptional<z.ZodString>;
        separatorBefore: z.ZodOptional<z.ZodBoolean>;
        help: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            body: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>>>;
    navigation: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"menu">;
        id: z.ZodString;
        label: z.ZodString;
        items: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            label: z.ZodString;
            checked: z.ZodOptional<z.ZodBoolean>;
            disabled: z.ZodOptional<z.ZodBoolean>;
            disabledReason: z.ZodOptional<z.ZodString>;
            description: z.ZodOptional<z.ZodString>;
            shortcut: z.ZodOptional<z.ZodString>;
            separatorBefore: z.ZodOptional<z.ZodBoolean>;
            help: z.ZodOptional<z.ZodObject<{
                title: z.ZodString;
                body: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        help: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            body: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"tabs">;
        id: z.ZodString;
        label: z.ZodString;
        items: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            label: z.ZodString;
            active: z.ZodBoolean;
            help: z.ZodOptional<z.ZodObject<{
                title: z.ZodString;
                body: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        help: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            body: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"toggle">;
        id: z.ZodString;
        label: z.ZodString;
        pressed: z.ZodBoolean;
        glyph: z.ZodOptional<z.ZodString>;
        value: z.ZodOptional<z.ZodString>;
        tone: z.ZodOptional<z.ZodEnum<{
            ok: "ok";
            quiet: "quiet";
            warn: "warn";
            danger: "danger";
        }>>;
        disabled: z.ZodOptional<z.ZodBoolean>;
        disabledReason: z.ZodOptional<z.ZodString>;
        title: z.ZodOptional<z.ZodString>;
        help: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            body: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"buttons">;
        id: z.ZodString;
        items: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            label: z.ZodString;
            glyph: z.ZodOptional<z.ZodString>;
            pressed: z.ZodOptional<z.ZodBoolean>;
            disabled: z.ZodOptional<z.ZodBoolean>;
            title: z.ZodOptional<z.ZodString>;
            help: z.ZodOptional<z.ZodObject<{
                title: z.ZodString;
                body: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        help: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            body: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"segmented">;
        id: z.ZodString;
        label: z.ZodString;
        value: z.ZodString;
        options: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            label: z.ZodString;
        }, z.core.$strict>>;
        help: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            body: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>], "kind">>;
    actions: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
        glyph: z.ZodOptional<z.ZodString>;
        pressed: z.ZodOptional<z.ZodBoolean>;
        disabled: z.ZodOptional<z.ZodBoolean>;
        title: z.ZodOptional<z.ZodString>;
        help: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            body: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    status: z.ZodOptional<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
        tone: z.ZodEnum<{
            ok: "ok";
            quiet: "quiet";
            warn: "warn";
            danger: "danger";
        }>;
        title: z.ZodOptional<z.ZodString>;
        help: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            body: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type MenuSlotsInput = z.infer<typeof menuSlotsSchema>;
/**
 * Parse what a pack published. A pack is not trusted, so this runs at the boundary.
 *
 * The shape is small and the whole object is replaced on every publish, so a rejected
 * publish leaves the previous slots in place rather than half-applying a broken one.
 */
export declare function parseMenuSlots(value: unknown): ContractParse<MenuSlots>;
/**
 * The control a press names, as the pack receives it back.
 *
 * `item` is present when the press was inside a menu or a tab row. The pack decides what
 * `id` and `item` mean together; the host only needs to know which bar control was used.
 */
export interface MenuSlotAction {
    readonly id: string;
    readonly item?: string;
}
export declare function isMenuSlotAction(value: unknown): value is MenuSlotAction;
/** An empty publish: the bar keeps only the host's own zones. */
export declare function emptyMenuSlots(): MenuSlots;
export {};
//# sourceMappingURL=menuBar.d.ts.map