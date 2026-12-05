import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { Modal } from "../Modal.js";
import { MiniappCard } from "./MiniappCard.js";
import { formatBytes, MiniappInstallProgress } from "./MiniappInstallProgress.js";
import { hasMiniappMark, MiniappMark } from "./MiniappMark.js";
import { MiniappRecord } from "./MiniappRecord.js";
import { type MiniappAppView, matchesMiniappQuery, miniappApps } from "./miniappView.js";
import type {
  CatalogueMiniappRow,
  MiniappInstallProgress as MiniappInstallProgressValue,
  MiniappRow,
} from "./types.js";

export { formatBytes };

/** The Settings breakpoint where the record shares the surface with the list. */
const NARROW = "(max-width: 767px)";

function useMedia(queryText: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.(queryText).matches === true,
  );
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia === undefined) return;
    const query = window.matchMedia(queryText);
    const update = (): void => setMatches(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [queryText]);
  return matches;
}

function countLabel(total: number): string {
  return total === 0 ? "" : `${total} app${total === 1 ? "" : "s"}`;
}

function appMark(app: MiniappAppView) {
  return hasMiniappMark(app.id) ? <MiniappMark id={app.id} size="lg" /> : undefined;
}

/**
 * The miniapp library, as the Ledger.
 *
 * Settings keeps the same card Home draws, in a row density, and the selected app's
 * record beside it. The superapp owns every row and every action; this surface owns only
 * the search word, the selected app and whether an action is running.
 */
export interface MiniappLibraryProps {
  readonly miniapps: readonly MiniappRow[];
  readonly catalogue: readonly CatalogueMiniappRow[];
  /** The superapp's whole catalogue is non-empty, even when every id is installed. */
  readonly cataloguePresent: boolean;
  /** Which source the catalogue is showing, in a sentence the superapp can print. */
  readonly catalogueSource: string;
  readonly refusalLabel?: (entry: CatalogueMiniappRow) => string;
  readonly query: string;
  readonly onQuery: (query: string) => void;
  /** The apps whose tab is open now, so the record can say Open or restart. */
  readonly openMiniappIds?: readonly string[];
  readonly onOpenMiniapp: (id: string) => void;
  readonly onInstallMiniapp: (id: string, version: string) => Promise<unknown> | unknown;
  readonly onReaskConsent: (miniappId: string, capability: string) => void;
  readonly onUninstallMiniapp: (id: string, version: string) => void;
  readonly onAddMiniapp: () => Promise<unknown> | unknown;
  readonly onRotateKey: () => Promise<unknown> | unknown;
  readonly onAddRevocation: () => Promise<unknown> | unknown;
  readonly onError?: (error: unknown) => void;
  readonly installProgress?: (miniappId: string) => MiniappInstallProgressValue | null;
  readonly focusSignal?: number;
  /** Select this app and put focus on its record. The toast's Details uses it. */
  readonly focusMiniappId?: string | null;
}

