import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { menuKeyDown } from "../menu/menuKeys.js";
import { Modal } from "../Modal.js";
import { EDGE, FOCUS_RING, INK, MOTION, SURFACE } from "../tokens.js";
import { PackCard, type PackStatus } from "./PackCard.js";
import { formatBytes, PackInstallProgress } from "./PackInstallProgress.js";
import { hasPackMark, PackMark } from "./PackMark.js";
import type {
  CataloguePackRow,
  PackInstallProgress as PackInstallProgressValue,
  PackRow,
} from "./types.js";

/**
 * Home's one app grid.
 *
 * The widget body used to be the whole pack library, so a person saw an
 * installed list and a catalogue list beside it. Here each app is one tile,
 * whatever state it is in: installed opens it, a newer version offers one
 * update, and an app that is not installed opens its catalogue preview with
 * Install. The technical record lives in Details, reachable from the tile's
 * own menu.
 *
 * The component takes the same rows the library takes and stays host-neutral:
 * it resolves the state, the mark and the copy from an app id, and every
 * install, open and removal is a callback into the host. Desk and Go mount it
 * without teaching either host a pack id.
 */

/** One merged app, whatever its state. Exactly one of `installed`/`catalogue` is set. */
interface HomeApp {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly version: string;
  readonly status: PackStatus;
  readonly installed: PackRow | null;
  readonly catalogue: CataloguePackRow | null;
  readonly update: string | null;
  readonly installable: boolean;
  readonly refusal: string | null;
  readonly capabilities: readonly string[];
  readonly publisher: PackRow["publisher"];
  readonly sizeBytes: number;
  readonly denials: readonly PackRow["denials"][number][];
}

function installedApp(pack: PackRow, entry: CataloguePackRow | undefined): HomeApp {
  return {
    id: pack.id,
    name: pack.name,
    description: pack.description ?? entry?.description ?? null,
    version: pack.version,
    status: pack.update === null ? "installed" : "update",
    installed: pack,
    catalogue: entry ?? null,
    update: pack.update?.version ?? null,
    installable: true,
    refusal: entry?.refusal ?? null,
    capabilities: pack.capabilities,
    publisher: pack.publisher,
    sizeBytes: entry?.sizeBytes ?? 0,
    denials: pack.denials,
  };
}

function catalogueApp(entry: CataloguePackRow): HomeApp {
  const unavailable = !entry.trusted || entry.platform.state === "unavailable";
  return {
    id: entry.id,
    name: entry.name,
    description: entry.description,
    version: entry.version,
    status: unavailable ? "unavailable" : "available",
    installed: null,
    catalogue: entry,
    update: null,
    installable: !unavailable,
    refusal:
      entry.refusal ??
      (entry.platform.state === "unavailable" ? entry.platform.reason : null),
    capabilities: entry.capabilities,
    publisher: entry.publisher,
    sizeBytes: entry.sizeBytes,
    denials: [],
  };
}

/**
 * Merge the two host lists into one row per app.
 *
 * The installed row wins, because it is the app a person already has. The
 * catalogue row is kept beside it when the host still lists it, so Details can
 * name a refusal or an archive size. A catalogue entry for an installed id is
 * dropped rather than drawn as a second tile.
 */
export function homeApps(
  packs: readonly PackRow[],
  catalogue: readonly CataloguePackRow[],
): readonly HomeApp[] {
  const entries = new Map(catalogue.map((entry) => [entry.id, entry]));
  const merged = new Map<string, HomeApp>();
  for (const pack of packs) merged.set(pack.id, installedApp(pack, entries.get(pack.id)));
  for (const entry of catalogue) {
    if (!merged.has(entry.id)) merged.set(entry.id, catalogueApp(entry));
  }
  return [...merged.values()];
}

function matchesQuery(app: HomeApp, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return true;
  return `${app.name} ${app.id} ${app.description ?? ""}`.toLowerCase().includes(needle);
}

function statusSentence(app: HomeApp): string {
  if (app.status === "update") {
    return `Installed v${app.version} · update to v${app.update ?? "a newer version"}`;
  }
  if (app.status === "installed") return `Installed · v${app.version}`;
  if (app.status === "unavailable") return "Not available on this host";
  return `Available · v${app.version}`;
}

