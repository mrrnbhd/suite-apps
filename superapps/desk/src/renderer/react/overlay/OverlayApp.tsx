import type { CommandOutcome, MiniappInstallProgress } from "@suite/miniapp/contracts";
import {
  type BackupSummaryView,
  type ChromeTheme,
  type CommandInvokeResult,
  type CommandListingView,
  type CommandScopeView,
  type CommandSearchView,
  CommandSurface,
  type CommandSurfaceSource,
  type MiniappInstallNotice,
  type MiniappLibraryProps,
  MiniappSettings,
  type MiniappSettingsDataProps,
  type MiniappSettingsSection,
  MiniappToast,
  type NewTabDocument,
  type NewTabMiniapp,
  NewTabPicker,
  type NewTabScreen,
  type ThemeChoice,
} from "@suite/ui/chrome";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  OverlayAction,
  OverlayClosedMessage,
  OverlayDescriptor,
  OverlayFoldGroup,
  OverlayFoldRow,
  OverlayRelayView,
  OverlaySettingsPayload,
  OverlaySyncPayload,
  OverlayTabRow,
  PickerData,
} from "../../../shared.js";
import { EMPTY_RELAY, SyncPanel } from "../chrome/SyncPanel.js";
import type { OverlayApi } from "./bridge.js";

/**
 * The overlay page: exactly one bar surface over the miniapps.
 *
 * The chrome sends a descriptor, this page draws it, and the person's answer goes back
 * as one action. The page owns the scrim, click-away, Escape and the focus trap. It has
 * no document state, no superapp state and no miniapp data beyond the rows the chrome already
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

/** Everything a Tab press can land on inside a surface, including the library search. */
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Keep Tab inside the surface.
 *
 * The bar menus have three rows and Settings has a search box, so one selector covers
 * both: focus wraps at each end and never reaches the miniapp underneath.
 */
function focusables(panel: HTMLElement | null): HTMLElement[] {
  if (panel === null) return [];
  return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (item) => item.closest("[hidden]") === null,
  );
}

function trapTab(event: globalThis.KeyboardEvent, panel: HTMLElement | null): void {
  if (event.key !== "Tab" || panel === null) return;
  const items = focusables(panel);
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
  const items = focusables(panel);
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
  if (descriptor.kind === "settings") {
    return <SettingsSurface key={descriptor.trigger} descriptor={descriptor} api={api} />;
  }
  if (descriptor.kind === "sync") {
    return <SyncSurface key={descriptor.trigger} descriptor={descriptor} api={api} />;
  }
  if (descriptor.kind === "command") {
    return <CommandSurfacePanel key={descriptor.trigger} descriptor={descriptor} api={api} />;
  }

  return (
    <MenuSurface
      key={`${descriptor.kind}:${descriptor.trigger}:${descriptor.anchor.x}:${descriptor.anchor.y}`}
      descriptor={descriptor}
      api={api}
    />
  );
}

/**
 * Escape and Tab for a full surface.
 *
 * The bar menus also close on a press outside their row; Settings draws its own backdrop
 * and the sync panel adds a scrim, so both can use this one dismissal rule.
 */
function useSurfaceKeys(panel: RefObject<HTMLElement | null>, onEscape: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        onEscape();
        return;
      }
      trapTab(event, panel.current);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [onEscape, panel]);
}

/**
 * Tab, Mod+K and the non-input Escape for the Command Surface.
 *
 * The shared surface owns Escape while its input has focus and closes through the one
 * `onClose`. This page must not close a second time or prevent the keystroke that the
 * input is already handling, so it only steps in when focus is elsewhere. The overlay
 * view owns focus while the surface is open, so the chrome page never sees Mod+K; this
 * capture handler is where the same shortcut closes the surface. Tab keeps wrapping
 * inside the surface either way.
 */
