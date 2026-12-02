import { useEffect, useRef } from "react";
import { PackLibrary, type PackLibraryProps } from "./PackLibrary.js";
import type {
  ChromeTheme,
  ScreenSummary,
  ThemeChoice,
  ThemeChoiceRow,
} from "./types.js";

export const packSettingsSections = ["appearance", "home", "packs"] as const;
export type PackSettingsSection = (typeof packSettingsSections)[number];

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

export interface PackSettingsProps {
  readonly open: boolean;
  readonly section: PackSettingsSection;
  readonly theme: ChromeTheme;
  /** The palettes the host offers, resolved so labels cannot drift. */
  readonly themeChoices: readonly ThemeChoiceRow[];
  /** Every Screen on this device, for the Home role. */
  readonly screens: readonly ScreenSummary[];
  /** The same library a Screen can hold; the host owns its data and actions. */
  readonly library: PackLibraryProps;
  readonly onSection: (section: PackSettingsSection) => void;
  readonly onClose: () => void;
  /**
   * The control that opened Settings, so closing it puts the keyboard back there.
   *
   * The host passes the element it actually used — the bar's Settings button — rather than
   * this surface looking up a button by id. Null means the host opened it from a route that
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

function SettingsHomeRow({
  screen,
  onOpenScreen,
  onSetHomeScreen,
}: {
  readonly screen: ScreenSummary;
  readonly onOpenScreen: PackSettingsProps["onOpenScreen"];
  readonly onSetHomeScreen: PackSettingsProps["onSetHomeScreen"];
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
 * The host Settings surface.
 *
 * Appearance is host state, Home is a role over the Screen set, and Packs is the same
 * catalogue widget a Screen can hold. It draws the snapshot it is given and calls a callback;
 * it never keeps a preference or a document here.
 */
export function PackSettings({
  open,
  section,
  theme,
  themeChoices,
  screens,
  library,
  onSection,
  onClose,
  returnFocusTo,
  onSetTheme,
  onOpenScreen,
  onSetHomeScreen,
}: PackSettingsProps) {
  const mode = theme.source ?? theme.mode ?? "system";
  const density = theme.density ?? "cozy";
  const nav = useRef(new Map<PackSettingsSection, HTMLButtonElement>());
  const wasOpen = useRef(false);
  const restoreTo = useRef<HTMLElement | null>(null);

  // Opening Settings puts the keyboard on the active section, as the vanilla page did.
  useEffect(() => {
    if (!open) return;
    nav.current.get(section)?.focus();
  }, [open, section]);

  /**
   * Closing puts the keyboard back on the control that opened Settings.
   *
   * A section keeps no state once closed, so the host hands in the trigger element. The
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

  /** Apply one choice: merge it with the resolved theme the host already draws. */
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
          <p className="eyebrow">Host settings</p>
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
          {packSettingsSections.map((id) => (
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
              {id === "appearance" ? "Appearance" : id === "home" ? "Home" : "Packs"}
            </button>
          ))}
        </nav>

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
            The host applies this to every open app. A pack installed later opens in the same
            choice.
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
          id="settings-packs"
          className="settings-section"
          aria-label="Packs"
          hidden={section !== "packs"}
        >
          <div id="settings-apps" className="apps-widget">
            <PackLibrary {...library} />
          </div>
        </section>
      </div>
    </section>
  );
}
