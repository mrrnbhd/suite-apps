import type { ReactNode, Ref } from "react";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { INK } from "../tokens.js";
import { formatBytes } from "./MiniappInstallProgress.js";
import { hasMiniappMark, MiniappMark } from "./MiniappMark.js";
import { type MiniappAppView, miniappStatusSentence } from "./miniappView.js";

/**
 * The install record, drawn the same way wherever it opens.
 *
 * Settings keeps it beside the list, Home opens it from a card, and the toast's Details
 * selects the same app here. The superapp owns every action; this component owns only the
 * order of the facts a person needs before trusting an app: who signed it, what it is,
 * what it can reach, and what it will do next.
 */
export interface MiniappRecordProps {
  readonly app: MiniappAppView;
  readonly busy?: boolean;
  readonly onOpen?: (id: string) => void;
  readonly onInstall: (id: string, version: string) => Promise<unknown> | unknown;
  readonly onUninstall: (id: string, version: string) => void;
  readonly onReaskConsent: (miniappId: string, capability: string) => void;
  /** The superapp's own words for a refused app's disabled action. */
  readonly refusalLabel?: string;
  /** Present only when the record is a dialog or a sheet. The list keeps it open. */
  readonly onClose?: () => void;
  readonly headingRef?: Ref<HTMLHeadingElement>;
  readonly "data-testid"?: string;
}

function appMark(app: MiniappAppView): ReactNode {
  return hasMiniappMark(app.id) ? <MiniappMark id={app.id} size="lg" /> : undefined;
}

function capabilities(app: MiniappAppView): string {
  if (app.capabilities.length === 0) return "None. This app asks for nothing.";
  return app.capabilities
    .map((capability) => {
      const words = capability.replace(/[-_]/gu, " ");
      return words.charAt(0).toUpperCase() + words.slice(1);
    })
    .join(", ");
}

function stateLine(app: MiniappAppView): string {
  if (app.status === "unavailable") return "This superapp cannot run it.";
  if (!app.installed) return "Not installed yet.";
  if (app.status === "update") {
    return app.open
      ? `Open now. Restart Suite to run v${app.update ?? "the update"}.`
      : "Not open.";
  }
  return app.open ? "Open now." : "Not open.";
}

export function MiniappRecord({
  app,
  busy = false,
  onOpen,
  onInstall,
  onUninstall,
  onReaskConsent,
  refusalLabel,
  onClose,
  headingRef,
  "data-testid": testId = "miniapp-record",
}: MiniappRecordProps) {
  const mark = appMark(app);
  const older = app.installed?.olderVersions ?? [];
  const source = app.installed?.source;

  return (
    <div className="miniapp-record" data-testid={testId}>
      <header className="miniapp-record-head">
        {mark ?? (
          <span className="miniapp-record-initial" aria-hidden="true">
            {app.name.trim().slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="miniapp-record-title">
          <h2 ref={headingRef} tabIndex={-1}>
            {app.name}
          </h2>
          <p>{miniappStatusSentence(app)}</p>
        </div>
        {onClose === undefined ? null : (
          <button
            type="button"
            className="command-close miniapp-record-close"
            aria-label="Close details"
            onClick={onClose}
          >
            ×
          </button>
        )}
      </header>

      {app.description === null ? null : <p className="miniapp-record-desc">{app.description}</p>}

      {app.refusal === null ? null : (
        <p className="miniapp-record-refusal" role="status">
          {app.refusal}
        </p>
      )}

      <dl className="miniapp-record-facts">
        <dt>Publisher</dt>
        <dd>{app.publisher?.id ?? "Unsigned development app"}</dd>
        <dt>Key</dt>
        <dd className="miniapp-record-key">
          {app.publisher?.fingerprint ?? "No key: this is a development directory"}
        </dd>
        <dt>Miniapp id</dt>
        <dd>{app.id}</dd>
        <dt>Version</dt>
        <dd>{app.version}</dd>
        {app.update === null ? null : (
          <>
            <dt>Available</dt>
            <dd>{app.update}</dd>
          </>
        )}
        {app.sizeBytes > 0 ? (
          <>
            <dt>Download</dt>
            <dd>{formatBytes(app.sizeBytes)}</dd>
          </>
        ) : null}
        <dt>State</dt>
        <dd>{stateLine(app)}</dd>
        <dt>Capabilities</dt>
        <dd>{capabilities(app)}</dd>
      </dl>

      {source === "development" ? (
        <p className="miniapp-record-note">
          Loaded from an unsigned development directory. It has no publisher key and cannot be
          updated from the catalogue.
        </p>
      ) : null}

      {app.denials.length === 0 ? null : (
        <div className="miniapp-record-denials">
          {app.denials.map((denial) => (
            <div key={denial.capability} className="miniapp-record-denial">
              <p>
                <strong>{denial.label} is off.</strong> Suite keeps this answer until you ask again.
              </p>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Ask about ${denial.label} for ${app.name}`}
                onClick={() => onReaskConsent(app.id, denial.capability)}
              >
                {`Ask about ${denial.label}`}
              </Button>
            </div>
          ))}
        </div>
      )}

      {older.length === 0 ? null : (
        <div className="miniapp-record-older">
          <p>Older versions stay on this device until you remove them.</p>
          <div className="miniapp-record-actions-row">
            {older.map((version) => (
              <Button
                key={version}
                size="sm"
                variant="ghost"
                disabled={busy}
                aria-label={`Remove v${version} from ${app.name}`}
                onClick={() => onUninstall(app.id, version)}
              >
                {`Remove v${version}`}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="miniapp-record-actions">
        {app.status === "update" ? (
          <Button
            variant="primary"
            disabled={busy}
            aria-label={`Update to v${app.update ?? app.version} for ${app.name}`}
            onClick={() => onInstall(app.id, app.update ?? app.version)}
          >
            {`Update to v${app.update ?? app.version}`}
          </Button>
        ) : app.status === "available" ? (
          <Button
            variant="primary"
            disabled={busy || !app.installable}
            aria-label={`Install v${app.version} for ${app.name}`}
            onClick={() => onInstall(app.id, app.version)}
          >
            {app.installable ? `Install v${app.version}` : (app.refusal ?? "Cannot install")}
          </Button>
        ) : null}
        {app.installed === null ? null : (
          <div className="miniapp-record-actions-row">
            {onOpen === undefined ? null : (
              <Button variant="secondary" size="sm" onClick={() => onOpen(app.id)}>
                {`Open ${app.name}`}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              aria-label={`Reinstall ${app.version} for ${app.name}`}
              onClick={() => onInstall(app.id, app.version)}
            >
              {`Reinstall ${app.version}`}
            </Button>
            {source === "installed" ? (
              <Button
                variant="ghost"
                size="sm"
                className={cx(INK.danger)}
                disabled={busy}
                aria-label={`Uninstall ${app.name} v${app.version}`}
                onClick={() => onUninstall(app.id, app.version)}
              >
                Uninstall
              </Button>
            ) : null}
          </div>
        )}
        {app.status === "unavailable" ? (
          <Button variant="primary" disabled>
            {refusalLabel ?? app.refusal ?? "Cannot install"}
          </Button>
        ) : null}
        {app.status === "installed" || app.status === "update" ? (
          <p className="miniapp-record-note">
            Documents and files are not removed by an update. Uninstalling the app leaves them on
            this device.
          </p>
        ) : null}
      </div>
    </div>
  );
}
