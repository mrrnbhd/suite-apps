import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { CatalogueEntry, PackConsentView, PackSummary, ShellState } from "../../../shared.js";
import { highestCatalogueEntries, highestTrustedUpdate } from "../../catalogueReducer.js";
import { colorFor } from "../state.js";
import type { ChromeActions } from "./bridge.js";

const CONSENT_LABELS: Readonly<Record<string, string>> = {
  recents: "recent files",
  notifications: "reminders",
};

function consentLabel(capability: string): string {
  return CONSENT_LABELS[capability] ?? capability;
}

function countLabel(total: number, noun: string): string {
  return total === 0 ? "" : `${total} ${noun}${total === 1 ? "" : "s"}`;
}

/** The sentence a refused catalogue entry's disabled action carries. */
export function refusalActionLabel(entry: Pick<CatalogueEntry, "refusal">): string {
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

function CardDisclosure({ publisher }: { publisher: PackSummary["publisher"] }) {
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
  state,
  actions,
}: {
  readonly pack: PackSummary;
  readonly state: ShellState;
  readonly actions: ChromeActions;
}) {
  const [busy, setBusy] = useState(false);
  const denials: readonly PackConsentView[] = Array.isArray(pack.consent)
    ? pack.consent.filter((entry) => entry.answer === "denied")
    : [];

  // A development directory wins the id; installing a signed copy cannot change what
  // loads, so an update action there would promise something it cannot do.
  const updateEntry =
    pack.source === "development" ? undefined : highestTrustedUpdate(state.catalogue, pack);

  const older = state.installedVersions.filter(
    (version) => version.id === pack.id && !version.current,
  );

  const hasActions =
    updateEntry !== undefined ||
    denials.length > 0 ||
    older.length > 0 ||
    pack.source === "installed";

  return (
    <div className="tile">
      <button
        type="button"
        className="card"
        title={`Open ${pack.name}`}
        onClick={() => actions.run(actions.api.openPack(pack.id))}
      >
        <div className="card-top">
          <span className="card-dot" aria-hidden="true" style={{ background: colorFor(pack.id) }} />
          <span className="card-name">{pack.name}</span>
          {pack.source === "development" ? (
            <span className="pill pill-dev" title="Loaded from an unsigned development directory">
              dev
            </span>
          ) : updateEntry !== undefined ? (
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
        {denials.map((consent) => (
          <p key={consent.capability} className="card-warning">
            You denied {consentLabel(consent.capability)}. The host keeps that answer until you ask
            again.
          </p>
        ))}
      </button>

      <CardDisclosure publisher={pack.publisher} />

      {hasActions ? (
        <div className="tile-actions">
          {updateEntry !== undefined ? (
            <ActionButton
              label={`Update to v${updateEntry.version}`}
              className="action-primary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                actions.run(
                  actions.api
                    .installCataloguePack(updateEntry.id, updateEntry.version)
                    .finally(() => setBusy(false)),
                );
              }}
            />
          ) : null}
          {denials.map((consent) => (
            <ActionButton
              key={consent.capability}
              label={`Ask again about ${consentLabel(consent.capability)}`}
              onClick={() => actions.run(actions.api.reaskConsent(pack.id, consent.capability))}
            />
          ))}
          {older.map((version) => (
            <ActionButton
              key={version.version}
              label={`Remove v${version.version}`}
              onClick={() => actions.run(actions.api.uninstallPack(pack.id, version.version))}
            />
          ))}
          {pack.source === "installed" ? (
            <ActionButton
              label="Uninstall"
              className="action-danger"
              onClick={() => actions.run(actions.api.uninstallPack(pack.id, pack.version))}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CatalogueTile({
  entry,
  actions,
}: {
  readonly entry: CatalogueEntry;
  readonly actions: ChromeActions;
}) {
  const [busy, setBusy] = useState(false);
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
          <span
            className="card-dot"
            aria-hidden="true"
            style={{ background: colorFor(entry.id) }}
          />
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

        {Array.isArray(entry.capabilities) && entry.capabilities.length > 0 ? (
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
            onClick={() => {
              setBusy(true);
              actions.run(
                actions.api
                  .installCataloguePack(entry.id, entry.version)
                  .finally(() => setBusy(false)),
              );
            }}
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
  actions,
}: {
  readonly label: string;
  readonly run: () => Promise<unknown>;
  readonly actions: ChromeActions;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="install"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        actions.run(run().finally(() => setBusy(false)));
      }}
    >
      {label}
    </button>
  );
}

export interface LibraryProps {
  readonly state: ShellState;
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly actions: ChromeActions;
  /** Increments when the person asks for the pack search; only the Screen passes it. */
  readonly focusSignal?: number;
}

/**
 * The `desk.apps` host widget: the merged library grid and catalogue.
 *
 * It is the launcher's content, drawn inside the Screen rather than beside it, so Home
 * replaces the bare launcher instead of duplicating it. The same component fills
 * Settings → Packs. It reads the host's snapshot and calls host actions; nothing is
 * installed, verified or cached here.
 */
export function Library({ state, query, onQuery, actions, focusSignal }: LibraryProps) {
  const search = useRef<HTMLInputElement | null>(null);

  // The Screen hands the search focus back on openHome; Settings has no signal and
  // keeps the person's own focus.
  useEffect(() => {
    if (focusSignal === undefined) return;
    search.current?.focus();
  }, [focusSignal]);

  const installedMatches = state.packs.filter((pack) =>
    matchesQuery(pack.name, pack.id, pack.description, query),
  );
  const installedIds = new Set(state.packs.map((pack) => pack.id));
  const catalogueMatches = highestCatalogueEntries(state.catalogue, installedIds).filter((entry) =>
    matchesQuery(entry.name, entry.id, entry.description, query),
  );

  const allIds = new Set([
    ...state.packs.map((pack) => pack.id),
    ...state.catalogue.map((entry) => entry.id),
  ]);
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
        <p className="muted catalogue-source">{state.catalogueSource}</p>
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
              {!isQuery && state.packs.length === 0 ? (
                <p className="empty">
                  No packs are installed. Add a signed pack or install one from the catalogue below.
                </p>
              ) : null}
              {installedMatches.map((pack) => (
                <InstalledTile
                  key={`installed:${pack.id}`}
                  pack={pack}
                  state={state}
                  actions={actions}
                />
              ))}
              {!isQuery && state.catalogue.length === 0 ? (
                <p className="empty">
                  No packs are available from the catalogue. Use Add pack… to install a signed
                  .suitepack file.
                </p>
              ) : null}
              {catalogueMatches.map((entry) => (
                <CatalogueTile key={`catalogue:${entry.id}`} entry={entry} actions={actions} />
              ))}
            </>
          )}
        </div>
        <div className="trust-actions">
          <TrustAction label="Add pack…" run={() => actions.api.installPack()} actions={actions} />
          <TrustAction
            label="Rotate a key…"
            run={() => actions.api.rotatePublisher()}
            actions={actions}
          />
          <TrustAction
            label="Add revocation…"
            run={() => actions.api.importRevocation()}
            actions={actions}
          />
        </div>
      </section>
    </>
  );
}

export interface LibraryHandle {
  readonly container: HTMLElement;
  update(props: LibraryProps): void;
  unmount(): void;
}

/**
 * Mount the library once.
 *
 * A Screen rebuilds its widget tiles on every paint, so the caller can unmount the roots
 * whose container left the document; Settings keeps one root for its whole life.
 */
export function mountLibrary(container: HTMLElement, props: LibraryProps): LibraryHandle {
  container.classList.add("apps-widget");
  const root = createRoot(container);
  root.render(<Library {...props} />);
  return {
    container,
    update(next) {
      root.render(<Library {...next} />);
    },
    unmount() {
      root.unmount();
    },
  };
}