export function MiniappLibrary({
  miniapps,
  catalogue,
  cataloguePresent,
  catalogueSource,
  refusalLabel,
  query,
  onQuery,
  openMiniappIds,
  onOpenMiniapp,
  onInstallMiniapp,
  onReaskConsent,
  onUninstallMiniapp,
  onAddMiniapp,
  onRotateKey,
  onAddRevocation,
  onError,
  installProgress,
  focusSignal,
  focusMiniappId,
}: MiniappLibraryProps) {
  const search = useRef<HTMLInputElement | null>(null);
  const record = useRef<HTMLDivElement | null>(null);
  const recordHeading = useRef<HTMLHeadingElement | null>(null);
  const focusPending = useRef(false);
  const appliedFocus = useRef<string | null>(null);
  const narrow = useMedia(NARROW);
  // The two-pane index is narrow at tablet width; the installed version and the
  // available one are both in the record, so the row keeps its name instead of an ellipsis.
  const tight = useMedia("(min-width: 768px) and (max-width: 1199px)");
  const apps = useMemo(
    () => miniappApps(miniapps, catalogue, openMiniappIds),
    [miniapps, catalogue, openMiniappIds],
  );
  const visible = useMemo(
    () => apps.filter((app) => matchesMiniappQuery(app, query)),
    [apps, query],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const selected =
    selectedId === null ? null : (visible.find((app) => app.id === selectedId) ?? null);

  useEffect(() => {
    if (focusSignal === undefined) return;
    search.current?.focus();
  }, [focusSignal]);

  // A toast names one app: select it once, then get out of the way so a later press can
  // choose another row. The first row opens on a wide surface; a phone starts on the list.
  useEffect(() => {
    if (focusMiniappId === null || focusMiniappId === undefined) return;
    if (appliedFocus.current === focusMiniappId) return;
    if (!apps.some((app) => app.id === focusMiniappId)) return;
    appliedFocus.current = focusMiniappId;
    focusPending.current = true;
    if (!visible.some((app) => app.id === focusMiniappId)) onQuery("");
    setSelectedId(focusMiniappId);
  }, [apps, focusMiniappId, onQuery, visible]);

  useEffect(() => {
    if (
      focusMiniappId !== null &&
      focusMiniappId !== undefined &&
      appliedFocus.current === focusMiniappId
    ) {
      return;
    }
    if (selectedId !== null && apps.some((app) => app.id === selectedId)) return;
    setSelectedId(narrow ? null : (visible[0]?.id ?? null));
  }, [apps, focusMiniappId, narrow, selectedId, visible]);

  useEffect(() => {
    if (!focusPending.current || selected?.id !== focusMiniappId) return;
    focusPending.current = false;
    if (narrow) recordHeading.current?.focus();
    else record.current?.focus();
  }, [focusMiniappId, narrow, selected?.id]);

  const perform = (id: string, action: () => Promise<unknown> | unknown): void => {
    if (busy !== null) return;
    setBusy(id);
    void Promise.resolve(action())
      .catch((error: unknown) => onError?.(error))
      .finally(() => setBusy(null));
  };

  const install = (app: MiniappAppView): void => {
    perform(app.id, () => onInstallMiniapp(app.id, app.update ?? app.version));
  };

  const remove = (app: MiniappAppView, version: string): void => {
    perform(app.id, () => onUninstallMiniapp(app.id, version));
  };

  const actionFor = (app: MiniappAppView): ReactNode => {
    const progress = installProgress?.(app.id) ?? null;
    const failed = progress?.stage === "failed";
    const disabled = busy === app.id || !app.installable;
    if (app.status === "update") {
      return (
        <Button
          variant="secondary"
          size="sm"
          disabled={disabled}
          aria-label={
            failed
              ? `Retry ${app.name} update`
              : `Update ${app.name} to v${app.update ?? app.version}`
          }
          onClick={() => install(app)}
        >
          {failed ? "Retry" : "Update"}
        </Button>
      );
    }
    if (app.status === "available") {
      return (
        <Button
          variant="secondary"
          size="sm"
          disabled={disabled}
          aria-label={
            failed ? `Retry ${app.name} install` : `Install v${app.version} for ${app.name}`
          }
          onClick={() => install(app)}
        >
          {failed ? "Retry" : `Install v${app.version}`}
        </Button>
      );
    }
    if (app.status === "unavailable") {
      return (
        <Button variant="secondary" size="sm" disabled aria-label={`Cannot install ${app.name}`}>
          {app.catalogue === null
            ? "Cannot install"
            : (refusalLabel?.(app.catalogue) ?? "Cannot install")}
        </Button>
      );
    }
    return null;
  };

  const details = (app: MiniappAppView): ReactNode => (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Details for ${app.name}`}
      onClick={() => setSelectedId(app.id)}
    >
      Details
    </Button>
  );

  const rows = visible.map((app) => {
    const mark = appMark(app);
    const progress = installProgress?.(app.id) ?? null;
    const note =
      app.denials.length === 0 ? undefined : `${app.denials[0]?.label ?? "A permission"} is off.`;
    return (
      <MiniappCard
        key={app.id}
        layout="row"
        name={app.name}
        {...(app.description === null ? {} : { description: app.description })}
        {...(mark === undefined ? {} : { mark })}
        status={app.status}
        {...(tight
          ? {}
          : {
              version: `v${app.version}${app.update === null ? "" : ` → v${app.update}`}`,
            })}
        selected={app.id === selectedId}
        {...(note === undefined ? {} : { note })}
        {...(progress === null ? {} : { progress: <MiniappInstallProgress progress={progress} /> })}
        action={actionFor(app)}
        details={details(app)}
        onSelect={() => setSelectedId(app.id)}
      />
    );
  });

  return (
    <div className={cx("miniapp-ledger", narrow && "is-narrow")} data-testid="miniapp-library">
      <div className="miniapp-ledger-index">
        <label className="miniapp-ledger-search">
          <span className="visually-hidden">Search apps</span>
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
          />
        </label>

        <div className="miniapp-ledger-head">
          <h2>Miniapps</h2>
          <span className="count">{countLabel(apps.length)}</span>
        </div>

        <div className="miniapp-ledger-rows">
          {visible.length === 0 ? (
            <div className="miniapp-ledger-empty">
              {query.trim().length > 0 ? (
                <p>{`No app matches “${query.trim()}”.`}</p>
              ) : (
                <>
                  <h3>No apps yet</h3>
                  <p>
                    Open a signed .suiteminiapp file to add one. This device has no catalogue, so
                    there is nothing to browse.
                  </p>
                  <Button
                    variant="primary"
                    disabled={busy !== null}
                    onClick={() => perform("add", onAddMiniapp)}
                  >
                    Add from a file…
                  </Button>
                </>
              )}
            </div>
          ) : (
            rows
          )}
        </div>

        <div className="miniapp-ledger-foot">
          <div className="miniapp-ledger-foot-row">
            {apps.length === 0 ? null : (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy !== null}
                onClick={() => perform("add", onAddMiniapp)}
              >
                Add from a file…
              </Button>
            )}
            <details className="miniapp-trust">
              <summary>Publisher trust…</summary>
              <div className="miniapp-trust-rows">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => perform("rotate", onRotateKey)}
                >
                  Rotate a key…
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => perform("revoke", onAddRevocation)}
                >
                  Add a revocation…
                </Button>
              </div>
            </details>
          </div>
          <p className="miniapp-ledger-source">
            {cataloguePresent ? catalogueSource : "No catalogue is configured on this device."}
          </p>
        </div>
      </div>

      {selected === null ? (
        <aside className="miniapp-ledger-record" aria-label="App record">
          <div className="miniapp-ledger-record-empty">
            <p>
              {apps.length === 0
                ? "Nothing to show yet. Install an app to see its publisher, key and permissions."
                : "Select an app to see its publisher, key and permissions here."}
            </p>
          </div>
        </aside>
      ) : (
        <aside className="miniapp-ledger-record" aria-label="App record" ref={record} tabIndex={-1}>
          <MiniappRecord
            app={selected}
            busy={busy === selected.id}
            {...(selected.catalogue === null
              ? {}
              : (() => {
                  const label = refusalLabel?.(selected.catalogue);
                  return label === undefined ? {} : { refusalLabel: label };
                })())}
            onOpen={onOpenMiniapp}
            onInstall={(id, version) => perform(id, () => onInstallMiniapp(id, version))}
            onUninstall={(_id, version) => remove(selected, version)}
            onReaskConsent={onReaskConsent}
          />
        </aside>
      )}

      {selected === null ? null : (
        <Modal
          open={narrow}
          onClose={() => setSelectedId(null)}
          label={`${selected.name} details`}
          size="lg"
          initialFocus={recordHeading}
          className="superapp-chrome miniapp-ledger-sheet max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:max-h-[88vh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none"
        >
          <MiniappRecord
            app={selected}
            busy={busy === selected.id}
            headingRef={recordHeading}
            {...(selected.catalogue === null
              ? {}
              : (() => {
                  const label = refusalLabel?.(selected.catalogue);
                  return label === undefined ? {} : { refusalLabel: label };
                })())}
            onOpen={onOpenMiniapp}
            onInstall={(id, version) => perform(id, () => onInstallMiniapp(id, version))}
            onUninstall={(_id, version) => remove(selected, version)}
            onReaskConsent={onReaskConsent}
            onClose={() => setSelectedId(null)}
          />
        </Modal>
      )}
    </div>
  );
}
