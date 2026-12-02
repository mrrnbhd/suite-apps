# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Suite's shared renderer is a web application. Suite Desk hosts it in Electron and
Suite Go hosts it in a Capacitor Android WebView; the host chrome and the platform
affordances differ, but the component system, token layers and pack surfaces are one
renderer. The host surface briefs are in `docs/host/desk/surface.md` and
`docs/host/go/surface.md`.

## Users

- **People who use Suite.** They want a small set of everyday tools — boards, plans,
  budgets and a handbook — without an account, telemetry or a service the project
  operates. Their documents must stay files they can copy, back up and open offline.
- **Pack developers.** They build one signed renderer bundle against the pack
  contract so it can run in Suite Desk and Suite Go without a second implementation.
- **Contributors.** They work in one pnpm workspace and need the host, pack and
  document boundaries to stay legible.

## Product Purpose

Suite is a local-first superapp: a host that installs, verifies, sandboxes and
renders packs, and a set of packs for visual thinking, planning, budgeting and
documentation. The host brokers documents, files, identity and sync as opaque bytes.
A pack owns its domain and its document. Success means a person can install a pack,
open a document, work offline, and still own the file.

## Positioning

Suite is a host for signed, local-first packs rather than a bundle of apps sharing one
process. The host never reads a pack's document payload, a pack never reaches the
host's filesystem or privileged APIs, and the same signed pack runs on desktop and
mobile. There is no account, no telemetry and no project-operated document, sync,
identity or account service. The distinction is structural, not a privacy setting.

## Operating Context

- Suite Desk is the Linux Flatpak host; Suite Go is the Android APK host.
- Packs install from a signed catalogue, a `.suitepack` file, or a side-load in a
  development build. The host verifies the publisher and every file hash before the
  pack runs.
- Documents are Loro-backed files owned by the person. The host carries bytes and
  grants scoped access; each pack writes through its own document layer.
- Sync is a host capability. Canvas and Planner can converge through a relay the
  person runs; the relay stores sealed frames and holds no document key. Budget has no
  network client.
- Development runs from one pnpm workspace with `mise exec --` pinning Node and pnpm.
  The gate is local; CI mirrors it when the merge queue or nightly runs.

## Capabilities and Constraints

Confirmed today:

- Two hosts: Suite Desk (Electron) and Suite Go (Capacitor/Android).
- Four packs: Canvas, Planner, Budget and Help.
- A signed pack contract with capabilities, scoped files, documents, contributions,
  a Command Surface, screens and an optional relay.
- A shared `@suite/theme` token layer and a shared `@suite/ui` component system.
- A Storybook workbench with axe-as-test, theme and density proofs, and a Storybook MCP.

Constraints that future work must preserve:

- No account, telemetry or hosted dependency for document truth.
- Renderer sandboxing: `contextIsolation`, `sandbox`, no `nodeIntegration`.
- The host never parses an app document; the container never learns a domain name.
- A pack receives only its own scoped files and documents.
- Local-first is partial where the code is partial: sync is per app, documents are not
  encrypted at rest, and identity is per install. [Local-first](docs/explanation/local-first.md)
  owns the scorecard until the page moves into `docs/start/`; a feature that needs a service
  must say so.
- Money in Budget is integer minor units. Budget has no network client.

## Brand Commitments

- The name **Suite** and the existing pack names: Canvas, Planner, Budget, Help.
- The visual direction already shipped: warm paper canvas, quiet chrome, one accent,
  layered surfaces, short motion and dense utility labels. `DESIGN.md` is the contract.
- MIT licence, local-first operation, and no advertising or tracking.
- The UI references Sunsama, Fumadocs and Heptabase for specific properties, not for
  brand, copy, icons or layout.

## Evidence on Hand

- The code, tests and gates in this repository.
- `docs/reference/status.md` for what is built and what is partial.
- `ACCESSIBILITY.md` and `docs/design/accessibility/` for the target and evidence.
- Signed release artifacts and their checksums, not fabricated customer claims.
- No testimonials, customer logos, benchmarks or press quotes are available. Future
  work must not invent them.

## Product Principles

1. **The file is the product.** A document is a user-owned file, readable offline and
   portable without the project's servers.
2. **The host brokers; the pack owns.** The host verifies, isolates and carries bytes.
   The pack owns its domain, its document layer and its words.
3. **One renderer, many containers.** A component is written once against tokens and
   rendered by Desk, Go and the workbench; host chrome stays host-only.
4. **Make the boundary visible.** Capabilities, scoped paths, signed manifests and the
   `@suite/ui` / `@suite/ui/chrome` split are review rules, not conventions.
5. **Say what is partial.** A local-first or accessibility claim names its limit and
   links to the evidence.

## Accessibility & Inclusion

The target is WCAG 2.2 AA for the host and pack surfaces. The colour system computes
contrast per preset and mode, controls meet the 44px/40px touch floors under the tablet
legibility axis, and every story is an axe test. The current state is partial; the root
[`ACCESSIBILITY.md`](ACCESSIBILITY.md) owns the statement and
[the accessibility pages](docs/reference/accessibility/wcag-22-map.md) own the evidence
and manual tests. They move into `docs/design/accessibility/` with the docs reset.
