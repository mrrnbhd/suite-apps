import {
  CHART_ROLES,
  HUE_ROLES,
  MARK_ROLES,
  PAINT_ROLES,
  PRESETS,
  THEME_MODES,
  THEME_ROLES,
} from "@suite/theme";
import { describe, expect, it } from "vitest";

import {
  BOARD_COLUMNS,
  cssVariable,
  inkValue,
  isPainted,
  ROLE_GROUPS,
  swatchInk,
  tokenValue,
} from "./board";

const HEX = /^#[0-9a-f]{6}$/iu;

/**
 * The board is a view of `@suite/theme`, so its correctness is mostly a coverage question:
 * every preset, both modes, every role, and no role painted with an ink from another preset.
 */
describe("the token board", () => {
  it("has one column per preset and mode", () => {
    expect(BOARD_COLUMNS).toHaveLength(PRESETS.length * THEME_MODES.length);
    expect(new Set(BOARD_COLUMNS.map((column) => column.id)).size).toBe(BOARD_COLUMNS.length);
  });

  it("shows all 30 roles in every column", () => {
    expect(THEME_ROLES).toHaveLength(30);
    for (const column of BOARD_COLUMNS) {
      for (const role of THEME_ROLES) {
        expect(tokenValue(column, role), `${column.label} ${role}`).toMatch(HEX);
        expect(inkValue(column, role), `${column.label} ${role} ink`).toMatch(HEX);
      }
    }
  });

  it("partitions the roles into the four groups with no gap or repeat", () => {
    const grouped = ROLE_GROUPS.flatMap((group) => [...group.roles]);
    expect(ROLE_GROUPS.map((group) => group.id)).toEqual(["paint", "mark", "hue", "chart"]);
    expect(grouped).toHaveLength(THEME_ROLES.length);
    expect(new Set(grouped)).toEqual(new Set(THEME_ROLES));
  });

  it("paints exactly the paint and hue roles", () => {
    for (const role of [...PAINT_ROLES, ...HUE_ROLES]) expect(isPainted(role)).toBe(true);
    for (const role of [...MARK_ROLES, ...CHART_ROLES]) expect(isPainted(role)).toBe(false);
  });

  it("takes a painted cell's ink from the same column", () => {
    for (const column of BOARD_COLUMNS) {
      for (const role of PAINT_ROLES) {
        expect(inkValue(column, role), `${column.label} ${role}`).toBe(
          column.preset[column.mode][swatchInk(role)],
        );
      }
    }
  });

  it("keeps light and dark distinct for every preset", () => {
    for (const preset of PRESETS) {
      const light = BOARD_COLUMNS.find(
        (column) => column.preset.id === preset.id && column.mode === "light",
      );
      const dark = BOARD_COLUMNS.find(
        (column) => column.preset.id === preset.id && column.mode === "dark",
      );
      expect(light, `${preset.id} light`).toBeDefined();
      expect(dark, `${preset.id} dark`).toBeDefined();
      if (light === undefined || dark === undefined) continue;
      expect(tokenValue(light, "canvas")).not.toBe(tokenValue(dark, "canvas"));
    }
  });

  it("names each role's custom property", () => {
    for (const role of THEME_ROLES) expect(cssVariable(role)).toBe(`--${role}`);
  });
});
