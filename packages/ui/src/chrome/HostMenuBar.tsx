import type { MenuSlotAction } from "@suite/contracts";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppMark } from "../AppMark.js";
import { IconButton } from "../IconButton.js";
import { SyncPill, type SyncSituation } from "../menu/SyncPill.js";
import {
  type HostBarOverlayAnchor,
  type HostBarOverlayRequest,
  HostTabBar,
  type HostTab,
  type HostTabBarProps,
  overlayAnchorOf,
} from "./HostTabBar.js";
import {
  NewTabPicker,
  type NewTabPack,
  type NewTabScreen,
  type OpenDocumentRef,
} from "./NewTabPicker.js";

/** The relay as the shared pill names it, plus whether its panel is open. */
export interface HostMenuBarSync {
  readonly situation: SyncSituation;
  readonly label: string;
  readonly tooltip: string;
  readonly open: boolean;
}

/** One document a pack lists in the picker. `openedAt` is epoch milliseconds or null. */
export interface HostMenuBarPickerDocument {
  readonly id: string;
  readonly name: string;
  readonly openedAt: number | null;
}

/** A pack in the picker. `documents` is null when the pack declares none. */
export interface HostMenuBarPickerPack {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly noun: { readonly singular: string; readonly plural: string } | null;
  readonly documents: readonly HostMenuBarPickerDocument[] | null;
  readonly unavailable: boolean;
}

/** A Screen in the picker. */
export interface HostMenuBarPickerScreen {
  readonly id: string;
  readonly name: string;
}

/** What the picker asks the host for when it opens. */
export interface HostMenuBarPickerData {
  readonly packs: readonly HostMenuBarPickerPack[];
  readonly screens: readonly HostMenuBarPickerScreen[];
  readonly openDocuments: readonly { readonly packId: string; readonly documentId: string }[];
}

/**
 * A bar surface the host draws in its own overlay.
 *
 * The two menus are the tab strip's; the picker is this bar's, because the host's
 * new-tab action arrives here as a request. The payload is rows, never a document or a
 * path.
 */
export type HostMenuBarOverlayRequest =
  | HostBarOverlayRequest
  | {
      readonly kind: "new-tab";
      readonly trigger: string;
      readonly anchor: HostBarOverlayAnchor;
      readonly data: HostMenuBarPickerData;
    };

/** Everything the host bar asks its host to do. */
export interface HostMenuBarActions {
  readonly activate: (id: string) => void;
  readonly close: (id: string) => void;
  /** The host's context menu for one tab: Set as Home, Reload, Close. */
  readonly tabMenu: (id: string) => void;
  readonly newTab: () => void;
  readonly home: () => void;
  /** Open the host Settings surface, optionally on one section. */
  readonly settings: (section?: string) => void;
  readonly openCommands: () => void;
  /** The pill hands over its own element so the host can restore focus to it. */
  readonly toggleSync: (trigger: HTMLElement) => void;
  /**
   * Open the host's Settings surface from the bar's own control.
   *
   * Optional on purpose: a host without a Settings surface draws no control rather than a
   * disabled one. This is separate from `settings`, which the picker and the tab menu use
   * to land on one section. The trigger element is handed over so the host can pass it back
   * to the surface and focus returns to this control when Settings closes.
   */
  readonly openSettings?: (trigger: HTMLElement) => void;
  /** Send a press on the pack's zones back to the pack that published them. */
  readonly packMenuAction: (action: MenuSlotAction) => void;
  readonly picker: {
    readonly load: () => Promise<HostMenuBarPickerData>;
    readonly openPack: (id: string) => void;
    readonly openDocument: (packId: string, documentId: string) => void;
    readonly newDocument: (packId: string) => void;
    readonly openScreen: (id: string) => void;
    readonly newScreen: () => void;
  };
}

