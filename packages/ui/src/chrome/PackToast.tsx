import { type ReactNode, useEffect, useRef, useState } from "react";
import { cx } from "../cx.js";
import { hasPackMark, PackMark } from "./PackMark.js";
import type { PackInstallNotice } from "./types.js";

/**
 * The host's install result, as a short toast.
 *
 * It is host chrome: one line, the app's mark, Details and Dismiss. The full record is
 * never repeated here — the publisher, key, pack id and capabilities stay in the app's
 * record. A failure is not a toast; the card keeps that alert.
 */
export interface PackToastProps {
  /** The installs in this batch, oldest first. Empty renders nothing. */
  readonly notices: readonly PackInstallNotice[];
  readonly onDetails: (notice: PackInstallNotice) => void;
  readonly onDismiss: () => void;
  /** Host chrome in a corner, or a toast inside the Settings dialog. */
  readonly placement?: "host" | "dialog";
}

const DURATION = 6_000;

function toastSentence(notices: readonly PackInstallNotice[]): string {
  if (notices.length === 0) return "";
  if (notices.length > 1) {
    const allUpdates = notices.every((notice) => notice.kind === "update");
    return `${notices.length} apps ${allUpdates ? "updated" : "installed"}.`;
  }
  const notice = notices[0] as PackInstallNotice;
  if (notice.kind === "update")
    return `${notice.name} updated to ${notice.version}.`;
  if (notice.kind === "reinstall") {
    return `${notice.name} ${notice.version} reinstalled.${notice.kept ? " Your documents are kept." : ""}`;
  }
  return `${notice.name} ${notice.version} installed.`;
}

function toastMark(notice: PackInstallNotice): ReactNode {
  if (hasPackMark(notice.id)) return <PackMark id={notice.id} size="sm" />;
  return (
    <span className="pack-toast-initial" aria-hidden="true">
      {notice.name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}

export function PackToast({
  notices,
  onDetails,
  onDismiss,
  placement = "host",
}: PackToastProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const remaining = useRef(DURATION);
  const started = useRef(0);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const batch = useRef("");

  useEffect(() => {
    const key = notices.map((notice) => notice.at).join(",");
    if (batch.current !== key) {
      batch.current = key;
      remaining.current = DURATION;
    }
    if (notices.length === 0 || paused) return;
    started.current = Date.now();
    const timer = setTimeout(() => dismiss.current(), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(
        0,
        remaining.current - (Date.now() - started.current),
      );
    };
  }, [notices, paused]);

  if (notices.length === 0) return null;
  const latest = notices[notices.length - 1] as PackInstallNotice;

  return (
    <div
      className={cx(
        "pack-toast",
        placement === "dialog" ? "is-dialog" : "is-host",
      )}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      data-testid="pack-toast"
    >
      {toastMark(latest)}
      <p className="pack-toast-text">{toastSentence(notices)}</p>
      <div className="pack-toast-actions">
        <button
          type="button"
          className="pack-toast-details"
          aria-label={`Details for ${latest.name}`}
          onClick={() => onDetails(latest)}
        >
          Details
        </button>
        <button
          type="button"
          className="pack-toast-close"
          aria-label="Dismiss"
          onClick={onDismiss}
        >
          ×
        </button>
      </div>
    </div>
  );
}
