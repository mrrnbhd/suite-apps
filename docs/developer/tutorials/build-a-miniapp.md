---
audience: developer
---

# Build a miniapp

A miniapp is a signed renderer bundle with a manifest, its own document layer and its own words.
The same miniapp runs in Suite Desk and Suite Go; the superapp supplies the window, files and tokens.

| Page | Answers |
| --- | --- |
| [Miniapp authoring](../reference/miniapp-authoring.md) | The source layout, the build and the shape check |
| [Miniapp services](../reference/miniapp-services.md) | What `window.suite` provides and how a miniapp reaches it |
| [Miniapp readiness](../how-to/miniapp-readiness.md) | The headless proof and what a person still has to do |
| [Add a domain](../how-to/add-a-miniapp.md) | Turn one app's document into a miniapp-owned domain |
| [On mobile](../how-to/miniapp-on-mobile.md) | What a miniapp needs to run in Suite Go |

The normative contract is [the superapp and miniapp specification](../../spec/README.md). The miniapp source
entries are [Budget](../../../miniapps/budget/pack/README.md), [Canvas](../../../miniapps/canvas/pack/README.md),
[Help](../../../miniapps/help/pack/README.md) and [Planner](../../../miniapps/planner/pack/README.md).

A miniapp imports `@suite/ui`, never `@suite/ui/chrome`, and never reads a superapp store. The design
rules are in [`DESIGN.md`](../../../DESIGN.md); the workbench procedure is
[Storybook workbench](../how-to/storybook-workbench.md).
