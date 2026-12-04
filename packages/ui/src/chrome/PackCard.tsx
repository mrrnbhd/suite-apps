import type { ReactNode } from "react";
import { cx } from "../cx.js";
import { EDGE, FOCUS_RING, INK, MOTION, SURFACE } from "../tokens.js";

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
  /**
   * What the card says besides its state.
   *
   * A denial is the one fact that belongs on the card: it changes what the app can
   * do. Anything longer belongs in Details.
   */
  readonly note?: ReactNode;
  /**
   * A visible action for the one thing this app can do now: Update, Install or Retry.
   *
   * It is a sibling of the card button, not a child, so pressing it cannot also open
   * or install the app a second way.
   */
  readonly action?: ReactNode;
  /** The visible Details link. The host's record is one press away on every card. */
  readonly details?: ReactNode;
  /**
   * `row` is the same card laid out for a list: the mark and copy stay, the state moves
   * with the copy, and the action and Details sit beside it. It is a density, not a
   * second card.
   */
  readonly layout?: "card" | "row";
  readonly onSelect: () => void;
}

const STATUS_LABEL: Record<PackStatus, string> = {
  installed: "Installed",
  update: "Update available",
  available: "Available",
  unavailable: "Unavailable",
};

/**
 * One app in a host's catalogue or Home grid.
 *
 * The card draws only what a person scanning a shelf needs: the app's own mark, its name, one
 * sentence and its state. Which action the press takes — open, preview, install or update —
 * belongs to the caller, so the same card is a catalogue chooser and a launcher without a
 * second tile. The technical record stays in the details the caller opens from `menu`.
 */
export function PackCard({
  name,
  description,
  icon,
  mark,
  status = "available",
  version,
  progress,
  selected = false,
  menu,
  note,
  action,
  details,
  layout = "card",
  onSelect,
}: PackCardProps) {
  const row = layout === "row";
  return (
    <div
      className={cx(
        "group relative flex h-full w-full min-w-0 rounded-lg border",
        row ? "flex-row items-stretch" : "flex-col",
        selected
          ? "border-[var(--accent)] bg-[var(--surface-strong)]"
          : cx(EDGE.hairline, SURFACE.base),
        MOTION,
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cx(
          "flex w-full flex-1 items-start gap-3 rounded-lg p-3 text-left",
          row ? "min-h-16 items-center" : undefined,
          selected ? undefined : "hover:bg-[var(--surface-sunk)]",
          MOTION,
          FOCUS_RING,
        )}
      >
        {mark !== undefined ? (
          mark
        ) : (
          <span
            aria-hidden="true"
            className={cx(
              "flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg",
              SURFACE.sunk,
              INK.muted,
            )}
          >
            {icon === undefined ? (
              <span className="text-[length:var(--text-title,15px)]">
                {name.trim().slice(0, 1).toUpperCase()}
              </span>
            ) : (
              <img src={icon} alt="" className="h-6 w-6 object-contain" />
            )}
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col self-stretch">
          <span className="flex items-baseline gap-2 pr-6">
            <span
              className={cx(
                "min-w-0 flex-1 truncate text-[length:var(--text-title,15px)]",
                INK.base,
              )}
            >
              {name}
            </span>
            {version === undefined ? null : (
              <span
                className={cx(
                  "shrink-0 text-[length:var(--text-caption,11px)]",
                  INK.faint,
                )}
              >
                {version}
              </span>
            )}
          </span>
          {description === undefined ? null : (
            <span
              className={cx(
                "mt-0.5 block text-[length:var(--text-label,12px)] leading-relaxed",
                INK.muted,
              )}
            >
              {description}
            </span>
          )}
          {note === undefined ? null : (
            <span
              className={cx(
                "mt-1 block text-[length:var(--text-caption,11px)]",
                INK.muted,
              )}
            >
              {note}
            </span>
          )}
          {progress === undefined ? null : (
            <span className="mt-2 block">{progress}</span>
          )}
          <span
            className={cx(
              "mt-auto block pt-2 text-[length:var(--text-caption,11px)]",
              status === "installed" ? INK.muted : INK.faint,
              status === "update" ? "text-[var(--accent)]" : undefined,
            )}
          >
            {STATUS_LABEL[status]}
          </span>
        </span>
      </button>
      {action === undefined && details === undefined ? null : (
        <div
          className={cx(
            "pack-card-actions flex shrink-0 flex-wrap items-center gap-1.5",
            row
              ? "self-center pr-2"
              : "border-t border-[var(--hairline)] px-3 py-1.5",
          )}
        >
          {action}
          {details}
        </div>
      )}
      {menu === undefined ? null : (
        <div className="absolute right-1.5 top-1.5 shrink-0">{menu}</div>
      )}
    </div>
  );
}
