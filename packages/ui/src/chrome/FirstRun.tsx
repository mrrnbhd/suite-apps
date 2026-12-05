import type { MiniappInstallProgress as MiniappInstallProgressValue } from "@suite/miniapp/contracts";
import { DENSITIES, DENSITY_LABELS, type Density, PRESETS, type ThemeMode } from "@suite/theme";
import type { ReactNode, RefObject } from "react";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import type { MiniappStatus } from "./MiniappCard.js";
import { MiniappInstallProgress } from "./MiniappInstallProgress.js";
import { hasMiniappMark, MiniappMark, type MiniappMarkSize } from "./MiniappMark.js";
import { SuiteMark } from "./SuiteMark.js";

/**
 * First run.
 *
 * A superapp surface, not a miniapp and not a Screen: choose the apps, choose how Suite looks, watch
 * them install, then hand the person to an empty Home. The superapp owns the catalogue, the theme
 * and the installer; this component owns the question and its progress.
 *
 * The composition is the Margin direction: the working column is the step, the 400px margin
 * carries the chosen apps and the action, and neither scrolls the other. At phone the margin
 * becomes a section under the work on Look and the action moves to a fixed bar. Every app row
 * shows only its mark, name, version and one catalogue sentence; the publisher, fingerprint,
 * miniapp id and access live behind Details.
 */
export type FirstRunStep = "apps" | "appearance" | "install";
export type FirstRunMode = ThemeMode | "system";
/** What the superapp knows about the verified catalogue when the wizard paints. */
export type FirstRunCatalogueState = "loading" | "ready" | "error";

export interface FirstRunMiniapp {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly version?: string;
  readonly status?: MiniappStatus;
  /** What the catalogue showed: who signed it and which capabilities it declares. */
  readonly publisher?: string;
  /** The publisher key fingerprint the catalogue showed, when the superapp has one. */
  readonly publisherFingerprint?: string;
  readonly capabilities?: readonly string[];
}

export interface FirstRunTheme {
  readonly preset: string;
  /** `system` keeps following the OS; the superapp resolves light or dark for the paint. */
  readonly mode: FirstRunMode;
  readonly density: Density;
}

export interface FirstRunInstall {
  readonly id: string;
  readonly ok: boolean;
  readonly detail: string;
}

export interface FirstRunRow {
  readonly id: string;
  readonly state: "queued" | "installing" | "installed" | "failed";
  readonly detail: string;
}

export interface FirstRunProps {
  readonly miniapps: readonly FirstRunMiniapp[];
  readonly theme: FirstRunTheme;
  readonly onThemeChange: (theme: FirstRunTheme) => void;
  /** Install one miniapp. The component calls these concurrently, one per selected miniapp. */
  readonly onInstall: (id: string) => Promise<FirstRunInstall>;
  /** The stage each install is at, by miniapp id; absent when the superapp has none. */
  readonly installProgress?: (miniappId: string) => MiniappInstallProgressValue | null;
  /** Leave the wizard. The superapp shows the empty Home only after this returns. */
  readonly onComplete: () => void | Promise<void>;
  /**
   * The catalogue's state. `loading` and `error` replace the picker, and an unknown
   * catalogue cannot be completed: the superapp would be recording a setup nobody reviewed.
   */
  readonly catalogueState?: FirstRunCatalogueState;
  /** The catalogue's own refusal sentence, shown verbatim in the error state. */
  readonly catalogueError?: string | null;
  /** Read the catalogue again from the apps step. */
  readonly onRefreshCatalogue?: () => void;
  /** Story and resumed-flow seams; the superapp omits both on a fresh install. */
  readonly initialStep?: FirstRunStep;
  readonly initialSelected?: readonly string[];
  readonly initialRows?: readonly FirstRunRow[];
}

const STEPS: readonly { readonly id: FirstRunStep; readonly label: string }[] = [
  { id: "apps", label: "Apps" },
  { id: "appearance", label: "Look" },
  { id: "install", label: "Install" },
];

const PRESET_OPTIONS: readonly { readonly id: string; readonly label: string }[] = PRESETS.map(
  (theme) => ({ id: theme.id, label: theme.name }),
);
const MODES: readonly { readonly id: FirstRunMode; readonly label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "Follow the system" },
];
const DENSITY_OPTIONS: readonly { readonly id: Density; readonly label: string }[] = DENSITIES.map(
  (density) => ({ id: density, label: DENSITY_LABELS[density] }),
);

const SHEET_ID = "first-run-details-sheet";

