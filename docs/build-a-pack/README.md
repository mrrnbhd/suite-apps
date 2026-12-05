---
audience: developer
---

# Build a pack

A pack is a signed renderer bundle with a manifest, its own document layer and its own words.
The same pack runs in Suite Desk and Suite Go; the host supplies the window, files and tokens.

| Page | Answers |
| --- | --- |
| [Pack authoring](authoring.md) | The source layout, the build and the shape check |
| [Pack services](services.md) | What `window.suite` provides and how a pack reaches it |
| [Pack readiness](readiness.md) | The headless proof and what a person still has to do |
| [Add a domain](add-a-domain.md) | Turn one app's document into a pack-owned domain |
| [On mobile](on-mobile.md) | What a pack needs to run in Suite Go |

The normative contract is [the superapp and pack specification](../spec/README.md). The pack source
entries are [Budget](../../miniapps/budget/pack/README.md), [Canvas](../../miniapps/canvas/pack/README.md),
[Help](../../miniapps/help/pack/README.md) and [Planner](../../miniapps/planner/pack/README.md).

A pack imports `@suite/ui`, never `@suite/ui/chrome`, and never reads a host store. The design
rules are in [`DESIGN.md`](../../DESIGN.md); the workbench procedure is
[Storybook workbench](../design/storybook-workbench.md).
