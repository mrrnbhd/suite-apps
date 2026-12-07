---
audience: developer
---

# Design studio

Studio is the free-form design surface: a Vite app that renders the token matrix, the real
`@suite/ui` primitives and a small composition, and is the page `impeccable live` iterates on.
It is a development tool. It never ships, and it is not the catalog — Storybook is.

Use it when you are changing how a surface looks and want to see alternatives in place. Use
[Storybook](./storybook-workbench.md) when you need the component's real props, the theme matrix
under axe, or a story to prove a primitive.

## Prerequisites

- The workspace is installed (`mise exec -- pnpm install`).
- The shared libraries are built once if you are typechecking Studio directly:
  `mise exec -- pnpm build:libs`. The gate builds them for you.
- Live mode needs `impeccable` available in this repository; the repository skill includes it.

## Run

```sh
mise exec -- pnpm --filter @suite/studio dev
```

The page is `http://127.0.0.1:5180`. The server binds that port and fails rather than moving, so a
second Studio cannot silently serve a stale bundle. Stop it when you are done.

## The three sections

| Section | What it is for |
| --- | --- |
| Token board | Every role from `@suite/theme` across the four presets and both modes. Each cell is painted with its own preset's values, so the active theme cannot hide a gap. |
| Component shelf | The shipped `@suite/ui` primitives — buttons, fields, checkbox, list, empty state and type steps. |
| Canvas | A worked composition in Studio's own source: a toolbar, a listbox and an activity column. |

The preset and mode controls apply the real token layer with `applyTheme` and `applyScale`. They
change the shelf and the canvas, not the evidence in the board.

## Iterate with Live

From the repository root:

```sh
.agents/skills/impeccable/scripts/impeccable live \
  --allow-missing-context --dev-url --auto-config --target studio
```

Open the page, click **Pick**, select an element, describe the change and press **Generate**. The
overlay shows the variants; **Accept** keeps one.

- **Studio-owned elements** (the canvas, the controls) resolve to `studio/src/*.tsx`. Accept is
  mechanical and writes the React source there.
- **`@suite/ui` primitives** resolve to `packages/ui/src`, a different app root. Live's automatic
  scaffold is scoped to the app it was pointed at, so it will report `element_ambiguous` for these.
  Wrap the picked instance explicitly and finish through the agent-driven fallback:

  ```sh
  .agents/skills/impeccable/scripts/impeccable live-wrap \
    --id <event-id> --count 3 --file ../packages/ui/src/Button.tsx \
    --tag button --text "New board"
  ```

  Author each variant against the component's real props, so the accept is a change to the shared
  component rather than a picture of it. Keep the design tokens: a variant asks for roles and
  steps, never a hex or a raw size.

This is a known boundary, not a reason to copy a component into Studio. A copy would become a
second component base and drift from the one the apps ship. Recorded in
[Decisions](../reference/decisions.md#the-design-studio-is-a-dev-only-root-studio-681).

## The source alias

`vite.config.ts` aliases `@suite/ui` and `@suite/theme` to their `src` entries. Live hard-excludes
`node_modules`, so resolving the built `dist` would put every picked node somewhere Live cannot
write. The alias points at the tracked source the Storybook workbench already scans.

## Safety

- Studio has no Content Security Policy on purpose. It is a development page that Live injects a
  localhost picker into; it is not packaged and no shipped renderer learns from it. Canvas's pack
  CSP and the superapp's policy stay as they are.
- Never point Live at a deployed site. Studio is local only.
- Stop the dev server and the Live helper (`impeccable live-server stop`) when the session ends,
  and remove any leftover `impeccable-*` markers from source.

## Checks

```sh
mise exec -- pnpm --filter @suite/studio check:full
mise exec -- node scripts/gate.mjs --only studio
```

The board tests prove the matrix covers all 30 roles, four presets and both modes, that the role
groups partition the vocabulary, and that a painted cell's ink comes from the same preset. The
build is a production Vite build; it is the only build Studio has.