/** The phone breakpoint the layout and the Details surface share. */
function usePhoneLayout(): boolean {
  const [phone, setPhone] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(max-width: 767px)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  return phone;
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M13.3 4.3 6.5 11 2.7 7.2l1.4-1.4 2.4 2.4 5.4-5.3z" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg className="first-run__chev" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M3.3 5.3 8 10l4.7-4.7-1.4-1.4L8 7.2 4.7 3.9z" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="m4.2 3.3 3.8 3.8 3.8-3.8 1 1L9 8l3.8 3.8-1 1L8 9l-3.8 3.8-1-1L7 8 3.2 4.3z" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 1.6 15 14H1L8 1.6zm0 3.1L3.5 12.4h9L8 4.7zM7.3 6.7h1.4v3.1H7.3zm0 3.8h1.4v1.3H7.3z" />
    </svg>
  );
}

function DoneIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 1.3A6.7 6.7 0 1 0 8 14.7 6.7 6.7 0 0 0 8 1.3zm3.5 5-4.2 4.2-2.5-2.5 1-1L7.3 9l3.2-3.2z" />
    </svg>
  );
}

function AppMark({
  miniapp,
  size,
}: {
  readonly miniapp: FirstRunMiniapp;
  readonly size: MiniappMarkSize;
}) {
  if (hasMiniappMark(miniapp.id)) return <MiniappMark id={miniapp.id} size={size} />;
  const initial = miniapp.name.trim().slice(0, 1).toUpperCase();
  return (
    <span className={cx("first-run__mark", `first-run__mark--${size}`)} aria-hidden="true">
      {initial.length > 0 ? initial : "?"}
    </span>
  );
}

function StepRail({ step }: { readonly step: FirstRunStep }) {
  const index = Math.max(
    0,
    STEPS.findIndex((item) => item.id === step),
  );
  return (
    <>
      <nav className="first-run__steps" aria-label="Setup steps">
        {STEPS.map((item, position) => (
          <Fragment key={item.id}>
            {position === 0 ? null : (
              <span className="first-run__step-sep" aria-hidden="true">
                ·
              </span>
            )}
            <span
              className="first-run__step"
              {...(item.id === step ? { "aria-current": "step" as const } : {})}
            >
              <span className="first-run__pip" aria-hidden="true" />
              {item.label}
            </span>
          </Fragment>
        ))}
      </nav>
      <span className="first-run__step-compact">
        Step {index + 1} of 3 · <strong>{STEPS[index]?.label ?? "Apps"}</strong>
      </span>
    </>
  );
}

function Choice({
  label,
  selected,
  onClick,
}: {
  readonly label: string;
  readonly selected: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} className="first-run__choice">
      <span className="first-run__tick" aria-hidden="true" />
      {label}
    </button>
  );
}

function Appearance({
  theme,
  onThemeChange,
}: {
  readonly theme: FirstRunTheme;
  readonly onThemeChange: (theme: FirstRunTheme) => void;
}) {
  return (
    <>
      <div className="first-run__group">
        <p className="first-run__group-label" id="first-run-palette">
          Palette
        </p>
        <div className="first-run__choices" role="group" aria-labelledby="first-run-palette">
          {PRESET_OPTIONS.map((preset) => (
            <Choice
              key={preset.id}
              label={preset.label}
              selected={theme.preset === preset.id}
              onClick={() => onThemeChange({ ...theme, preset: preset.id })}
            />
          ))}
        </div>
      </div>
      <div className="first-run__group">
        <p className="first-run__group-label" id="first-run-brightness">
          Brightness
        </p>
        <div className="first-run__choices" role="group" aria-labelledby="first-run-brightness">
          {MODES.map((mode) => (
            <Choice
              key={mode.id}
              label={mode.label}
              selected={theme.mode === mode.id}
              onClick={() => onThemeChange({ ...theme, mode: mode.id })}
            />
          ))}
        </div>
      </div>
      <div className="first-run__group">
        <p className="first-run__group-label" id="first-run-density">
          Density
        </p>
        <p className="first-run__group-note">
          How much room controls and lists get. The type stays the same.
        </p>
        <div className="first-run__choices" role="group" aria-labelledby="first-run-density">
          {DENSITY_OPTIONS.map((density) => (
            <Choice
              key={density.id}
              label={density.label}
              selected={theme.density === density.id}
              onClick={() => onThemeChange({ ...theme, density: density.id })}
            />
          ))}
        </div>
      </div>
    </>
  );
}

