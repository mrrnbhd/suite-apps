import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { ScreenSummaryView, ShellState } from "../../../shared.js";
import type { ChromeActions, ThemeChoice } from "./bridge.js";
import { Library } from "./Library.js";

export const settingsSections = ["appearance", "home", "packs"] as const;
export type SettingsSection = (typeof settingsSections)[number];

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

/** What the shell paints: the host snapshot and which Settings surface is showing. */
export interface SettingsView {
  readonly state: ShellState;
  readonly open: boolean;
  readonly section: SettingsSection;
  /** The pack library's shared search word, so Packs keeps what was typed. */
  readonly query: string;
}

export interface SettingsSurfaceProps {
  readonly view: SettingsView;
  readonly actions: ChromeActions;
  readonly onSection: (section: SettingsSection) => void;
  readonly onClose: () => void;
  readonly onQuery: (query: string) => void;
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
  actions,
}: {
  readonly screen: ScreenSummaryView;
  readonly actions: ChromeActions;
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
          onClick={() => actions.run(actions.api.openScreen(screen.id))}
        />
        <ActionButton
          label={screen.home ? "This is Home" : "Set as Home"}
          ariaLabel={`Make ${screen.name} the Home Screen`}
          disabled={screen.home || screen.readable === false}
          onClick={() => actions.run(actions.api.setHomeScreen(screen.id))}
        />
      </div>
    </li>
  );
}

/**
 * The host Settings surface.
 *
 * Appearance is host state, Home is a role over the Screen set, and Packs is the same
 * catalogue widget a Screen can hold. The page reads the snapshot and calls host actions;
 * it never keeps a preference or a document here.
 */
export function SettingsSurface({
  view,
  actions,
  onSection,
  onClose,
  onQuery,
}: SettingsSurfaceProps) {
  const { state, open, section } = view;
  const theme = state.theme ?? {};
  const presets = state.themeChoices ?? [];
  const mode = theme.source ?? theme.mode ?? "system";
  const density = theme.density ?? "cozy";
  const screens = state.screenList ?? [];
  const nav = useRef(new Map<SettingsSection, HTMLButtonElement>());

  // Opening Settings puts the keyboard on the active section, as the vanilla page did.
  useEffect(() => {
    if (!open) return;
    nav.current.get(section)?.focus();
  }, [open, section]);

  /** Apply one choice: merge it with the resolved theme the host already draws. */
  const chooseTheme = (patch: Partial<ThemeChoice>): void => {
    actions.run(
      actions.api.setTheme({
        preset: theme.preset ?? "suite",
        mode: theme.source ?? "system",
        density: theme.density ?? "cozy",
        ...patch,
      }),
    );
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
          {settingsSections.map((id) => (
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
            {presets.map((preset) => (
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
                <SettingsHomeRow key={screen.id} screen={screen} actions={actions} />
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
            <Library state={state} query={view.query} onQuery={onQuery} actions={actions} />
          </div>
        </section>
      </div>
    </section>
  );
}

export interface SettingsHandle {
  update(view: SettingsView): void;
  unmount(): void;
}

/** Mount Settings once; the shell hands it the snapshot on every paint. */
export function mountSettings(
  container: HTMLElement,
  initial: {
    readonly view: SettingsView;
    readonly actions: ChromeActions;
    readonly onSection: (section: SettingsSection) => void;
    readonly onClose: () => void;
    readonly onQuery: (query: string) => void;
  },
): SettingsHandle {
  const root = createRoot(container);
  let props = initial;
  const render = (): void => {
    root.render(<SettingsSurface {...props} />);
  };
  render();
  return {
    update(view) {
      props = { ...props, view };
      render();
    },
    unmount() {
      root.unmount();
    },
  };
}
