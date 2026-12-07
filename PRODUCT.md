# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Suite's shared renderer is a web application. Suite Desk runs it in Electron and
Suite Go runs it in a Capacitor Android WebView; the superapp chrome and the platform
affordances differ, but the component system, token layers and miniapp screens are one
renderer. The superapp briefs are in `docs/developer/reference/desk-surface.md` and
`docs/developer/reference/go/surface.md`.

## Users

- **People who use Suite.** They want a small set of everyday tools — boards, plans,
  budgets, a handbook and conversations — without an account, telemetry or a service the
  project operates. Their documents must stay files they can copy, back up and open offline.
- **Miniapp developers.** They build one signed renderer bundle against the miniapp
  contract so it can run in Suite Desk and Suite Go without a second implementation.
- **Contributors.** They work in one pnpm workspace and need the superapp, miniapp and
  document boundaries to stay legible.

## Product Purpose

Suite is a local-first superapp: a superapp that installs, verifies, sandboxes and
renders miniapps, and a set of miniapps for visual thinking, planning, budgeting,
documentation and conversations. The superapp brokers documents, files, identity and
sync as opaque bytes. A miniapp owns its domain and its document. Success means a person
can install a miniapp, open a document, work offline, and still own the file.

## Positioning

Suite is a superapp for signed, local-first miniapps rather than a bundle of apps sharing one
process. The superapp never reads a miniapp's document payload, a miniapp never reaches the
superapp's filesystem or privileged APIs, and the same signed miniapp runs on desktop and
mobile. There is no account, no telemetry and no project-operated document, sync,
identity or account service. The distinction is structural, not a privacy setting.

## Operating Context

- Suite Desk is the desktop superapp, shipped as a Linux Flatpak with an unsigned Windows
  x64 installer; Suite Go is the Android APK superapp.
- Miniapps install from a signed catalogue, a `.suiteminiapp` file, or a side-load in a
  development build. The superapp verifies the publisher and every file hash before the
  miniapp runs.
- Documents are Loro-backed files owned by the person. The superapp carries bytes and
  grants scoped access; each miniapp writes through its own document layer.
- Sync is a superapp capability. Canvas, Planner and Chat can converge through a relay the
  person runs; the relay stores sealed frames and holds no document key. Budget has no
  network client.
- Development runs from one pnpm workspace with `mise exec --` pinning Node and pnpm.
  The gate is local; CI mirrors it when the merge queue or nightly runs.

## Capabilities and Constraints

Confirmed today:

- Two superapps: Suite Desk (Electron) and Suite Go (Capacitor/Android).
- Five miniapps: Canvas, Planner, Budget, Help and Chat. Chat is a preview: unpublished,
  desktop only, and the first miniapp written entirely on the current contract.
- A signed miniapp contract with capabilities, scoped files, documents, contributions,
  a Command Surface, screens and an optional relay.
- A shared `@suite/theme` token layer and a shared `@suite/ui` component system.
- A Storybook workbench with axe-as-test, theme and density proofs, and a Storybook MCP.

Constraints that future work must preserve:

- No account, telemetry or hosted dependency for document truth.
- Renderer sandboxing: `contextIsolation`, `sandbox`, no `nodeIntegration`.
- The superapp never parses an app document; the container never learns a domain name.
- A miniapp receives only its own scoped files and documents.
- Local-first is partial where the code is partial: sync is per app, documents are not
  encrypted at rest, and identity is per install. [Local-first](./docs/handbook/local-first.md)
  records the scorecard; a feature that needs a service must say so.
- Money in Budget is integer minor units. Budget has no network client.

## Brand Commitments

- The name **Suite** and the existing miniapp names: Canvas, Planner, Budget, Help and Chat.
- The visual direction already shipped: warm paper canvas, quiet chrome, one accent,
  layered surfaces, short motion and dense utility labels. `DESIGN.md` is the contract.
- MIT licence, local-first operation, and no advertising or tracking.
- The UI references Sunsama, Fumadocs and Heptabase for specific properties, not for
  brand, copy, icons or layout.

## Evidence on Hand

- The code, tests and gates in this repository.
- `docs/developer/reference/status.md` for what is built and what is partial.
- `ACCESSIBILITY.md` and `docs/developer/reference/accessibility/` for the target and evidence.
- Signed release artifacts and their checksums, not fabricated customer claims.
- No testimonials, customer logos, benchmarks or press quotes are available. Future
  work must not invent them.

## Product Principles

1. **The file is the product.** A document is a user-owned file, readable offline and
   portable without the project's servers.
2. **The superapp brokers; the miniapp owns.** The superapp verifies, isolates and carries bytes.
   The miniapp owns its domain, its document layer and its words.
3. **One renderer, many containers.** A component is written once against tokens and
   rendered by Desk, Go and the workbench; superapp chrome stays superapp-only.
4. **Make the boundary visible.** Capabilities, scoped paths, signed manifests and the
   `@suite/ui` / `@suite/ui/chrome` split are review rules, not conventions.
5. **Say what is partial.** A local-first or accessibility claim names its limit and
   links to the evidence.

## Accessibility & Inclusion

The target is WCAG 2.2 AA for the superapp and miniapp apps. The colour system computes
contrast per preset and mode, controls meet the 44px/40px touch floors under the tablet
legibility axis, and every story is an axe test. The current state is partial; the root
[`ACCESSIBILITY.md`](ACCESSIBILITY.md) states the target and
[the accessibility pages](./docs/developer/reference/accessibility/wcag-22-map.md) hold the evidence
and manual tests.
