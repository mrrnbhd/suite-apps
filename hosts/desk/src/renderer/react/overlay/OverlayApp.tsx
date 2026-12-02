import {
  type NewTabDocument,
  type NewTabPack,
  NewTabPicker,
  type NewTabScreen,
} from "@suite/ui/chrome";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type {
  OverlayAction,
  OverlayClosedMessage,
  OverlayDescriptor,
  OverlayFoldGroup,
  OverlayFoldRow,
  OverlayTabRow,
  PickerData,
} from "../../../shared.js";
import type { OverlayApi } from "./bridge.js";

/**
 * The overlay page: exactly one bar surface over the packs.
 *
 * The chrome sends a descriptor, this page draws it, and the person's answer goes back
 * as one action. The page owns the scrim, click-away, Escape and the focus trap. It has
 * no document state, no host state and no pack data beyond the rows the chrome already
 * decided to show.
 */

/** The menu box. Tokens only, so a preset reaches it like every other surface. */
const MENU_BOX =
  "fixed z-50 overflow-hidden rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xl)]";

const MENU_ROW =
  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[length:var(--text-label,12px)] text-[var(--ink-muted)] outline-none hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)] focus-visible:ring-2 focus-visible:ring-[var(--focus)] disabled:opacity-40";

const MENU_WIDTH = 260;

function clampLeft(anchorX: number, anchorWidth: number): number {
  const right = anchorX + anchorWidth - MENU_WIDTH;
  return Math.max(8, Math.min(right, window.innerWidth - MENU_WIDTH - 8));
}

/**
 * Keep Tab inside the surface.
 *
 * Three rows need no third-party trap, and the check is the same on every host: focus
 * wraps at both ends and never reaches the pack underneath.
 */
function trapTab(event: globalThis.KeyboardEvent, panel: HTMLElement | null): void {
  if (event.key !== "Tab" || panel === null) return;
  const items = [...panel.querySelectorAll<HTMLElement>("button:not([disabled])")];
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (first === undefined || last === undefined) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function moveFocus(panel: HTMLElement | null, step: number): void {
  if (panel === null) return;
  const items = [...panel.querySelectorAll<HTMLElement>("button:not([disabled])")];
  if (items.length === 0) return;
  const current = items.indexOf(document.activeElement as HTMLElement);
  const next = items[(current + step + items.length) % items.length];
  next?.focus();
}

export interface OverlayAppProps {
  readonly api: OverlayApi;
}

export function OverlayApp({ api }: OverlayAppProps): ReactNode {
  const [descriptor, setDescriptor] = useState<OverlayDescriptor | null>(null);

  useEffect(() => {
    api.onShow(setDescriptor);
    api.onHide(() => setDescriptor(null));
  }, [api]);

  if (descriptor === null) return null;

  if (descriptor.kind === "new-tab") {
    return <PickerSurface key={descriptor.trigger} descriptor={descriptor} api={api} />;
  }

  return (
    <MenuSurface
      key={`${descriptor.kind}:${descriptor.trigger}:${descriptor.anchor.x}:${descriptor.anchor.y}`}
      descriptor={descriptor}
      api={api}
    />
  );
}

function PickerSurface({
  descriptor,
  api,
}: {
  readonly descriptor: Extract<OverlayDescriptor, { kind: "new-tab" }>;
  readonly api: OverlayApi;
}): ReactNode {
  const choose = useCallback(
    (action: OverlayAction) => {
      void api.action(action);
    },
    [api],
  );

  return (
    <NewTabPicker
      open
      packs={pickerPacks(descriptor.payload)}
      screens={pickerScreens(descriptor.payload)}
      openDocuments={descriptor.payload.openDocuments}
      onClose={() => void api.closed("escape")}
      onOpenPack={(id) => choose({ type: "open-pack", packId: id })}
      onOpenDocument={(packId, documentId) => choose({ type: "open-document", packId, documentId })}
      onNewDocument={(packId) => choose({ type: "new-document", packId })}
      onOpenScreen={(id) => choose({ type: "open-screen", screenId: id })}
      onNewScreen={() => choose({ type: "new-screen" })}
      onOpenSettings={(section) =>
        choose({ type: "open-settings", ...(section === undefined ? {} : { section }) })
      }
    />
  );
}

function MenuSurface({
  descriptor,
  api,
}: {
  readonly descriptor: Extract<OverlayDescriptor, { kind: "tab-switch" | "pack-fold" }>;
  readonly api: OverlayApi;
}): ReactNode {
  const panel = useRef<HTMLDivElement | null>(null);

  const close = useCallback(
    (reason: OverlayClosedMessage["reason"]) => {
      void api.closed(reason);
    },
    [api],
  );

  const choose = useCallback(
    (action: OverlayAction) => {
      // The host hides the overlay first and delivers the action on the close message,
      // so an activated tab cannot come forward under a menu that is still painted.
      void api.action(action);
    },
    [api],
  );

  useEffect(() => {
    // Open on the current choice when there is one, otherwise the first usable row.
    const target =
      panel.current?.querySelector<HTMLElement>('[aria-checked="true"]:not([disabled])') ??
      panel.current?.querySelector<HTMLElement>("button:not([disabled])");
    target?.focus();
  }, []);

  useEffect(() => {
    // Escape, arrow keys, Tab wrapping and click-away belong to the document while this
    // menu is mounted, so they work even if focus is momentarily outside the panel.
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        close("escape");
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        moveFocus(panel.current, 1);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        moveFocus(panel.current, -1);
        return;
      }
      trapTab(event, panel.current);
    };
    const onPointerDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Node)) return;
      if (panel.current?.contains(event.target) === true) return;
      close("click-away");
    };
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [close]);

  const top = descriptor.anchor.y + descriptor.anchor.height + 4;
  const left = clampLeft(descriptor.anchor.x, descriptor.anchor.width);
  const label = descriptor.kind === "tab-switch" ? "All tabs" : "More controls";

  return (
    <div data-testid="overlay-scrim" className="fixed inset-0 z-40 bg-transparent">
      <div
        ref={panel}
        role="menu"
        aria-label={label}
        data-testid={`overlay-${descriptor.kind}`}
        className={MENU_BOX}
        style={{ left, top, minWidth: MENU_WIDTH }}
      >
        {descriptor.kind === "tab-switch"
          ? descriptor.payload.rows.map((row) => (
              <SwitchRow key={row.id} row={row} onChoose={choose} />
            ))
          : descriptor.payload.groups.map((group) => (
              <FoldGroup key={group.key} group={group} onChoose={choose} />
            ))}
      </div>
    </div>
  );
}

