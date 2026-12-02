---
audience: developer
---

# Docs

Cross-app documentation lives in `docs/`. Each app keeps its `README.md`, `AGENTS.md` and
`CHANGELOG.md` beside its code.

The product map has six sections: `start/`, `design/`, `build-a-pack/`, `host/`, `operate/` and
`reference/`. A page belongs to the section that answers its question. `spec/` holds the normative
contract, `modules/` and `tours/` hold the code explorer's prose.

- Change a page with the code that changes the fact.
- State a fact once. Link to where it lives instead of copying it.
- Do not restate a version. Link to `package.json` or the changelog.
- `docs/operate/ideas.md` is the owner's planning page. It links to the pages that state the
  detail.
- Run `mise exec -- node scripts/docs-check.mjs` and `mise exec -- pnpm docs:index:check` before a
  pull request.
- Do not run `docs:dev` in a headless session. The check path is `docs:check`,
  `docs:index:check` and `docs:build`.
