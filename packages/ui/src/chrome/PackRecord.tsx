import type { ReactNode, Ref } from "react";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { INK } from "../tokens.js";
import { formatBytes } from "./PackInstallProgress.js";
import { hasPackMark, PackMark } from "./PackMark.js";
import { type PackAppView, packStatusSentence } from "./packView.js";

/**
 * The install record, drawn the same way wherever it opens.
 *
 * Settings keeps it beside the list, Home opens it from a card, and the toast's Details
 * selects the same app here. The host owns every action; this component owns only the
 * order of the facts a person needs before trusting an app: who signed it, what it is,
 * what it can reach, and what it will do next.
 */
export interface PackRecordProps {
  readonly app: PackAppView;
  readonly busy?: boolean;
  readonly onOpen?: (id: string) => void;
  readonly onInstall: (
    id: string,
    version: string,
  ) => Promise<unknown> | unknown;
  readonly onUninstall: (id: string, version: string) => void;
  readonly onReaskConsent: (packId: string, capability: string) => void;
  /** The host's own words for a refused app's disabled action. */
  readonly refusalLabel?: string;
  /** Present only when the record is a dialog or a sheet. The list keeps it open. */
  readonly onClose?: () => void;
  readonly headingRef?: Ref<HTMLHeadingElement>;
  readonly "data-testid"?: string;
}

function appMark(app: PackAppView): ReactNode {
  return hasPackMark(app.id) ? <PackMark id={app.id} size="lg" /> : undefined;
}

function capabilities(app: PackAppView): string {
  if (app.capabilities.length === 0) return "None. This app asks for nothing.";
  return app.capabilities
    .map((capability) => {
      const words = capability.replace(/[-_]/gu, " ");
      return words.charAt(0).toUpperCase() + words.slice(1);
    })
    .join(", ");
}

function stateLine(app: PackAppView): string {
  if (app.status === "unavailable") return "This host cannot run it.";
  if (!app.installed) return "Not installed yet.";
  if (app.status === "update") {
    return app.open
      ? `Open now. Restart Suite to run v${app.update ?? "the update"}.`
      : "Not open.";
  }
  return app.open ? "Open now." : "Not open.";
}

export function PackRecord({
  app,
  busy = false,
  onOpen,
  onInstall,
  onUninstall,
  onReaskConsent,
  refusalLabel,
  onClose,
  headingRef,
  "data-testid": testId = "pack-record",
}: PackRecordProps) {
  const mark = appMark(app);
  const older = app.installed?.olderVersions ?? [];
  const source = app.installed?.source;

  return (
    <div className="pack-record" data-testid={testId}>
      <header className="pack-record-head">
        {mark ?? (
          <span className="pack-record-initial" aria-hidden="true">
            {app.name.trim().slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="pack-record-title">
          <h2 ref={headingRef} tabIndex={-1}>
            {app.name}
          </h2>
          <p>{packStatusSentence(app)}</p>
        </div>
        {onClose === undefined ? null : (
          <button
            type="button"
            className="command-close pack-record-close"
            aria-label="Close details"
            onClick={onClose}
          >
            ×
          </button>
        )}
      </header>

      {app.description === null ? null : (
        <p className="pack-record-desc">{app.description}</p>
      )}

      {app.refusal === null ? null : (
        <p className="pack-record-refusal" role="status">
          {app.refusal}
        </p>
      )}

      <dl className="pack-record-facts">
        <dt>Publisher</dt>
        <dd>{app.publisher?.id ?? "Unsigned development app"}</dd>
        <dt>Key</dt>
        <dd className="pack-record-key">
          {app.publisher?.fingerprint ??
            "No key: this is a development directory"}
        </dd>
        <dt>Pack id</dt>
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
        <p className="pack-record-note">
          Loaded from an unsigned development directory. It has no publisher key
          and cannot be updated from the catalogue.
        </p>
      ) : null}

      {app.denials.length === 0 ? null : (
        <div className="pack-record-denials">
          {app.denials.map((denial) => (
            <div key={denial.capability} className="pack-record-denial">
              <p>
                <strong>{denial.label} is off.</strong> Suite keeps this answer
                until you ask again.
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
        <div className="pack-record-older">
          <p>Older versions stay on this device until you remove them.</p>
          <div className="pack-record-actions-row">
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

      <div className="pack-record-actions">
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
            {app.installable
              ? `Install v${app.version}`
              : (app.refusal ?? "Cannot install")}
          </Button>
        ) : null}
        {app.installed === null ? null : (
          <div className="pack-record-actions-row">
            {onOpen === undefined ? null : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onOpen(app.id)}
              >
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
          <p className="pack-record-note">
            Documents and files are not removed by an update. Uninstalling the
            app leaves them on this device.
          </p>
        ) : null}
      </div>
    </div>
  );
}
