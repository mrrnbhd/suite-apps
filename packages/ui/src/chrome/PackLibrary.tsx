import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { Modal } from "../Modal.js";
import { PackCard } from "./PackCard.js";
import { formatBytes, PackInstallProgress } from "./PackInstallProgress.js";
import { hasPackMark, PackMark } from "./PackMark.js";
import { PackRecord } from "./PackRecord.js";
import { matchesPackQuery, type PackAppView, packApps } from "./packView.js";
import type {
  CataloguePackRow,
  PackInstallProgress as PackInstallProgressValue,
  PackRow,
} from "./types.js";

export { formatBytes };

/** The Settings breakpoint where the record shares the surface with the list. */
const NARROW = "(max-width: 767px)";

function useMedia(queryText: string): boolean {
  const [matches, setMatches] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.(queryText).matches === true,
  );
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia === undefined)
      return;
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

function appMark(app: PackAppView) {
  return hasPackMark(app.id) ? <PackMark id={app.id} size="lg" /> : undefined;
}

/**
 * The pack library, as the Ledger.
 *
 * Settings keeps the same card Home draws, in a row density, and the selected app's
 * record beside it. The host owns every row and every action; this surface owns only
 * the search word, the selected app and whether an action is running.
 */
export interface PackLibraryProps {
  readonly packs: readonly PackRow[];
  readonly catalogue: readonly CataloguePackRow[];
  /** The host's whole catalogue is non-empty, even when every id is installed. */
  readonly cataloguePresent: boolean;
  /** Which source the catalogue is showing, in a sentence the host can print. */
  readonly catalogueSource: string;
  readonly refusalLabel?: (entry: CataloguePackRow) => string;
  readonly query: string;
  readonly onQuery: (query: string) => void;
  /** The apps whose tab is open now, so the record can say Open or restart. */
  readonly openPackIds?: readonly string[];
  readonly onOpenPack: (id: string) => void;
  readonly onInstallPack: (
    id: string,
    version: string,
  ) => Promise<unknown> | unknown;
  readonly onReaskConsent: (packId: string, capability: string) => void;
  readonly onUninstallPack: (id: string, version: string) => void;
  readonly onAddPack: () => Promise<unknown> | unknown;
  readonly onRotateKey: () => Promise<unknown> | unknown;
  readonly onAddRevocation: () => Promise<unknown> | unknown;
  readonly onError?: (error: unknown) => void;
  readonly installProgress?: (
    packId: string,
  ) => PackInstallProgressValue | null;
  readonly focusSignal?: number;
  /** Select this app and put focus on its record. The toast's Details uses it. */
  readonly focusPackId?: string | null;
}

