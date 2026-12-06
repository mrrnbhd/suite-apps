# Help's pack source

Help's reader and the generated documentation corpus, built as a signed desktop pack. The layout is
the convention in [docs/spec/repo-structure.md R2.2](../../../docs/spec/repo-structure.md#2-packs),
and the authoring steps live in [the pack authoring reference](../../../docs/developer/reference/miniapp-authoring.md).

- `miniapp.json` is the source manifest; its version tracks `miniapps/help/package.json`, and
  `src/contract.ts` is the same facts in typed form. `manifest.test.ts` keeps the two equal. Its
  `capabilities` list is empty **by decision**: Help reads only the pages and indexes inside its own
  archive, writes no document, opens no file and opens no socket. The host grants it nothing beyond
  loading the bundle, and the entry's own CSP seals the network as well.
- `src/renderer/` is the renderer: the handbook reader, its two sections and the app's routes. It is the
  only copy now that the Electron shell is retired. It consumes `@suite/ui` for the shared shells;
  `styles.css` scans that package's `dist/`, and the Vite config names one React copy because the
  package is linked by workspace path.
- `src/main.tsx` is the pack entry. It mounts the shared `App` under `HashRouter`, because a host
  serves one entry file and answers only files that exist.
- `src/source.ts` is the handbook loader for this root. It differs from the shared loader in one
  string: `defineDocs.dir` is resolved against the Vite root, and this build's root is `pack/`.
- `../scripts/sync-docs.mjs` mirrors `docs/` into `miniapps/help/.generated/docs`, writes the audience
  index at `data/docs.json` and the search index at `data/handbook-search.json`. `../scripts/clean.mjs`
  removes the generated output.
- `vite.config.ts` builds the renderer and the compiled MDX pages, and copies `public/data`, into
  `miniapps/help/.dev/pack`, outside this source tree.
- From the repository root, `pnpm help:miniapp` regenerates the docs, builds and signs the archive.
  `pnpm help:miniapp --check-repro` builds twice and compares every payload path and SHA-256, with no
  signing key.

Nothing generated belongs here: `node scripts/pack-shape.mjs` fails the gate if a `dist/` or
`node_modules/` appears under `pack/`.

## Phone and the shared shells

The reader is one document at every width. Nothing is hidden behind a breakpoint except the
navigator, and the reading column keeps its source order. The width decision is `useViewport()`
from `@suite/ui`; the reader keeps no media query of its own.

| Width | Navigator |
| --- | --- |
| Phone (360–430px) | Help's own drawer: from the header (standalone) or the host's Contents toggle (hosted), with the same search and page tree. Choosing a page closes it. |
| Tablet (768–1199px) | The shared shell's focus-trapped drawer. The reader passes its page tree and search; choosing a page closes the drawer. |
| Desktop (1200px+) | The permanent rail, with the on-this-page list beside the article. |

When Suite Desk drives Help, the reader detects the host's menu bridge and publishes its material
instead of drawing a header: the current page name, a **Help sections** menu (the other section and
GitHub) and, at phone width, a **Contents** toggle. The reader passes `header={null}` to `AppShell`
and keeps the visible page `<h1>` in the document. Standalone, no bridge means the pack draws its own
bar through `AppShell`'s title header.

The pack still declares **no capability**. It reads the compiled pages and the generated indexes
inside its own archive and opens no file, document or socket. The mobile layout adds no fetch and no
host call, so Suite Go installs and opens it with nothing to grant or refuse.

## What still needs a person's device or window pass (#358)

- Open the handbook keyboard on a phone and confirm the search field, the page and the sticky
  header do not overlap.
- Resize a desktop window across 768px and confirm the rail/drawer swap keeps the selected page and
  its scroll position.
- Confirm the installed pack opens the same pages after the `@suite/ui` adoption.

## The bundled corpus

The archive carries both halves of Help's content:

- `data/*.json` — `docs.json` (the audience index behind the two sections) and
  `handbook-search.json`, exactly what `pnpm docs:build` regenerates.
- `assets/*.js` — the compiled handbook pages and the renderer, including the text of every page
  inside `docs/`.

Both are hashed into the signed manifest. The pack never reads a repository checkout, a docs server
or the network.

## Reproducibility

Help is the first pack whose bytes come from generated content, so the build is checked for it: two
builds of one commit must produce the same path list and the same SHA-256 for every file.
`--check-repro` reports the file count and the digest of the whole payload. If the hashes move
without a source change, the command fails and names the paths rather than shipping a pack whose
hash is not a function of its code.
