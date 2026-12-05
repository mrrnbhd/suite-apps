---
audience: developer
---

# Storybook workbench

The single workbench is `packages/ui/.storybook` on **http://localhost:6007**. It is the design
system, the component catalog, the pattern library and the place a screen is drawn before it is
wired into Desk or Go.

## Start here

The owner starts Storybook. Do not run `storybook dev`, `pnpm dev`, Electron or a headed Playwright
run yourself; the repository's headless rule applies.

```sh
mise exec -- pnpm --filter @suite/ui storybook
```

Then open `http://localhost:6007` in Orca's embedded browser. The MCP endpoint is
`http://localhost:6007/mcp`; the OpenCode server entry is named `storybook`.

## MCP first

When the `storybook` MCP server is available, use it before writing component code:

- `docs-list` — documented components and unattached docs.
- `docs-show` — props, the first stories, and the rest of a component's stories.
- `docs-show-story` — the full story and its docs when `docs-show` is not enough.
- `get-storybook-story-instructions` — the current story conventions before authoring.
- `test-run` — run the story and its axe check, then fix what it reports.
- `stories-preview` — a preview or link to show the result.

Never guess a prop that the docs do not name. A story name is not a prop name.

## Story contract

Four roots, and the root is the first title segment:

| Title | Layer | What lives there |
| --- | --- | --- |
| `Components/<Name>` | `layer:primitive` | shared primitives from `@suite/ui` |
| `Workbench/Foundations/…`, `Workbench/Library`, `Workbench/Patterns/…`, `Workbench/Theme matrix` | `layer:workbench` or `layer:pattern` | foundations, the generated catalog and task patterns |
| `Chrome/<Name>` | `layer:superapp` | superapp chrome from `@suite/ui/chrome`, imported only by Desk and Go |
| `Miniapps/<miniapp>/<Name>` | `layer:surface` | miniapp components; the `miniapp:<miniapp>` tag matches the miniapp title segment |

Sidebar order is explicit `storySort`, not alphabetical: **Components → Workbench → Chrome →
Miniapps**. Keep the generated catalog and theme matrix under `Workbench/`; they are not Chrome.

- `stories.index.json` is schema 2 and records a `root` beside every story. The indexer fails on an
  unknown root, on an explicit `layer:` tag that disagrees with the root, and on a `Miniapps/` story
  whose `miniapp:<miniapp>` tag does not match its title segment.
- Tags: `miniapp:suite|canvas|planner|budget|help`, `layer:primitive|superapp|workbench|pattern|surface`, and
  `status:experimental|ready|deprecated`. The catalog index reads these; do not invent new facets
  without updating `stories.index.json`.
- The preview applies the `theme` (Suite/Solarized/Warm), `mode` (light/dark) and `density`
  (compact/cozy/comfortable) globals from `@suite/theme`; do not hardcode a palette, radius,
  shadow or duration. `src/tokenLiterals.test.ts` fails the package if one appears.
- Every story is an axe test (`a11y: { test: "error" }`). A new violation fails the story.
- Use a `play` function for any interaction worth testing. A visual state with no interaction still
  needs a story.
- For a date-sensitive surface, set `parameters.mockingDate` rather than reading the real clock.

## Checks

```sh
mise exec -- pnpm --filter @suite/ui typecheck
mise exec -- pnpm --filter @suite/ui test
mise exec -- pnpm --filter @suite/ui test:stories
mise exec -- pnpm --filter @suite/ui build-storybook
mise exec -- pnpm --filter @suite/ui check   # all of the above, in order
mise exec -- pnpm --filter @suite/ui capture:workbench   # needs Storybook running
```

`typecheck` covers `src/**/*.tsx` and `.storybook/**/*`; test files are typechecked by their own
runner, not `tsc`.

## Patterns and proof

- A pattern page is task-shaped: when to use it, anatomy, content, keyboard, accessibility, and the
  components it composes. New tab, Home, Settings, Sync and first-run/empty live here.
- A block is done when it has a story, a play test where it interacts, axe green, a local
  screenshot, and a short keyboard/screen-reader note. The checklist lives in
  [`packages/ui/AGENTS.md`](../../../packages/ui/AGENTS.md).
- Visual proof is local: screenshot the story or matrix cell and attach it to the change. There is
  no hosted visual service in the required path. `capture:workbench` writes the miniapp matrix under
  `.artifacts/workbench/` while Storybook is running.
- Superapp chrome (`SuperappTabBar`, `NewTabPicker`) is not miniapp surface and its stories live under
  `Chrome/`. Miniapps import `@suite/ui`; `@suite/ui/chrome` is the superapp-only boundary.

## Report

Say which story or screen you verified, which commands and MCP tools ran, and what you could not
verify (for example, MCP when Storybook is not running). Do not claim a window check from a story.
