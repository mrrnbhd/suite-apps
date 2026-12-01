import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { Button } from "./Button.js";
import { cx } from "./cx.js";
import { Drawer } from "./Drawer.js";
import { IconButton } from "./IconButton.js";
import { EDGE, INK, SURFACE } from "./tokens.js";
import { useViewport } from "./viewport.js";

/**
 * The frame a pack draws its content in.
 *
 * Every desktop app had redrawn the same three regions: a top bar, an optional navigation column,
 * and the content itself. The differences were spacing and names, not shape. This owns the frame
 * and nothing else: the bar, the leading control, the trailing actions, the navigation and the
 * content all arrive as nodes, so the shell never learns an app's routes, its selection or its
 * data.
 *
 * The host still owns the window chrome and the cross-app `MenuBar`. A pack that already draws a
 * `MenuBar` passes it as `header`; the default header is the title bar a pack without one uses.
 *
 * ## The three-way navigation
 *
 * A side rail needs the width a tablet has not got, and a stacked phone layout wastes a tablet's.
 * So the shell asks for a *mode*, not a breakpoint:
 *
 * - `rail` — the desktop column, always.
 * - `drawer` — a real focus-trapped side drawer, opened from the bar.
 * - `stacked` — the navigation above the content, full width.
 * - `auto` (the default) — rail at desktop, drawer at tablet, stacked at phone.
 *
 * The hook that supplies the viewport is `useViewport`; the breakpoint names live beside it. A
 * pack that wants to keep the old always-stacked or always-railed frame passes that mode
 * explicitly. In drawer mode the shell owns the trigger and the open state, and `navigationOpen`
 * plus `onNavigationOpenChange` expose them for a caller that wants to close the drawer when a
 * destination is chosen.
 *
 * The desktop column is `--shell-nav-width` (default `14rem`). A caller that lets a person
 * resize its navigator sets that variable on the shell instead of forking the frame.
 */
export type AppShellNavigationMode = "auto" | "rail" | "drawer" | "stacked";

export interface AppShellOwnProps {
  /** The navigation region. Rendered inside a labelled `<nav>`. */
  readonly navigation?: ReactNode;
  /** The navigation landmark's accessible name. */
  readonly navigationLabel?: string;
  /** Extra classes for the navigation landmark: the rail's own surface, not a second frame. */
  readonly navigationClassName?: string;
  /** How the navigation is presented. Defaults to `auto`, the three-way contract above. */
  readonly navigationMode?: AppShellNavigationMode;
  /** Controlled drawer state. Omit to let the shell open and close it. */
  readonly navigationOpen?: boolean;
  /** Called when the drawer opens or closes, including on Escape or an outside press. */
  readonly onNavigationOpenChange?: (open: boolean) => void;
  /**
   * Where the drawer trigger goes when the caller supplies its own `header`. `strip` (the
   * default) draws a thin bar under the caller's bar; `none` leaves the trigger to a caller that
   * controls `navigationOpen` from its own bar.
   */
  readonly navigationTriggerPlacement?: "strip" | "none";
  /** The content region. */
  readonly children: ReactNode;
}

/** The default bar: a title as the page's `<h1>`, with optional leading and trailing controls. */
export interface AppShellTitleHeader {
  /** The screen's title. Rendered as the page's one `<h1>`. */
  readonly title: ReactNode;
  /**
   * A leading control, typically a back button. The caller owns its accessible name.
   * Only meaningful with `title`.
   */
  readonly leading?: ReactNode;
  /** Trailing actions: primary buttons, a menu trigger, a search control. */
  readonly actions?: ReactNode;
  /** No custom bar; the title header is the bar. */
  readonly header?: undefined;
}

/** A caller-owned bar, such as the host's cross-app `MenuBar`. It owns its own heading order. */
export interface AppShellCustomHeader {
  /** The bar above the navigation and content. Replaces the default title header. */
  readonly header: ReactNode;
  /** Not used with `header`: the caller's bar owns the page's heading, if it draws one. */
  readonly title?: undefined;
  readonly leading?: undefined;
  readonly actions?: undefined;
}

export type AppShellProps = Omit<ComponentProps<"div">, "title" | "children"> &
  AppShellOwnProps &
  (AppShellTitleHeader | AppShellCustomHeader);

const RAIL_NAVIGATION =
  "shrink-0 overflow-y-auto border-r px-[var(--control-padding-x,0.75rem)] py-2 w-[var(--shell-nav-width,14rem)]";
const STACKED_NAVIGATION =
  "shrink-0 overflow-y-auto border-b px-[var(--control-padding-x,0.75rem)] py-2";
const DRAWER_NAVIGATION = "px-[var(--control-padding-x,0.75rem)] py-2";

