import { useEffect, useRef, useState } from "react";
import type { CataloguePackRow, PackRow } from "./types.js";

function countLabel(total: number, noun: string): string {
  return total === 0 ? "" : `${total} ${noun}${total === 1 ? "" : "s"}`;
}

/** The sentence a refused catalogue entry's disabled action carries. */
export function refusalActionLabel(entry: Pick<CataloguePackRow, "refusal">): string {
  const refusal = entry.refusal ?? "";

  // The refusal sentence wins over platform state: an entry can be both untrusted and
  // incompatible, and "publisher not trusted" is the reason that blocks it first.
  if (/not available on this host/i.test(refusal)) {
    return "Not available on this host";
  }
  if (/needs (?:host|pack contract)/i.test(refusal) || /newer Suite Desk/i.test(refusal)) {
    return "Needs a newer Suite Desk";
  }
  if (
    /publisher/i.test(refusal) ||
    /trust store/i.test(refusal) ||
    /not signed by/i.test(refusal)
  ) {
    return "Publisher not trusted";
  }
  return "Cannot install";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function matchesQuery(
  name: string,
  id: string,
  description: string | null,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return true;
  return `${name} ${id} ${description ?? ""}`.toLowerCase().includes(needle);
}

/**
 * The pack library, as a presentational surface.
 *
 * It draws the installed rows and the catalogue rows the host hands in and nothing else: the
 * host resolves the highest catalogue version, decides which update a pack may take and owns
 * every install, verification, consent answer and revocation. The component keeps only the
 * search word a person typed and whether a button is busy.
 */
export interface PackLibraryProps {
  readonly packs: readonly PackRow[];
  /** Catalogue rows for ids that are not installed, one row per app id. */
  readonly catalogue: readonly CataloguePackRow[];
  /** Which source the catalogue is showing, in a sentence the host can print. */
  readonly catalogueSource: string;
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly onOpenPack: (id: string) => void;
  readonly onInstallPack: (id: string, version: string) => Promise<unknown> | unknown;
  readonly onReaskConsent: (packId: string, capability: string) => void;
  readonly onUninstallPack: (id: string, version: string) => void;
  readonly onAddPack: () => Promise<unknown> | unknown;
  readonly onRotateKey: () => Promise<unknown> | unknown;
  readonly onAddRevocation: () => Promise<unknown> | unknown;
  /** A refusal becomes the host's notice; the surface never invents its own. */
  readonly onError?: (error: unknown) => void;
  /** Increments when the person asks for the pack search; only a Screen passes it. */
  readonly focusSignal?: number;
}

function useBusy(onError: ((error: unknown) => void) | undefined) {
  const [busy, setBusy] = useState(false);
  const perform = (action: () => Promise<unknown> | unknown): void => {
    setBusy(true);
    void Promise.resolve(action())
      .catch((error: unknown) => onError?.(error))
      .finally(() => setBusy(false));
  };
  return [busy, perform] as const;
}

function CardDisclosure({ publisher }: { readonly publisher: PackRow["publisher"] }) {
  if (!publisher) return null;
  return (
    <details className="card-details">
      <summary>More details</summary>
      <p className="card-publisher">
        Publisher {publisher.id} · key {publisher.fingerprint}
      </p>
    </details>
  );
}

/** A small action button that never lets a press reach the card behind it. */
function ActionButton({
  label,
  onClick,
  className,
  disabled,
  ariaLabel,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly className?: string;
  readonly disabled?: boolean;
  readonly ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      className={className === undefined ? "action" : `action ${className}`}
      disabled={disabled}
      aria-label={ariaLabel}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {label}
    </button>
  );
}

function InstalledTile({
  pack,
  onOpenPack,
  onInstallPack,
  onReaskConsent,
  onUninstallPack,
  onError,
}: {
  readonly pack: PackRow;
  readonly onOpenPack: PackLibraryProps["onOpenPack"];
  readonly onInstallPack: PackLibraryProps["onInstallPack"];
  readonly onReaskConsent: PackLibraryProps["onReaskConsent"];
  readonly onUninstallPack: PackLibraryProps["onUninstallPack"];
  readonly onError: PackLibraryProps["onError"];
}) {
  const [busy, perform] = useBusy(onError);
  const update = pack.update;
  const older = pack.olderVersions;
  const denials = pack.denials;

  const hasActions =
    update !== null || denials.length > 0 || older.length > 0 || pack.source === "installed";

  return (
    <div className="tile">
      <button
        type="button"
        className="card"
        title={`Open ${pack.name}`}
        onClick={() => onOpenPack(pack.id)}
      >
        <div className="card-top">
          <span className="card-dot" aria-hidden="true" style={{ background: pack.color }} />
          <span className="card-name">{pack.name}</span>
          {pack.source === "development" ? (
            <span className="pill pill-dev" title="Loaded from an unsigned development directory">
              dev
            </span>
          ) : update !== null ? (
            <span className="pill pill-update">update</span>
          ) : (
            <span className="pill pill-installed">installed</span>
          )}
          <span className="card-version">{`v${pack.version}`}</span>
        </div>
        <p className="card-description">{pack.description ?? "A sandboxed Suite pack."}</p>
        <div className="card-meta">
          {pack.capabilities.map((capability) => (
            <span key={capability} className="pill">
              {capability}
            </span>
          ))}
          {pack.capabilities.length === 0 ? <span className="pill">no capabilities</span> : null}
        </div>
        {denials.map((denial) => (
          <p key={denial.capability} className="card-warning">
            You denied {denial.label}. The host keeps that answer until you ask again.
          </p>
        ))}
      </button>

      <CardDisclosure publisher={pack.publisher} />

      {hasActions ? (
        <div className="tile-actions">
          {update !== null ? (
            <ActionButton
              label={`Update to v${update.version}`}
              className="action-primary"
              disabled={busy}
              onClick={() =>
                perform(() => onInstallPack(update.id, update.version))
              }
            />
          ) : null}
          {denials.map((denial) => (
            <ActionButton
              key={denial.capability}
              label={`Ask again about ${denial.label}`}
              onClick={() => onReaskConsent(pack.id, denial.capability)}
            />
          ))}
          {older.map((version) => (
            <ActionButton
              key={version}
              label={`Remove v${version}`}
              onClick={() => onUninstallPack(pack.id, version)}
            />
          ))}
          {pack.source === "installed" ? (
            <ActionButton
              label="Uninstall"
              className="action-danger"
              onClick={() => onUninstallPack(pack.id, pack.version)}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CatalogueTile({
  entry,
  onInstallPack,
  onError,
}: {
  readonly entry: CataloguePackRow;
  readonly onInstallPack: PackLibraryProps["onInstallPack"];
  readonly onError: PackLibraryProps["onError"];
}) {
  const [busy, perform] = useBusy(onError);
  const name = entry.name.length > 0 ? entry.name : entry.id;
  const labelled = !entry.trusted
    ? { className: "pill pill-refused", text: "refused" }
    : entry.platform.state === "unavailable"
      ? { className: "pill pill-refused", text: "unavailable" }
      : { className: "pill pill-available", text: "available" };
  const size = formatBytes(entry.sizeBytes);

  return (
    <div className="tile">
      <div className="card card-static">
        <div className="card-top">
          <span className="card-dot" aria-hidden="true" style={{ background: entry.color }} />
          <span className="card-name">{name}</span>
          <span className={labelled.className}>{labelled.text}</span>
          {entry.version.length > 0 ? (
            <span className="card-version">{`v${entry.version}`}</span>
          ) : null}
          {size.length > 0 ? <span className="card-version">{size}</span> : null}
        </div>
        <p className="card-description">
          {entry.description ??
            (entry.trusted
              ? "A signed pack in the catalogue."
              : "This archive cannot be installed.")}
        </p>

        {entry.capabilities.length > 0 ? (
          <div className="card-meta">
            {entry.capabilities.map((capability) => (
              <span key={capability} className="pill">
                {capability}
              </span>
            ))}
          </div>
        ) : null}

        {!entry.trusted ? (
          <p className="card-warning">{entry.refusal ?? "This archive could not be verified."}</p>
        ) : entry.platform.state === "unavailable" ? (
          <p className="card-warning">
            {entry.platform.reason ?? "This pack is not available on this host."}
          </p>
        ) : entry.platform.state === "unknown" && entry.platform.reason ? (
          <p className="card-warning">{entry.platform.reason}</p>
        ) : null}
      </div>

      <CardDisclosure publisher={entry.publisher} />

      <div className="tile-actions">
        {!entry.trusted ? (
          <ActionButton label={refusalActionLabel(entry)} disabled onClick={() => {}} />
        ) : entry.platform.state === "unavailable" ? (
          <ActionButton label="Not available on this host" disabled onClick={() => {}} />
        ) : (
          <ActionButton
            label={`Install v${entry.version}`}
            className="action-primary"
            disabled={busy}
            onClick={() => perform(() => onInstallPack(entry.id, entry.version))}
          />
        )}
      </div>
    </div>
  );
}

/** One trust action: a signed file the person chooses, disabled while it runs. */
function TrustAction({
  label,
  run,
  onError,
}: {
  readonly label: string;
  readonly run: () => Promise<unknown> | unknown;
  readonly onError: PackLibraryProps["onError"];
}) {
  const [busy, perform] = useBusy(onError);
  return (
    <button
      type="button"
      className="install"
      disabled={busy}
      onClick={() => perform(run)}
    >
      {label}
    </button>
  );
}

export function PackLibrary({
  packs,
  catalogue,
  catalogueSource,
  query,
  onQuery,
  onOpenPack,
  onInstallPack,
  onReaskConsent,
  onUninstallPack,
  onAddPack,
  onRotateKey,
  onAddRevocation,
  onError,
  focusSignal,
}: PackLibraryProps) {
  const search = useRef<HTMLInputElement | null>(null);

  // The Screen hands the search focus back on openHome; Settings has no signal and
  // keeps the person's own focus.
  useEffect(() => {
    if (focusSignal === undefined) return;
    search.current?.focus();
  }, [focusSignal]);

  const installedMatches = packs.filter((pack) =>
    matchesQuery(pack.name, pack.id, pack.description, query),
  );
  const catalogueMatches = catalogue.filter((entry) =>
    matchesQuery(entry.name, entry.id, entry.description, query),
  );

  const allIds = new Set([...packs.map((pack) => pack.id), ...catalogue.map((entry) => entry.id)]);
  const total = allIds.size;
  const isQuery = query.trim().length > 0;
  const noMatches = isQuery && installedMatches.length === 0 && catalogueMatches.length === 0;

  return (
    <>
      <label className="search">
        <span className="visually-hidden">Search packs</span>
        <input
          ref={search}
          type="search"
          placeholder="Search packs…"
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

      <section>
        <div className="section-head">
          <h2>Packs</h2>
          <span className="count">{countLabel(total, "pack")}</span>
        </div>
        <p className="muted">
          Packs arrive from the signed catalogue or as a .suitepack file. Installing adds one to
          this device, updating keeps the old version until you remove it, and reinstalling replaces
          the install while keeping its documents. A new app opens right away; restart Suite to run
          a new version of an app that is already open.
        </p>
        <p className="muted catalogue-source">{catalogueSource}</p>
        <div className="grid">
          {noMatches ? (
            <p className="empty">{`No pack matches “${query.trim()}”.`}</p>
          ) : !isQuery && total === 0 ? (
            <p className="empty">
              No packs are available from the catalogue. Use Add pack… to install a signed
              .suitepack file.
            </p>
          ) : (
            <>
              {!isQuery && packs.length === 0 ? (
                <p className="empty">
                  No packs are installed. Add a signed pack or install one from the catalogue below.
                </p>
              ) : null}
              {installedMatches.map((pack) => (
                <InstalledTile
                  key={`installed:${pack.id}`}
                  pack={pack}
                  onOpenPack={onOpenPack}
                  onInstallPack={onInstallPack}
                  onReaskConsent={onReaskConsent}
                  onUninstallPack={onUninstallPack}
                  onError={onError}
                />
              ))}
              {!isQuery && catalogue.length === 0 ? (
                <p className="empty">
                  No packs are available from the catalogue. Use Add pack… to install a signed
                  .suitepack file.
                </p>
              ) : null}
              {catalogueMatches.map((entry) => (
                <CatalogueTile
                  key={`catalogue:${entry.id}`}
                  entry={entry}
                  onInstallPack={onInstallPack}
                  onError={onError}
                />
              ))}
            </>
          )}
        </div>
        <div className="trust-actions">
          <TrustAction label="Add pack…" run={onAddPack} onError={onError} />
          <TrustAction label="Rotate a key…" run={onRotateKey} onError={onError} />
          <TrustAction label="Add revocation…" run={onAddRevocation} onError={onError} />
        </div>
      </section>
    </>
  );
}
