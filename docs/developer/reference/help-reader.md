---
audience: developer
---

# Suite Help

The documentation app: the code explorer and the handbook in one offline miniapp.

## What it is

Suite Help is one Vite + React renderer, built as a signed miniapp and opened by Suite Desk or Suite Go.
Its Electron shell is retired, so the miniapp is the app and the only build. It has two surfaces:

- **Explorer.** Browser and Modules over a generated index of every file and declaration. The
  index is produced by the TypeScript compiler.
- **Handbook.** The Markdown pages under `docs/`, compiled by Fumadocs MDX and rendered through the
  Fumadocs headless source loader in React Router. The handbook and the developer reference are the
  two reader sections.

The app owns no document, has no account and has no network client. The generated index, the
handbook and the search index ship inside the archive, so a person needs no checkout.

## Theme and mark

Help uses `@suite/theme` rather than a palette of its own, and it has no theme control. The superapp owns
the preset and brightness — Suite Desk's **View** menu on desktop, Suite Go's **Settings** on mobile —
and paints the resolved role variables onto the document. The Fumadocs `--color-fd-*` names point at
those roles, and Shiki follows `data-theme-mode` instead of a fixed code theme.

The miniapp icon and the Desk catalogue card both use the same headset on the ink tile. The card mark
inverts with the tile in a light theme; the packaged icon is the same artwork.

## Commands

```sh
mise exec -- pnpm docs:index        # build miniapps/help/public/data
mise exec -- pnpm docs:index:check  # validate notes, tours and generated data
mise exec -- pnpm docs:coverage     # authored vs generated prose
mise exec -- pnpm docs:explain <node-id>
mise exec -- pnpm docs:dev          # generate and start the miniapp's Vite dev server
mise exec -- pnpm docs:build        # generate and build the miniapp renderer
mise exec -- pnpm docs:clean        # remove .dev, .generated and public/data
mise exec -- pnpm help:miniapp         # build and sign the miniapp
```

The renderer, the docs generator and the miniapp build live in [miniapps/help](../../../miniapps/help); its
[miniapp README](../../../miniapps/help/pack/README.md) records the archive and the reproducibility check.

## Packaging

Help is miniapp-only. A signed `.suiteminiapp` builds with `pnpm help:miniapp`, installs from the Desk
catalogue or a file, and updates through the miniapp catalogue. The last `run.suite.help` Flatpak stays
on the signed remote for anyone who already has it, but its local manifest and build lane are gone
with the shell.

The renderer is served from `suite-miniapp://<container>.help/index.html` with hash routing: the superapp
answers only files that exist, so a reload lands on the same view instead of asking for a page that
was never written to disk. There is no loopback HTTP server and no `next start`.
