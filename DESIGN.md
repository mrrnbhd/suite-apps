---
name: Suite
description: A local-first superapp with one themeable renderer, quiet chrome and user-owned documents.
---

# Design System: Suite

## Overview

**Creative North Star: "The Quiet Workbench."**

Suite is a place where several small tools share one calm surface. The canvas is warm
paper, the chrome recedes, and one accent marks the action that matters. The interface
should feel closer to a well-kept desk than to a dashboard: layered surfaces, a single
hairline, short motion and enough room for the work.

The design system is one renderer used by Suite Desk (Electron), Suite Go
(Capacitor/Android) and the Storybook workbench. A superapp paints the token layers; a miniapp
composes the shared components; the superapp owns the window chrome. A component never
knows which container it is in.

**Key characteristics:**

- Warm neutral surfaces, one accent, no rainbow chrome.
- Display type for the one thing that matters; 11–13px utility labels for everything else.
- Layers: canvas → surface → sunk, one hairline and one shadow.
- Density changes room, never type. Legibility is a separate additive axis.
- Motion is short and quiet; content first, chrome second.
- Every screen is keyboard-operable, axe-tested and usable at phone, tablet and desktop.

## Colors

Colour is a set of **roles**, never a palette in a component. `@suite/theme` publishes
30 roles as `--<role>` custom properties. A component asks for the job, and the active
preset supplies the value.

### Roles

| Group | Roles | Job |
| --- | --- | --- |
| Paint | `canvas`, `surface`, `surface-sunk`, `surface-strong`, `accent`, `accent-strong`, `danger`, `success`, `warning` | Backgrounds. Every paint has a companion ink. |
| Mark | `ink`, `ink-muted`, `ink-faint`, `hairline`, `border-strong`, `focus`, `on-accent`, `on-danger`, `on-success`, `on-warning` | Text, lines and focus. Never painted as a background. |
| Hue | `hue-slate`, `hue-blue`, `hue-green`, `hue-amber`, `hue-rose`, `hue-violet` | Section, card and tag identity. Named by hue, not meaning. |
| Chart | `chart-1` … `chart-5` | One chart vocabulary for every miniapp. |

Paint and ink travel together: `PAINT_INK` maps `accent` to `on-accent`, `danger` to
`on-danger`, and so on. A filled surface always uses its paired ink; a background
without its foreground is an unreadable theme waiting to happen.

### Presets and modes

Four presets ship: **Suite** (default), **Warm**, **Solarized** and **Catppuccin**.
Each defines every role in **light** and **dark**. A preset is a set of values, not a new
vocabulary. `@suite/theme` is the source of truth; a hex value in a component is a bug.

Contrast is computed per preset and mode. Body text targets **4.5:1**; meaningful
non-text boundaries and focus indicators target **3:1**. `hairline` is decorative and
may be quieter; `border-strong` is a boundary that carries meaning and must meet 3:1.

### Named rules

**The One Accent Rule.** One accent, used for the primary action and the current
selection. If everything is accented, nothing is.

**The No Local Palette Rule.** A miniapp may publish fallbacks for a document with no superapp
sheet, but it may not invent a second role vocabulary. The superapp's `!important` theme
sheet is the contract that keeps a miniapp from winning the cascade.

## Typography

**Display / body / label:** the system uses one UI sans stack with a monospace face for
commands and metadata. The exact family is supplied by the superapp; components use the
published type steps.

### Hierarchy

| Role | Size / line | Use |
| --- | --- | --- |
| `caption` | 11 / 15 | Metadata, footers, chart labels |
| `label` | 12 / 16 | Control labels, table headers, dense rows |
| `body` | 13 / 20 | Default reading and controls |
| `title` | 15 / 22 | Panel and section titles |
| `display` | 34 / 40 | The one statement on a surface |

The five roles are the shipped scale. A sixth size is a token decision, not a local
`text-[13px]`. The tablet legibility axis raises the five roles to 12 / 13 / 15 / 17 /
38 and keeps the same hierarchy.

### Named rules

**The Utility Label Rule.** 11–13px is for utility, not for body copy. Do not shrink
prose to make a layout fit.