function useCommandKeys(panel: RefObject<HTMLElement | null>, onDismiss: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onDismiss();
        return;
      }
      if (event.key === "Escape") {
        const target = event.target;
        if (target instanceof HTMLElement && target.closest("#command-query") !== null) return;
        event.preventDefault();
        onDismiss();
        return;
      }
      trapTab(event, panel.current);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [onDismiss, panel]);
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
      miniapps={pickerMiniapps(descriptor.payload)}
      screens={pickerScreens(descriptor.payload)}
      openDocuments={descriptor.payload.openDocuments}
      onClose={() => void api.closed("escape")}
      onOpenMiniapp={(id) => choose({ type: "open-miniapp", miniappId: id })}
      onOpenDocument={(miniappId, documentId) =>
        choose({ type: "open-document", miniappId, documentId })
      }
      onNewDocument={(miniappId) => choose({ type: "new-document", miniappId })}
      onOpenScreen={(id) => choose({ type: "open-screen", screenId: id })}
      onNewScreen={() => choose({ type: "new-screen" })}
      onOpenSettings={(section) =>
        choose({ type: "open-settings", ...(section === undefined ? {} : { section }) })
      }
    />
  );
}

/**
 * The Settings surface over the miniapp.
 *
 * The shared `MiniappSettings` draws from the descriptor's display rows; section, theme and
 * library choices go back through `api.action`, and the chrome applies them with the
 * handlers the inline surface already used. The page keeps only what a person toggled in
 * this visit, so a fresh descriptor can replace the rows without losing the search word.
 */