function Preview({
  theme,
  sample,
}: {
  readonly theme: FirstRunTheme;
  readonly sample: FirstRunMiniapp;
}) {
  const preset = PRESET_OPTIONS.find((option) => option.id === theme.preset)?.label ?? theme.preset;
  const mode = MODES.find((option) => option.id === theme.mode)?.label ?? theme.mode;
  const density = DENSITY_LABELS[theme.density];
  return (
    <div className="first-run__preview">
      <div className="first-run__preview-head">
        <span className="first-run__preview-label">Preview</span>
        <span className="first-run__preview-meta">
          {preset} · {mode} · {density}
        </span>
      </div>
      <div className="first-run__preview-sample" aria-hidden="true">
        <div className="first-run__sample-bar">
          <AppMark miniapp={sample} size="sm" />
          <span className="first-run__sample-name">{sample.name}</span>
          <span className="first-run__sample-pill">Local only</span>
        </div>
        <p className="first-run__sample-title">A quiet place to think.</p>
        <p className="first-run__sample-copy">
          Boards, cards and the book reader. Everything here stays on this device.
        </p>
        <div className="first-run__sample-actions">
          <span className="first-run__sample-button first-run__sample-button--primary">
            Open board
          </span>
          <span className="first-run__sample-button first-run__sample-button--secondary">
            New card
          </span>
        </div>
      </div>
    </div>
  );
}

/** The access a capability means, in the words the review uses. */
const ACCESS_COPY: Readonly<Record<string, string>> = {
  documents: "Keeps its own documents on this device",
  files: "Reads and writes files in its own folder",
  network: "Connects to the sites it declares",
  "identity.miniapp": "Uses a key derived for this app",
  recents: "Reads your recent files",
  notifications: "Can show reminders",
};

function accessCopy(capability: string): string {
  return ACCESS_COPY[capability] ?? capability.replace(/[._]/gu, " ");
}

/** The publisher's name from a superapp string that may also carry its key fingerprint. */
function publisherName(publisher: string | undefined): string | null {
  if (publisher === undefined) return null;
  const [name = ""] = publisher.split(" · ");
  return name.length > 0 ? name : null;
}

