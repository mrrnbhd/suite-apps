/**
 * The superapp's one-line status.
 *
 * A notice is a sentence the superapp wants a person to read after an action: a refused install, a
 * refused action, a denied permission. The surface owns the sentence and the id; this component
 * owns the role and the quiet state, so both superapps draw the same bar and a screen reader hears
 * the same announcement.
 */
export interface NoticeBarProps {
  readonly id: string;
  readonly message: string | null;
  /** The legacy class on the paragraph. Defaults to the page's `notice`. */
  readonly className?: string;
}

export function NoticeBar({ id, message, className = "notice" }: NoticeBarProps) {
  return (
    <p id={id} className={className} role="status" aria-live="polite" hidden={message === null}>
      {message ?? ""}
    </p>
  );
}
