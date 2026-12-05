#!/usr/bin/env node
/**
 * Generate the token reference from the package that owns it.
 *
 * `docs/reference/tokens.md` is a view of `packages/theme/src`, not a second source of
 * truth. The script imports the built package, renders the role, preset, type, density,
 * legibility, radius, shadow and motion tables, and `--check` fails when the committed
 * page differs from the code.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CHART_ROLES,
  CONTRAST_TEXT,
  contrastRatio,
  DENSITIES,
  DENSITY_LABELS,
  DENSITY_SCALE,
  DURATION_SCALE,
  DURATIONS,
  EASE_STANDARD,
  HUE_ROLES,
  LEGIBILITIES,
  LEGIBILITY_LABELS,
  LEGIBILITY_SCALE,
  MARK_ROLES,
  PAINT_INK,
  PAINT_ROLES,
  PRESETS,
  RADIUS_ROLES,
  RADIUS_SCALE,
  SHADOW_ROLES,
  SHADOW_SCALE,
  THEME_MODES,
  TYPE_ROLES,
  TYPE_SCALE,
} from "../dist/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const output = join(root, "docs", "reference", "tokens.md");

function table(headers, rows) {
  const line = `| ${headers.join(" | ")} |`;
  const rule = `| ${headers.map(() => "---").join(" | ")} |`;
  return [line, rule, ...rows.map((row) => `| ${row.join(" | ")} |`)].join("\n");
}

function roleTable(roles, extra = () => []) {
  return table(
    ["Role", "Custom property", ...extra().map(([heading]) => heading)],
    roles.map((role) => [
      `\`${role}\``,
      `\`--${role}\``,
      ...extra().map(([, value]) => value(role)),
    ]),
  );
}

function contrastRows() {
  const rows = [];
  for (const preset of PRESETS) {
    for (const mode of THEME_MODES) {
      const values = preset[mode];
      for (const paint of PAINT_ROLES) {
        const ink = PAINT_INK[paint];
        const ratio = contrastRatio(values[paint], values[ink]);
        rows.push([
          preset.id,
          mode,
          `\`${paint}\``,
          `\`${ink}\``,
          ratio === null ? "—" : ratio.toFixed(2),
          ratio !== null && ratio < CONTRAST_TEXT ? "below 4.5" : "pass",
        ]);
      }
    }
  }
  return rows;
}

const body = `---
audience: developer
---

# Design tokens

Generated from \`packages/theme/src\` by \`mise exec -- pnpm --filter @suite/theme tokens\`.
Do not edit this page; change the token source and regenerate it. \`tokens:check\` fails when
this page and the code disagree.

The palette is a set of **roles**, never a fixed palette in a component. A role names a job;
a preset supplies the value. \`@suite/theme\` is the source of truth.

## Colour roles

### Paint

Every paint has a companion ink. A filled surface uses its paired ink.

${roleTable(PAINT_ROLES, () => [["Ink", (role) => `\`${PAINT_INK[role]}\``]])}

### Mark

Text, lines and focus. Mark roles are never painted as a background.

${roleTable(MARK_ROLES)}

### Hue

Section, card and tag identity. Named by hue, not by meaning.

${roleTable(HUE_ROLES)}

### Chart

One chart vocabulary for every miniapp.

${roleTable(CHART_ROLES)}

## Presets

Each preset defines every role in light and dark. The first is the default.

${table(
  ["Id", "Name", "Description"],
  PRESETS.map((preset) => [`\`${preset.id}\``, preset.name, preset.description ?? ""]),
)}

## Contrast

Body text targets ${CONTRAST_TEXT}:1. The table measures every paint/ink pair in every preset
and mode. A ratio below the floor is a palette defect, not a component choice.

${table(["Preset", "Mode", "Paint", "Ink", "Ratio", "Text"], contrastRows())}

## Type

| Role | Size | Line |
| --- | --- | --- |
${TYPE_ROLES.map((role) => `| \`${role}\` | ${TYPE_SCALE[role].size} | ${TYPE_SCALE[role].lineHeight} |`).join("\n")}

## Density

Density changes room, never type.

${table(
  [
    "Density",
    "Label",
    "Control",
    "Small control",
    "Padding",
    "Small padding",
    "Gap",
    "Small gap",
    "Row padding",
  ],
  DENSITIES.map((density) => [
    `\`${density}\``,
    DENSITY_LABELS[density],
    DENSITY_SCALE[density].controlHeight,
    DENSITY_SCALE[density].controlHeightSmall,
    DENSITY_SCALE[density].controlPaddingX,
    DENSITY_SCALE[density].controlPaddingXSmall,
    DENSITY_SCALE[density].controlGap,
    DENSITY_SCALE[density].controlGapSmall,
    DENSITY_SCALE[density].rowPaddingY,
  ]),
)}

## Legibility

The legibility axis is additive and off by default. \`tablet\` raises the type steps and
lifts controls to the touch floor.

${table(
  ["Legibility", "Label", "Type steps", "Control floor"],
  LEGIBILITIES.map((legibility) => [
    `\`${legibility}\``,
    LEGIBILITY_LABELS[legibility],
    TYPE_ROLES.map((role) => `${role} ${LEGIBILITY_SCALE[legibility].type[role].size}`).join(", "),
    legibility === "default"
      ? "—"
      : `${LEGIBILITY_SCALE[legibility].controlFloor.controlHeight}px / ${LEGIBILITY_SCALE[legibility].controlFloor.controlHeightSmall}px`,
  ]),
)}

## Radius

| Role | Value |
| --- | --- |
${RADIUS_ROLES.map((role) => `| \`${role}\` | \`--radius-${role}\` = ${RADIUS_SCALE[role]} |`).join("\n")}

## Elevation

| Role | Value |
| --- | --- |
${SHADOW_ROLES.map((role) => `| \`${role}\` | \`--shadow-${role}\` |`).join("\n")}

## Motion

| Role | Value |
| --- | --- |
${DURATIONS.map((role) => `| \`${role}\` | \`--duration-${role}\` = ${DURATION_SCALE[role]} |`).join("\n")}
| \`standard\` | \`--ease-standard\` = \`${EASE_STANDARD}\` |
`;

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(output, "utf8");
  } catch {
    current = "";
  }
  if (current !== body) {
    process.stderr.write(
      "docs/reference/tokens.md is stale; run `mise exec -- pnpm --filter @suite/theme tokens`.\n",
    );
    process.exit(1);
  }
  process.stdout.write("tokens: current\n");
} else {
  writeFileSync(output, body);
  process.stdout.write(`wrote ${output}\n`);
}
