import { describe, expect, it } from "vitest";
import { cssVariables, MARK_VARIABLES } from "./apply.js";
import { PRESETS } from "./presets/index.js";
import { THEME_MODES } from "./theme.js";

/**
 * The Suite mark is artwork, not a theme role.
 *
 * Its tile and ink are the window icon's own colours, so every preset and both modes must
 * publish the same pair. A preset that recoloured them would change the app's identity
 * inside the window while the icon in the dock stayed the same.
 */
describe("the suite mark's pair", () => {
  it("is published unchanged in every preset and mode", () => {
    for (const preset of PRESETS) {
      for (const mode of THEME_MODES) {
        const variables = cssVariables(preset, mode);
        for (const [name, value] of Object.entries(MARK_VARIABLES)) {
          expect(variables[name], `${preset.id} ${mode} ${name}`).toBe(value);
        }
      }
    }
  });
});
