import * as DialogPrimitive from "@radix-ui/react-dialog";
import { type ReactNode, useRef } from "react";
import { cx } from "./cx.js";
import { EDGE, INK, SURFACE } from "./tokens.js";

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

const PLACEMENT: Readonly<Record<OverlayPlacement, string>> = {
  left: "inset-y-0 left-0 h-full border-r",
  right: "inset-y-0 right-0 h-full border-l",
  bottom: "inset-x-0 bottom-0 max-h-[85vh] w-full rounded-t-xl border-t",
};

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

export function OverlaySurface({
  open,
  onClose,
  label,
  placement,
  widthClassName,
  header,
  description,
  footer,
  children,
  className,
}: OverlaySurfaceProps) {
  // Radix restores focus on close, but capture the opener explicitly as well: a caller may
  // unmount the surface in the same render that closes it, and this target survives that.
  const restoreTo = useRef<HTMLElement | null>(null);
  const framed = header !== undefined || description !== undefined || footer !== undefined;

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        {/* The scrim is the theme's ink at 30%, not `black`: a preset changes what "dimmed"
            means without a component holding a colour. */}
        <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-[color-mix(in_srgb,var(--ink)_30%,transparent)] backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          {...(description === undefined ? { "aria-describedby": undefined } : {})}
          aria-modal="true"
          onOpenAutoFocus={() => {
            restoreTo.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (restoreTo.current?.isConnected === true) restoreTo.current.focus();
          }}
          className={cx(
            "fixed z-[71] flex flex-col overflow-hidden border outline-none",
            SURFACE.base,
            EDGE.hairline,
            INK.base,
            PLACEMENT[placement],
            widthClassName,
            className,
          )}
        >
          {/* The caller's visible heading is the only heading this adds to the document. */}
          <DialogPrimitive.Title asChild>
            <span className="sr-only">{label}</span>
          </DialogPrimitive.Title>

          {header === undefined && description === undefined ? null : (
            <div className={cx("shrink-0 border-b px-5 py-4", EDGE.hairline)}>
              {header}
              {description === undefined ? null : (
                <DialogPrimitive.Description
                  className={cx(
                    header === undefined ? undefined : "mt-1",
                    "text-[length:var(--text-label,12px)] leading-relaxed",
                    INK.muted,
                  )}
                >
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
          )}

          <div
            className={cx(
              "min-h-0 flex-1 overflow-y-auto",
              framed ? undefined : "p-5",
            )}
          >
            {children}
          </div>

          {footer === undefined ? null : (
            <div className={cx("shrink-0 border-t px-5 py-3", EDGE.hairline)}>{footer}</div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
