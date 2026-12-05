# Accessibility

Suite targets WCAG 2.2 Level AA. The current state is partial: the shared workbench runs axe over the
miniapp surfaces, the palette is gated, and no full manual pass is recorded.

## Target

WCAG 2.2 AA is 55 of the 86 success criteria. It is a target, not a claim. The
[criterion map](./docs/developer/reference/accessibility/wcag-22-map.md) records every criterion as gated,
partial, manual, not applicable or a known gap. A statement in this repository may only claim what
that map supports.

## What is checked

- `@suite/ui` runs axe as a test over every story in the shared workbench, including the miniapp-owned
  workbench stories: 270 stories today. A new violation fails the story.
- The shared workbench renders a real surface for each miniapp. Planner, Budget and Canvas open a
  document through that miniapp's own layer and the in-memory miniapp bridge; Canvas mounts its real
  read-only portal card from the board document, not the React Flow board. Help mounts the miniapp's
  own `ExplorerSidebar` and handbook `Note`; Help declares no document capability, so it does not
  cross the bridge. Each runs at the phone, tablet and desktop presets where the surface is
  responsive.
- The `@suite/theme` palette test checks text at 4.5:1, focus and strong boundaries at 3:1, and the
  decorative `hairline` at its documented 1.1:1 exception for every preset and mode. It runs in the
  gate prelude, so a palette regression fails the build.
- Sync has no axe run against its loopback console.

## Statements

| App | Statement | What it covers |
| --- | --- | --- |
| Sync | [services/relay/ACCESSIBILITY.md](services/relay/ACCESSIBILITY.md) | console structure, no axe, known gaps |

Desk, Go, Canvas, Budget, Help and Planner use this statement and [`DESIGN.md`](DESIGN.md). They do
not keep a separate accessibility page.

## Manual checks

Painted contrast, focus order, reflow, motion and screen-reader output are manual steps in
[Manual accessibility testing](./docs/developer/reference/accessibility/manual-testing.md). The four miniapp windows,
the release-archive install and the Go phone/tablet + TalkBack pass are the concrete, unticked
checklist from [#358](https://github.com/mrrnbhd/suite-apps/issues/358). No full manual pass has been
recorded for any app or superapp. A green machine check is not coverage of the interface.

## Known gaps

The [criterion map](./docs/developer/reference/accessibility/wcag-22-map.md#the-gaps-in-one-place) records each
criterion's status and the order of work. Where it says **Manual**, the item is unverified rather
than proven broken.

- **SC 2.1.4 (A):** Canvas single-key shortcuts cannot be remapped or disabled.
- **SC 2.4.12 (AAA):** a sticky region may overlap focused content in edge cases.
- **SC 2.5.5 (AAA):** targets are 24px, not the 44px the enhanced criterion asks for.
- **Canvas (2.1.1 and 2.5.7):** the board has no complete keyboard model for moving between cards,
  and three drag actions lack a non-drag path: arbitrary section resize, section link endpoints and
  connector bend handles. Status messages use the right markup but are not announced.
- **Canvas (4.1.2):** a portal card with its fold control nests a button inside the card's button
  role. axe reports `nested-interactive` when the fold is shown, so the workbench story renders the
  read-only card without the fold until the card is restructured. Tracked in
  [#579](https://github.com/mrrnbhd/suite-apps/issues/579).
- **Planner (4.1.3):** whether a screen reader hears a `Toast` confirmation has not been tested.
- **Budget (4.1.3):** no screen-reader pass; nested controls in a register row, split child rows and
  the reconciliation blocks need a reader's judgment; zoom and reflow are unmeasured.
- **Sync (2.2.2):** the console reloads every five seconds and cannot be paused; contrast and reflow
  are unmeasured; there is no axe run and no manual pass.

## Not applicable

There are no accounts to sign in to (SC 3.3.8 and 3.3.9), no audio or video (SC 1.2.1 to 1.2.9), no
time limits (SC 2.2.1), no flashing content (SC 2.3.1), and SC 4.1.1 Parsing was removed in WCAG
2.2. The [criterion map](./docs/developer/reference/accessibility/wcag-22-map.md) gives the reason for every
not-applicable row.

## Report a barrier

Open an issue that says what you were doing, what you expected and what happened, and apply the
`accessibility` label. A description of the barrier is more useful than a suggested fix; both are
welcome. Name the app or superapp if you know it. There is no accessibility mailbox; the issue is the
channel.

## What this runs on

- **Linux x86_64:** Suite Desk and Canvas on Electron with Chromium and React 19; Suite Planner,
  Suite Budget and Suite Help as signed miniapps inside Suite Desk.
- **Android arm64:** Suite Go.
- **Sync:** no desktop window; its console is a loopback page in the browser on the machine running
  the relay.

These are the only published targets. Orca on Linux is the screen reader the manual protocol tests
against; no recorded pass has used it yet.
