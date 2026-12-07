import {
  applyScale,
  applyTheme,
  DEFAULT_DENSITY,
  DEFAULT_THEME_ID,
  defaultTheme,
  PRESETS,
  presetById,
  type SuiteTheme,
  THEME_MODES,
  type ThemeMode,
} from "@suite/theme";
import { cx, FOCUS_RING, MOTION } from "@suite/ui";
import { type ReactNode, useLayoutEffect, useState } from "react";

import { CanvasArea } from "./CanvasArea";
import { ComponentShelf } from "./ComponentShelf";
import { TokenBoard } from "./TokenBoard";

interface Option<T extends string> {
  readonly value: T;
  readonly label: string;
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="m-0 flex min-w-0 items-center gap-0.5 rounded-[var(--radius-lg)] border border-[var(--hairline)] bg-[var(--surface)] p-0.5">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cx(
              "rounded-[var(--radius-md)] px-2.5 py-1 text-[length:var(--text-label)] font-medium",
              MOTION,
              FOCUS_RING,
              active
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "text-[var(--ink-muted)] hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)]",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </fieldset>
  );
}

const PRESET_OPTIONS: readonly Option<string>[] = PRESETS.map((preset) => ({
  value: preset.id,
  label: preset.name,
}));

const MODE_OPTIONS: readonly Option<ThemeMode>[] = THEME_MODES.map((mode) => ({
  value: mode,
  label: mode === "light" ? "Light" : "Dark",
}));

const SECTIONS = [
  { id: "tokens", label: "Tokens" },
  { id: "components", label: "Components" },
  { id: "canvas", label: "Canvas" },
] as const;

function StudioSection({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="mt-10 scroll-mt-16 border-t border-[var(--hairline)] pt-8 first:mt-6 first:border-t-0 first:pt-0"
    >
      <div className="mb-5 max-w-2xl">
        <h2 className="text-[length:var(--text-title)] font-semibold leading-[var(--leading-title)]">
          {title}
        </h2>
        <p className="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-muted)]">
          {note}
        </p>
      </div>
      {children}
    </section>
  );
}

export function App() {
  const [presetId, setPresetId] = useState<string>(DEFAULT_THEME_ID);
  const [mode, setMode] = useState<ThemeMode>("light");
  const preset: SuiteTheme = presetById(presetId) ?? defaultTheme();

  useLayoutEffect(() => {
    const root = document.documentElement;
    applyTheme(preset, mode, root);
    applyScale(DEFAULT_DENSITY, root);
    root.classList.toggle("dark", mode === "dark");
    root.style.colorScheme = mode;
  }, [preset, mode]);

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)]">
      <header className="border-b border-[var(--hairline)]">
        <div className="mx-auto flex max-w-[80rem] flex-wrap items-end justify-between gap-4 px-6 pt-8 pb-5">
          <div className="max-w-xl">
            <h1 className="text-[length:var(--text-display)] font-semibold leading-[var(--leading-display)] tracking-[-0.03em]">
              Studio
            </h1>
            <p className="mt-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-muted)]">
              A canvas for the design system: pick a control, ask for alternatives, keep the one
              that wins.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Preset"
              value={presetId}
              options={PRESET_OPTIONS}
              onChange={setPresetId}
            />
            <Segmented label="Mode" value={mode} options={MODE_OPTIONS} onChange={setMode} />
          </div>
        </div>
      </header>

      <div className="sticky top-0 z-10 border-b border-[var(--hairline)] bg-[var(--canvas)]">
        <nav aria-label="Studio sections" className="mx-auto max-w-[80rem] px-6 py-2">
          <ul className="flex gap-5">
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="rounded-[var(--radius-sm)] text-[length:var(--text-label)] font-medium text-[var(--ink-muted)] underline-offset-4 hover:text-[var(--ink)] hover:underline"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <main className="mx-auto max-w-[80rem] px-6 pb-20">
        <StudioSection
          id="tokens"
          title="Token board"
          note="All 30 roles, four presets, light and dark. Each cell is painted with its own column's values, so the active theme cannot flatter it."
        >
          <TokenBoard />
        </StudioSection>

        <StudioSection
          id="components"
          title="Component shelf"
          note="The shipped primitives, not pictures of them. A variant accepted here is a change to packages/ui/src."
        >
          <ComponentShelf />
        </StudioSection>

        <StudioSection
          id="canvas"
          title="Canvas"
          note="A composition built in this app's own source. Iterate on the whole surface, or on a primitive inside it."
        >
          <CanvasArea />
        </StudioSection>
      </main>

      <footer className="border-t border-[var(--hairline)]">
        <div className="mx-auto flex max-w-[80rem] flex-wrap items-baseline justify-between gap-2 px-6 py-5 text-[length:var(--text-label)] text-[var(--ink-muted)]">
          <p>The reference catalog is Storybook on port 6007. Studio is for iteration.</p>
          <p className="font-mono">$impeccable live</p>
        </div>
      </footer>
    </div>
  );
}