export interface HostMenuBarProps {
  readonly tabs: readonly HostTab[];
  readonly activeTabId: string | null;
  readonly sync: HostMenuBarSync;
  /** The Command Surface is a host-owned dialog; the trigger reports its state. */
  readonly commandOpen: boolean;
  /** The active pack's published material, or undefined for none. */
  readonly pack?: HostTabBarProps["pack"];
  readonly packKey?: string;
  /** Increments when main asks for the picker; the bar opens it once. */
  readonly openPicker?: number;
  /**
   * The id of the host's sync panel, when it has one.
   *
   * `SyncPill` points at it with `aria-controls`. A host without a sync surface (Go) omits
   * the prop rather than pointing at a Desk DOM id that is not on the page.
   */
  readonly syncPanelId?: string;
  /** The suite mark; the shared default is the Suite diamond and wordmark. */
  readonly mark?: ReactNode;
  readonly homeLabel?: string;
  /**
   * Tells the host when a chrome popover that can extend below the bar opens or closes.
   *
   * The picker's dialog and the bar's own menus are HTML drawn over the page when a host
   * draws them inline; such a host hides its native pack while one is up. Desk uses
   * `onOverlay` instead, so this callback is the failed-overlay fallback's signal. The
   * default does nothing, which is right for a host whose packs live inside the page.
   */
  readonly onPopoverChange?: (open: boolean) => void;
  /**
   * Draw the bar's menus and the new-tab picker in the host's overlay.
   *
   * Present on Desk, whose packs are native views above this page. Absent on Go, which
   * keeps the inline popovers because its packs are iframes inside the page.
   */
  readonly onOverlay?: (request: HostMenuBarOverlayRequest) => void;
  /** Which overlay the host currently has open. */
  readonly overlayOpen?: "tab-switch" | "pack-fold" | "new-tab" | "command" | null;
  readonly actions: HostMenuBarActions;
}

const SEARCH_PLACEHOLDER = "Search or run a command";
const SEARCH_SHORTCUT =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/u.test(navigator.platform)
    ? "Cmd K"
    : "Ctrl K";

const DEFAULT_MARK = (
  <span className="flex items-center gap-2">
    <AppMark viewBox="0 0 24 24" paths={["M12 2 22 12 12 22 2 12z"]} />
    <span>Suite</span>
  </span>
);

function pickerPacks(data: HostMenuBarPickerData | null): readonly NewTabPack[] {
  return (data?.packs ?? []).map((pack) => ({
    id: pack.id,
    name: pack.name,
    unavailable: pack.unavailable,
    ...(pack.description === null ? {} : { description: pack.description }),
    ...(pack.noun === null ? {} : { noun: pack.noun }),
    ...(pack.documents === null
      ? {}
      : {
          documents: pack.documents.map((document) => ({
            id: document.id,
            name: document.name,
            ...(document.openedAt === null ? {} : { openedAt: document.openedAt }),
          })),
        }),
  }));
}

function pickerScreens(data: HostMenuBarPickerData | null): readonly NewTabScreen[] {
  return (data?.screens ?? []).map((screen) => ({ id: screen.id, name: screen.name }));
}

function pickerOpenDocuments(data: HostMenuBarPickerData | null): readonly OpenDocumentRef[] {
  return data?.openDocuments ?? [];
}

/**
 * The host's one bar: the window controls, the tab strip, the pack's row and the new-tab picker.
 *
 * It owns only the picker's open state and the picker data it loaded; the host keeps the tab
 * list, the active id, the relay, the pack's material and every action. A press is a callback
 * into the host, so Desk and Go mount the same bar over their own model.
 */