function SwitchRow({
  row,
  onChoose,
}: {
  readonly row: OverlayTabRow;
  readonly onChoose: (action: OverlayAction) => void;
}): ReactNode {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={row.active}
      data-tab-id={row.id}
      onClick={() => onChoose({ type: "activate-tab", tabId: row.id })}
      className={MENU_ROW}
    >
      <span aria-hidden="true" className="w-3 shrink-0 text-[var(--accent)]">
        {row.active ? "\u2713" : ""}
      </span>
      <span className="min-w-0 flex-1 truncate">{row.title}</span>
      <span className="shrink-0 text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]">
        {row.kind}
      </span>
    </button>
  );
}

function FoldGroup({
  group,
  onChoose,
}: {
  readonly group: OverlayFoldGroup;
  readonly onChoose: (action: OverlayAction) => void;
}): ReactNode {
  return (
    <fieldset
      className="m-0 min-w-0 border-0 p-0"
      {...(group.group === undefined ? {} : { "aria-label": group.group })}
    >
      {group.rows.map((row) => (
        <FoldRow key={row.key} row={row} onChoose={onChoose} />
      ))}
    </fieldset>
  );
}

/** One folded row. The role is a literal so `aria-checked` is legal on the two that use it. */
function FoldRow({
  row,
  onChoose,
}: {
  readonly row: OverlayFoldRow;
  readonly onChoose: (action: OverlayAction) => void;
}): ReactNode {
  const onClick = (): void => onChoose({ type: "pack-menu", action: row.action });
  const shared = {
    type: "button" as const,
    disabled: row.disabled === true,
    title: row.disabledReason ?? row.description ?? row.label,
    "data-slot-id": row.key,
    onClick: onClick,
    className: MENU_ROW,
  };
  const body = <FoldRowBody row={row} />;

  if (row.role === "choice") {
    return (
      <button role="menuitemradio" aria-checked={row.checked === true} {...shared}>
        {body}
      </button>
    );
  }
  if (row.role === "toggle") {
    return (
      <button role="menuitemcheckbox" aria-checked={row.checked === true} {...shared}>
        {body}
      </button>
    );
  }
  return (
    <button role="menuitem" {...shared}>
      {body}
    </button>
  );
}

function FoldRowBody({ row }: { readonly row: OverlayFoldRow }): ReactNode {
  return (
    <>
      <span aria-hidden="true" className="w-3 shrink-0 text-[var(--accent)]">
        {row.checked === true ? "\u2713" : ""}
      </span>
      {row.glyph === undefined ? null : (
        <span aria-hidden="true" className="shrink-0">
          {row.glyph}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{row.label}</span>
        {row.description === undefined ? null : (
          <span className="block truncate text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]">
            {row.description}
          </span>
        )}
      </span>
    </>
  );
}

function pickerPacks(data: PickerData): readonly NewTabPack[] {
  return data.packs.map((pack) => ({
    id: pack.id,
    name: pack.name,
    unavailable: pack.unavailable,
    ...(pack.description === null ? {} : { description: pack.description }),
    ...(pack.noun === null ? {} : { noun: pack.noun }),
    ...(pack.documents === null
      ? {}
      : {
          documents: pack.documents.map(
            (document): NewTabDocument => ({
              id: document.id,
              name: document.name,
              ...(document.openedAt === null ? {} : { openedAt: document.openedAt }),
            }),
          ),
        }),
  }));
}

function pickerScreens(data: PickerData): readonly NewTabScreen[] {
  return data.screens.map((screen) => ({ id: screen.id, name: screen.name }));
}
