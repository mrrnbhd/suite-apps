# Accessibility

Suite targets WCAG 2.2 Level AA. The current state is partial: the shared workbench runs axe as a
test, but not every pack app is in it and no full manual pass is recorded.

## Target

WCAG 2.2 AA is 55 of the 86 success criteria. It is a target, not a claim. The
[criterion map](docs/design/accessibility/wcag-22-map.md) records every criterion as gated,
partial, manual, not applicable or a known gap. A statement in this repository may only claim what
that map supports.

## What is checked

- `@suite/ui` runs axe as a test over every story in `packages/ui/.storybook`: 245 stories today.
  A new violation fails the story.
- The `@suite/theme` palette test checks text at 4.5:1 and focus and boundaries at 3:1 for every
  preset and mode. It is not in a gate row yet, so a palette regression would not fail the build.
- Canvas, Planner, Budget and Help still have pack stories outside the shared workbench. They are
  being moved into it; until they are, the workbench's axe gate does not cover them. Canvas has the
  largest set, and Planner and Budget previews report findings without failing the build.
- Sync has no axe run against its loopback console.

## Statements

| App | Statement | What it covers |
| --- | --- | --- |
| Canvas | [legacy/canvas/ACCESSIBILITY.md](legacy/canvas/ACCESSIBILITY.md) | axe over Storybook, palette contrast, known gaps |
| Planner | [legacy/planner/ACCESSIBILITY.md](legacy/planner/ACCESSIBILITY.md) | palette contrast, focus tests, no axe gate |
| Budget | [legacy/budget/ACCESSIBILITY.md](legacy/budget/ACCESSIBILITY.md) | palette contrast, register/plan/report tests, Storybook panel, known gaps |
| Sync | [services/relay/ACCESSIBILITY.md](services/relay/ACCESSIBILITY.md) | console structure, no axe, known gaps |

Desk, Go and Help use this statement and [`DESIGN.md`](DESIGN.md). They do not keep a separate
accessibility page.

## Manual checks

Painted contrast, focus order, reflow, motion and screen-reader output are manual steps in
[Manual accessibility testing](docs/design/accessibility/manual-testing.md). No full manual pass
has been recorded for any app or host. A green machine check is not coverage of the interface.

## Known gaps

The [criterion map](docs/design/accessibility/wcag-22-map.md#the-gaps-in-one-place) records each
criterion's status and the order of work. Where it says **Manual**, the item is unverified rather
than proven broken.

- **SC 2.1.4 (A):** Canvas single-key shortcuts cannot be remapped or disabled.
- **SC 2.4.12 (AAA):** a sticky region may overlap focused content in edge cases.
- **SC 2.5.5 (AAA):** targets are 24px, not the 44px the enhanced criterion asks for.
- **Canvas (2.1.1 and 2.5.7):** the board has no complete keyboard model for moving between cards,
  and three drag actions lack a non-drag path: arbitrary section resize, section link endpoints and
  connector bend handles. Status messages use the right markup but are not announced.
- **Planner (4.1.3):** whether a screen reader hears a `Toast` confirmation has not been tested.
- **Budget (4.1.3):** no screen-reader pass; nested controls in a register row, split child rows and
  the reconciliation blocks need a reader's judgment; zoom and reflow are unmeasured.
- **Sync (2.2.2):** the console reloads every five seconds and cannot be paused; contrast and reflow
  are unmeasured; there is no axe run and no manual pass.

## Not applicable

There are no accounts to sign in to (SC 3.3.8 and 3.3.9), no audio or video (SC 1.2.1 to 1.2.9), no
time limits (SC 2.2.1), no flashing content (SC 2.3.1), and SC 4.1.1 Parsing was removed in WCAG
2.2. The [criterion map](docs/design/accessibility/wcag-22-map.md) gives the reason for every
not-applicable row.

## Report a barrier

Open an issue that says what you were doing, what you expected and what happened, and apply the
`accessibility` label. A description of the barrier is more useful than a suggested fix; both are
welcome. Name the app or host if you know it. There is no accessibility mailbox; the issue is the
channel.

## What this runs on

- **Linux x86_64:** Suite Desk, Canvas, Planner, Budget and Help on Electron with Chromium and
  React 19.
- **Android arm64:** Suite Go.
- **Sync:** no desktop window; its console is a loopback page in the browser on the machine running
  the relay.

These are the only published targets. Orca on Linux is the screen reader the manual protocol tests
against; no recorded pass has used it yet.