export function HostMenuBar({
  tabs,
  activeTabId,
  sync,
  commandOpen,
  pack,
  packKey,
  openPicker,
  syncPanelId,
  mark = DEFAULT_MARK,
  homeLabel = "Suite Home",
  onPopoverChange,
  onOverlay,
  overlayOpen = null,
  actions,
}: HostMenuBarProps) {
  const overlayMode = onOverlay !== undefined;
  const [pickOpen, setPickOpen] = useState(false);
  const [barPopover, setBarPopover] = useState(false);
  const [picker, setPicker] = useState<HostMenuBarPickerData | null>(null);
  const lastOpen = useRef(0);

  /**
   * The bar has two popover owners: the tab strip's own menus and this picker.
   *
   * The host is told about the union, once, so it never has to know which one is up, and
   * the last close is the one that brings its surface back.
   */
  const notifyPopover = useRef(onPopoverChange);
  useEffect(() => {
    notifyPopover.current = onPopoverChange;
  }, [onPopoverChange]);
  const popoverOpen = pickOpen || barPopover;
  useEffect(() => {
    notifyPopover.current?.(popoverOpen);
  }, [popoverOpen]);
  useEffect(
    () => () => {
      notifyPopover.current?.(false);
    },
    [],
  );

  const openPickerView = useCallback(async () => {
    if (onOverlay !== undefined) {
      let data: HostMenuBarPickerData | null = null;
      try {
        data = await actions.picker.load();
      } catch {
        // A host that cannot answer still gets the picker's own Screens and actions.
      }
      onOverlay({
        kind: "new-tab",
        trigger: "new-tab",
        anchor: overlayAnchorOf(
          document.querySelector<HTMLElement>('[data-overlay-trigger="new-tab"]'),
        ),
        data: data ?? { packs: [], screens: [], openDocuments: [] },
      });
      return;
    }
    setPickOpen(true);
    try {
      setPicker(await actions.picker.load());
    } catch {
      // A host that cannot answer still shows the picker's own Screens and actions.
      setPicker(null);
    }
  }, [actions, onOverlay]);

  useEffect(() => {
    if (openPicker === undefined || openPicker === 0 || openPicker === lastOpen.current) return;
    lastOpen.current = openPicker;
    void openPickerView();
  }, [openPicker, openPickerView]);

  /**
   * Close the picker before running what was chosen.
   *
   * A close that is only a state update reaches the host a render later, after the action
   * has already activated the tab it opens. A host that hid its pack for the dialog would
   * then restore it with focus still in the bar. Reporting the close first keeps the order
   * the person expects: dialog gone, then the tab they chose comes forward.
   */
  function chooseAction<Args extends unknown[]>(
    action: (...args: Args) => void,
  ): (...args: Args) => void {
    return (...args: Args): void => {
      setPickOpen(false);
      notifyPopover.current?.(false);
      action(...args);
    };
  }

  const settingsAction = actions.openSettings;

  return (
    <>
      <HostTabBar
        tabs={tabs}
        activeTabId={activeTabId}
        onActivate={actions.activate}
        onClose={actions.close}
        onTabMenu={actions.tabMenu}
        onNewTab={overlayMode ? () => void openPickerView() : actions.newTab}
        mark={mark}
        onHome={actions.home}
        homeLabel={homeLabel}
        {...(pack === undefined ? {} : { pack })}
        {...(packKey === undefined ? {} : { packKey })}
        {...(overlayMode ? {} : { onPopoverChange: setBarPopover })}
        {...(onOverlay === undefined ? {} : { onOverlay })}
        overlayOpen={overlayOpen}
        search={
          <button
            type="button"
            data-testid="command-bar"
            data-handbook-region="command-bar"
            data-overlay-trigger="command"
            aria-label={`${SEARCH_PLACEHOLDER} ${SEARCH_SHORTCUT}`}
            aria-haspopup="dialog"
            aria-controls="command-surface"
            aria-expanded={overlayMode ? overlayOpen === "command" : commandOpen}
            aria-keyshortcuts="Meta+K Control+K"
            title={`${SEARCH_PLACEHOLDER} (${SEARCH_SHORTCUT})`}
            onClick={actions.openCommands}
            className="command-bar flex h-7 max-w-sm min-w-[88px] flex-1 items-center gap-1.5 rounded-md border border-[var(--hairline)] bg-[var(--surface-sunk)] px-2 text-[length:var(--text-label,12px)] text-[var(--ink-muted)] transition-colors duration-[var(--duration-base,150ms)] ease-[var(--ease-standard,cubic-bezier(0.4,0,0.2,1))] hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--canvas)]"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="h-3.5 w-3.5 shrink-0 opacity-70"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="7" cy="7" r="4.5" />
              <path d="m10.5 10.5 3 3" />
            </svg>
            <span className="command-bar__label min-w-0 flex-1 truncate text-left @max-3xl:hidden">
              {SEARCH_PLACEHOLDER}
            </span>
            {/* The visible label and key are read together as the button's text, so the
                two nodes need a space between them to match the accessible name. */}
            {" "}
            <kbd className="command-bar__key hidden shrink-0 rounded-sm border border-[var(--hairline)] px-1 py-0.5 text-[length:var(--text-caption,11px)] @min-5xl:inline">
              {SEARCH_SHORTCUT}
            </kbd>
          </button>
        }
        sync={
          <SyncPill
            situation={sync.situation}
            label={sync.label}
            tooltip={sync.tooltip}
            aria-expanded={sync.open}
            {...(syncPanelId === undefined ? {} : { "aria-controls": syncPanelId })}
            onClick={(event) => actions.toggleSync(event.currentTarget)}
          />
        }
        {...(settingsAction === undefined
          ? {}
          : {
              controls: (
                <IconButton
                  label="Settings"
                  onClick={(event) => settingsAction(event.currentTarget)}
                >
                  {"\u2699"}
                </IconButton>
              ),
            })}
      />
      {overlayMode ? null : (
        <NewTabPicker
          open={pickOpen}
          packs={pickerPacks(picker)}
          screens={pickerScreens(picker)}
          openDocuments={pickerOpenDocuments(picker)}
          onClose={() => setPickOpen(false)}
          onOpenPack={chooseAction(actions.picker.openPack)}
          onOpenDocument={chooseAction(actions.picker.openDocument)}
          onNewDocument={chooseAction(actions.picker.newDocument)}
          onOpenScreen={chooseAction(actions.picker.openScreen)}
          onNewScreen={chooseAction(actions.picker.newScreen)}
          onOpenSettings={chooseAction((section) => actions.settings(section))}
        />
      )}
    </>
  );
}