function appMark(app: HomeApp, size: "md" | "lg"): ReactNode {
  return hasPackMark(app.id) ? <PackMark id={app.id} size={size} /> : undefined;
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
          "flex h-6 w-6 items-center justify-center rounded-sm text-[length:var(--text-body,13px)] text-[var(--ink-muted)] hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)]",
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

export interface PackHomeGridProps {
  /** Installed apps, from the host, in the host's own order. */
  readonly packs: readonly PackRow[];
  /** Catalogue rows. An entry whose id is also installed never draws a second tile. */
  readonly catalogue: readonly CataloguePackRow[];
  readonly query: string;
  readonly onQuery: (query: string) => void;
  /** An installed app: launch it. */
  readonly onOpen: (id: string) => void;
  /** Install or update through the host; the version says which. */
  readonly onInstall: (id: string, version: string) => Promise<unknown> | unknown;
  readonly onUninstall: (id: string, version: string) => void;
  readonly onReaskConsent: (packId: string, capability: string) => void;
  /** A sentence for a refused entry's disabled action; the host owns the words. */
  readonly refusalLabel?: (entry: CataloguePackRow) => string;
  /** Choose a `.suitepack` the device already holds. Omitted, no file action is drawn. */
  readonly onAddPack?: () => Promise<unknown> | unknown;
  readonly onError?: (error: unknown) => void;
  /** The stage a pack install is at, by id; absent when that pack is not installing. */
  readonly installProgress?: (packId: string) => PackInstallProgressValue | null;
  /** Increments when the person asks for the app search; only a Screen passes it. */
  readonly focusSignal?: number;
  readonly "data-testid"?: string;
}

export function PackHomeGrid({
  packs,
  catalogue,
  query,
  onQuery,
  onOpen,
  onInstall,
  onUninstall,
  onReaskConsent,
  refusalLabel,
  onAddPack,
  onError,
  installProgress,
  focusSignal,
  "data-testid": testId = "pack-home-grid",
}: PackHomeGridProps): ReactNode {
  const search = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (focusSignal === undefined) return;
    search.current?.focus();
  }, [focusSignal]);

  const apps = homeApps(packs, catalogue);
  const visible = apps.filter((app) => matchesQuery(app, query));
  const selected = selectedId === null ? null : (apps.find((app) => app.id === selectedId) ?? null);

  const perform = (id: string, action: () => Promise<unknown> | unknown) => {
    if (busy !== null) return;
    setBusy(id);
    void Promise.resolve(action())
      .catch((error: unknown) => onError?.(error))
      .finally(() => setBusy(null));
  };

  const install = (app: HomeApp) => {
    perform(app.id, () => onInstall(app.id, app.version));
  };

  const update = (app: HomeApp) => {
    const version = app.update ?? app.version;
    perform(app.id, () => onInstall(app.id, version));
  };

  const remove = (app: HomeApp) => {
    perform(app.id, () => onUninstall(app.id, app.version));
  };

  const primary = (app: HomeApp): (() => void) => {
    if (busy === app.id) return () => {};
    if (app.status === "installed") return () => onOpen(app.id);
    if (app.status === "update") return () => update(app);
    return () => setSelectedId(app.id);
  };

  const rows = (app: HomeApp): readonly TileMenuRow[] => {
    const menu: TileMenuRow[] = [
      { key: "details", label: "Details", run: () => setSelectedId(app.id) },
    ];
    if (app.status === "available" || app.status === "unavailable") {
      const entry = app.catalogue;
      menu.push({
        key: "install",
        label: app.installable
          ? `Install v${app.version}`
          : (entry === null ? undefined : refusalLabel?.(entry)) ?? "Cannot install",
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
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-3">
          {visible.map((app) => {
            const mark = appMark(app, "lg");
            const progress = installProgress?.(app.id) ?? null;
            return (
              <PackCard
                key={app.id}
                name={app.name}
                {...(app.description === null ? {} : { description: app.description })}
                {...(mark === undefined ? {} : { mark })}
                status={app.status}
                version={`v${app.version}`}
                {...(progress === null
                  ? {}
                  : { progress: <PackInstallProgress progress={progress} /> })}
                menu={<TileMenu name={app.name} rows={rows(app)} />}
                onSelect={primary(app)}
              />
            );
          })}
        </div>
      )}

      {onAddPack === undefined ? null : (
        <div>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy !== null}
            onClick={() => perform("add", onAddPack)}
          >
            Add from a file…
          </Button>
        </div>
      )}

      <Modal
        open={selected !== null}
        onClose={() => setSelectedId(null)}
        label={selected === null ? "App details" : `${selected.name} details`}
        header={
          selected === null ? null : (
            <div className="flex items-start gap-3">
              {appMark(selected, "md")}
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[length:var(--text-title,15px)] text-[var(--ink)]">
                  {selected.name}
                </h2>
                <p className={cx("mt-0.5 text-[length:var(--text-caption,11px)]", INK.muted)}>
                  {statusSentence(selected)}
                </p>
              </div>
            </div>
          )
        }
        footer={
          selected === null ? null : (
            <div className="flex flex-wrap items-center gap-2">
              {selected.status === "available" ? (
                <Button
                  variant="primary"
                  disabled={busy !== null}
                  onClick={() => install(selected)}
                >
                  {`Install v${selected.version}`}
                </Button>
              ) : selected.status === "update" ? (
                <Button
                  variant="primary"
                  disabled={busy !== null}
                  onClick={() => update(selected)}
                >
                  {`Update to v${selected.update ?? selected.version}`}
                </Button>
              ) : selected.status === "unavailable" ? (
                <Button variant="primary" disabled>
                  {selected.catalogue === null
                    ? "Cannot install"
                    : (refusalLabel?.(selected.catalogue) ?? "Cannot install")}
                </Button>
              ) : null}
              {selected.installed !== null && selected.installed.source === "installed" ? (
                <Button
                  variant="danger"
                  disabled={busy !== null}
                  onClick={() => remove(selected)}
                >
                  Uninstall
                </Button>
              ) : null}
            </div>
          )
        }
      >
        {selected === null ? null : (
          <div className={cx("flex flex-col gap-4 text-[length:var(--text-body,13px)]", INK.muted)}>
            {selected.description === null ? null : <p className="m-0">{selected.description}</p>}
            {selected.refusal === null ? null : (
              <p className="m-0 rounded-md border border-[var(--hairline)] bg-[var(--surface-sunk)] p-3 text-[length:var(--text-label,12px)]">
                {selected.refusal}
              </p>
            )}
            <dl className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[length:var(--text-caption,11px)]">
              <dt className={INK.faint}>Version</dt>
              <dd>{selected.version}</dd>
              <dt className={INK.faint}>State</dt>
              <dd>{statusSentence(selected)}</dd>
              {selected.publisher === null ? null : (
                <>
                  <dt className={INK.faint}>Publisher</dt>
                  <dd className="break-words">
                    {`${selected.publisher.id} · key ${selected.publisher.fingerprint}`}
                  </dd>
                </>
              )}
              <dt className={INK.faint}>Capabilities</dt>
              <dd>{selected.capabilities.length === 0 ? "none" : selected.capabilities.join(", ")}</dd>
              {selected.sizeBytes > 0 ? (
                <>
                  <dt className={INK.faint}>Download</dt>
                  <dd>{formatBytes(selected.sizeBytes)}</dd>
                </>
              ) : null}
            </dl>
            {selected.denials.length === 0 ? null : (
              <div className="flex flex-col gap-2">
                {selected.denials.map((denial) => (
                  <div key={denial.capability} className="flex flex-wrap items-center gap-2">
                    <p className="m-0 flex-1 text-[length:var(--text-label,12px)]">
                      {`You denied ${denial.label}.`}
                    </p>
                    <Button
                      size="sm"
                      onClick={() => onReaskConsent(selected.id, denial.capability)}
                    >
                      {`Ask again about ${denial.label}`}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