function SettingsSurface({
  descriptor,
  api,
}: {
  readonly descriptor: Extract<OverlayDescriptor, { kind: "settings" }>;
  readonly api: OverlayApi;
}): ReactNode {
  const payload: OverlaySettingsPayload = descriptor.payload;
  const panel = useRef<HTMLDivElement | null>(null);
  const [section, setSection] = useState<MiniappSettingsSection>(payload.section);
  const [theme, setTheme] = useState<ChromeTheme>(payload.theme);
  const [query, setQuery] = useState("");
  const [focusMiniappId, setFocusMiniappId] = useState<string | null>(
    payload.focusMiniappId ?? null,
  );
  const [installNotices, setInstallNotices] = useState<readonly MiniappInstallNotice[]>([]);
  const seenInstall = useRef<number | null>(payload.installNotice?.at ?? null);
  const lastInstallAt = useRef(0);
  /** The stage each catalogue install the chrome started has reached, by miniapp id. */
  const [installProgress, setInstallProgress] = useState<
    ReadonlyMap<string, MiniappInstallProgress>
  >(() => new Map());
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [backupSelection, setBackupSelection] = useState<{
    readonly token: string;
    readonly name: string;
    readonly summary: BackupSummaryView | null;
  } | null>(null);

  useEffect(() => setSection(payload.section), [payload.section]);
  useEffect(() => setTheme(payload.theme), [payload.theme]);
  useEffect(() => {
    if (payload.focusMiniappId === undefined || payload.focusMiniappId === null) return;
    setFocusMiniappId(payload.focusMiniappId);
  }, [payload.focusMiniappId]);

  // One toast for a batch, not one per app. A later batch replaces it and starts its own
  // six seconds; the overlay never stacks two live regions.
  useEffect(() => {
    const notice = payload.installNotice ?? null;
    if (notice === null || notice.at === seenInstall.current) return;
    seenInstall.current = notice.at;
    const now = Date.now();
    setInstallNotices((current) =>
      current.length > 0 && now - lastInstallAt.current < 1_500 ? [...current, notice] : [notice],
    );
    lastInstallAt.current = now;
  }, [payload.installNotice]);

  // Settings stays open through an install, so the visible library shows the same stage
  // the chrome page received. A finished or cancelled row is removed; a failed one stays.
  useEffect(() => {
    return api.onInstallProgress((update) => {
      setInstallProgress((current) => {
        if (update.progress === null || update.progress.stage === "done") {
          if (!current.has(update.miniappId)) return current;
          const next = new Map(current);
          next.delete(update.miniappId);
          return next;
        }
        const next = new Map(current);
        next.set(update.miniappId, update.progress);
        return next;
      });
    });
  }, [api]);

  const installProgressFor = useCallback(
    (miniappId: string): MiniappInstallProgress | null => installProgress.get(miniappId) ?? null,
    [installProgress],
  );

  const close = useCallback(
    (reason: OverlayClosedMessage["reason"]) => {
      void api.closed(reason);
    },
    [api],
  );
  useSurfaceKeys(panel, () => close("escape"));

  const chooseSection = (next: MiniappSettingsSection): void => {
    setSection(next);
    void api.action({ type: "settings-section", section: next });
  };

  const chooseTheme = (choice: ThemeChoice): void => {
    setTheme((current) => ({
      ...current,
      preset: choice.preset,
      source: choice.mode,
      density: choice.density,
    }));
    void api.action({ type: "settings-theme", choice });
  };

  const library: MiniappLibraryProps = {
    miniapps: payload.library.miniapps,
    catalogue: payload.library.catalogue,
    cataloguePresent: payload.library.cataloguePresent,
    catalogueSource: payload.library.catalogueSource,
    // The chrome resolved each refusal's sentence; rebuild the function here so the
    // shared library keeps its one prop and the overlay names no superapp helper.
    refusalLabel: (entry) => payload.library.refusalLabels[entry.id] ?? "Cannot install",
    query,
    onQuery: setQuery,
    onOpenMiniapp: (id) => void api.action({ type: "open-miniapp", miniappId: id }),
    onInstallMiniapp: (id, version) =>
      api.action({ type: "settings-install", miniappId: id, version }),
    onReaskConsent: (miniappId, capability) =>
      void api.action({ type: "settings-reask-consent", miniappId, capability }),
    onUninstallMiniapp: (id, version) =>
      void api.action({ type: "settings-uninstall", miniappId: id, version }),
    onAddMiniapp: () => api.action({ type: "settings-add-miniapp" }),
    onRotateKey: () => api.action({ type: "settings-rotate-publisher" }),
    onAddRevocation: () => api.action({ type: "settings-import-revocation" }),
    installProgress: installProgressFor,
    ...(payload.library.openMiniappIds === undefined
      ? {}
      : { openMiniappIds: payload.library.openMiniappIds }),
  };

  const failure = (error: unknown, fallback: string): string =>
    error instanceof Error ? error.message : fallback;

  const backupData: MiniappSettingsDataProps = {
    busy: backupBusy,
    notice: backupNotice,
    selected:
      backupSelection === null
        ? null
        : { name: backupSelection.name, summary: backupSelection.summary },
    onExport: (passphrase) => {
      setBackupBusy(true);
      setBackupNotice(null);
      void api
        .backupExport(passphrase)
        .then((result) => {
          setBackupBusy(false);
          if (result.message !== null) setBackupNotice(result.message);
        })
        .catch((error: unknown) => {
          setBackupBusy(false);
          setBackupNotice(failure(error, "The backup could not be written."));
        });
    },
    onChooseRestore: () => {
      setBackupNotice(null);
      setBackupBusy(true);
      void api
        .backupChoose()
        .then((selection) => {
          setBackupBusy(false);
          if (selection === null) return;
          setBackupSelection({ token: selection.token, name: selection.name, summary: null });
        })
        .catch((error: unknown) => {
          setBackupBusy(false);
          setBackupNotice(failure(error, "The backup file could not be chosen."));
        });
    },
    onInspect: (passphrase) => {
      const selection = backupSelection;
      if (selection === null) return;
      setBackupBusy(true);
      setBackupNotice(null);
      void api
        .backupInspect(selection.token, passphrase)
        .then((result) => {
          setBackupBusy(false);
          if (!result.ok) {
            setBackupNotice(result.message);
            return;
          }
          setBackupSelection((current) =>
            current === null ? null : { ...current, summary: result.summary },
          );
        })
        .catch((error: unknown) => {
          setBackupBusy(false);
          setBackupNotice(failure(error, "The backup could not be opened."));
        });
    },
    onRestore: ({ passphrase, includeIdentity, confirmReplace }) => {
      const selection = backupSelection;
      if (selection === null) return;
      setBackupBusy(true);
      setBackupNotice(null);
      void api
        .backupRestore({
          token: selection.token,
          passphrase,
          includeIdentity,
          confirmReplace,
        })
        .then((result) => {
          setBackupBusy(false);
          setBackupNotice(result.message);
        })
        .catch((error: unknown) => {
          setBackupBusy(false);
          setBackupNotice(failure(error, "The backup could not be restored."));
        });
    },
    onCancelRestore: () => {
      setBackupSelection(null);
      setBackupNotice(null);
    },
    resetBusy,
    resetNotice,
    onReset: () => {
      setResetBusy(true);
      setResetNotice(null);
      void api
        .reset()
        .then((result) => {
          if (result.ok) return;
          setResetBusy(false);
          setResetNotice(result.message);
        })
        .catch((error: unknown) => {
          setResetBusy(false);
          setResetNotice(failure(error, "The Suite data could not be cleared."));
        });
    },
  };

  return (
    <div
      ref={panel}
      onPointerDown={(event) => {
        // A press anywhere outside the dialog closes it, including the band above the
        // backdrop. A press on the backdrop itself is the shared surface's own close.
        if (!(event.target instanceof Element)) return;
        if (event.target.closest("#settings-surface") !== null) return;
        close("click-away");
      }}
    >
      <MiniappSettings
        open
        section={section}
        theme={theme}
        themeChoices={payload.themeChoices}
        screens={payload.screens}
        library={library}
        data={backupData}
        focusMiniappId={focusMiniappId}
        toast={
          <MiniappToast
            notices={installNotices}
            placement="dialog"
            onDetails={(notice) => {
              chooseSection("miniapps");
              setFocusMiniappId(notice.id);
              setInstallNotices([]);
            }}
            onDismiss={() => setInstallNotices([])}
          />
        }
        onSection={chooseSection}
        onClose={() => close("close")}
        onSetTheme={chooseTheme}
        onOpenScreen={(screenId) => void api.action({ type: "settings-open-screen", screenId })}
        onSetHomeScreen={(screenId) => void api.action({ type: "settings-set-home", screenId })}
      />
    </div>
  );
}

