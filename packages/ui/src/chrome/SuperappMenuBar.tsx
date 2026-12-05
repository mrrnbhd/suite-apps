import type { MenuSlotAction } from "@suite/miniapp/contracts";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { IconButton } from "../IconButton.js";
import { SyncPill, type SyncSituation } from "../menu/SyncPill.js";
import {
  type NewTabMiniapp,
  NewTabPicker,
  type NewTabScreen,
  type OpenDocumentRef,
} from "./NewTabPicker.js";
import { SuiteMark } from "./SuiteMark.js";
import {
  overlayAnchorOf,
  type SuperappBarOverlayAnchor,
  type SuperappBarOverlayRequest,
  type SuperappTab,
  SuperappTabBar,
  type SuperappTabBarProps,
} from "./SuperappTabBar.js";

/** The relay as the shared pill names it, plus whether its panel is open. */
export interface SuperappMenuBarSync {
  readonly situation: SyncSituation;
  readonly label: string;
  readonly tooltip: string;
  readonly open: boolean;
}

/** One document a miniapp lists in the picker. `openedAt` is epoch milliseconds or null. */
export interface SuperappMenuBarPickerDocument {
  readonly id: string;
  readonly name: string;
  readonly openedAt: number | null;
}

/** A miniapp in the picker. `documents` is null when the miniapp declares none. */
export interface SuperappMenuBarPickerMiniapp {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly noun: { readonly singular: string; readonly plural: string } | null;
  readonly documents: readonly SuperappMenuBarPickerDocument[] | null;
  readonly unavailable: boolean;
}

/** A Screen in the picker. */
export interface SuperappMenuBarPickerScreen {
  readonly id: string;
  readonly name: string;
}

/** What the picker asks the superapp for when it opens. */
export interface SuperappMenuBarPickerData {
  readonly miniapps: readonly SuperappMenuBarPickerMiniapp[];
  readonly screens: readonly SuperappMenuBarPickerScreen[];
  readonly openDocuments: readonly { readonly miniappId: string; readonly documentId: string }[];
}

/**
 * A bar surface the superapp draws in its own overlay.
 *
 * The two menus are the tab strip's; the picker is this bar's, because the superapp's
 * new-tab action arrives here as a request. The payload is rows, never a document or a
 * path.
 */
export type SuperappMenuBarOverlayRequest =
  | SuperappBarOverlayRequest
  | {
      readonly kind: "new-tab";
      readonly trigger: string;
      readonly anchor: SuperappBarOverlayAnchor;
      readonly data: SuperappMenuBarPickerData;
    };

/** Everything the superapp bar asks its superapp to do. */
export interface SuperappMenuBarActions {
  readonly activate: (id: string) => void;
  readonly close: (id: string) => void;
  /** The superapp's context menu for one tab: Set as Home, Reload, Close. */
  readonly tabMenu: (id: string) => void;
  readonly newTab: () => void;
  readonly home: () => void;
  /** Open the superapp Settings surface, optionally on one section. */
  readonly settings: (section?: string) => void;
  readonly openCommands: () => void;
  /** The pill hands over its own element so the superapp can restore focus to it. */
  readonly toggleSync: (trigger: HTMLElement) => void;
  /**
   * Open the superapp's Settings surface from the bar's own control.
   *
   * Optional on purpose: a superapp without a Settings surface draws no control rather than a
   * disabled one. This is separate from `settings`, which the picker and the tab menu use
   * to land on one section. The trigger element is handed over so the superapp can pass it back
   * to the surface and focus returns to this control when Settings closes.
   */
  readonly openSettings?: (trigger: HTMLElement) => void;
  /** Send a press on the miniapp's zones back to the miniapp that published them. */
  readonly miniappMenuAction: (action: MenuSlotAction) => void;
  readonly picker: {
    readonly load: () => Promise<SuperappMenuBarPickerData>;
    readonly openMiniapp: (id: string) => void;
    readonly openDocument: (miniappId: string, documentId: string) => void;
    readonly newDocument: (miniappId: string) => void;
    readonly openScreen: (id: string) => void;
    readonly newScreen: () => void;
  };
}

export interface SuperappMenuBarProps {
  readonly tabs: readonly SuperappTab[];
  readonly activeTabId: string | null;
  readonly sync: SuperappMenuBarSync;
  /** The Command Surface is a superapp-owned dialog; the trigger reports its state. */
  readonly commandOpen: boolean;
  /** The active miniapp's published material, or undefined for none. */
  readonly miniapp?: SuperappTabBarProps["miniapp"];
  readonly miniappKey?: string;
  /** Increments when main asks for the picker; the bar opens it once. */
  readonly openPicker?: number;
  /**
   * The id of the superapp's sync panel, when it has one.
   *
   * `SyncPill` points at it with `aria-controls`. A superapp without a sync surface (Go) omits
   * the prop rather than pointing at a Desk DOM id that is not on the page.
   */
  readonly syncPanelId?: string;
  /** The suite mark; the shared default is the Suite icon and wordmark. */
  readonly mark?: ReactNode;
  readonly homeLabel?: string;
  /**
   * Tells the superapp when a chrome popover that can extend below the bar opens or closes.
   *
   * The picker's dialog and the bar's own menus are HTML drawn over the page when a superapp
   * draws them inline; such a superapp hides its native miniapp while one is up. Desk uses
   * `onOverlay` instead, so this callback is the failed-overlay fallback's signal. The
   * default does nothing, which is right for a superapp whose miniapps live inside the page.
   */
  readonly onPopoverChange?: (open: boolean) => void;
  /**
   * Draw the bar's menus and the new-tab picker in the superapp's overlay.
   *
   * Present on Desk, whose miniapps are native views above this page. Absent on Go, which
   * keeps the inline popovers because its miniapps are iframes inside the page.
   */
  readonly onOverlay?: (request: SuperappMenuBarOverlayRequest) => void;
  /** Which overlay the superapp currently has open. */
  readonly overlayOpen?: "tab-switch" | "miniapp-fold" | "new-tab" | "command" | null;
  readonly actions: SuperappMenuBarActions;
}

