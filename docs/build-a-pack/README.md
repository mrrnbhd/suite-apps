---
audience: developer
---

# Build a pack

A pack is a signed renderer bundle with a manifest and its own domain, document layer
and words. It runs in Suite Desk and Suite Go without a host-specific build.

Start with the source contract, then the readiness bar:

- [Pack authoring](../reference/pack-authoring.md)
- [Pack readiness](../reference/pack-readiness.md)
- [The superapp and pack specification](../spec/README.md)
- [Budget pack](../../packs/budget/pack/README.md), [Canvas pack](../../packs/canvas/pack/README.md),
  [Help pack](../../packs/help/pack/README.md), [Planner pack](../../packs/planner/pack/README.md)

The pack imports `@suite/ui`, never `@suite/ui/chrome`, and never reads a host store. The
design rules are in [`DESIGN.md`](../../DESIGN.md); the workbench procedure is the
`storybook-workbench` skill.
