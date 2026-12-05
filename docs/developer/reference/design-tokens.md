---
audience: developer
---

# Design tokens

Generated from `packages/theme/src` by `mise exec -- pnpm --filter @suite/theme tokens`.
Do not edit this page; change the token source and regenerate it. `tokens:check` fails when
this page and the code disagree.

The palette is a set of **roles**, never a fixed palette in a component. A role names a job;
a preset supplies the value. `@suite/theme` is the source of truth.

## Colour roles

### Paint

Every paint has a companion ink. A filled surface uses its paired ink.

| Role | Custom property | Ink |
| --- | --- | --- |
| `canvas` | `--canvas` | `ink` |
| `surface` | `--surface` | `ink` |
| `surface-sunk` | `--surface-sunk` | `ink` |
| `surface-strong` | `--surface-strong` | `ink` |
| `accent` | `--accent` | `on-accent` |
| `accent-strong` | `--accent-strong` | `on-accent` |
| `danger` | `--danger` | `on-danger` |
| `success` | `--success` | `on-success` |
| `warning` | `--warning` | `on-warning` |

### Mark

Text, lines and focus. Mark roles are never painted as a background.

| Role | Custom property |
| --- | --- |
| `ink` | `--ink` |
| `ink-muted` | `--ink-muted` |
| `ink-faint` | `--ink-faint` |
| `hairline` | `--hairline` |
| `border-strong` | `--border-strong` |
| `focus` | `--focus` |
| `on-accent` | `--on-accent` |
| `on-danger` | `--on-danger` |
| `on-success` | `--on-success` |
| `on-warning` | `--on-warning` |

### Hue

Section, card and tag identity. Named by hue, not by meaning.

| Role | Custom property |
| --- | --- |
| `hue-slate` | `--hue-slate` |
| `hue-blue` | `--hue-blue` |
| `hue-green` | `--hue-green` |
| `hue-amber` | `--hue-amber` |
| `hue-rose` | `--hue-rose` |
| `hue-violet` | `--hue-violet` |

### Chart

One chart vocabulary for every miniapp.

| Role | Custom property |
| --- | --- |
| `chart-1` | `--chart-1` |
| `chart-2` | `--chart-2` |
| `chart-3` | `--chart-3` |
| `chart-4` | `--chart-4` |
| `chart-5` | `--chart-5` |

## Presets

Each preset defines every role in light and dark. The first is the default.

| Id | Name | Description |
| --- | --- | --- |
| `suite` | Suite | Warm neutral paper, near-black ink and a monochrome accent. |
| `warm` | Warm | Warm paper, near-black ink and one burnt-orange accent. |
| `solarized` | Solarized | Schoonover's warm, low-glare palette, in its two official variants. |
| `catppuccin` | Catppuccin | The official Mocha and Latte palettes, with the yellow accent. |

## Contrast

Body text targets 4.5:1. The table measures every paint/ink pair in every preset
and mode. A ratio below the floor is a palette defect, not a component choice.

