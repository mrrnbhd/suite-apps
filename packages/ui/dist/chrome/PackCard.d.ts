import type { ReactNode } from "react";
/** What the card says about the pack's install state, in one word. */
export type PackStatus = "installed" | "update" | "available" | "unavailable";
export interface PackCardProps {
    readonly name: string;
    readonly description?: string;
    /** The pack card's icon, as a data URI. Absent draws the pack's initial. */
    readonly icon?: string;
    /**
     * The app's official mark, already on its themed tile (`PackMark size="lg"`).
     *
     * A node rather than a URL: the mark is painted with `currentColor`, so one
     * drawing follows the host's preset. When present it replaces the icon tile.
     */
    readonly mark?: ReactNode;
    readonly status?: PackStatus;
    readonly version?: string;
    /**
     * The install stage, when this pack is installing.
     *
     * A node rather than a stage value: the host passes the shared progress component and
     * this card only gives it the space above the state line.
     */
    readonly progress?: ReactNode;
    /** The card is the one whose details the rail is showing. */
    readonly selected?: boolean;
    /**
     * The tile's menu trigger. It is a sibling of the card button, never a child,
     * so opening the menu cannot launch or install the app.
     */
    readonly menu?: ReactNode;
    readonly onSelect: () => void;
}
/**
 * One app in a host's catalogue or Home grid.
 *
 * The card draws only what a person scanning a shelf needs: the app's own mark, its name, one
 * sentence and its state. Which action the press takes — open, preview, install or update —
 * belongs to the caller, so the same card is a catalogue chooser and a launcher without a
 * second tile. The technical record stays in the details the caller opens from `menu`.
 */
export declare function PackCard({ name, description, icon, mark, status, version, progress, selected, menu, onSelect, }: PackCardProps): import("react").JSX.Element;
//# sourceMappingURL=PackCard.d.ts.map