import { type ReactNode, useEffect, useRef, useState } from "react";
import { MiniappLibrary, type MiniappLibraryProps } from "./MiniappLibrary.js";
import type { ChromeTheme, ScreenSummary, ThemeChoice, ThemeChoiceRow } from "./types.js";

export const miniappSettingsSections = ["appearance", "home", "miniapps", "data"] as const;
export type MiniappSettingsSection = (typeof miniappSettingsSections)[number];

/** One installed miniapp a backup records, so the catalogue can reinstall it. */
export interface BackupInstalledMiniappView {
  readonly id: string;
  readonly publisher: string;
  readonly version: string;
  readonly capabilities: readonly string[];
}

/** What a decrypted backup contains. The superapp decrypts; this surface only draws it. */
export interface BackupSummaryView {
  readonly createdAt: number;
  readonly bytes: number;
  readonly documents: number;
  readonly miniappFiles: number;
  readonly state: number;
  readonly identity: number;
  readonly installedMiniapps: readonly BackupInstalledMiniappView[];
}

/** The Backup section's data and actions. Absent means the superapp does not serve it. */
export interface MiniappSettingsDataProps {
  readonly busy: boolean;
  /** A superapp sentence from the last backup action. It never carries a passphrase. */
  readonly notice: string | null;
  /** The chosen file, before (`summary: null`) and after it is decrypted. */
  readonly selected: {
    readonly name: string;
    readonly summary: BackupSummaryView | null;
  } | null;
  readonly onExport: (passphrase: string) => void;
  readonly onChooseRestore: () => void;
  readonly onInspect: (passphrase: string) => void;
  readonly onRestore: (options: {
    readonly passphrase: string;
    readonly includeIdentity: boolean;
    readonly confirmReplace: boolean;
  }) => void;
  readonly onCancelRestore: () => void;
  /** A wipe is in flight; the confirm control and the entry point are disabled. */
  readonly resetBusy: boolean;
  /** A superapp sentence about a failed reset. A success restarts the superapp instead. */
  readonly resetNotice: string | null;
  /** Remove this installation's data. The superapp relaunches into first run. */
  readonly onReset: () => void;
}

const MODES = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "Follow the system"],
] as const;

const DENSITIES = [
  ["compact", "Compact"],
  ["cozy", "Cozy"],
  ["comfortable", "Comfortable"],
] as const;

export interface MiniappSettingsProps {
  readonly open: boolean;
  readonly section: MiniappSettingsSection;
  readonly theme: ChromeTheme;
  /** The palettes the superapp offers, resolved so labels cannot drift. */
  readonly themeChoices: readonly ThemeChoiceRow[];
  /** Every Screen on this device, for the Home role. */
  readonly screens: readonly ScreenSummary[];
  /** The same library a Screen can hold; the superapp owns its data and actions. */
  readonly library: MiniappLibraryProps;
  /** The app a toast asked to show. The Ledger selects it and focuses its record. */
  readonly focusMiniappId?: string | null;
  /** Superapp chrome drawn inside the dialog: the install toast. */
  readonly toast?: ReactNode;
  /** The encrypted backup section, or absent when this superapp does not serve one. */
  readonly data?: MiniappSettingsDataProps;
  readonly onSection: (section: MiniappSettingsSection) => void;
  readonly onClose: () => void;
  /**
   * The control that opened Settings, so closing it puts the keyboard back there.
   *
   * The superapp passes the element it actually used — the bar's Settings button — rather than
   * this surface looking up a button by id. Null means the superapp opened it from a route that
   * owns its own focus return (a menu, the picker or the Command Surface).
   */
  readonly returnFocusTo?: HTMLElement | null;
  readonly onSetTheme: (choice: ThemeChoice) => void;
  readonly onOpenScreen: (screenId: string) => void;
  readonly onSetHomeScreen: (screenId: string) => void;
}

function ChoiceButton({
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
      className={selected ? "action settings-choice is-selected" : "action settings-choice"}
      aria-pressed={selected}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {label}
    </button>
  );
}

