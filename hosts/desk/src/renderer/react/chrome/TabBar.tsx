import type { MenuSlotAction } from "@suite/contracts";
import { AppMark, SyncPill } from "@suite/ui";
import { HostTabBar, NewTabPicker, packMenuZones } from "@suite/ui/chrome";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PickerData } from "../../../shared.js";
import { type HostBarSnapshot, syncPresentation, toHostPack, toHostTabs } from "../state.js";
import "../chrome.css";

export { colorFor } from "../state.js";

/**
 * The host tab strip.
 *
 * It owns only the picker's open state and the picker data it loaded. The host's tabs,
 * relay and pack material arrive as a snapshot; every press is a callback into the page,
 * which keeps the state and calls the bridge.
 */
export interface PickerBridge {
  readonly load: () => Promise<PickerData>;
  readonly openPack: (id: string) => void;
  readonly openDocument: (packId: string, documentId: string) => void;
  readonly newDocument: (packId: string) => void;
  readonly openScreen: (id: string) => void;
  readonly newScreen: () => void;
}

export interface TabBarActions {
  readonly activate: (id: string) => void;
  readonly close: (id: string) => void;
  /** The host's context menu for one tab: Set as Home, Reload, Close. */
  readonly tabMenu: (id: string) => void;
  /** A new tab is the picker: which surface, and which document inside it. */
  readonly newTab: () => void;
  readonly home: () => void;
  readonly picker: PickerBridge;
  /** Open the host Settings surface, optionally on one section. */
  readonly settings: (section?: string) => void;
  readonly openCommands: () => void;
  readonly toggleSync: () => void;
  /** Send a press on the pack's zones back to the pack that published them. */
  readonly packMenuAction: (action: MenuSlotAction) => void;
}

const SEARCH_PLACEHOLDER = "Search or run a command";
const SEARCH_SHORTCUT =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/u.test(navigator.platform)
    ? "Cmd K"
    : "Ctrl K";

export interface TabBarProps {
  readonly snapshot: HostBarSnapshot;
  readonly actions: TabBarActions;
  /** Increments when main asks for the picker; the bar opens it once. */
  readonly openPicker?: number;
}

export function TabBar({ snapshot, actions, openPicker }: TabBarProps) {
  const sync = syncPresentation(snapshot.relay);
  const [pickOpen, setPickOpen] = useState(false);
  const [picker, setPicker] = useState<PickerData | null>(null);
  const lastOpen = useRef(0);

  // The active pack's zones. A pack that published nothing, or a Screen tab, leaves the
  // bar with only the host's own material: `toHostPack` returns undefined and the bar is
  // not given a pack at all, so no row is drawn for it. A pack that published only its
  // document name still gets a row.
  const pack = toHostPack(packMenuZones(snapshot.packMenu, actions.packMenuAction));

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

  const packs = (picker?.packs ?? []).map((packView) => ({
    id: packView.id,
    name: packView.name,
    unavailable: packView.unavailable,
    ...(packView.description === null ? {} : { description: packView.description }),
    ...(packView.noun === null ? {} : { noun: packView.noun }),
    ...(packView.documents === null
      ? {}
      : {
          documents: packView.documents.map((document) => ({
            id: document.id,
            name: document.name,
            ...(document.openedAt === null ? {} : { openedAt: document.openedAt }),
          })),
        }),
  }));

  return (
    <>
      <HostTabBar
        tabs={toHostTabs(snapshot.tabs)}
        activeTabId={snapshot.activeTabId}
        onActivate={actions.activate}
        onClose={actions.close}
        onTabMenu={actions.tabMenu}
        onNewTab={actions.newTab}
        mark={
          <span className="flex items-center gap-2">
            <AppMark viewBox="0 0 24 24" paths={["M12 2 22 12 12 22 2 12z"]} />
            <span>Suite</span>
          </span>
        }
        onHome={actions.home}
        homeLabel="Home"
        {...(pack === undefined ? {} : { pack })}
        packKey={snapshot.activeTabId ?? "none"}
        search={
          <button
            type="button"
            data-testid="command-bar"
            data-handbook-region="command-bar"
            aria-label={`${SEARCH_PLACEHOLDER} ${SEARCH_SHORTCUT}`}
            aria-haspopup="dialog"
            aria-controls="command-surface"
            aria-expanded={snapshot.commandOpen}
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
            aria-expanded={snapshot.syncOpen}
            aria-controls="sync-panel"
            onClick={actions.toggleSync}
          />
        }
      />
      <NewTabPicker
        open={pickOpen}
        packs={packs}
        screens={(picker?.screens ?? []).map((screen) => ({
          id: screen.id,
          name: screen.name,
        }))}
        openDocuments={picker?.openDocuments ?? []}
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
