import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { Modal } from "../Modal.js";
import { menuKeyDown } from "../menu/menuKeys.js";
import { EDGE, FOCUS_RING, INK, MOTION, SURFACE } from "../tokens.js";
import { MiniappCard } from "./MiniappCard.js";
import { MiniappInstallProgress } from "./MiniappInstallProgress.js";
import { hasMiniappMark, MiniappMark } from "./MiniappMark.js";
import { MiniappRecord } from "./MiniappRecord.js";
import { type MiniappAppView, matchesMiniappQuery, miniappApps } from "./miniappView.js";
import type {
  CatalogueMiniappRow,
  MiniappInstallProgress as MiniappInstallProgressValue,
  MiniappRow,
} from "./types.js";

/**
 * Home's one app grid.
 *
 * The widget body used to be the whole miniapp library, so a person saw an
 * installed list and a catalogue list beside it. Here each app is one tile,
 * whatever state it is in: installed opens it, a newer version offers one
 * update, and an app that is not installed opens its catalogue preview with
 * Install. The technical record lives in Details, reachable from the tile's
 * own menu.
 *
 * The component takes the same rows the library takes and stays superapp-neutral:
 * it resolves the state, the mark and the copy from an app id, and every
 * install, open and removal is a callback into the superapp. Desk and Go mount it
 * without teaching either superapp a miniapp id.
 */

export type HomeApp = MiniappAppView;
export const homeApps = miniappApps;

function appMark(app: MiniappAppView, size: "md" | "lg"): ReactNode {
  return hasMiniappMark(app.id) ? <MiniappMark id={app.id} size={size} /> : undefined;
}

const MENU_BOX =
  "fixed z-50 min-w-[200px] overflow-hidden rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xl)] starting:scale-95 starting:opacity-0 motion-safe:transition-[opacity,transform] motion-safe:duration-[var(--duration-fast,100ms)] motion-safe:ease-[var(--ease-standard,cubic-bezier(0.4,0,0.2,1))]";
const MENU_ROW =
  "flex w-full items-center rounded-md px-2 py-1.5 text-left text-[length:var(--text-label,12px)] text-[var(--ink-muted)] outline-none hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)] disabled:opacity-40";

interface TileMenuRow {
  readonly key: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly run: () => void;
}

