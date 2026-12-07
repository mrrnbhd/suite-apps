# Suite Studio

A dev-only Vite surface for iterating on the design system with `$impeccable live`. It is not a
miniapp, not a superapp, and never ships: no package is built from it, it has no CSP, and it is not
in the release path.

It renders three things:

- the **token board** — all 30 roles, four presets, light and dark, as one matrix whose cells are
  painted with their own column's values;
- the **component shelf** — the real `@suite/ui` primitives under the active token layer;
- the **canvas** — a small composition built from Studio's own source.

## Run it

```sh
mise exec -- pnpm --filter @suite/studio dev   # http://127.0.0.1:5180
```

The development server binds `127.0.0.1:5180` and stops at a port conflict rather than moving.
Stop it when the session is over.

## Iterate with Live

The project config is committed at `.impeccable/live/config.json`; it targets `index.html` and
records that the page has no CSP. From the repository root:

```sh
.agents/skills/impeccable/scripts/impeccable live \
  --allow-missing-context --dev-url --auto-config --target studio
```

Open the page it names, click **Pick**, select an element, describe the change, and press
**Generate**. Accept writes the chosen variant back into source.

- A **canvas** element belongs to this app. Its source is `studio/src/*.tsx`, so accept lands
  there directly.
- A **shelf** element is a `@suite/ui` primitive. Its source lives in `packages/ui/src`, outside
  the app root, so Live's automatic scaffold cannot reach it. Wrap it explicitly:

  ```sh
  .agents/skills/impeccable/scripts/impeccable live-wrap \
    --id <event-id> --count 3 --file ../packages/ui/src/Button.tsx \
    --tag button --text "<first words of the label>"
  ```

  Author the variants against the component's real props, then finish the accept through the
  agent-driven fallback. The source diff is in `packages/ui/src`, which is the point: the shelf
  is not a copy of the design system.

Storybook on port 6007 stays the catalog and the props source. Studio is the free-form surface.
The two are deliberately separate.

## Why source, not `dist`

`vite.config.ts` aliases `@suite/ui` and `@suite/theme` to their `src` entries. Live hard-excludes
`node_modules`, so resolving the built package would make every shelf node unreachable and accept
would refuse. The alias names the same tracked files the workbench scans; it does not fork the
design system.

## Checks

```sh
mise exec -- pnpm --filter @suite/studio check:full
```

The gate row is `studio`. It runs typecheck, Biome, the board tests and a production build. The
tests read the theme from source, so they do not need a prior library build.