/**
 * The sync panel over the miniapp.
 *
 * It draws the shared panel and a scrim, starts and stops the relay through the chrome's
 * own handler, and closes on Escape, a press outside or its close control. The relay view
 * is the same one the inline panel received.
 */
function SyncSurface({
  descriptor,
  api,
}: {
  readonly descriptor: Extract<OverlayDescriptor, { kind: "sync" }>;
  readonly api: OverlayApi;
}): ReactNode {
  const payload: OverlaySyncPayload = descriptor.payload;
  const panel = useRef<HTMLDivElement | null>(null);
  const [relay, setRelay] = useState<OverlayRelayView>(payload.relay);

  useEffect(() => setRelay(payload.relay), [payload.relay]);

  const close = useCallback(
    (reason: OverlayClosedMessage["reason"]) => {
      void api.closed(reason);
    },
    [api],
  );
  useSurfaceKeys(panel, () => close("escape"));

  useEffect(() => {
    // The primary relay control is a better landing place than the close button, but a
    // disabled one falls back to whatever the panel offers first.
    const action = panel.current?.querySelector<HTMLElement>(
      "#sync-start:not([disabled]), #sync-stop:not([disabled])",
    );
    (action ?? focusables(panel.current)[0])?.focus();
  }, []);

  return (
    <div
      data-testid="overlay-scrim"
      className="overlay-scrim"
      onPointerDown={(event) => {
        if (!(event.target instanceof Node)) return;
        if (panel.current?.contains(event.target) === true) return;
        close("click-away");
      }}
    >
      <div
        ref={panel}
        data-testid="overlay-sync"
        className="overlay-sync-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Sync relay"
      >
        <SyncPanel
          view={{ relay: { ...EMPTY_RELAY, ...relay }, visible: true }}
          onStart={() => void api.action({ type: "sync-start" })}
          onStop={() => void api.action({ type: "sync-stop" })}
          onClose={() => close("close")}
        />
      </div>
    </div>
  );
}

