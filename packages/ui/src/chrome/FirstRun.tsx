import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import type { PackInstallProgress as PackInstallProgressValue } from "@suite/contracts";
import { DENSITIES, DENSITY_LABELS, type Density, PRESETS, type ThemeMode } from "@suite/theme";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { PackInstallProgress } from "./PackInstallProgress.js";
import type { PackStatus } from "./PackCard.js";
import { hasPackMark, PackMark, type PackMarkSize } from "./PackMark.js";

/**
 * First run.
 *
 * A host surface, not a pack and not a Screen: choose the apps, choose how Suite looks, watch
 * them install, then hand the person to an empty Home. The host owns the catalogue, the theme
 * and the installer; this component owns the question and its progress.
 *
 * The composition is the Margin direction: the working column is the step, the 400px margin
 * carries the chosen apps and the action, and neither scrolls the other. At phone the margin
 * becomes a section under the work on Look and the action moves to a fixed bar. Every app row
 * shows only its mark, name, version and one catalogue sentence; the publisher, fingerprint,
 * pack id and access live behind Details.
 */
export type FirstRunStep = "apps" | "appearance" | "install";
export type FirstRunMode = ThemeMode | "system";
/** What the host knows about the verified catalogue when the wizard paints. */
export type FirstRunCatalogueState = "loading" | "ready" | "error";

export interface FirstRunPack {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly version?: string;
  readonly status?: PackStatus;
  /** What the catalogue showed: who signed it and which capabilities it declares. */
  readonly publisher?: string;
  /** The publisher key fingerprint the catalogue showed, when the host has one. */
  readonly publisherFingerprint?: string;
  readonly capabilities?: readonly string[];
}