function DetailsContent({ miniapp }: { readonly miniapp: FirstRunMiniapp }) {
  const publisher = publisherName(miniapp.publisher);
  const fingerprint = miniapp.publisherFingerprint?.trim();
  const access = [...new Set((miniapp.capabilities ?? []).map(accessCopy))];

  return (
    <div className="first-run__details-body">
      <dl className="first-run__details-list">
        <dt>Publisher</dt>
        <dd>{publisher ?? "Publisher not listed."}</dd>
        {fingerprint === undefined || fingerprint.length === 0 ? null : (
          <>
            <dt>Key fingerprint</dt>
            <dd className="first-run__mono">{fingerprint}</dd>
          </>
        )}
        <dt>Miniapp id</dt>
        <dd className="first-run__mono">{miniapp.id}</dd>
        {access.length === 0 ? null : (
          <>
            <dt>Access</dt>
            <dd>
              <ul className="first-run__access">
                {access.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </dd>
          </>
        )}
      </dl>
      <p className="first-run__details-foot">Signature verified against the signed catalogue.</p>
    </div>
  );
}

function DetailsHead({
  miniapp,
  closeRef,
  variant,
  onClose,
}: {
  readonly miniapp: FirstRunMiniapp;
  readonly closeRef?: RefObject<HTMLButtonElement | null>;
  readonly variant: "popover" | "sheet";
  readonly onClose: () => void;
}) {
  const publisher = publisherName(miniapp.publisher);
  return (
    <div className={variant === "sheet" ? "first-run__sheet-head" : "first-run__popover-head"}>
      <AppMark miniapp={miniapp} size="lg" />
      <div className="min-w-0 flex-1">
        <h2
          className={variant === "sheet" ? "first-run__sheet-title" : "first-run__popover-title"}
          {...(variant === "sheet" ? { id: "first-run-sheet-title" } : {})}
        >
          {miniapp.name}
        </h2>
        <p className={variant === "sheet" ? "first-run__sheet-sub" : "first-run__popover-sub"}>
          {miniapp.version === undefined ? "Version not listed" : `Version ${miniapp.version}`}
          {publisher === null ? "" : ` · ${publisher}`}
        </p>
      </div>
      <button
        ref={closeRef}
        type="button"
        className="first-run__icon-btn"
        aria-label="Close details"
        onClick={onClose}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

function ReviewRow({
  miniapp,
  open,
  phone,
  onToggle,
}: {
  readonly miniapp: FirstRunMiniapp;
  readonly open: boolean;
  readonly phone: boolean;
  readonly onToggle: (miniapp: FirstRunMiniapp, trigger: HTMLButtonElement) => void;
}) {
  return (
    <li className="first-run__row" data-open={open ? "true" : undefined}>
      <AppMark miniapp={miniapp} size="md" />
      <div className="first-run__row-main">
        <div className="first-run__row-top">
          <span className="first-run__row-name">{miniapp.name}</span>
          {miniapp.version === undefined ? null : (
            <span className="first-run__row-version">{miniapp.version}</span>
          )}
        </div>
        {miniapp.description === undefined ? null : (
          <p className="first-run__row-desc">{miniapp.description}</p>
        )}
      </div>
      <button
        type="button"
        className="first-run__details"
        data-first-run-details-trigger=""
        aria-label={`Details for ${miniapp.name}`}
        aria-controls={phone ? SHEET_ID : `first-run-details-${miniapp.id}`}
        {...(phone ? { "aria-haspopup": "dialog" as const } : { "aria-expanded": open })}
        onClick={(event) => onToggle(miniapp, event.currentTarget)}
      >
        Details
        <ChevronIcon />
      </button>
    </li>
  );
}

function PickerRow({
  miniapp,
  selected,
  onSelect,
}: {
  readonly miniapp: FirstRunMiniapp;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  const available = (miniapp.status ?? "available") === "available";
  const status =
    miniapp.status === "installed"
      ? "Already installed"
      : miniapp.status === "update"
        ? "Update available"
        : available
          ? null
          : "Not available on this device";

  return (
    <li>
      <button
        type="button"
        className="first-run__pick"
        aria-pressed={selected}
        {...(available ? {} : { "aria-disabled": true })}
        onClick={() => {
          if (available) onSelect();
        }}
      >
        <AppMark miniapp={miniapp} size="lg" />
        <span className="first-run__pick-main">
          <span className="first-run__pick-top">
            <span className="first-run__pick-name">{miniapp.name}</span>
            {miniapp.version === undefined ? null : (
              <span className="first-run__pick-version">{miniapp.version}</span>
            )}
          </span>
          {miniapp.description === undefined ? null : (
            <span className="first-run__pick-desc">{miniapp.description}</span>
          )}
          {status === null ? null : <span className="first-run__pick-status">{status}</span>}
        </span>
        {available ? (
          <span className="first-run__check" aria-hidden="true">
            <CheckIcon />
          </span>
        ) : null}
      </button>
    </li>
  );
}

function InstallRow({
  miniapp,
  row,
  progress,
  onRetry,
}: {
  readonly miniapp: FirstRunMiniapp | undefined;
  readonly row: FirstRunRow;
  readonly progress: MiniappInstallProgressValue | null;
  readonly onRetry: (id: string) => void;
}) {
  const name = miniapp?.name ?? row.id;
  const failed = row.state === "failed";
  const installed = row.state === "installed";
  const markMiniapp = miniapp ?? { id: row.id, name };

  return (
    <li className="first-run__row first-run__install-row">
      <AppMark miniapp={markMiniapp} size="lg" />
      <div className="first-run__row-main">
        <div className="first-run__row-top">
          <span className="first-run__row-name">{name}</span>
        </div>
        {miniapp?.description === undefined ? null : (
          <p className="first-run__row-desc">{miniapp.description}</p>
        )}
        {progress === null ? (
          installed ? null : (
            <p
              className="first-run__row-detail"
              {...(failed ? { "data-tone": "danger" as const } : {})}
            >
              {row.detail}
            </p>
          )
        ) : (
          <div className="first-run__progress">
            <MiniappInstallProgress progress={progress} label={name} />
          </div>
        )}
      </div>
      <div className="first-run__row-tools">
        {failed ? (
          <span className="first-run__status" data-tone="danger">
            <AlertIcon />
            Failed
          </span>
        ) : installed ? (
          <span className="first-run__status" data-tone="success">
            <DoneIcon />
            Installed
          </span>
        ) : null}
        {failed ? (
          <Button
            size="sm"
            variant="secondary"
            className="first-run__button"
            aria-label={`Retry ${name}`}
            onClick={() => onRetry(row.id)}
          >
            Retry
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function SummaryRow({
  miniapp,
  state,
  tone,
}: {
  readonly miniapp: FirstRunMiniapp;
  readonly state?: string;
  readonly tone?: "success" | "danger";
}) {
  return (
    <li className="first-run__summary-row">
      <AppMark miniapp={miniapp} size="sm" />
      <span className="first-run__summary-name">{miniapp.name}</span>
      {state === undefined ? (
        miniapp.version === undefined ? null : (
          <span className="first-run__summary-state">{miniapp.version}</span>
        )
      ) : (
        <span
          className="first-run__summary-state"
          {...(tone === undefined ? {} : { "data-tone": tone })}
        >
          {state}
        </span>
      )}
    </li>
  );
}

interface ActionsProps {
  readonly step: FirstRunStep;
  readonly chosenCount: number;
  readonly totalMiniapps: number;
  readonly unavailableNames: readonly string[];
  readonly installedCount: number;
  readonly totalRows: number;
  readonly failedNames: readonly string[];
  /** Whether the wizard may move on: true once the catalogue answered, even by failing. */
  readonly catalogueUsable: boolean;
  readonly busy: boolean;
  readonly installing: boolean;
  readonly onSkip: () => void;
  readonly onContinue: () => void;
  readonly onBack: () => void;
  readonly onInstall: () => void;
  readonly onFinish: () => void;
}

function Actions({
  step,
  chosenCount,
  totalMiniapps,
  unavailableNames,
  installedCount,
  totalRows,
  failedNames,
  catalogueUsable,
  busy,
  installing,
  onSkip,
  onContinue,
  onBack,
  onInstall,
  onFinish,
}: ActionsProps) {
  let note: ReactNode;
  let buttons: ReactNode;

  if (step === "apps") {
    const extra =
      unavailableNames.length === 0
        ? null
        : ` · ${unavailableNames.join(", ")} ${
            unavailableNames.length === 1 ? "is" : "are"
          } unavailable on this device`;
    note = catalogueUsable ? (
      totalMiniapps === 0 ? (
        "No apps chosen"
      ) : (
        <>
          <strong>
            {chosenCount} of {totalMiniapps}
          </strong>{" "}
          chosen
          {extra === null ? null : <span className="first-run__note-extra">{extra}</span>}
        </>
      )
    ) : (
      "Waiting for the catalogue"
    );
    buttons = (
      <>
        <Button
          variant="ghost"
          className="first-run__button"
          disabled={!catalogueUsable}
          onClick={onSkip}
        >
          Skip choosing for now
        </Button>
        <Button
          variant="primary"
          className="first-run__button"
          disabled={!catalogueUsable}
          onClick={onContinue}
        >
          Continue
        </Button>
      </>
    );
  } else if (step === "appearance") {
    note =
      chosenCount === 0 ? (
        "No apps chosen"
      ) : (
        <>
          <strong>
            {chosenCount} {chosenCount === 1 ? "app" : "apps"}
          </strong>{" "}
          chosen
        </>
      );
    buttons = (
      <>
        <Button variant="ghost" className="first-run__button" onClick={onBack}>
          Back
        </Button>
        <Button
          variant="primary"
          className="first-run__button"
          disabled={busy || !catalogueUsable}
          onClick={onInstall}
        >
          {chosenCount === 0
            ? "Continue to Home"
            : `Install ${chosenCount === 1 ? "1 app" : `${chosenCount} apps`}`}
        </Button>
      </>
    );
  } else {
    const failed = failedNames.length;
    const extra =
      failed === 0
        ? null
        : failed === 1
          ? ` · ${failedNames[0]} needs a retry`
          : ` · ${failed} need a retry`;
    note =
      totalRows === 0 ? (
        "No apps to install"
      ) : (
        <>
          <strong>
            {installedCount} of {totalRows}
          </strong>{" "}
          installed
          {extra === null ? null : <span className="first-run__note-extra">{extra}</span>}
        </>
      );
    buttons = (
      <Button
        variant="primary"
        className="first-run__button"
        disabled={busy || installing || !catalogueUsable}
        onClick={onFinish}
      >
        Continue to Home
      </Button>
    );
  }

  return (
    <div className="first-run__actions">
      <p className="first-run__note">{note}</p>
      <div className="first-run__buttons">{buttons}</div>
    </div>
  );
}

export function FirstRun({
  miniapps,
  theme,
  onThemeChange,
  onInstall,
  installProgress,
  onComplete,
  catalogueState = "ready",
  catalogueError,
  onRefreshCatalogue,
  initialStep = "apps",
  initialSelected,
  initialRows,
}: FirstRunProps) {
  const [step, setStep] = useState<FirstRunStep>(initialStep);
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(initialSelected ?? []),
  );
  /**
   * The superapp can mount the wizard before its catalogue scan answers, so the miniapp list may
   * arrive on a later paint. Until the person touches the selection, every available miniapp that
   * appears is chosen; an installed, update or unavailable row is not a choice for a new
   * profile. A card they clicked stays their answer.
   */
  const [followMiniapps, setFollowMiniapps] = useState(initialSelected === undefined);
  const [rows, setRows] = useState<readonly FirstRunRow[]>(initialRows ?? []);
  const [busy, setBusy] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [openDetails, setOpenDetails] = useState<string | null>(null);
  const phone = usePhoneLayout();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDialogElement | null>(null);
  const sheetCloseRef = useRef<HTMLButtonElement | null>(null);
  // A refused index is not a dead end: the superapp falls back to the local
  // directory, so first run may continue. Only "loading" blocks the step.
  const catalogueUsable = catalogueState !== "loading";

  useEffect(() => {
    if (!followMiniapps) return;
    setSelected(
      new Set(
        miniapps
          .filter((miniapp) => (miniapp.status ?? "available") === "available")
          .map((miniapp) => miniapp.id),
      ),
    );
  }, [followMiniapps, miniapps]);

  const chosen = miniapps.filter((miniapp) => selected.has(miniapp.id));
  const unavailableNames = miniapps
    .filter((miniapp) => miniapp.status === "unavailable")
    .map((miniapp) => miniapp.name);
  const installedCount = rows.filter((row) => row.state === "installed").length;
  const failedRows = rows.filter((row) => row.state === "failed");
  const failedNames = failedRows.map(
    (row) => miniapps.find((candidate) => candidate.id === row.id)?.name ?? row.id,
  );
  const installing = rows.some((row) => row.state === "installing" || row.state === "queued");
  const finished = rows.length > 0 && rows.every((row) => row.state === "installed");
  const openDetailsMiniapp =
    openDetails === null ? null : (chosen.find((miniapp) => miniapp.id === openDetails) ?? null);

  useEffect(() => {
    setOpenDetails(null);
  }, [step, phone]);

  useEffect(() => {
    setOpenDetails((current) =>
      current === null || chosen.some((miniapp) => miniapp.id === current) ? current : null,
    );
  }, [chosen]);

  const closeDetails = useCallback((restoreFocus: boolean) => {
    const dialog = sheetRef.current;
    if (dialog !== null) {
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
    }
    setOpenDetails(null);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!phone || openDetails === null) return;
    const dialog = sheetRef.current;
    if (dialog === null) return;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    sheetCloseRef.current?.focus();
  }, [phone, openDetails]);

  useEffect(() => {
    if (phone || openDetails === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeDetails(true);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (popoverRef.current?.contains(target)) return;
      if (
        target instanceof Element &&
        target.closest("[data-first-run-details-trigger]") !== null
      ) {
        return;
      }
      closeDetails(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [phone, openDetails, closeDetails]);

  function toggle(id: string) {
    setFollowMiniapps(false);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleDetails(miniapp: FirstRunMiniapp, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setOpenDetails((current) => (current === miniapp.id ? null : miniapp.id));
  }

  async function install(ids: readonly string[]) {
    if (ids.length === 0) return;
    setBusy(true);
    await Promise.all(
      ids.map(async (id) => {
        setRows((current) =>
          current.map((row) =>
            row.id === id ? { ...row, state: "installing", detail: "Installing…" } : row,
          ),
        );
        try {
          const result = await onInstall(id);
          setRows((current) =>
            current.map((row) =>
              row.id === id
                ? {
                    ...row,
                    state: result.ok ? "installed" : "failed",
                    detail: result.detail,
                  }
                : row,
            ),
          );
        } catch (error) {
          setRows((current) =>
            current.map((row) =>
              row.id === id
                ? {
                    ...row,
                    state: "failed",
                    detail: error instanceof Error ? error.message : "The install was refused.",
                  }
                : row,
            ),
          );
        }
      }),
    );
    setBusy(false);
  }

  async function finish() {
    if (!catalogueUsable) {
      setCompleteError(
        catalogueError ?? "The app catalogue has not loaded yet. Refresh and try again.",
      );
      return;
    }
    setBusy(true);
    setCompleteError(null);
    try {
      await onComplete();
    } catch (error) {
      setCompleteError(
        error instanceof Error ? error.message : "The superapp could not finish setup.",
      );
    } finally {
      setBusy(false);
    }
  }

  function startInstall() {
    if (!catalogueUsable) {
      setCompleteError(
        catalogueError ?? "The app catalogue has not loaded yet. Refresh and try again.",
      );
      return;
    }
    if (chosen.length === 0) {
      void finish();
      return;
    }
    const ids = chosen.map((miniapp) => miniapp.id);
    setRows(ids.map((id) => ({ id, state: "queued", detail: "Waiting" })));
    setStep("install");
    void install(ids);
  }

  const installTitle =
    installing || rows.length === 0
      ? "Installing your apps."
      : failedNames.length > 0
        ? failedNames.length === 1
          ? `${failedNames[0]} didn’t install.`
          : `${failedNames.length} apps didn’t install.`
        : "You’re set.";

  const installCopy =
    failedNames.length > 0
      ? installing
        ? "One app needs a second look; the rest keep going. A refused app stays in the list with its stage."
        : "The other apps are unchanged. Retry the failed app, or continue to Home and add it later."
      : finished
        ? "Your apps are installed. Continue to Home to start."
        : "Suite checks each signature before it uses the archive. Nothing else changes while the installs run.";

  const actions = (
    <Actions
      step={step}
      chosenCount={chosen.length}
      totalMiniapps={miniapps.length}
      unavailableNames={unavailableNames}
      installedCount={installedCount}
      totalRows={rows.length}
      failedNames={failedNames}
      catalogueUsable={catalogueUsable}
      busy={busy}
      installing={installing}
      onSkip={() => {
        setFollowMiniapps(false);
        setSelected(new Set());
        setStep("appearance");
      }}
      onContinue={() => setStep("appearance")}
      onBack={() => setStep("apps")}
      onInstall={startInstall}
      onFinish={() => void finish()}
    />
  );

  const marginCount =
    step === "install"
      ? `${installedCount} of ${rows.length}`
      : `${chosen.length} ${chosen.length === 1 ? "app" : "apps"}`;

  return (
    <div className="first-run" data-step={step}>
      <header className="first-run__header">
        <span className="first-run__brand">
          <SuiteMark size="md" />
          Suite
        </span>
        <StepRail step={step} />
      </header>

      <div className="first-run__shell">
        <main className="first-run__work">
          <div className="first-run__content">
            {completeError === null ? null : (
              <p className="first-run__error" role="alert">
                {completeError}
              </p>
            )}

            {step === "apps" ? (
              <>
                <h1 className="first-run__title">Welcome to Suite.</h1>
                <p className="first-run__lede">
                  Suite is a home for small apps that keep their files on your device. Choose the
                  ones you want now; you can add or remove them later.
                </p>
                {catalogueState === "loading" ? (
                  <div className="first-run__notice">
                    <p role="status">Reading the app catalogue…</p>
                  </div>
                ) : catalogueState === "error" ? (
                  <div className="first-run__notice">
                    <p role="alert">{catalogueError ?? "The app catalogue could not be read."}</p>
                    <p>
                      {onRefreshCatalogue === undefined
                        ? "Setup stays open."
                        : "Refresh to read it again. Setup stays open."}
                    </p>
                    {onRefreshCatalogue === undefined ? null : (
                      <Button
                        variant="secondary"
                        className="first-run__button"
                        onClick={onRefreshCatalogue}
                      >
                        Refresh
                      </Button>
                    )}
                  </div>
                ) : miniapps.length === 0 ? (
                  <div className="first-run__notice first-run__notice--empty">
                    <p>The signed catalogue has no apps for this device right now.</p>
                    <p>
                      {onRefreshCatalogue === undefined
                        ? "You can continue and add apps later from Home."
                        : "Refresh to check again, or continue and add apps later from Home."}
                    </p>
                    {onRefreshCatalogue === undefined ? null : (
                      <Button
                        variant="secondary"
                        className="first-run__button"
                        onClick={onRefreshCatalogue}
                      >
                        Refresh
                      </Button>
                    )}
                  </div>
                ) : (
                  <ul className="first-run__picker" aria-label="Apps">
                    {miniapps.map((miniapp) => (
                      <PickerRow
                        key={miniapp.id}
                        miniapp={miniapp}
                        selected={selected.has(miniapp.id)}
                        onSelect={() => toggle(miniapp.id)}
                      />
                    ))}
                  </ul>
                )}
              </>
            ) : null}

            {step === "appearance" ? (
              <>
                <h1 className="first-run__title">Make it yours.</h1>
                <p className="first-run__lede">
                  Pick a palette, a brightness and how much room controls get. The apps follow the
                  superapp, so this is the look every app opens in.
                </p>
                <Appearance theme={theme} onThemeChange={onThemeChange} />
                <Preview
                  theme={theme}
                  sample={
                    miniapps.find((miniapp) => miniapp.id === "canvas") ?? {
                      id: "canvas",
                      name: "Canvas",
                    }
                  }
                />
              </>
            ) : null}

            {step === "install" ? (
              <>
                <h1 className="first-run__title">{installTitle}</h1>
                <p className="first-run__lede">{installCopy}</p>
                <ul className="first-run__list first-run__install-list">
                  {rows.map((row) => (
                    <InstallRow
                      key={row.id}
                      miniapp={miniapps.find((candidate) => candidate.id === row.id)}
                      row={row}
                      progress={installProgress?.(row.id) ?? null}
                      onRetry={(id) => void install([id])}
                    />
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        </main>

        <aside
          className="first-run__margin"
          aria-labelledby="first-run-margin-title"
          {...(phone && step !== "appearance" ? { "data-hidden": "true" as const } : {})}
        >
          <div className="first-run__margin-head">
            <h2 className="first-run__margin-title" id="first-run-margin-title">
              {step === "install" ? "Progress" : "What this installs"}
            </h2>
            <span className="first-run__count">{marginCount}</span>
          </div>
          <div className="first-run__margin-body">
            {step === "apps" ? (
              chosen.length === 0 ? (
                <p className="first-run__empty">
                  No apps selected. You can add them later from Home&apos;s Edit.
                </p>
              ) : (
                <ul className="first-run__summary">
                  {chosen.map((miniapp) => (
                    <SummaryRow key={miniapp.id} miniapp={miniapp} />
                  ))}
                </ul>
              )
            ) : null}

            {step === "appearance" ? (
              chosen.length === 0 ? (
                <p className="first-run__empty">
                  No apps selected. You can add them later from Home&apos;s Edit.
                </p>
              ) : (
                <ul className="first-run__list">
                  {chosen.map((miniapp) => (
                    <ReviewRow
                      key={miniapp.id}
                      miniapp={miniapp}
                      open={openDetails === miniapp.id}
                      phone={phone}
                      onToggle={toggleDetails}
                    />
                  ))}
                </ul>
              )
            ) : null}

            {step === "install" ? (
              <ul className="first-run__summary">
                {rows.map((row) => {
                  const miniapp = miniapps.find((candidate) => candidate.id === row.id) ?? {
                    id: row.id,
                    name: row.id,
                  };
                  const state =
                    row.state === "failed"
                      ? "Failed"
                      : row.state === "installed"
                        ? "Installed"
                        : row.state === "installing"
                          ? "Installing"
                          : "Waiting";
                  return (
                    <SummaryRow
                      key={row.id}
                      miniapp={miniapp}
                      state={state}
                      {...(row.state === "failed"
                        ? { tone: "danger" as const }
                        : row.state === "installed"
                          ? { tone: "success" as const }
                          : {})}
                    />
                  );
                })}
              </ul>
            ) : null}
          </div>
          {phone ? null : <div className="first-run__margin-foot">{actions}</div>}
          {phone || openDetailsMiniapp === null ? null : (
            <div
              ref={popoverRef}
              id={`first-run-details-${openDetailsMiniapp.id}`}
              className="first-run__popover"
              role="region"
              aria-label={`${openDetailsMiniapp.name} details`}
            >
              <DetailsHead
                miniapp={openDetailsMiniapp}
                variant="popover"
                onClose={() => closeDetails(true)}
              />
              <div className="first-run__popover-body">
                <DetailsContent miniapp={openDetailsMiniapp} />
              </div>
            </div>
          )}
        </aside>
      </div>

      {phone ? <div className="first-run__mobile-bar">{actions}</div> : null}

      {phone && openDetailsMiniapp !== null ? (
        <dialog
          ref={sheetRef}
          id={SHEET_ID}
          className="first-run__sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="first-run-sheet-title"
          onCancel={(event) => {
            event.preventDefault();
            closeDetails(true);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            closeDetails(true);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDetails(true);
          }}
        >
          <div className="first-run__grabber" aria-hidden="true" />
          <DetailsHead
            miniapp={openDetailsMiniapp}
            closeRef={sheetCloseRef}
            variant="sheet"
            onClose={() => closeDetails(true)}
          />
          <div className="first-run__sheet-body">
            <DetailsContent miniapp={openDetailsMiniapp} />
          </div>
          <div className="first-run__sheet-actions">
            <Button
              variant="secondary"
              className="first-run__button"
              onClick={() => closeDetails(true)}
            >
              Done
            </Button>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}