export function PackLibrary({
  packs,
  catalogue,
  cataloguePresent,
  catalogueSource,
  refusalLabel,
  query,
  onQuery,
  openPackIds,
  onOpenPack,
  onInstallPack,
  onReaskConsent,
  onUninstallPack,
  onAddPack,
  onRotateKey,
  onAddRevocation,
  onError,
  installProgress,
  focusSignal,
  focusPackId,
}: PackLibraryProps) {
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
    () => packApps(packs, catalogue, openPackIds),
    [packs, catalogue, openPackIds],
  );
  const visible = useMemo(
    () => apps.filter((app) => matchesPackQuery(app, query)),
    [apps, query],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const selected =
    selectedId === null
      ? null
      : (visible.find((app) => app.id === selectedId) ?? null);

  useEffect(() => {
    if (focusSignal === undefined) return;
    search.current?.focus();
  }, [focusSignal]);

  // A toast names one app: select it once, then get out of the way so a later press can
  // choose another row. The first row opens on a wide surface; a phone starts on the list.
  useEffect(() => {
    if (focusPackId === null || focusPackId === undefined) return;
    if (appliedFocus.current === focusPackId) return;
    if (!apps.some((app) => app.id === focusPackId)) return;
    appliedFocus.current = focusPackId;
    focusPending.current = true;
    if (!visible.some((app) => app.id === focusPackId)) onQuery("");
    setSelectedId(focusPackId);
  }, [apps, focusPackId, onQuery, visible]);

  useEffect(() => {
    if (
      focusPackId !== null &&
      focusPackId !== undefined &&
      appliedFocus.current === focusPackId
    ) {
      return;
    }
    if (selectedId !== null && apps.some((app) => app.id === selectedId))
      return;
    setSelectedId(narrow ? null : (visible[0]?.id ?? null));
  }, [apps, focusPackId, narrow, selectedId, visible]);

  useEffect(() => {
    if (!focusPending.current || selected?.id !== focusPackId) return;
    focusPending.current = false;
    if (narrow) recordHeading.current?.focus();
    else record.current?.focus();
  }, [focusPackId, narrow, selected?.id]);

  const perform = (
    id: string,
    action: () => Promise<unknown> | unknown,
  ): void => {
    if (busy !== null) return;
    setBusy(id);
    void Promise.resolve(action())
      .catch((error: unknown) => onError?.(error))
      .finally(() => setBusy(null));
  };

  const install = (app: PackAppView): void => {
    perform(app.id, () => onInstallPack(app.id, app.update ?? app.version));
  };

  const remove = (app: PackAppView, version: string): void => {
    perform(app.id, () => onUninstallPack(app.id, version));
  };

  const actionFor = (app: PackAppView): ReactNode => {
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
            failed
              ? `Retry ${app.name} install`
              : `Install v${app.version} for ${app.name}`
          }
          onClick={() => install(app)}
        >
          {failed ? "Retry" : `Install v${app.version}`}
        </Button>
      );
    }
    if (app.status === "unavailable") {
      return (
        <Button
          variant="secondary"
          size="sm"
          disabled
          aria-label={`Cannot install ${app.name}`}
        >
          {app.catalogue === null
            ? "Cannot install"
            : (refusalLabel?.(app.catalogue) ?? "Cannot install")}
        </Button>
      );
    }
    return null;
  };

  const details = (app: PackAppView): ReactNode => (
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
      app.denials.length === 0
        ? undefined
        : `${app.denials[0]?.label ?? "A permission"} is off.`;
    return (
      <PackCard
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
        {...(progress === null
          ? {}
          : { progress: <PackInstallProgress progress={progress} /> })}
        action={actionFor(app)}
        details={details(app)}
        onSelect={() => setSelectedId(app.id)}
      />
    );
  });

  return (
    <div
      className={cx("pack-ledger", narrow && "is-narrow")}
      data-testid="pack-library"
    >
      <div className="pack-ledger-index">
        <label className="pack-ledger-search">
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

        <div className="pack-ledger-head">
          <h2>Packs</h2>
          <span className="count">{countLabel(apps.length)}</span>
        </div>

        <div className="pack-ledger-rows">
          {visible.length === 0 ? (
            <div className="pack-ledger-empty">
              {query.trim().length > 0 ? (
                <p>{`No app matches “${query.trim()}”.`}</p>
              ) : (
                <>
                  <h3>No apps yet</h3>
                  <p>
                    Open a signed .suiteminiapp file to add one. This device has no
                    catalogue, so there is nothing to browse.
                  </p>
                  <Button
                    variant="primary"
                    disabled={busy !== null}
                    onClick={() => perform("add", onAddPack)}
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

        <div className="pack-ledger-foot">
          <div className="pack-ledger-foot-row">
            {apps.length === 0 ? null : (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy !== null}
                onClick={() => perform("add", onAddPack)}
              >
                Add from a file…
              </Button>
            )}
            <details className="pack-trust">
              <summary>Publisher trust…</summary>
              <div className="pack-trust-rows">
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
          <p className="pack-ledger-source">
            {cataloguePresent
              ? catalogueSource
              : "No catalogue is configured on this device."}
          </p>
        </div>
      </div>

      {selected === null ? (
        <aside className="pack-ledger-record" aria-label="App record">
          <div className="pack-ledger-record-empty">
            <p>
              {apps.length === 0
                ? "Nothing to show yet. Install an app to see its publisher, key and permissions."
                : "Select an app to see its publisher, key and permissions here."}
            </p>
          </div>
        </aside>
      ) : (
        <aside
          className="pack-ledger-record"
          aria-label="App record"
          ref={record}
          tabIndex={-1}
        >
          <PackRecord
            app={selected}
            busy={busy === selected.id}
            {...(selected.catalogue === null
              ? {}
              : (() => {
                  const label = refusalLabel?.(selected.catalogue);
                  return label === undefined ? {} : { refusalLabel: label };
                })())}
            onOpen={onOpenPack}
            onInstall={(id, version) =>
              perform(id, () => onInstallPack(id, version))
            }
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
          className="host-chrome pack-ledger-sheet max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:max-h-[88vh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none"
        >
          <PackRecord
            app={selected}
            busy={busy === selected.id}
            headingRef={recordHeading}
            {...(selected.catalogue === null
              ? {}
              : (() => {
                  const label = refusalLabel?.(selected.catalogue);
                  return label === undefined ? {} : { refusalLabel: label };
                })())}
            onOpen={onOpenPack}
            onInstall={(id, version) =>
              perform(id, () => onInstallPack(id, version))
            }
            onUninstall={(_id, version) => remove(selected, version)}
            onReaskConsent={onReaskConsent}
            onClose={() => setSelectedId(null)}
          />
        </Modal>
      )}
    </div>
  );
}