/**
 * The Command Surface over the miniapp.
 *
 * The shared surface draws its own full-window backdrop and owns what was typed. This
 * page only supplies a stable source adapter: every request goes through the one
 * validated overlay channel to main, which owns discovery, consent, ranking, recency and
 * every provider call. The adapter never reads `window` and never catches: a rejected
 * call becomes the surface's own message.
 */
function CommandSurfacePanel({
  descriptor,
  api,
}: {
  readonly descriptor: Extract<OverlayDescriptor, { kind: "command" }>;
  readonly api: OverlayApi;
}): ReactNode {
  const panel = useRef<HTMLDivElement | null>(null);
  const reason = useRef<OverlayClosedMessage["reason"]>("escape");

  const source = useMemo<CommandSurfaceSource>(
    () => ({
      list: (query, mode, miniappId, scope) =>
        api.command({ method: "list", query, mode, miniappId, scope }) as Promise<
          CommandListingView | undefined
        >,
      search: (query, scope) =>
        api.command({ method: "search", query, scope }) as Promise<CommandSearchView | undefined>,
      items: (miniappId, scopeId, limit) =>
        api.command({ method: "items", miniappId, scopeId, limit }) as Promise<
          CommandScopeView | undefined
        >,
      invoke: (command, text) =>
        api.command({
          method: "invoke",
          commandId: command.id,
          scope: command.scope || "global",
          text,
        }) as Promise<CommandInvokeResult>,
      capture: (miniappId, scopeId, text) =>
        api.command({ method: "capture", miniappId, scopeId, text }) as Promise<
          CommandOutcome | undefined
        >,
      openItem: (miniappId, scopeId, itemId) =>
        api.command({ method: "open-item", miniappId, scopeId, itemId }) as Promise<
          CommandOutcome | undefined
        >,
      openHit: (hit) => api.command({ method: "open-hit", link: hit.open }),
      clearRecents: () =>
        api.command({ method: "clear-recents" }) as Promise<CommandListingView | undefined>,
    }),
    [api],
  );

  const close = useCallback(() => {
    void api.closed(reason.current);
  }, [api]);
  const dismiss = useCallback(() => {
    // Escape and Mod+K are dismissals; a press on the close control or the backdrop
    // keeps its own reason through `close`.
    reason.current = "escape";
    void api.closed("escape");
  }, [api]);
  useCommandKeys(panel, dismiss);

  return (
    <div
      ref={panel}
      onPointerDownCapture={(event) => {
        // The surface has one close callback; the reason is read from the press that
        // caused it so a click-away and the close control do not report Escape.
        const target = event.target;
        if (target instanceof Element && target.closest("#command-close") !== null) {
          reason.current = "close";
        } else if (target instanceof Element && target.id === "command-surface") {
          reason.current = "click-away";
        } else {
          reason.current = "escape";
        }
      }}
    >
      <CommandSurface
        open
        activeMiniappId={descriptor.payload.activeMiniappId}
        source={source}
        onClose={close}
      />
    </div>
  );
}

function MenuSurface({
  descriptor,
  api,
}: {
  readonly descriptor: Extract<OverlayDescriptor, { kind: "tab-switch" | "miniapp-fold" }>;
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
      // The superapp hides the overlay first and delivers the action on the close message,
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
  const onClick = (): void => onChoose({ type: "miniapp-menu", action: row.action });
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

function pickerMiniapps(data: PickerData): readonly NewTabMiniapp[] {
  return data.miniapps.map((miniapp) => ({
    id: miniapp.id,
    name: miniapp.name,
    unavailable: miniapp.unavailable,
    ...(miniapp.description === null ? {} : { description: miniapp.description }),
    ...(miniapp.noun === null ? {} : { noun: miniapp.noun }),
    ...(miniapp.documents === null
      ? {}
      : {
          documents: miniapp.documents.map(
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
