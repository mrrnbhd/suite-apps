import type { MenuSlotAction } from "@suite/contracts";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppMark } from "../AppMark.js";
import { SyncPill, type SyncSituation } from "../menu/SyncPill.js";
import { HostTabBar, type HostTab, type HostTabBarProps } from "./HostTabBar.js";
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
  readonly toggleSync: () => void;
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
  actions,
}: HostMenuBarProps) {
  const [pickOpen, setPickOpen] = useState(false);
  const [picker, setPicker] = useState<HostMenuBarPickerData | null>(null);
  const lastOpen = useRef(0);

  const openPickerView = useCallback(async () => {
    setPickOpen(true);
    try {
      setPicker(await actions.picker.load());
    } catch {
      // A host that cannot answer still shows the picker's own Screens and actions.
      setPicker(null);
    }
  }, [actions]);

  useEffect(() => {
    if (openPicker === undefined || openPicker === 0 || openPicker === lastOpen.current) return;
    lastOpen.current = openPicker;
    void openPickerView();
  }, [openPicker, openPickerView]);

  return (
    <>
      <HostTabBar
        tabs={tabs}
        activeTabId={activeTabId}
        onActivate={actions.activate}
        onClose={actions.close}
        onTabMenu={actions.tabMenu}
        onNewTab={actions.newTab}
        mark={mark}
        onHome={actions.home}
        homeLabel={homeLabel}
        {...(pack === undefined ? {} : { pack })}
        {...(packKey === undefined ? {} : { packKey })}
        search={
          <button
            type="button"
            data-testid="command-bar"
            data-handbook-region="command-bar"
            aria-label={`${SEARCH_PLACEHOLDER} ${SEARCH_SHORTCUT}`}
            aria-haspopup="dialog"
            aria-controls="command-surface"
            aria-expanded={commandOpen}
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
            onClick={actions.toggleSync}
          />
        }
      />
      <NewTabPicker
        open={pickOpen}
        packs={pickerPacks(picker)}
        screens={pickerScreens(picker)}
        openDocuments={pickerOpenDocuments(picker)}
        onClose={() => setPickOpen(false)}
        onOpenPack={actions.picker.openPack}
        onOpenDocument={actions.picker.openDocument}
        onNewDocument={actions.picker.newDocument}
        onOpenScreen={actions.picker.openScreen}
        onNewScreen={() => {
          setPickOpen(false);
          actions.picker.newScreen();
        }}
        onOpenSettings={(section) => {
          setPickOpen(false);
          actions.settings(section);
        }}
      />
    </>
  );
}
