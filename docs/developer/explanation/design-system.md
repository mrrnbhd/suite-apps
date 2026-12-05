---
audience: developer
---

# Design

Suite uses one renderer in Suite Desk, Suite Go and the Storybook workbench. The components,
tokens and rules are shared; the superapp owns the window chrome.

- [`DESIGN.md`](../../../DESIGN.md) is the design contract: roles, type, density, motion, component
  tiers and the story rules.
- [`@suite/ui/chrome.css`](../../../packages/ui/src/chrome/chrome.css) owns the superapp chrome's styles.
  Desk and Go import it and keep only their own page geometry and surface treatment.
- [`tokens.md`](../reference/design-tokens.md) is generated from `@suite/theme`; do not edit it by hand.
- [Menu bar](./menu-bar.md) explains the shared top bar and when a miniapp takes it over.
- [`DropdownMenu`](../../../packages/ui/src/menu/DropdownMenu.tsx) is the shared Radix menu wrapper; a miniapp imports it from `@suite/ui` rather than Radix.
- [Document protection: recovery UX](./encryption-recovery.md) is the screen and copy brief for enabling,
  unlocking and recovering an encrypted workspace. The implementation and review slices load
  `impeccable` before UI work.
- [Accessibility](../reference/accessibility/README.md) maps WCAG 2.2, the manual tests and the mobile delta.
- [`ACCESSIBILITY.md`](../../../ACCESSIBILITY.md) states the target and the current gaps.

The live catalog is the Storybook workbench in `packages/ui/.storybook` at
`http://localhost:6007`. Read [Storybook workbench](../how-to/storybook-workbench.md) when you add or change a
component.
