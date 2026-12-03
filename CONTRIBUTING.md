# Contributing

Suite is one workspace. Before editing, read [`AGENTS.md`](AGENTS.md) and the owning app's
`AGENTS.md`. Shared packages are `workspace:*`; a change that needs a sibling app edited is a
coordination, not a side effect.

## Set up

Node and pnpm are pinned in `package.json`; `mise exec --` resolves both.

```sh
mise exec -- pnpm install
```

Use pnpm. npm and yarn write a lockfile this repository does not read.

## Make a change

Keep one commit and one branch to one intent: the code, the test that proves it, and the page
that owns the fact.

Run the owning check while you work, then the gate before review:

```sh
mise exec -- node scripts/gate.mjs              # every row, in dependency order
mise exec -- node scripts/gate.mjs --only desk  # one row
mise exec -- node scripts/gate.mjs --no-e2e     # skip the row's e2e suite
```

`--only` takes a row name from `scripts/lib/pipeline.mjs`: `canvas`, `planner`, `budget`, `go`,
`sync`, `help`, `desk` or `ui`. `--fresh` proves the commit rather than the working tree.

Conventional commits: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`. Branch from
`main`; do not commit a secret or a private path. Five shared packages commit their built output:
`@suite/contracts`, `@suite/desktop`, `@suite/files`, `@suite/theme` and `@suite/ui`. If you change
one of them, rebuild it and commit the `dist/` change with the source; the gate fails when a tracked
module imports a local file the commit does not carry. The other packages do not track `dist/`; their
consumers build it.

## Open a pull request

Name the app or package. Put the exact commands you ran and what they printed under **Checks**;
a claim without a command is not evidence.

1. Ask for a review-only worker. It reads the diff and runs the owning headless checks. It may
   comment or request changes; it never merges, pushes to `main` or publishes.
2. The coordinator runs the owning gate on the pull request's head and enqueues it. The merge
   queue is the last check.
3. A direct push to `main` is only an explicit owner checkpoint.

A pull request runs the rows its diff can break. `main` runs the prelude, and the merge queue
proves the exact SHA.

## Documentation

- Write for the person reading the page, not for the repository's history.
- Say the fact once. Link to the page that owns it instead of copying it.
- Do not restate a version. Link to `package.json` or the changelog.
- A behaviour change updates the page that owns the fact in the same change. A shape change
  updates [Decisions](docs/reference/decisions.md) and the owning page.
- Run `mise exec -- node scripts/docs-check.mjs`. For the Help explorer's generated index, run
  `mise exec -- pnpm docs:index:check`; `mise exec -- pnpm docs:index` regenerates it.

## Security and accessibility

Report a vulnerability privately as [`SECURITY.md`](SECURITY.md) describes; never open a public
issue with the details. The per-app `SECURITY.md` files keep the threat model for that app or host.

Accessibility is part of a change. [`ACCESSIBILITY.md`](ACCESSIBILITY.md) states the target and
the current gaps; the [criterion map](docs/design/accessibility/wcag-22-map.md) says what a
statement may claim.

## Licence

MIT, © Suite contributors. By contributing you agree the change is available under that licence.
Participation is covered by [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
