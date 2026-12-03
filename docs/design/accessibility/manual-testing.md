---
audience: developer
---

# Manual accessibility testing

axe catches roughly a third of real accessibility problems. The shared workbench now renders Canvas,
Planner and Budget surfaces and Help's explorer sidebar and note, so the axe gate covers those pack
components; Help's app shell and the relay's loopback console have no axe run. The root
[ACCESSIBILITY.md](../../../ACCESSIBILITY.md) states the target and the printed summary; Sync keeps
the app-specific console evidence, and Canvas, Desk, Help, Planner, Budget and Go use the root
statement.
This document is the other two thirds, and it is written so you can run it without re-deriving what
to look for.

Run this after any change to layout, colour, focus handling, or a dialog. It takes about twenty
minutes for one app. The relay's console is a browser page rather than a desktop window; run the same
sweep on it in the browser, against `127.0.0.1`.

## What to read, and what each thing is for

| Resource                                                                      | Use it for                                                                                     |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [W3C Easy Checks](https://www.w3.org/WAI/test-evaluate/easy-checks/)          | A 20-minute first pass. The fastest way to find obvious breakage.                              |
| [How to Meet WCAG (Quick Reference)](https://www.w3.org/WAI/WCAG22/quickref/) | Filter to Level AA. This is the checklist you tick.                                            |
| [Understanding SC](https://www.w3.org/WAI/WCAG22/Understanding/)              | One page per criterion, with worked examples. Read the page _before_ judging whether you pass. |
| [WCAG-EM](https://www.w3.org/TR/WCAG-EM/)                                     | The formal evaluation method. Use it for a full audit, not a spot check.                       |
| [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/)                  | The correct keyboard behaviour for each widget. If a widget deviates, know why.                |
| [The A11Y Project checklist](https://www.a11yproject.com/checklist/)          | Plain-language companion when the spec wording is dense.                                       |

Target: **WCAG 2.2 level AA**, which is 55 of the 86 success criteria. The map in
`wcag-22-map.md` records which are gated, where, which are manual, and which do not apply.

## The sweep

Run these six steps against every distinct screen. A "screen" is anything with its own layout: a
start screen, the main document view, each dialog, settings.

### 1. Keyboard only

Put the mouse away. Start with the window focused.

- Press `Tab` from the first focusable thing to the last, then `Shift+Tab` back.
- Every interactive element must be reachable. Nothing skipped, nothing extra.
- The focus ring must be **visible at every stop**, not just the first.
- The order must follow the visual order. If it jumps, something is out of DOM order.
- Nothing may trap focus: you must always be able to leave.
- **Focus must never be hidden behind something.** Scroll with the keyboard: a focused card must
  not end up under a sticky header or rail. This is SC 2.4.11, new in 2.2, and easy to break.
- In a dialog: focus starts inside, `Escape` closes, focus returns to what opened it.

Write down the order you actually got, not the order you expected.

### 2. Screen reader

Orca is the Linux screen reader worth testing against. Install it, enable it, then:

- Close your eyes. Can you answer: _what screen is this, what can I do here, and what is the current
  document?_
- Find the primary action without seeing it.
- Trigger something that confirms itself (saving, importing). **Did you hear the confirmation?**
  If not, the status message is not in a live region (SC 4.1.3). This is the most likely failure in
  this suite, because a toast is visual by default.
- Open a dialog. Does it announce, and is the rest of the page inert?

Write down **what it actually said**, verbatim. "Seemed fine" is not a finding.

### 3. Zoom and reflow

- Zoom to **200%**. No content clipped, no horizontal scrollbar on a single-column screen.
- Zoom to **400%**. Content may reflow into one column, but nothing may be lost.
- Resize the window to **320 CSS pixels** wide. Same rule.
- If the system font size is increased, text must still fit its container.

### 4. Motion

- Turn on reduce-motion (`prefers-reduced-motion: reduce`).
- Every animation must stop or become instant. A transition that only decorates is the one to cut.

### 5. Contrast, in place

The palette gate measures the _preset's_ values. This step measures what is actually painted.

- Open devtools and inspect text you can read. Read the computed `color` and the effective
  background.
- Do this once per theme you ship, in both light and dark. A role that passes on `surface` may fail
  on `surface-sunk`.
- Check the focus ring against **every** surface it appears on, not just the page background.

Below 4.5:1 for text, or 3:1 for a focus ring or a meaningful boundary, is a finding. A purely
decorative divider is exempt. If you are arguing that something is decorative, be suspicious of
yourself.

### 6. Colour is not the only cue

- Take a greyscale screenshot.
- Anything distinguished by colour alone is now indistinguishable, which is the bug (SC 1.4.1).
  Canvas colours its cards by type, so this step matters most there: a type must also differ by
  label, glyph, or position.

## The four pack windows (#358)

The sweep above is per screen. This is the procedure for the separate pass every signed pack needs
after a change to the archive or the host that mounts it; [#358](https://github.com/mrrnbhd/suite-apps/issues/358)
is the tracker where the dates and builds live. Run it from a build, not a development server, and
record the result on the issue rather than ticking this page.

### Prerequisites

- Build each pack archive from the commit under test.
- Install it into a host with no other copy of that pack, so the pass proves the archive rather than
  a stale local build.
- Do the first pass offline where the app claims to work offline (Help, Planner, Budget, Canvas).

### The four pack windows

For each app, open the installed pack, use the screen named, close it, and reopen it. A reopen that
loses the document is a failure even if the screen looked right.

- [ ] **Budget** — open a budget sheet, add a transaction, export, and re-import the export. The
      re-import must open the same budget with the transaction present.
- [ ] **Planner** — create a task, open a day page, open a note, export, and re-import. The task,
      the day's plan and the note must survive the round trip.
- [ ] **Canvas** — open a board, edit a card, attach an image, export, and re-import. The card edit
      and the attachment must survive.
- [ ] **Help** — browse the handbook and a code walkthrough offline, then reload with no network.
      Every page opened before the reload must still open.

### Release archive

- [ ] Install each of the four packs from the published release archive through the catalogue,
      not from a local build, once the index carries them; the catalogue and signed-index work is
      tracked in [#302](https://github.com/mrrnbhd/suite-apps/issues/302). Name the release in the
      record on #358.

### Go device pass

- [ ] Install a pack from the signed index on a phone.
- [ ] With TalkBack on, hear the catalogue list, complete an install, and reach the pack's first
      screen. Write down what TalkBack said, not "seemed fine".
- [ ] Confirm the relay/sync path is absent rather than silently broken: the pack reads local-only,
      and the sync control refuses in a sentence instead of failing without a message.

### Recording the pass

One line in the app's changelog and a dated tick on
[#358](https://github.com/mrrnbhd/suite-apps/issues/358), naming the build. A failure opens a new
issue against the host or the pack; it is not a comment on a merged pull request. Until #358 carries
dates, the pack windows and the Go device pass remain **manual and unverified** in the criterion map.

## Where findings go

One GitHub issue per criterion, titled with the SC number:

> `1.4.11 Non-text Contrast: focus ring invisible on the sunk surface`

Labels: `accessibility`, plus the SC number. Then update the row in `wcag-22-map.md`, because a map
that drifts from reality is worse than no map.

## What "done" means here

A criterion is done when **both** halves agree: where an app has an automated check for it, that
check is green, and the manual step has been performed and recorded. A green axe run alone proves
very little, and a manual pass alone cannot be repeated by anyone else.

A statement — the root [ACCESSIBILITY.md](../../../ACCESSIBILITY.md) or an app's — reports only what
has been done this way. Do not add a claim to it that was not earned by one of these steps.
