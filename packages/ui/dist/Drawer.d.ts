import type { ReactNode } from "react";
/**
 * A side panel that behaves like a dialog.
 *
 * The four packs already had a drawer each: Canvas's library, Planner's navigation, Budget's
 * phone rail and Help's explorer. Each hand-rolled the same three behaviours and each got one of
 * them slightly wrong — a focus trap that missed the last control, an Escape that also closed the
 * layer underneath, focus that fell back to `<body>` after the trigger unmounted. This is that
 * job once, on Radix Dialog: focus in, focus back on close, Tab wraps, Escape and an outside press
 * close, and the page behind is inert.
 *
 * The visible parts are the caller's, the same contract as `Modal`: a `header` for the heading and
 * close control, `children` for the scrolling body, `footer` for fixed actions. The panel is named
 * for assistive technology by `label`, even when the caller's heading says the same words.
 *
 * `side` is the edge it covers, from `left` (navigation) and `right` (an inspector) — a bottom
 * panel is `Sheet`, not a third Drawer.
 */
export interface DrawerProps {
    readonly open: boolean;
    readonly onClose: () => void;
    /** Read aloud on open, and the panel's accessible name. */
    readonly label: string;
    /** Which edge the panel covers. Navigation sits on the left; an inspector on the right. */
    readonly side?: "left" | "right";
    readonly size?: "sm" | "md" | "lg";
    /** A fixed region above the scrolling body: a heading and a close control. */
    readonly header?: ReactNode;
    /** Shown under the header and announced as the dialog's description. */
    readonly description?: ReactNode;
    /** A fixed region below the scrolling body: the caller's actions. */
    readonly footer?: ReactNode;
    readonly children: ReactNode;
    readonly className?: string;
}
export declare function Drawer({ open, onClose, label, side, size, header, description, footer, children, className, }: DrawerProps): import("react").JSX.Element;
//# sourceMappingURL=Drawer.d.ts.map