**The One Display Rule.** A surface gets one display statement. Everything else is a
title or below.

## Layout

- **Breakpoints:** phone `< 768`, tablet `768–1199`, desktop `>= 1200`.
- **Frame:** a miniapp draws its content inside `AppShell`; the superapp owns the window chrome
  and the cross-app `MenuBar`. `MasterDetail` replaces the list with the record at phone
  and keeps both at tablet and desktop.
- **Density:** `compact`, `cozy` (default) and `comfortable`. Density changes control
  height, padding and gaps, never font size.
- **Legibility:** `default` and `tablet`. The tablet axis raises type and lifts controls
  to the 44px/40px touch floor. It is additive and off by default.
- **Container, not just viewport:** a miniapp can live in a split pane. Components should
  respond to their container where the layout allows it, not only to the window.
- **Superapp chrome:** `@suite/ui/chrome` is superapp-only. A miniapp imports `@suite/ui`; it never
  draws a tab strip, launcher or superapp dialog.

## Elevation & Depth

The system is **flat by default**. Depth comes from the canvas → surface → sunk layering
and one hairline. Shadows are reserved for things that actually leave the page:

| Role | Use |
| --- | --- |
| `--shadow-xl` | Menus, popovers, sticky headers |
| `--shadow-2xl` | Dialogs and overlays |

No third shadow. No glow. No gradient text.

## Shapes

| Role | Value | Use |
| --- | --- | --- |
| `--radius-sm` | 4px | Chips, inputs, small controls |
| `--radius-md` | 6px | Buttons, rows, cards |
| `--radius-lg` | 8px | Panels, menus |
| `--radius-xl` | 12px | Dialogs and large surfaces |

Corners are quiet and consistent. A miniapp does not introduce a new radius step for one
screen.

## Components

### Tiers

1. **Shared primitive** — `@suite/ui`. Takes nodes, data and callbacks; no store, route,
   document or superapp service. Story, axe, play where it interacts, screenshot.
2. **Miniapp component** — a public reusable component with a prop API inside a miniapp. Story
   required; it composes shared primitives and miniapp domain logic.
3. **Miniapp-internal part** — a one-off view fragment. Not a component contract; it must
   still use tokens and primitives.
4. **Superapp chrome** — `@suite/ui/chrome`. Imported only by Desk and Go, never by a miniapp.
   Presentational, with a story under the superapp-chrome root.

### Story contract

- `Components/<Name>` for shared primitives.
- `Workbench/<...>` for foundations, patterns and the catalog.
- `Chrome/<Name>` for superapp chrome from `@suite/ui/chrome`; the root is the layer.
- `Miniapps/<miniapp>/<Name>` for miniapp components.
- Tags: `miniapp:`, `layer:` and `status:`. `status:ready` means axe green, play where it
  interacts, a screenshot and a keyboard note. `status:deprecated` names its replacement.
- Every story is an axe test. A visual state with no interaction still needs a story.

### Named rules

**The No App Knowledge Rule.** A shared primitive never reads a store, route, document
or superapp service. Domain components stay in their miniapp.

**The Miniapp-Safe Entry Rule.** A miniapp imports `@suite/ui`; Desk and Go import
`@suite/ui/chrome`. The subpath is the boundary, and the boundary test enforces it.

## Do's and Don'ts

### Do

- **Do** use `var(--role)` for every colour, radius, shadow and duration.
- **Do** keep one primary action per surface and name the object in destructive actions.
- **Do** use the five type roles and the three density steps.
- **Do** give a control a visible focus ring and a 44px touch target when the surface is
  touch-first.
- **Do** write plain, specific, calm copy: "Sync is off", not "Synchronisation has not
  been initialised".
- **Do** add a story and an axe check with the component.

### Don't

- **Don't** hardcode a hex, `bg-black`, `rounded-2xl`, `shadow-lg` or `duration-200`.
- **Don't** invent a sixth type size or a second radius step for one screen.
- **Don't** paint a background without its paired ink.
- **Don't** let a miniapp draw superapp chrome or read a superapp store.
- **Don't** use color alone to carry state.
- **Don't** claim a workbench story proves a superapp window; the proof run is the superapp.