const SEARCH_PLACEHOLDER = "Search or run a command";
const SEARCH_SHORTCUT =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/u.test(navigator.platform)
    ? "Cmd K"
    : "Ctrl K";

const DEFAULT_MARK = (
  <span className="flex items-center gap-2">
    <SuiteMark />
    <span>Suite</span>
  </span>
);

function pickerMiniapps(data: SuperappMenuBarPickerData | null): readonly NewTabMiniapp[] {
  return (data?.miniapps ?? []).map((miniapp) => ({
    id: miniapp.id,
    name: miniapp.name,
    unavailable: miniapp.unavailable,
    ...(miniapp.description === null ? {} : { description: miniapp.description }),
    ...(miniapp.noun === null ? {} : { noun: miniapp.noun }),
    ...(miniapp.documents === null
      ? {}
      : {
          documents: miniapp.documents.map((document) => ({
            id: document.id,
            name: document.name,
            ...(document.openedAt === null ? {} : { openedAt: document.openedAt }),
          })),
        }),
  }));
}

function pickerScreens(data: SuperappMenuBarPickerData | null): readonly NewTabScreen[] {
  return (data?.screens ?? []).map((screen) => ({ id: screen.id, name: screen.name }));
}

function pickerOpenDocuments(data: SuperappMenuBarPickerData | null): readonly OpenDocumentRef[] {
  return data?.openDocuments ?? [];
}

/**
 * The superapp's one bar: the window controls, the tab strip, the miniapp's row and the new-tab picker.
 *
 * It owns only the picker's open state and the picker data it loaded; the superapp keeps the tab
 * list, the active id, the relay, the miniapp's material and every action. A press is a callback
 * into the superapp, so Desk and Go mount the same bar over their own model.
 */
export function SuperappMenuBar({
  tabs,
  activeTabId,
  sync,
  commandOpen,
  miniapp,
  miniappKey,
  openPicker,
  syncPanelId,
  mark = DEFAULT_MARK,
  homeLabel = "Suite Home",
  onPopoverChange,
  onOverlay,
  overlayOpen = null,
  actions,
}: SuperappMenuBarProps) {
  const overlayMode = onOverlay !== undefined;
  const [pickOpen, setPickOpen] = useState(false);
  const [barPopover, setBarPopover] = useState(false);
  const [picker, setPicker] = useState<SuperappMenuBarPickerData | null>(null);
  const lastOpen = useRef(0);

  /**
   * The bar has two popover owners: the tab strip's own menus and this picker.
   *
   * The superapp is told about the union, once, so it never has to know which one is up, and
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
      let data: SuperappMenuBarPickerData | null = null;
      try {
        data = await actions.picker.load();
      } catch {
        // A superapp that cannot answer still gets the picker's own Screens and actions.
      }
      onOverlay({
        kind: "new-tab",
        trigger: "new-tab",
        anchor: overlayAnchorOf(
          document.querySelector<HTMLElement>('[data-overlay-trigger="new-tab"]'),
        ),
        data: data ?? { miniapps: [], screens: [], openDocuments: [] },
      });
      return;
    }
    setPickOpen(true);
    try {
      setPicker(await actions.picker.load());
    } catch {
      // A superapp that cannot answer still shows the picker's own Screens and actions.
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
   * A close that is only a state update reaches the superapp a render later, after the action
   * has already activated the tab it opens. A superapp that hid its miniapp for the dialog would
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
      <SuperappTabBar
        tabs={tabs}
        activeTabId={activeTabId}
        onActivate={actions.activate}
        onClose={actions.close}
        onTabMenu={actions.tabMenu}
        onNewTab={overlayMode ? () => void openPickerView() : actions.newTab}
        mark={mark}
        onHome={actions.home}
        homeLabel={homeLabel}
        {...(miniapp === undefined ? {} : { miniapp })}
        {...(miniappKey === undefined ? {} : { miniappKey })}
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
                two nodes need a space between them to match the accessible name. */}{" "}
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
          miniapps={pickerMiniapps(picker)}
          screens={pickerScreens(picker)}
          openDocuments={pickerOpenDocuments(picker)}
          onClose={() => setPickOpen(false)}
          onOpenMiniapp={chooseAction(actions.picker.openMiniapp)}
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