function ActionButton({
  label,
  onClick,
  disabled,
  ariaLabel,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly ariaLabel: string;
}) {
  return (
    <button
      type="button"
      className="action"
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

function backupDate(createdAt: number): string {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? "an unknown date" : date.toLocaleString();
}

function SecretField({
  id,
  label,
  value,
  onChange,
  disabled,
  show,
  onToggle,
  autoComplete,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled: boolean;
  readonly show: boolean;
  readonly onToggle: () => void;
  readonly autoComplete: "new-password" | "off";
}) {
  return (
    <div className="settings-secret">
      <label htmlFor={id}>{label}</label>
      <div className="settings-secret-row">
        <input
          id={id}
          className="field"
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          spellCheck={false}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className="action settings-reveal"
          aria-pressed={show}
          aria-label={`${show ? "Hide" : "Show"} ${label.toLowerCase()}`}
          disabled={disabled}
          onClick={onToggle}
        >
          {show ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

function SettingsHomeRow({
  screen,
  onOpenScreen,
  onSetHomeScreen,
}: {
  readonly screen: ScreenSummary;
  readonly onOpenScreen: MiniappSettingsProps["onOpenScreen"];
  readonly onSetHomeScreen: MiniappSettingsProps["onSetHomeScreen"];
}) {
  return (
    <li className="settings-screen">
      <div className="settings-screen-name">
        <span>{screen.name}</span>
        {screen.home ? <span className="screen-badge">Home</span> : null}
        {screen.open ? <span className="screen-badge">Open</span> : null}
        {screen.readable === false ? <span className="screen-badge">Unavailable</span> : null}
      </div>
      <div className="settings-screen-tools">
        <ActionButton
          label="Open"
          ariaLabel={`Open ${screen.name}`}
          onClick={() => onOpenScreen(screen.id)}
        />
        <ActionButton
          label={screen.home ? "This is Home" : "Set as Home"}
          ariaLabel={`${screen.home ? "This is Home" : "Set as Home"}: ${screen.name}`}
          disabled={screen.home || screen.readable === false}
          onClick={() => onSetHomeScreen(screen.id)}
        />
      </div>
    </li>
  );
}

/**
 * The superapp Settings surface.
 *
 * Appearance is superapp state, Home is a role over the Screen set, and Miniapps is the same
 * catalogue widget a Screen can hold. It draws the snapshot it is given and calls a callback;
 * it never keeps a preference or a document here.
 */
export function MiniappSettings({
  open,
  section,
  theme,
  themeChoices,
  screens,
  library,
  focusMiniappId,
  toast,
  data,
  onSection,
  onClose,
  returnFocusTo,
  onSetTheme,
  onOpenScreen,
  onSetHomeScreen,
}: MiniappSettingsProps) {
  const mode = theme.source ?? theme.mode ?? "system";
  const density = theme.density ?? "cozy";
  const nav = useRef(new Map<MiniappSettingsSection, HTMLButtonElement>());
  const wasOpen = useRef(false);
  const restoreTo = useRef<HTMLElement | null>(null);
  const [exportPassphrase, setExportPassphrase] = useState("");
  const [exportConfirm, setExportConfirm] = useState("");
  const [restorePassphrase, setRestorePassphrase] = useState("");
  const [showExport, setShowExport] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showRestore, setShowRestore] = useState(false);
  const [includeIdentity, setIncludeIdentity] = useState(false);
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmed, setResetConfirmed] = useState(false);
  const resetTrigger = useRef<HTMLButtonElement | null>(null);
  const resetCheckbox = useRef<HTMLInputElement | null>(null);
  const returnResetFocus = useRef(false);
  const sections =
    data === undefined
      ? miniappSettingsSections.filter((id) => id !== "data")
      : miniappSettingsSections;

  /** Closing the surface forgets every secret it held. */
  useEffect(() => {
    if (open) return;
    setExportPassphrase("");
    setExportConfirm("");
    setRestorePassphrase("");
    setShowExport(false);
    setShowConfirm(false);
    setShowRestore(false);
    setIncludeIdentity(false);
    setReplaceConfirmed(false);
    setResetOpen(false);
    setResetConfirmed(false);
  }, [open]);

  // Opening the reset confirmation lands on the acknowledgement, never on the
  // destructive button. Cancel moves the keyboard back to the entry point.
  useEffect(() => {
    if (!resetOpen) return;
    resetCheckbox.current?.focus();
  }, [resetOpen]);

  // Cancel returns the keyboard to the entry point once it is back in the tree.
  useEffect(() => {
    if (resetOpen || !returnResetFocus.current) return;
    returnResetFocus.current = false;
    resetTrigger.current?.focus();
  }, [resetOpen]);

  const cancelReset = (): void => {
    returnResetFocus.current = true;
    setResetOpen(false);
    setResetConfirmed(false);
  };

  // A different chosen file starts a new restore, so the old passphrase and
  // confirmations cannot carry over to it.
  useEffect(() => {
    setRestorePassphrase("");
    setIncludeIdentity(false);
    setReplaceConfirmed(false);
  }, [data?.selected?.name]);

  const exportMismatch = exportConfirm.length > 0 && exportConfirm !== exportPassphrase;
  const canExport = exportPassphrase.length >= 8 && exportConfirm.length >= 8 && !exportMismatch;
  const restoreSummary = data?.selected?.summary ?? null;
  const canInspect = restorePassphrase.length > 0 && restoreSummary === null;
  const canRestore = restoreSummary !== null && restorePassphrase.length > 0 && replaceConfirmed;

  // Opening Settings puts the keyboard on the active section, as the vanilla page did.
  // A toast that names an app owns focus instead: its record is the thing to read.
  useEffect(() => {
    if (!open || (focusMiniappId !== null && focusMiniappId !== undefined)) return;
    nav.current.get(section)?.focus();
  }, [focusMiniappId, open, section]);

  /**
   * Closing puts the keyboard back on the control that opened Settings.
   *
   * A section keeps no state once closed, so the superapp hands in the trigger element. The
   * element is checked for connection: a bar that was replaced while Settings was up leaves
   * nothing to focus, and focusing a detached node would silently drop the keyboard.
   */
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      restoreTo.current = returnFocusTo ?? null;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const target = restoreTo.current;
    restoreTo.current = null;
    if (target?.isConnected === true) target.focus();
  }, [open, returnFocusTo]);

  /** Apply one choice: merge it with the resolved theme the superapp already draws. */
  const chooseTheme = (patch: Partial<ThemeChoice>): void => {
    onSetTheme({
      preset: theme.preset ?? "suite",
      mode: theme.source ?? "system",
      density: theme.density ?? "cozy",
      ...patch,
    });
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a press on the backdrop closes; Escape is bound on the document by the shell.
    <section
      id="settings-surface"
      className="command-surface settings-surface"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      hidden={!open}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="command-box settings-box">
        <header className="command-head settings-head">
          <h1 id="settings-title">Settings</h1>
          <button
            id="settings-close"
            className="command-close"
            type="button"
            aria-label="Close settings"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <nav id="settings-nav" className="settings-nav" aria-label="Settings sections">
          {sections.map((id) => (
            <button
              key={id}
              type="button"
              data-section={id}
              aria-pressed={section === id}
              ref={(node) => {
                if (node === null) nav.current.delete(id);
                else nav.current.set(id, node);
              }}
              onClick={() => onSection(id)}
            >
              {id === "appearance"
                ? "Appearance"
                : id === "home"
                  ? "Home"
                  : id === "miniapps"
                    ? "Miniapps"
                    : "Backup"}
            </button>
          ))}
        </nav>

        <div className={section === "miniapps" ? "settings-body is-miniapps" : "settings-body"}>
          <section
            id="settings-appearance"
            className="settings-section"
            aria-label="Appearance"
            hidden={section !== "appearance"}
          >
            <h2>Palette</h2>
            <div id="settings-presets" className="settings-choices">
              {themeChoices.map((preset) => (
                <ChoiceButton
                  key={preset.id}
                  label={preset.name}
                  selected={theme.preset === preset.id}
                  onClick={() => chooseTheme({ preset: preset.id })}
                />
              ))}
            </div>
            <h2>Brightness</h2>
            <div id="settings-modes" className="settings-choices">
              {MODES.map(([value, label]) => (
                <ChoiceButton
                  key={value}
                  label={label}
                  selected={mode === value}
                  onClick={() => chooseTheme({ mode: value })}
                />
              ))}
            </div>
            <h2>Density</h2>
            <div id="settings-densities" className="settings-choices">
              {DENSITIES.map(([value, label]) => (
                <ChoiceButton
                  key={value}
                  label={label}
                  selected={density === value}
                  onClick={() => chooseTheme({ density: value })}
                />
              ))}
            </div>
            <p className="settings-note">
              The superapp applies this to every open app. A miniapp installed later opens in the
              same choice.
            </p>
          </section>

          <section
            id="settings-home"
            className="settings-section"
            aria-label="Home"
            hidden={section !== "home"}
          >
            <p className="settings-note">
              Home is a role, not a fixed tab. The Suite mark opens the Screen chosen here.
            </p>
            <ul id="settings-screens" className="settings-screens">
              {screens.length === 0 ? (
                <p className="empty">No Screens on this device.</p>
              ) : (
                screens.map((screen) => (
                  <SettingsHomeRow
                    key={screen.id}
                    screen={screen}
                    onOpenScreen={onOpenScreen}
                    onSetHomeScreen={onSetHomeScreen}
                  />
                ))
              )}
            </ul>
          </section>

          <section
            id="settings-miniapps"
            className="settings-section"
            aria-label="Miniapps"
            hidden={section !== "miniapps"}
          >
            <div id="settings-apps" className="apps-widget">
              <MiniappLibrary
                {...library}
                {...(focusMiniappId === undefined ? {} : { focusMiniappId })}
              />
            </div>
          </section>

          {data === undefined ? null : (
            <section
              id="settings-data"
              className="settings-section"
              aria-label="Backup and reset"
              hidden={section !== "data"}
            >
              <h2>Export a backup</h2>
              <p className="settings-note">
                One encrypted file carries this installation's documents, app files, Screens,
                grants, theme and settings, and the device identity. The identity keeps app
                identities and sync membership; restoring it is a separate choice. Anyone with the
                file and its passphrase can read it.
              </p>
              <div className="settings-secrets">
                <SecretField
                  id="backup-export-passphrase"
                  label="Export passphrase"
                  value={exportPassphrase}
                  onChange={setExportPassphrase}
                  disabled={data.busy}
                  show={showExport}
                  onToggle={() => setShowExport((value) => !value)}
                  autoComplete="new-password"
                />
                <SecretField
                  id="backup-export-confirm"
                  label="Confirm passphrase"
                  value={exportConfirm}
                  onChange={setExportConfirm}
                  disabled={data.busy}
                  show={showConfirm}
                  onToggle={() => setShowConfirm((value) => !value)}
                  autoComplete="new-password"
                />
              </div>
              <p className="settings-note">
                At least 8 characters. There is no recovery if it is lost.
              </p>
              {exportMismatch ? (
                <p className="settings-note" role="alert">
                  The passphrases do not match.
                </p>
              ) : null}
              <div className="settings-choices">
                <button
                  type="button"
                  className="action action-primary"
                  disabled={data.busy || !canExport}
                  onClick={() => {
                    if (!canExport) return;
                    data.onExport(exportPassphrase);
                    setExportPassphrase("");
                    setExportConfirm("");
                  }}
                >
                  {data.busy ? "Working…" : "Export a backup"}
                </button>
              </div>

              <h2>Restore a backup</h2>
              <p className="settings-note">
                Restoring replaces the Suite data on this device. A backup of what is here is
                written first, and Suite restarts when the restore finishes.
              </p>
              {data.selected === null ? (
                <div className="settings-choices">
                  <button
                    type="button"
                    className="action"
                    disabled={data.busy}
                    onClick={data.onChooseRestore}
                  >
                    Choose a backup…
                  </button>
                </div>
              ) : (
                <>
                  <p className="settings-note">
                    {data.selected.name}
                    {restoreSummary === null
                      ? ""
                      : ` · ${backupDate(restoreSummary.createdAt)} · ${restoreSummary.documents} documents · ${restoreSummary.miniappFiles} app files · ${restoreSummary.state} settings · ${restoreSummary.identity} identity`}
                  </p>
                  {restoreSummary === null ? null : (
                    <p className="settings-note">
                      {restoreSummary.installedMiniapps.length === 0
                        ? "No installed apps are recorded in this backup."
                        : `Installed apps recorded: ${restoreSummary.installedMiniapps
                            .map((miniapp) => `${miniapp.id} ${miniapp.version}`)
                            .join(", ")}. Reinstall them from the catalogue.`}
                    </p>
                  )}
                  <div className="settings-secrets">
                    <SecretField
                      id="backup-restore-passphrase"
                      label="Restore passphrase"
                      value={restorePassphrase}
                      onChange={setRestorePassphrase}
                      disabled={data.busy}
                      show={showRestore}
                      onToggle={() => setShowRestore((value) => !value)}
                      autoComplete="off"
                    />
                  </div>
                  {restoreSummary === null ? (
                    <div className="settings-choices">
                      <button
                        type="button"
                        className="action"
                        disabled={data.busy || !canInspect}
                        onClick={() => data.onInspect(restorePassphrase)}
                      >
                        Open this backup
                      </button>
                    </div>
                  ) : (
                    <>
                      {restoreSummary.identity > 0 ? (
                        <label className="settings-check">
                          <input
                            type="checkbox"
                            checked={includeIdentity}
                            disabled={data.busy}
                            onChange={(event) => setIncludeIdentity(event.target.checked)}
                          />
                          <span>
                            Replace this device's identity with the one in the backup. Leave it off
                            to keep this device's current key; if this device has none, it makes a
                            new one. Two live devices with one identity can conflict in sync.
                          </span>
                        </label>
                      ) : null}
                      <label className="settings-check">
                        <input
                          type="checkbox"
                          checked={replaceConfirmed}
                          disabled={data.busy}
                          onChange={(event) => setReplaceConfirmed(event.target.checked)}
                        />
                        <span>I understand this replaces the Suite data on this device.</span>
                      </label>
                      <div className="settings-choices">
                        <button
                          type="button"
                          className="action action-confirm"
                          disabled={data.busy || !canRestore}
                          onClick={() =>
                            data.onRestore({
                              passphrase: restorePassphrase,
                              includeIdentity,
                              confirmReplace: replaceConfirmed,
                            })
                          }
                        >
                          {data.busy ? "Restoring…" : "Restore this backup"}
                        </button>
                        <button
                          type="button"
                          className="action"
                          disabled={data.busy}
                          onClick={() => {
                            data.onCancelRestore();
                            setRestorePassphrase("");
                            setIncludeIdentity(false);
                            setReplaceConfirmed(false);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </>
                  )}
                </>
              )}
              {data.notice === null ? null : (
                <p className="settings-note" role="status">
                  {data.notice}
                </p>
              )}

              <div className="settings-danger">
                <h2>Reset Suite</h2>
                <p className="settings-note">
                  Reset returns this installation to its first-run state. It removes this device's
                  documents, app files, consent and publisher trust, Screens, theme and settings,
                  recents, reminders, installed apps and the device identity. The app code stays.
                  This cannot be undone.
                </p>
                <div className="settings-choices">
                  <button
                    type="button"
                    className="action"
                    disabled={data.busy || data.resetBusy}
                    onClick={() => {
                      document.getElementById("backup-export-passphrase")?.focus();
                    }}
                  >
                    Export a backup first
                  </button>
                </div>
                {resetOpen ? (
                  <>
                    <label className="settings-check">
                      <input
                        ref={resetCheckbox}
                        type="checkbox"
                        checked={resetConfirmed}
                        disabled={data.resetBusy}
                        onChange={(event) => setResetConfirmed(event.target.checked)}
                      />
                      <span>
                        I understand Reset Suite removes the data listed above and cannot be undone.
                      </span>
                    </label>
                    <div className="settings-choices">
                      <button
                        type="button"
                        className="action action-confirm"
                        disabled={data.resetBusy || !resetConfirmed}
                        onClick={() => data.onReset()}
                      >
                        {data.resetBusy ? "Resetting…" : "Reset Suite"}
                      </button>
                      <button
                        type="button"
                        className="action"
                        disabled={data.resetBusy}
                        onClick={cancelReset}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="settings-choices">
                    <button
                      ref={resetTrigger}
                      type="button"
                      className="action"
                      disabled={data.busy || data.resetBusy}
                      onClick={() => setResetOpen(true)}
                    >
                      Reset Suite…
                    </button>
                  </div>
                )}
                {data.resetNotice === null ? null : (
                  <p className="settings-note" role="alert">
                    {data.resetNotice}
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
        {toast ?? null}
      </div>
    </section>
  );
}
