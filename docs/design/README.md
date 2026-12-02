---
audience: developer
---

# Design

Suite uses one renderer in Suite Desk, Suite Go and the Storybook workbench. The components,
tokens and rules are shared; the host owns the window chrome.

- [`DESIGN.md`](../../DESIGN.md) is the design contract: roles, type, density, motion, component
  tiers and the story rules.
- [`tokens.md`](../reference/tokens.md) is generated from `@suite/theme`; do not edit it by hand.
- [Menu bar](menu-bar.md) explains the shared top bar and when a pack takes it over.
- [Accessibility](accessibility/README.md) maps WCAG 2.2, the manual tests and the mobile delta.
- [`ACCESSIBILITY.md`](../../ACCESSIBILITY.md) states the target and the current gaps.

The live catalog is the Storybook workbench in `packages/ui/.storybook` at
`http://localhost:6007`. Use the `storybook-workbench` skill when you add or change a component.
