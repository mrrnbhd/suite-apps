# Suite site

The published static site: `suite.run` is the landing page and `docs.suite.run` is the documentation.
Both are one Cloudflare Pages project, `suite`, connected to this repository. The production build
runs `pnpm docs:check && pnpm site:build` on `main` and uploads `site/dist`; there is no GitHub Pages
deployment and no build token in the repository.

```sh
pnpm install
pnpm site:build        # writes site/dist
```

`pnpm site:build` is the only render command. The output is a pure function of `docs/`, `site/src/`,
`packages/theme/` and `docs/assets/suite-icon.png`. `scripts/site-check.mjs` runs in the nightly
`hygiene` job from `.github/workflows/nightly.yml`; it checks the newest release links and the stable
install aliases on the README, landing page and docs index, where the release list is available.

## Layout

| Path | What it is |
| --- | --- |
| `site/src/index.html` | The one landing page, Direction A: The Desk. |
| `site/src/landing.css` | The landing page stylesheet; the docs renderer does not load it. |
| `site/src/landing.js` | The Lamp runtime, the capture swap and the authored mini views. |
| `site/src/fonts/` | Self-hosted Bitter (upright and italic) plus its OFL licence. |
| `site/src/assets/shots/` | Real captures, when the owner supplies them; absent means placeholders. |
| `site/src/404.html` | The not-found page, and the docs.suite.run redirect for deep links. |
| `site/src/style.css` | The docs renderer stylesheet; unchanged by the landing page. |
| `site/dist/theme-data.js` | Generated from `@suite/theme`; never edited by hand. |
| `site/build.mjs` | The docs renderer, the landing asset copier and link checker. |
| `site/unclassified.txt` | Pages with no `audience:`; empty since #417 classified every page. |
| `site/dist/` | Ignored build output; the Pages artifact. |

## Landing page

The landing page is The Desk: a sticky header with the Lamp, a Suite Desk workspace in the
hero, the Mini-Apps and Local-First nav, the Local-First section second, the mini-app rows,
the Desk and Go pair, the stable install table, and the documentation links. `index.html` links
only `landing.css` and `landing.js`; the docs pages keep `style.css` and their current chrome.

### Theme, one source

`@suite/theme` is a workspace dependency of `@suite/site`. `site/build.mjs` imports `PRESETS`,
`cssVariables` and `scaleVariables` and writes `site/dist/theme-data.js`:

- every colour role, in all four presets and both modes;
- the shared scale at the comfortable density, so a control is 44px on the touch axis;
- the capture manifest (below).

`landing.js` paints the chosen preset and mode on `document.documentElement` before the body parses,
so there is no flash of the wrong theme. A clean checkout that has not built the workspace libraries
gets `pnpm --filter @suite/theme build` from the site build, then the import. Do not copy a palette
into the site, and do not add a hex, radius or shadow to `landing.css`.

The Lamp stores `{ preset, mode }` in `localStorage` under `suite-site-theme`. `mode` is `auto`,
`light` or `dark`; `auto` follows `prefers-color-scheme` and keeps following it while the page is
open. The preset radiogroup moves with arrow keys and Home/End. `?preset=warm&mode=dark` (or
`mode=system`) previews a choice without overwriting the stored one.

The app's five type roles top out at display 34/40, so the landing page defines three site-only fluid
variables in `landing.css`: `--site-display`, `--site-lede` and `--site-title`. They are the one
type exception; body, labels and captions still use the `@suite/theme` scale.

### Screenshot contract

Six ids, four presets, two modes: **48 captures**.

| id | What it shows | Aspect |
| --- | --- | --- |
| `desk` | The Suite Desk workspace; the hero and the superapp frame share it | 16:9 |
| `go` | The Suite Go home screen | 9:17 |
| `canvas` | Canvas | 4:3 |
| `planner` | Planner | 4:3 |
| `budget` | Budget | 4:3 |
| `help` | Help | 4:3 |