/** The tile's own menu: a pressed-sibling of the card, never a child of its button. */
function TileMenu({
  name,
  rows,
}: {
  readonly name: string;
  readonly rows: readonly TileMenuRow[];
}) {
  const trigger = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  const place = useCallback(() => {
    const box = trigger.current?.getBoundingClientRect();
    if (box === undefined) return;
    setAt({
      left: Math.max(8, Math.min(box.right - 200, window.innerWidth - 208)),
      top: box.bottom + 4,
    });
  }, []);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setAt(null);
    if (returnFocus) trigger.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[role='menuitem']:not([disabled])")?.focus();

    const onPointerDown = (event: PointerEvent) => {
      const inside =
        trigger.current?.contains(event.target as Node) === true ||
        menu.current?.contains(event.target as Node) === true;
      if (!inside) close(false);
    };
    const onReposition = () => place();
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [close, open, place]);

  const label = `Actions for ${name}`;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => {
          if (!open) place();
          setOpen(!open);
        }}
        className={cx(
          "tile-menu-trigger flex h-6 w-6 items-center justify-center rounded-sm text-[length:var(--text-body,13px)] text-[var(--ink-muted)] hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)]",
          MOTION,
          FOCUS_RING,
        )}
      >
        <span aria-hidden="true">{"\u22ef"}</span>
      </button>
      {open && at !== null
        ? createPortal(
            <div
              ref={menu}
              role="menu"
              aria-label={label}
              className={MENU_BOX}
              style={{ left: at.left, top: at.top }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  close(true);
                  return;
                }
                menuKeyDown(event);
              }}
            >
              {rows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  role="menuitem"
                  disabled={row.disabled === true}
                  onClick={() => {
                    close(false);
                    row.run();
                  }}
                  className={cx(MENU_ROW, MOTION, FOCUS_RING)}
                >
                  {row.label}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export interface MiniappHomeGridProps {
  /** Installed apps, from the superapp, in the superapp's own order. */
  readonly miniapps: readonly MiniappRow[];
  /** Catalogue rows. An entry whose id is also installed never draws a second tile. */
  readonly catalogue: readonly CatalogueMiniappRow[];
  readonly query: string;
  readonly onQuery: (query: string) => void;
  /** The apps whose tab is open right now, so the record can say Open or restart. */
  readonly openMiniappIds?: readonly string[];
  /** An installed app: launch it. */
  readonly onOpen: (id: string) => void;
  /** Install or update through the superapp; the version says which. */
  readonly onInstall: (id: string, version: string) => Promise<unknown> | unknown;
  readonly onUninstall: (id: string, version: string) => void;
  readonly onReaskConsent: (miniappId: string, capability: string) => void;
  /** A sentence for a refused entry's disabled action; the superapp owns the words. */
  readonly refusalLabel?: (entry: CatalogueMiniappRow) => string;
  /** Choose a `.suiteminiapp` the device already holds. Omitted, no file action is drawn. */
  readonly onAddMiniapp?: () => Promise<unknown> | unknown;
  readonly onError?: (error: unknown) => void;
  /** The stage a miniapp install is at, by id; absent when that miniapp is not installing. */
  readonly installProgress?: (miniappId: string) => MiniappInstallProgressValue | null;
  /** Increments when the person asks for the app search; only a Screen passes it. */
  readonly focusSignal?: number;
  readonly "data-testid"?: string;
}

export function MiniappHomeGrid({
  miniapps,
  catalogue,
  query,
  onQuery,
  openMiniappIds,
  onOpen,
  onInstall,
  onUninstall,
  onReaskConsent,
  refusalLabel,
  onAddMiniapp,
  onError,
  installProgress,
  focusSignal,
  "data-testid": testId = "miniapp-home-grid",
}: MiniappHomeGridProps): ReactNode {
  const search = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (focusSignal === undefined) return;
    search.current?.focus();
  }, [focusSignal]);

  const apps = miniappApps(miniapps, catalogue, openMiniappIds);
  const visible = apps.filter((app) => matchesMiniappQuery(app, query));
  const selected = selectedId === null ? null : (apps.find((app) => app.id === selectedId) ?? null);

  const perform = (id: string, action: () => Promise<unknown> | unknown) => {
    if (busy !== null) return;
    setBusy(id);
    void Promise.resolve(action())
      .catch((error: unknown) => onError?.(error))
      .finally(() => setBusy(null));
  };

  const install = (app: MiniappAppView) => {
    perform(app.id, () => onInstall(app.id, app.version));
  };

  const update = (app: MiniappAppView) => {
    const version = app.update ?? app.version;
    perform(app.id, () => onInstall(app.id, version));
  };

  const remove = (app: MiniappAppView) => {
    perform(app.id, () => onUninstall(app.id, app.version));
  };

  const primary = (app: MiniappAppView): (() => void) => {
    if (busy === app.id) return () => {};
    if (app.status === "installed") return () => onOpen(app.id);
    if (app.status === "update") return () => update(app);
    return () => setSelectedId(app.id);
  };

  const rows = (app: MiniappAppView): readonly TileMenuRow[] => {
    const menu: TileMenuRow[] = [
      { key: "details", label: "Details", run: () => setSelectedId(app.id) },
    ];
    if (app.status === "available" || app.status === "unavailable") {
      const entry = app.catalogue;
      menu.push({
        key: "install",
        label: app.installable
          ? `Install v${app.version}`
          : ((entry === null ? undefined : refusalLabel?.(entry)) ?? "Cannot install"),
        disabled: !app.installable || busy === app.id,
        run: () => install(app),
      });
    }
    if (app.installed !== null && app.installed.source === "installed") {
      menu.push({
        key: "uninstall",
        label: "Uninstall",
        disabled: busy === app.id,
        run: () => remove(app),
      });
    }
    if (app.denials.length > 0) {
      menu.push({
        key: "permissions",
        label: "Review permissions",
        run: () => setSelectedId(app.id),
      });
    }
    return menu;
  };

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid={testId}>
      <label className="block min-w-0">
        <span className="sr-only">Search apps</span>
        <input
          ref={search}
          type="search"
          placeholder="Search apps…"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            onQuery("");
          }}
          className={cx(
            "h-[var(--control-height,2.25rem)] w-full rounded-lg border px-[var(--control-padding-x,0.75rem)] text-[length:var(--text-body,13px)]",
            EDGE.strong,
            SURFACE.sunk,
            INK.base,
            FOCUS_RING,
          )}
        />
      </label>

      {visible.length === 0 ? (
        <p className={cx("m-0 text-[length:var(--text-label,12px)]", INK.muted)}>
          {query.trim().length > 0
            ? `No app matches “${query.trim()}”.`
            : "No apps are installed or available yet. Add one from the catalogue or a signed file."}
        </p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-3">
          {visible.map((app) => {
            const mark = appMark(app, "lg");
            const progress = installProgress?.(app.id) ?? null;
            const failed = progress?.stage === "failed";
            const action = failed ? (
              <Button
                size="sm"
                variant="primary"
                disabled={busy === app.id}
                aria-label={`Retry ${app.name} ${app.status === "update" ? "update" : "install"}`}
                onClick={() => (app.status === "update" ? update(app) : install(app))}
              >
                Retry
              </Button>
            ) : app.status === "update" ? (
              <Button
                size="sm"
                variant="primary"
                disabled={busy === app.id}
                aria-label={`Update ${app.name} to v${app.update ?? app.version}`}
                onClick={() => update(app)}
              >
                Update
              </Button>
            ) : app.status === "available" ? (
              <Button
                size="sm"
                variant="primary"
                disabled={busy === app.id || !app.installable}
                aria-label={
                  app.installable
                    ? `Install v${app.version} for ${app.name}`
                    : `Cannot install ${app.name}`
                }
                onClick={() => install(app)}
              >
                {app.installable ? `Install v${app.version}` : "Cannot install"}
              </Button>
            ) : undefined;
            return (
              <MiniappCard
                key={app.id}
                name={app.name}
                {...(app.description === null ? {} : { description: app.description })}
                {...(mark === undefined ? {} : { mark })}
                status={app.status}
                version={`v${app.version}${app.update === null ? "" : ` → v${app.update}`}`}
                {...(app.denials.length === 0
                  ? {}
                  : {
                      note: `${app.denials[0]?.label ?? "A permission"} is off.`,
                    })}
                {...(progress === null
                  ? {}
                  : { progress: <MiniappInstallProgress progress={progress} /> })}
                {...(action === undefined ? {} : { action })}
                details={
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Details for ${app.name}`}
                    onClick={() => setSelectedId(app.id)}
                  >
                    Details
                  </Button>
                }
                menu={<TileMenu name={app.name} rows={rows(app)} />}
                onSelect={primary(app)}
              />
            );
          })}
        </div>
      )}

      {onAddMiniapp === undefined ? null : (
        <div>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy !== null}
            onClick={() => perform("add", onAddMiniapp)}
          >
            Add from a file…
          </Button>
        </div>
      )}

      <Modal
        open={selected !== null}
        onClose={() => setSelectedId(null)}
        label={selected === null ? "App details" : `${selected.name} details`}
        size="lg"
        className="superapp-chrome"
      >
        {selected === null ? null : (
          <MiniappRecord
            app={selected}
            busy={busy === selected.id}
            {...(selected.catalogue === null
              ? {}
              : (() => {
                  const label = refusalLabel?.(selected.catalogue);
                  return label === undefined ? {} : { refusalLabel: label };
                })())}
            onOpen={onOpen}
            onInstall={onInstall}
            onUninstall={onUninstall}
            onReaskConsent={onReaskConsent}
            onClose={() => setSelectedId(null)}
          />
        )}
      </Modal>
    </div>
  );
}