| Preset | Mode | Paint | Ink | Ratio | Text |
| --- | --- | --- | --- | --- | --- |
| suite | light | `canvas` | `ink` | 15.80 | pass |
| suite | light | `surface` | `ink` | 16.78 | pass |
| suite | light | `surface-sunk` | `ink` | 14.59 | pass |
| suite | light | `surface-strong` | `ink` | 17.35 | pass |
| suite | light | `accent` | `on-accent` | 16.11 | pass |
| suite | light | `accent-strong` | `on-accent` | 20.31 | pass |
| suite | light | `danger` | `on-danger` | 6.56 | pass |
| suite | light | `success` | `on-success` | 6.12 | pass |
| suite | light | `warning` | `on-warning` | 5.82 | pass |
| suite | dark | `canvas` | `ink` | 15.30 | pass |
| suite | dark | `surface` | `ink` | 13.98 | pass |
| suite | dark | `surface-sunk` | `ink` | 16.57 | pass |
| suite | dark | `surface-strong` | `ink` | 12.77 | pass |
| suite | dark | `accent` | `on-accent` | 15.30 | pass |
| suite | dark | `accent-strong` | `on-accent` | 17.53 | pass |
| suite | dark | `danger` | `on-danger` | 8.97 | pass |
| suite | dark | `success` | `on-success` | 10.34 | pass |
| suite | dark | `warning` | `on-warning` | 10.86 | pass |
| warm | light | `canvas` | `ink` | 14.90 | pass |
| warm | light | `surface` | `ink` | 16.37 | pass |
| warm | light | `surface-sunk` | `ink` | 13.29 | pass |
| warm | light | `surface-strong` | `ink` | 15.77 | pass |
| warm | light | `accent` | `on-accent` | 5.10 | pass |
| warm | light | `accent-strong` | `on-accent` | 7.08 | pass |
| warm | light | `danger` | `on-danger` | 6.42 | pass |
| warm | light | `success` | `on-success` | 5.99 | pass |
| warm | light | `warning` | `on-warning` | 5.69 | pass |
| warm | dark | `canvas` | `ink` | 15.92 | pass |
| warm | dark | `surface` | `ink` | 14.68 | pass |
| warm | dark | `surface-sunk` | `ink` | 16.72 | pass |
| warm | dark | `surface-strong` | `ink` | 13.17 | pass |
| warm | dark | `accent` | `on-accent` | 8.90 | pass |
| warm | dark | `accent-strong` | `on-accent` | 11.28 | pass |
| warm | dark | `danger` | `on-danger` | 8.97 | pass |
| warm | dark | `success` | `on-success` | 10.34 | pass |
| warm | dark | `warning` | `on-warning` | 10.86 | pass |
| solarized | light | `canvas` | `ink` | 5.70 | pass |
| solarized | light | `surface` | `ink` | 6.24 | pass |
| solarized | light | `surface-sunk` | `ink` | 5.45 | pass |
| solarized | light | `surface-strong` | `ink` | 6.24 | pass |
| solarized | light | `accent` | `on-accent` | 5.07 | pass |
| solarized | light | `accent-strong` | `on-accent` | 6.80 | pass |
| solarized | light | `danger` | `on-danger` | 5.52 | pass |
| solarized | light | `success` | `on-success` | 5.47 | pass |
| solarized | light | `warning` | `on-warning` | 4.84 | pass |
| solarized | dark | `canvas` | `ink` | 6.78 | pass |
| solarized | dark | `surface` | `ink` | 5.87 | pass |
| solarized | dark | `surface-sunk` | `ink` | 7.27 | pass |
| solarized | dark | `surface-strong` | `ink` | 5.64 | pass |
| solarized | dark | `accent` | `on-accent` | 5.70 | pass |
| solarized | dark | `accent-strong` | `on-accent` | 7.20 | pass |
| solarized | dark | `danger` | `on-danger` | 5.64 | pass |
| solarized | dark | `success` | `on-success` | 6.67 | pass |
| solarized | dark | `warning` | `on-warning` | 6.96 | pass |
| catppuccin | light | `canvas` | `ink` | 7.06 | pass |
| catppuccin | light | `surface` | `ink` | 6.57 | pass |
| catppuccin | light | `surface-sunk` | `ink` | 6.04 | pass |
| catppuccin | light | `surface-strong` | `ink` | 5.17 | pass |
| catppuccin | light | `accent` | `on-accent` | 4.79 | pass |
| catppuccin | light | `accent-strong` | `on-accent` | 6.15 | pass |
| catppuccin | light | `danger` | `on-danger` | 5.33 | pass |
| catppuccin | light | `success` | `on-success` | 4.91 | pass |
| catppuccin | light | `warning` | `on-warning` | 6.27 | pass |
| catppuccin | dark | `canvas` | `ink` | 11.34 | pass |
| catppuccin | dark | `surface` | `ink` | 8.69 | pass |
| catppuccin | dark | `surface-sunk` | `ink` | 12.97 | pass |
| catppuccin | dark | `surface-strong` | `ink` | 6.31 | pass |
| catppuccin | dark | `accent` | `on-accent` | 12.91 | pass |
| catppuccin | dark | `accent-strong` | `on-accent` | 12.91 | pass |
| catppuccin | dark | `danger` | `on-danger` | 7.08 | pass |
| catppuccin | dark | `success` | `on-success` | 11.03 | pass |
| catppuccin | dark | `warning` | `on-warning` | 12.91 | pass |

## Type

| Role | Size | Line |
| --- | --- | --- |
| `caption` | 11px | 15px |
| `label` | 12px | 16px |
| `body` | 13px | 20px |
| `title` | 15px | 22px |
| `display` | 34px | 40px |

## Density

Density changes room, never type.

| Density | Label | Control | Small control | Padding | Small padding | Gap | Small gap | Row padding |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `compact` | Compact | 32px | 28px | 10px | 8px | 6px | 4px | 8px |
| `cozy` | Cozy | 36px | 32px | 12px | 10px | 8px | 6px | 10px |
| `comfortable` | Comfortable | 44px | 40px | 16px | 12px | 10px | 8px | 14px |

## Legibility

The legibility axis is additive and off by default. `tablet` raises the type steps and
lifts controls to the touch floor.

| Legibility | Label | Type steps | Control floor |
| --- | --- | --- | --- |
| `default` | Default | caption 11px, label 12px, body 13px, title 15px, display 34px | — |
| `tablet` | Tablet | caption 12px, label 13px, body 15px, title 17px, display 38px | 44px / 40px |

## Radius

| Role | Value |
| --- | --- |
| `sm` | `--radius-sm` = 4px |
| `md` | `--radius-md` = 6px |
| `lg` | `--radius-lg` = 8px |
| `xl` | `--radius-xl` = 12px |

## Elevation

| Role | Value |
| --- | --- |
| `xl` | `--shadow-xl` |
| `2xl` | `--shadow-2xl` |

## Motion

| Role | Value |
| --- | --- |
| `fast` | `--duration-fast` = 100ms |
| `base` | `--duration-base` = 150ms |
| `slow` | `--duration-slow` = 240ms |
| `standard` | `--ease-standard` = `cubic-bezier(0.4, 0, 0.2, 1)` |