Put a capture at `site/src/assets/shots/{preset}/{mode}/{id}.png`, where `preset` is
`suite|warm|solarized|catppuccin`, `mode` is `light|dark`, and `id` is one of the six above. Capture
at 2× the display size. `.webp` and `.avif` are accepted too; the build records the first extension
it finds for each slot.

`site/build.mjs` writes only the captures that exist into the manifest. `landing.js` requests a slot
only when the manifest names it; a missing file keeps the authored mini view, so the page never shows
a broken image and never asks the superapp for a 404. When a capture loads, its alt text is
“Canvas in Warm dark mode” and the figure caption prints the current preset and mode. The authored
mini views are drawn from the same roles, so changing the Lamp repaints them without a second asset
set. Screenshots are product media; they never replace the heading, the body copy or the app names.

The owner still supplies the 48 captures. Until then every slot shows its authored mini view.

### Fonts

Bitter (upright and italic, Latin and Latin Extended) is self-hosted from `site/src/fonts/`; the
licence is `site/src/fonts/OFL.txt`. Body text is the system sans and commands use the system mono.
No other face ships.

### Install links

The install section always points at the latest stable: the signed Flatpak remote at
`https://flatpak.suite.run/suite.flatpakrepo`, the stable ref `run.suite.desk`, and the Android alias
`releases/latest/download/suite-go.apk`. The Windows link goes to the **latest release page** until
that release carries the version-free `Suite-Desk-Setup.exe` alias; once it does, the link can use
`releases/latest/download/Suite-Desk-Setup.exe` again. Keep the links version-free;
`scripts/site-check.mjs` reads the newest stable release's assets, rejects the alias while that
release does not carry it, and accepts the Latest page in the meantime. It also fails a versioned
download. Mini-apps install from **Settings → Miniapps**, not as separate Flatpaks.

## Documentation renderer

The renderer is a second reader over the repository's `docs/`, not a second source. It keeps the
paths (`operate/status.md` becomes `docs/operate/status.html`, a `README.md` becomes its folder's
`index.html`) and copies the non-page files a page links to. `docs/README.md` is `docs/index.html`.

Every relative link is resolved:

- a link between docs pages stays on the site, with its anchor checked against the same heading slug
  `scripts/docs-check.mjs` uses;
- a link that leaves `docs/` points at `https://github.com/mrrnbhd/suite-apps`;
- a missing file, a missing heading, or a docs directory with no `README.md` or `index.md` fails the
  build.

## Audience metadata

The header switch has two sections over the same tree. A page chooses one with frontmatter:

```yaml
---
audience: user # or developer
---
```

`audience` is the key #417's split adopted. Every page under `docs/` now declares it, so the build
reports `0 unclassified`; the folder mapping stays as the safety net for a page that does not:

| Folder | Section |
| --- | --- |
| `tutorials/` | User Handbook |
| `how-to/`, `explanation/`, `reference/`, `spec/`, `modules/` | Developer Documentation |
| `README.md` | User Handbook; the docs home itself keeps the shared sidebar |
| anything else | unclassified |

An unclassified page is not guessed into a section. It still renders at its path, but it joins
neither section, and the build prints every unclassified path and the count.

`site/unclassified.txt` is that list, and it is empty since #417 landed. The build fails on an
unclassified page missing from the list, and on a line that no longer names one, so a new page
cannot slip in unclassified without a decision.

The switch targets are generated indexes at `docs/handbook/` and `docs/developer/`; the sidebar on a
page lists the pages in that page's section. Add `audience:` to a page and it moves between the two
without a second tree.

## Superapps and DNS

The artifact has `/` (landing) and `/docs/` (the docs). One Cloudflare Pages project carries both
custom domains, so there is one deployment and no redirect between superapps:

- `suite.run` is the canonical custom domain for the project.
- `docs.suite.run` is a second custom domain on the same project. The landing page's first script
  sends that superapp's root to `/docs/`; links inside the docs stay under `/docs/`. `404.html` carries the
  same redirect for a deep link that arrives without the prefix.
- `www.suite.run` is a 301 to the apex at the Cloudflare edge.
- DNS lives in the same Cloudflare account as the project; the repository carries no Cloudflare
  credential. GitHub Pages is no longer a deployment target.
