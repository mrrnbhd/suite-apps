import type { ReactNode } from "react";
import { OverlaySurface } from "./OverlaySurface.js";

/**
 * A bottom sheet: the same dialog contract as `Drawer`, covering the bottom edge.
 *
 * A phone puts a short task — a filter, a picker, a confirmation with more than two choices —
 * above the thumb rather than in a centred box. The behaviour is deliberately identical to
 * `Drawer` because it is the same job: focus moves in, returns on close, Tab wraps, Escape and an
 * outside press close, and the page behind is inert.
 *
 * The caller composes the visible parts. A sheet usually needs a shorter header than a drawer,
 * so `header` is optional and the scrolling body gets the panel's padding when no header is
 * supplied.
 */
export interface SheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  /** Read aloud on open, and the panel's accessible name. */
  readonly label: string;
  /** A fixed region above the scrolling body: a heading and a close control. */
  readonly header?: ReactNode;
  /** Shown under the header and announced as the dialog's description. */
  readonly description?: ReactNode;
  /** A fixed region below the scrolling body: the caller's actions. */
  readonly footer?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}

export function Sheet({
  open,
  onClose,
  label,
  header,
  description,
  footer,
  children,
  className,
}: SheetProps) {
  return (
    <OverlaySurface
      open={open}
      onClose={onClose}
      label={label}
      placement="bottom"
      header={header}
      description={description}
      footer={footer}
      className={className}
    >
      {children}
    </OverlaySurface>
  );
}
