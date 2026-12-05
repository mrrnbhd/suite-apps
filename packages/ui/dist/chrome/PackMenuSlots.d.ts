import type { MenuSlotAction, MenuSlots } from "@suite/miniapp/contracts";
import { type ReactNode } from "react";
/**
 * The active pack's material, drawn in the host's one menu bar.
 *
 * This is the host half of the `MenuBar` contract: the host owns the bar, and the pack
 * that is in front supplies the middle of it. The components here render descriptors and
 * send back the id the pack chose; they interpret nothing.
 *
 * ## Why nothing here knows what a control means
 *
 * A control arrives as `{ kind, id, label }`. `kind` says how to draw it and `id` says
 * which one it is. The host does not know that `canvas.explain` toggles a mode, or that
 * `planner.view` switches a view, so it cannot special-case either.
 *
 * That restraint is the condition for the tutorial layer the owner wants: one explainer
 * that works in every app. Such a layer walks the bar, reads each control's `label` and
 * its optional `help`, and speaks about it — including in a pack the explainer has never
 * seen. A host that hardcoded "explain mode" would need a host change per app, and the
 * feature would never be cross-app.
 *
 * ## What the host does decide
 *
 * Only presentation: which zone a control lands in, how a menu opens and closes, focus
 * order, and the ARIA. A pack cannot choose a colour, a pixel or a font; `tone` names a
 * theme role, and a `glyph` is text, never markup.
 */
export interface PackMenuZones {
    /** The document's name, and its switcher menu when the pack publishes one. */
    readonly context?: React.ReactNode;
    /** The takeover row. Null when the pack published no controls, so the host can omit the zone. */
    readonly navigation: React.ReactNode | null;
    /** The pack's actions and status readout. */
    readonly actions?: React.ReactNode;
    /** The navigation controls in order, each with an inline node and folded rows. */
    readonly controls: readonly PackMenuControl[];
}
/**
 * One row of the host's overflow menu for a pack row that does not fit.
 *
 * The fold menu is the host's own surface: a pack publishes descriptors, the host decides
 * where they go. `choose` closes over the pack's published id, so the host still never
 * learns what the row means.
 */
export interface PackMenuFoldRow {
    readonly key: string;
    readonly label: string;
    readonly glyph?: string;
    readonly description?: string;
    readonly role: "command" | "choice" | "toggle";
    readonly checked?: boolean;
    readonly disabled?: boolean;
    readonly disabledReason?: string;
    /** A heading for the rows of one control, when the menu mixes controls. */
    readonly group?: string;
    readonly choose: () => void;
    /**
     * The same choice as the id the pack published.
     *
     * A host that draws the fold menu in another renderer (Desk's overlay view) cannot
     * carry `choose` over IPC, so the descriptor travels as data instead. The host that
     * draws it inline still uses `choose`.
     */
    readonly action?: MenuSlotAction;
}
/** One takeover control, with both its inline node and its folded rows. */
export interface PackMenuControl {
    readonly key: string;
    /** The control's own name, when it published one, used as the fold group heading. */
    readonly group?: string;
    readonly node: ReactNode;
    readonly rows: readonly PackMenuFoldRow[];
}
/**
 * Turn the pack's publication into the zones the bar has room for.
 *
 * Returned as nodes rather than rendered in place, so `HostTabBar` keeps ownership of the
 * bar's layout: the host decides where a zone sits, and a pack only decides what is in it.
 * `controls` is the same material as a model, which is what lets the host fold a row that
 * does not fit without reaching into a pack's React tree.
 */
export declare function packMenuZones(slots: MenuSlots | null, onChoose: (action: MenuSlotAction) => void): PackMenuZones;
//# sourceMappingURL=PackMenuSlots.d.ts.map