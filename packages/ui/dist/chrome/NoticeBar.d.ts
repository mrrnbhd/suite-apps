/**
 * The host's one-line status.
 *
 * A notice is a sentence the host wants a person to read after an action: a refused install, a
 * refused action, a denied permission. The surface owns the sentence and the id; this component
 * owns the role and the quiet state, so both hosts draw the same bar and a screen reader hears
 * the same announcement.
 */
export interface NoticeBarProps {
    readonly id: string;
    readonly message: string | null;
    /** The legacy class on the paragraph. Defaults to the page's `notice`. */
    readonly className?: string;
}
export declare function NoticeBar({ id, message, className }: NoticeBarProps): import("react").JSX.Element;
//# sourceMappingURL=NoticeBar.d.ts.map