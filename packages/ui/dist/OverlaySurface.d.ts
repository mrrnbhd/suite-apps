import { type ReactNode } from "react";
/**
 * The shared frame behind `Drawer` and `Sheet`.
 *
 * Both are Radix Dialog with a different edge and a different size. Keeping the behaviour in one
 * place is what stops the side drawer and the bottom sheet from drifting apart: focus moves in on
 * open, returns on close, Tab wraps, Escape closes, the page behind is inert, and the panel is
 * labelled by a hidden title. The caller composes every visible part — a close control, a heading,
 * a footer — exactly as it does for `Modal`.
 *
 * Not exported: a pack should choose a drawer or a sheet, not learn that they share a frame.
 */
type OverlayPlacement = "left" | "right" | "bottom";
interface OverlaySurfaceProps {
    readonly open: boolean;
    readonly onClose: () => void;
    /** Read aloud on open, and the panel's accessible name. */
    readonly label: string;
    readonly placement: OverlayPlacement;
    /** The panel's width, for the side placements. A sheet is always full width. */
    readonly widthClassName?: string | undefined;
    /** A fixed region above the scrolling body. */
    readonly header?: ReactNode;
    /** Shown under the header and announced as the dialog's description. */
    readonly description?: ReactNode;
    /** A fixed region below the scrolling body. */
    readonly footer?: ReactNode;
    readonly children: ReactNode;
    readonly className?: string | undefined;
}
export declare function OverlaySurface({ open, onClose, label, placement, widthClassName, header, description, footer, children, className, }: OverlaySurfaceProps): import("react").JSX.Element;
export {};
//# sourceMappingURL=OverlaySurface.d.ts.map