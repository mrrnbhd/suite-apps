---
audience: developer
---

# Docs

Cross-app documentation lives in `docs/`. Each app keeps its `README.md`, `AGENTS.md` and
`CHANGELOG.md` beside its code.

The docs have three sections:

- `handbook/` is for a person using Suite. It has `superapps/` and `miniapps/` pages.
- `developer/` is for a person changing Suite. It follows Diátaxis: `tutorials/`, `how-to/`,
  `reference/` and `explanation/`.
- `spec/` is the normative contract. It is not a tutorial and not a status page.

A page declares `audience: user` for the handbook or `audience: developer` for the developer
documentation and the specification. The reader has two routes and no default section.

- Change a page with the code that changes the fact.
- State a fact once. Link to where it lives instead of copying it.
- Do not restate a version. Link to `package.json` or the changelog.
- Put a new page in the section that answers its question, and add it to that directory's
  `README.md`.
- Run `mise exec -- node scripts/docs-check.mjs` and `mise exec -- pnpm docs:index:check` before a
  pull request.
- Do not run `docs:dev` in a headless session. The check path is `docs:check`,
  `docs:index:check` and `docs:build`.
