import type { ComponentProps, ReactNode } from "react";
/**
 * A list and the record it opens, at every width.
 *
 * A desktop keeps the list visible beside the record; a phone cannot, so the same selection
 * becomes two screens and the record gets a real Back control. Packs used to make that choice
 * themselves — some duplicated the list, some hid the rail and left no way back, some used a
 * CSS breakpoint that disagreed with the shell's. This is the decision once.
 *
 * It owns no selection and no record: `master` and `detail` arrive as nodes, `detail` being
 * absent means nothing is open, and `onBack` is the caller clearing its selection. The layout is
 * a name (`auto | split | single`) rather than a pixel, so a test or a story can pin the phone
 * arrangement without a viewport.
 *
 * `--master-detail-width` (default `20rem`) is the list column at tablet and desktop, the same
 * pattern as the shell's `--shell-nav-width`.
 */
export type MasterDetailLayout = "auto" | "split" | "single";
export interface MasterDetailProps extends Omit<ComponentProps<"div">, "children"> {
    /** The list pane. */
    readonly master: ReactNode;
    /** The open record. Absent means the list is the visible pane on a phone. */
    readonly detail?: ReactNode;
    /** The tablet/desktop placeholder when no record is open. */
    readonly placeholder?: ReactNode;
    /** Clear the open record. The phone Back control calls this. */
    readonly onBack: () => void;
    /** The Back control's visible label and accessible name. */
    readonly backLabel?: string;
    /** `auto` follows `useViewport`; the other two pin one arrangement for a story or a test. */
    readonly layout?: MasterDetailLayout;
}
export declare function MasterDetail({ master, detail, placeholder, onBack, backLabel, layout, className, ...props }: MasterDetailProps): import("react").JSX.Element;
//# sourceMappingURL=MasterDetail.d.ts.map