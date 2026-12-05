import type { Decorator, Preview } from "@storybook/react-vite";
import {
  applyScale,
  applyTheme,
  DEFAULT_DENSITY,
  DEFAULT_LEGIBILITY,
  DENSITIES,
  DENSITY_LABELS,
  type Density,
  defaultTheme,
  isThemeMode,
  LEGIBILITIES,
  LEGIBILITY_LABELS,
  type Legibility,
  PRESETS,
  presetById,
  type ThemeMode,
} from "@suite/theme";
import { useLayoutEffect } from "react";
import chromeCss from "../src/chrome/chrome.css?raw";
import {
  isFramedSuperapp,
  SUPERAPP_LABELS,
  SUPERAPPS,
  withSuperappFrame,
} from "./superappFrame.js";
import "./storybook.css";

/**
 * Paint the superapp's token layers on the story document before it is measured.
 *
 * This is the piece that makes a story mean something: without it a component's colours are
 * whatever a fallback happened to be. The toolbar switches the whole surface between presets
 * and modes without a component changing, which is the token contract made visible in the
 * browser rather than argued in a comment.
 */
const withTokens: Decorator = (Story, context) => {
  const preset = typeof context.globals.theme === "string" ? context.globals.theme : "suite";
  const rawMode = context.globals.mode;
  const mode: ThemeMode = isThemeMode(rawMode) ? rawMode : "light";
  const rawDensity = context.globals.density;
  const density: Density = DENSITIES.includes(rawDensity as Density)
    ? (rawDensity as Density)
    : DEFAULT_DENSITY;
  const rawLegibility = context.globals.legibility;
  const legibility: Legibility = LEGIBILITIES.includes(rawLegibility as Legibility)
    ? (rawLegibility as Legibility)
    : DEFAULT_LEGIBILITY;
  // A superapp frame is a window, not a cell in a document: it owns the whole viewport, so the
  // token layer must not add the workbench's page padding around it.
  const framed = isFramedSuperapp(context.globals.superapp);
  // A superapp surface that owns its own frame (the first-run wizard) asks for the same
  // full-viewport wrapper without drawing a superapp's chrome around it.
  const ownFrame = context.parameters.ownFrame === true;

  useLayoutEffect(() => {
    const root = document.documentElement;
    applyTheme(presetById(preset) ?? defaultTheme(), mode, root);
    applyScale(density, root, legibility);
    root.classList.toggle("dark", mode === "dark");
    // Native scrollbars and form controls follow the document's scheme, the way the superapp sets it.
    root.style.colorScheme = mode;
  }, [preset, mode, density, legibility]);

  return (
    <div
      className={
        framed || ownFrame
          ? "h-dvh overflow-hidden bg-[var(--canvas)] text-[var(--ink)]"
          : "min-h-screen bg-[var(--canvas)] p-8 text-[var(--ink)]"
      }
    >
      <Story />
    </div>
  );
};

/**
 * Superapp chrome is styled by the package's own sheet, not by a superapp's copy of it.
 *
 * `@scope` keeps every rule inside the story wrapper: `.grid`, `.card` and the rest are
 * real semantic classes, and a utility-only layout such as the superapp-shell fixture also
 * names `.grid` for Tailwind. Without the scope that fixture would inherit the chrome's
 * grid instead of its own utilities.
 */
const SUPERAPP_CHROME_CSS = `@scope (.superapp-chrome) {\n${chromeCss}\n}`;

const withSuperappChrome: Decorator = (Story, context) => {
  const hostChrome = context.parameters.superappChrome === true;
  if (!context.title?.startsWith("Chrome/") && !hostChrome) return <Story />;
  return (
    <>
      <style>{SUPERAPP_CHROME_CSS}</style>
      <div className="superapp-chrome h-full">
        <Story />
      </div>
    </>
  );
};

const preview: Preview = {
  // Order matters: the last project decorator is the outermost. The token layer wraps the superapp
  // frame so the frame paints from the same :root the story does, and the chrome sheet wraps
  // only the story, so a `Chrome/*` surface is painted by the package rather than a superapp.
  decorators: [withSuperappFrame, withSuperappChrome, withTokens],
  initialGlobals: {
    theme: "suite",
    mode: "light",
    density: DEFAULT_DENSITY,
    legibility: DEFAULT_LEGIBILITY,
    superapp: "bare",
  },
  globalTypes: {
    superapp: {
      description: "Superapp frame: the window chrome a story runs inside",
      toolbar: {
        icon: "browser",
        items: SUPERAPPS.map((value) => ({ value, title: SUPERAPP_LABELS[value] })),
        dynamicTitle: true,
      },
    },
    theme: {
      description: "Theme preset",
      toolbar: {
        icon: "paintbrush",
        items: PRESETS.map((theme) => ({ value: theme.id, title: theme.name })),
        dynamicTitle: true,
      },
    },
    mode: {
      description: "Theme mode",
      toolbar: {
        icon: "circlehollow",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
    density: {
      description: "Control density",
      toolbar: {
        icon: "ruler",
        items: DENSITIES.map((value) => ({ value, title: DENSITY_LABELS[value] })),
        dynamicTitle: true,
      },
    },
    legibility: {
      description: "Type and control legibility (tablet)",
      toolbar: {
        icon: "zoom",
        items: LEGIBILITIES.map((value) => ({ value, title: LEGIBILITY_LABELS[value] })),
        dynamicTitle: true,
      },
    },
  },
  parameters: {
    // The four roots are a layer order, not an alphabet. Components are the vocabulary;
    // Workbench holds the catalog and patterns; Chrome is the superapp edge; Miniapps are surfaces.
    options: {
      storySort: {
        order: ["Components", "Workbench", "Chrome", "Miniapps"],
      },
    },
    // Every story is a test. An axe violation fails it instead of waiting for someone to open
    // the accessibility panel, which is the only version of this check that stays true.
    a11y: { test: "error" },
    backgrounds: { disable: true },
    layout: "fullscreen",
    // The three sizes the responsive contract names. The viewport machinery is Storybook core
    // (`storybook/viewport`, folded in during v9); the Vitest plugin reads these options and the
    // story's `globals.viewport` and resizes the real browser page before the story renders.
    viewport: {
      options: {
        phone: {
          name: "Phone · 390×844",
          styles: { width: "390px", height: "844px" },
          type: "mobile",
        },
        tablet: {
          name: "Tablet · 834×1112",
          styles: { width: "834px", height: "1112px" },
          type: "tablet",
        },
        tabletLedger: {
          name: "Tablet ledger · 900×800",
          styles: { width: "900px", height: "800px" },
          type: "tablet",
        },
        desktop: {
          name: "Desktop · 1440×900",
          styles: { width: "1440px", height: "900px" },
          type: "desktop",
        },
      },
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
};

export default preview;