export function AppShell({
  title,
  header,
  leading,
  actions,
  navigation,
  navigationLabel = "Navigation",
  navigationClassName,
  navigationMode = "auto",
  navigationOpen,
  onNavigationOpenChange,
  navigationTriggerPlacement = "strip",
  className,
  children,
  ...props
}: AppShellProps) {
  const viewport = useViewport();
  const mode: Exclude<AppShellNavigationMode, "auto"> =
    navigationMode === "auto"
      ? viewport === "desktop"
        ? "rail"
        : viewport === "tablet"
          ? "drawer"
          : "stacked"
      : navigationMode;

  const hasNavigation = navigation !== undefined;
  const drawer = hasNavigation && mode === "drawer";
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = navigationOpen ?? uncontrolledOpen;

  function changeOpen(next: boolean) {
    if (navigationOpen === undefined) setUncontrolledOpen(next);
    onNavigationOpenChange?.(next);
  }

  // A window that grows past the drawer breakpoint must not leave the drawer floating over the
  // rail it has just replaced.
  useEffect(() => {
    if (!drawer && uncontrolledOpen) setUncontrolledOpen(false);
  }, [drawer, uncontrolledOpen]);

  const trigger = drawer ? (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Open ${navigationLabel.toLowerCase()}`}
      onClick={() => changeOpen(true)}
    >
      <span aria-hidden="true" className="flex w-4 flex-col gap-[3px]">
        <span className="h-px w-full bg-[var(--ink-muted)]" />
        <span className="h-px w-full bg-[var(--ink-muted)]" />
        <span className="h-px w-full bg-[var(--ink-muted)]" />
      </span>
      <span>{navigationLabel}</span>
    </Button>
  ) : null;

  return (
    <div
      data-has-navigation={hasNavigation ? "true" : undefined}
      data-has-header={header === undefined ? undefined : "custom"}
      data-navigation-mode={hasNavigation ? mode : undefined}
      className={cx("flex h-full min-h-0 flex-col", SURFACE.canvas, INK.base, className)}
      {...props}
    >
      {header === undefined ? (
        <header
          className={cx(
            "flex shrink-0 items-center gap-[var(--control-gap,0.5rem)] border-b px-5 py-3",
            SURFACE.base,
            EDGE.hairline,
          )}
        >
          {trigger === null && leading === undefined ? null : (
            <div className="flex shrink-0 items-center gap-2">
              {trigger}
              {leading}
            </div>
          )}
          <h1 className="min-w-0 flex-1 truncate text-[length:var(--text-title,15px)] font-semibold">
            {title}
          </h1>
          {actions === undefined ? null : (
            <div className="flex shrink-0 items-center gap-2">{actions}</div>
          )}
        </header>
      ) : (
        header
      )}

      {/* A caller-owned bar cannot be reached from inside the shell, so the drawer's trigger gets
          its own thin strip rather than a control hidden in markup the caller owns. */}
      {header !== undefined && trigger !== null && navigationTriggerPlacement !== "none" ? (
        <div
          className={cx(
            "flex shrink-0 items-center border-b px-3 py-2",
            SURFACE.base,
            EDGE.hairline,
          )}
        >
          {trigger}
        </div>
      ) : null}

      <div
        className={cx(
          "flex min-h-0 flex-1",
          mode === "stacked" ? "flex-col" : "flex-row",
        )}
      >
        {hasNavigation && mode === "rail" ? (
          <nav
            aria-label={navigationLabel}
            className={cx(RAIL_NAVIGATION, EDGE.hairline, navigationClassName)}
          >
            {navigation}
          </nav>
        ) : null}
        {hasNavigation && mode === "stacked" ? (
          <nav
            aria-label={navigationLabel}
            className={cx(STACKED_NAVIGATION, EDGE.hairline, navigationClassName)}
          >
            {navigation}
          </nav>
        ) : null}
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>

      {drawer ? (
        <Drawer
          open={open}
          onClose={() => changeOpen(false)}
          label={navigationLabel}
          header={
            <div className="flex items-center justify-between gap-2">
              <span className="text-[length:var(--text-label,12px)] font-semibold">
                {navigationLabel}
              </span>
              <IconButton
                label={`Close ${navigationLabel.toLowerCase()}`}
                size="sm"
                onClick={() => changeOpen(false)}
              >
                <span aria-hidden="true">×</span>
              </IconButton>
            </div>
          }
        >
          <nav
            aria-label={navigationLabel}
            className={cx(DRAWER_NAVIGATION, navigationClassName)}
          >
            {navigation}
          </nav>
        </Drawer>
      ) : null}
    </div>
  );
}