export interface FirstRunTheme {
  readonly preset: string;
  /** `system` keeps following the OS; the host resolves light or dark for the paint. */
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
  readonly packs: readonly FirstRunPack[];
  readonly theme: FirstRunTheme;
  readonly onThemeChange: (theme: FirstRunTheme) => void;
  /** Install one pack. The component calls these concurrently, one per selected pack. */
  readonly onInstall: (id: string) => Promise<FirstRunInstall>;
  /** The stage each install is at, by pack id; absent when the host has none. */
  readonly installProgress?: (packId: string) => PackInstallProgressValue | null;
  /** Leave the wizard. The host shows the empty Home only after this returns. */
  readonly onComplete: () => void | Promise<void>;
  /**
   * The catalogue's state. `loading` and `error` replace the picker, and an unknown
   * catalogue cannot be completed: the host would be recording a setup nobody reviewed.
   */
  readonly catalogueState?: FirstRunCatalogueState;
  /** The catalogue's own refusal sentence, shown verbatim in the error state. */
  readonly catalogueError?: string | null;
  /** Read the catalogue again from the apps step. */
  readonly onRefreshCatalogue?: () => void;
  /** Story and resumed-flow seams; the host omits both on a fresh install. */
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
const DENSITY_OPTIONS: readonly { readonly id: Density; readonly label: string }[] =
  DENSITIES.map((density) => ({ id: density, label: DENSITY_LABELS[density] }));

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

function CheckIcon({ className }: { readonly className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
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

function AppMark({ pack, size }: { readonly pack: FirstRunPack; readonly size: PackMarkSize }) {
  if (hasPackMark(pack.id)) return <PackMark id={pack.id} size={size} />;
  const initial = pack.name.trim().slice(0, 1).toUpperCase();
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
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="first-run__choice"
    >
      <CheckIcon className="first-run__tick" />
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

function Preview({ theme, sample }: { readonly theme: FirstRunTheme; readonly sample: FirstRunPack }) {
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
          <AppMark pack={sample} size="sm" />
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
  "identity.pack": "Uses a key derived for this app",
  recents: "Reads your recent files",
  notifications: "Can show reminders",
};

function accessCopy(capability: string): string {
  return ACCESS_COPY[capability] ?? capability.replace(/[._]/gu, " ");
}

/** The publisher's name from a host string that may also carry its key fingerprint. */
function publisherName(publisher: string | undefined): string | null {
  if (publisher === undefined) return null;
  const [name = ""] = publisher.split(" · ");
  return name.length > 0 ? name : null;
}

function DetailsContent({ pack }: { readonly pack: FirstRunPack }) {
  const publisher = publisherName(pack.publisher);
  const fingerprint = pack.publisherFingerprint?.trim();
  const access = [...new Set((pack.capabilities ?? []).map(accessCopy))];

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
        <dt>Pack id</dt>
        <dd className="first-run__mono">{pack.id}</dd>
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
      <p className="first-run__details-foot">
        Signature verified against the signed catalogue.
      </p>
    </div>
  );
}

function DetailsHead({
  pack,
  closeRef,
  variant,
  onClose,
}: {
  readonly pack: FirstRunPack;
  readonly closeRef?: RefObject<HTMLButtonElement | null>;
  readonly variant: "popover" | "sheet";
  readonly onClose: () => void;
}) {
  const publisher = publisherName(pack.publisher);
  return (
    <div className={variant === "sheet" ? "first-run__sheet-head" : "first-run__popover-head"}>
      <AppMark pack={pack} size="lg" />
      <div className="min-w-0 flex-1">
        <h2
          className={
            variant === "sheet" ? "first-run__sheet-title" : "first-run__popover-title"
          }
          {...(variant === "sheet" ? { id: "first-run-sheet-title" } : {})}
        >
          {pack.name}
        </h2>
        <p className={variant === "sheet" ? "first-run__sheet-sub" : "first-run__popover-sub"}>
          {pack.version === undefined ? "Version not listed" : `Version ${pack.version}`}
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
  pack,
  open,
  phone,
  onToggle,
}: {
  readonly pack: FirstRunPack;
  readonly open: boolean;
  readonly phone: boolean;
  readonly onToggle: (pack: FirstRunPack, trigger: HTMLButtonElement) => void;
}) {
  return (
    <li className="first-run__row" data-open={open ? "true" : undefined}>
      <AppMark pack={pack} size="md" />
      <div className="first-run__row-main">
        <div className="first-run__row-top">
          <span className="first-run__row-name">{pack.name}</span>
          {pack.version === undefined ? null : (
            <span className="first-run__row-version">{pack.version}</span>
          )}
        </div>
        {pack.description === undefined ? null : (
          <p className="first-run__row-desc">{pack.description}</p>
        )}
      </div>
      <button
        type="button"
        className="first-run__details"
        data-first-run-details-trigger=""
        aria-label={`Details for ${pack.name}`}
        aria-controls={phone ? SHEET_ID : `first-run-details-${pack.id}`}
        {...(phone
          ? { "aria-haspopup": "dialog" as const }
          : { "aria-expanded": open })}
        onClick={(event) => onToggle(pack, event.currentTarget)}
      >
        Details
        <ChevronIcon />
      </button>
    </li>
  );
}

function PickerRow({
  pack,
  selected,
  onSelect,
}: {
  readonly pack: FirstRunPack;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  const available = (pack.status ?? "available") === "available";
  const status =
    pack.status === "installed"
      ? "Already installed"
      : pack.status === "update"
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
        <AppMark pack={pack} size="lg" />
        <span className="first-run__pick-main">
          <span className="first-run__pick-top">
            <span className="first-run__pick-name">{pack.name}</span>
            {pack.version === undefined ? null : (
              <span className="first-run__pick-version">{pack.version}</span>
            )}
          </span>
          {pack.description === undefined ? null : (
            <span className="first-run__pick-desc">{pack.description}</span>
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
  pack,
  row,
  progress,
  onRetry,
}: {
  readonly pack: FirstRunPack | undefined;
  readonly row: FirstRunRow;
  readonly progress: PackInstallProgressValue | null;
  readonly onRetry: (id: string) => void;
}) {
  const name = pack?.name ?? row.id;
  const failed = row.state === "failed";
  const installed = row.state === "installed";
  const markPack = pack ?? { id: row.id, name };

  return (
    <li className="first-run__row first-run__install-row">
      <AppMark pack={markPack} size="lg" />
      <div className="first-run__row-main">
        <div className="first-run__row-top">
          <span className="first-run__row-name">{name}</span>
        </div>
        {pack?.description === undefined ? null : (
          <p className="first-run__row-desc">{pack.description}</p>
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
            <PackInstallProgress progress={progress} label={name} />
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
  pack,
  state,
  tone,
}: {
  readonly pack: FirstRunPack;
  readonly state?: string;
  readonly tone?: "success" | "danger";
}) {
  return (
    <li className="first-run__summary-row">
      <AppMark pack={pack} size="sm" />
      <span className="first-run__summary-name">{pack.name}</span>
      {state === undefined ? (
        pack.version === undefined ? null : (
          <span className="first-run__summary-state">{pack.version}</span>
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
  readonly totalPacks: number;
  readonly unavailableNames: readonly string[];
  readonly installedCount: number;
  readonly totalRows: number;
  readonly failedNames: readonly string[];
  readonly catalogueKnown: boolean;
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
  totalPacks,
  unavailableNames,
  installedCount,
  totalRows,
  failedNames,
  catalogueKnown,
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
    note = catalogueKnown ? (
      totalPacks === 0 ? (
        "No apps chosen"
      ) : (
        <>
          <strong>
            {chosenCount} of {totalPacks}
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
          disabled={!catalogueKnown}
          onClick={onSkip}
        >
          Skip choosing for now
        </Button>
        <Button
          variant="primary"
          className="first-run__button"
          disabled={!catalogueKnown}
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
          disabled={busy || !catalogueKnown}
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
        disabled={busy || installing || !catalogueKnown}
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
  packs,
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
   * The host can mount the wizard before its catalogue scan answers, so the pack list may
   * arrive on a later paint. Until the person touches the selection, every available pack that
   * appears is chosen; an installed, update or unavailable row is not a choice for a new
   * profile. A card they clicked stays their answer.
   */
  const [followPacks, setFollowPacks] = useState(initialSelected === undefined);
  const [rows, setRows] = useState<readonly FirstRunRow[]>(initialRows ?? []);
  const [busy, setBusy] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [openDetails, setOpenDetails] = useState<string | null>(null);
  const phone = usePhoneLayout();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDialogElement | null>(null);
  const sheetCloseRef = useRef<HTMLButtonElement | null>(null);
  const catalogueKnown = catalogueState === "ready";

  useEffect(() => {
    if (!followPacks) return;
    setSelected(
      new Set(
        packs
          .filter((pack) => (pack.status ?? "available") === "available")
          .map((pack) => pack.id),
      ),
    );
  }, [followPacks, packs]);

  const chosen = packs.filter((pack) => selected.has(pack.id));
  const unavailableNames = packs
    .filter((pack) => pack.status === "unavailable")
    .map((pack) => pack.name);
  const installedCount = rows.filter((row) => row.state === "installed").length;
  const failedRows = rows.filter((row) => row.state === "failed");
  const failedNames = failedRows.map(
    (row) => packs.find((candidate) => candidate.id === row.id)?.name ?? row.id,
  );
  const installing = rows.some((row) => row.state === "installing" || row.state === "queued");
  const finished = rows.length > 0 && rows.every((row) => row.state === "installed");
  const openDetailsPack =
    openDetails === null ? null : (chosen.find((pack) => pack.id === openDetails) ?? null);

  useEffect(() => {
    setOpenDetails(null);
  }, [step, phone]);

  useEffect(() => {
    setOpenDetails((current) =>
      current === null || chosen.some((pack) => pack.id === current) ? current : null,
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
    setFollowPacks(false);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleDetails(pack: FirstRunPack, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setOpenDetails((current) => (current === pack.id ? null : pack.id));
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
    if (!catalogueKnown) {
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
        error instanceof Error ? error.message : "The host could not finish setup.",
      );
    } finally {
      setBusy(false);
    }
  }

  function startInstall() {
    if (!catalogueKnown) {
      setCompleteError(
        catalogueError ?? "The app catalogue has not loaded yet. Refresh and try again.",
      );
      return;
    }
    if (chosen.length === 0) {
      void finish();
      return;
    }
    const ids = chosen.map((pack) => pack.id);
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
      totalPacks={packs.length}
      unavailableNames={unavailableNames}
      installedCount={installedCount}
      totalRows={rows.length}
      failedNames={failedNames}
      catalogueKnown={catalogueKnown}
      busy={busy}
      installing={installing}
      onSkip={() => {
        setFollowPacks(false);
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
          <span className="first-run__brand-tile" aria-hidden="true">
            <span className="first-run__brand-diamond" />
          </span>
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
                    <p role="alert">
                      {catalogueError ?? "The app catalogue could not be read."}
                    </p>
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
                ) : packs.length === 0 ? (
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
                    {packs.map((pack) => (
                      <PickerRow
                        key={pack.id}
                        pack={pack}
                        selected={selected.has(pack.id)}
                        onSelect={() => toggle(pack.id)}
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
                  Pick a palette, a brightness and how much room controls get. The apps follow
                  the host, so this is the look every app opens in.
                </p>
                <Appearance theme={theme} onThemeChange={onThemeChange} />
                <Preview
                  theme={theme}
                  sample={packs.find((pack) => pack.id === "canvas") ?? { id: "canvas", name: "Canvas" }}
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
                      pack={packs.find((candidate) => candidate.id === row.id)}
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
                  {chosen.map((pack) => (
                    <SummaryRow key={pack.id} pack={pack} />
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
                  {chosen.map((pack) => (
                    <ReviewRow
                      key={pack.id}
                      pack={pack}
                      open={openDetails === pack.id}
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
                  const pack =
                    packs.find((candidate) => candidate.id === row.id) ?? {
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
                      pack={pack}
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
          {phone || openDetailsPack === null ? null : (
            <div
              ref={popoverRef}
              id={`first-run-details-${openDetailsPack.id}`}
              className="first-run__popover"
              role="region"
              aria-label={`${openDetailsPack.name} details`}
            >
              <DetailsHead
                pack={openDetailsPack}
                variant="popover"
                onClose={() => closeDetails(true)}
              />
              <div className="first-run__popover-body">
                <DetailsContent pack={openDetailsPack} />
              </div>
            </div>
          )}
        </aside>
      </div>

      {phone ? <div className="first-run__mobile-bar">{actions}</div> : null}

      {phone && openDetailsPack !== null ? (
        <dialog
          ref={sheetRef}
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
            pack={openDetailsPack}
            closeRef={sheetCloseRef}
            variant="sheet"
            onClose={() => closeDetails(true)}
          />
          <div className="first-run__sheet-body">
            <DetailsContent pack={openDetailsPack} />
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
