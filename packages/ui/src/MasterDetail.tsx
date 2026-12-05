import type { ComponentProps, ReactNode } from "react";
import { Button } from "./Button.js";
import { cx } from "./cx.js";
import { EDGE } from "./tokens.js";
import { useViewport } from "./viewport.js";

/**
 * A list and the record it opens, at every width.
 *
 * A desktop keeps the list visible beside the record; a phone cannot, so the same selection
 * becomes two screens and the record gets a real Back control. Miniapps used to make that choice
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

export function MasterDetail({
  master,
  detail,
  placeholder,
  onBack,
  backLabel = "Back",
  layout = "auto",
  className,
  ...props
}: MasterDetailProps) {
  const viewport = useViewport();
  const single = layout === "single" || (layout === "auto" && viewport === "phone");
  const open = detail !== undefined;

  if (single) {
    return (
      <div
        data-layout="single"
        data-detail-open={open ? "true" : undefined}
        className={cx("flex h-full min-h-0 flex-col", className)}
        {...props}
      >
        {open ? (
          <>
            <div className={cx("shrink-0 border-b px-3 py-2", EDGE.hairline)}>
              <Button variant="ghost" size="md" icon="←" onClick={onBack}>
                {backLabel}
              </Button>
            </div>
            <div data-pane="detail" className="min-h-0 flex-1 overflow-y-auto">
              {detail}
            </div>
          </>
        ) : (
          <div data-pane="master" className="min-h-0 flex-1 overflow-y-auto">
            {master}
          </div>
        )}
      </div>
    );
  }

  return (
    <div data-layout="split" className={cx("flex h-full min-h-0", className)} {...props}>
      <div
        data-pane="master"
        className={cx(
          "min-h-0 w-[var(--master-detail-width,20rem)] shrink-0 overflow-y-auto border-r",
          EDGE.hairline,
        )}
      >
        {master}
      </div>
      <div data-pane="detail" className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {detail ?? placeholder ?? null}
      </div>
    </div>
  );
}
