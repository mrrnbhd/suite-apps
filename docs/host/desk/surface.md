---
audience: developer
---

# Suite Desk surface brief

**Mode:** Operate. The person is installing packs, opening documents and returning to
work. Scanability, native expectations and the real window matter more than expression.

## The window

Suite Desk is the Linux Flatpak host. It owns the window chrome: the title bar, the tab
strip, the new-tab picker, the launcher, host dialogs and the cross-app `MenuBar`. A pack
draws its content inside `AppShell`; it never renders into host DOM.

## Tokens

`themeCss()` writes the colour roles and the scale record into one `:root` sheet before
first paint. Electron's `insertCSS` is ordinary author CSS, so the sheet declares every
role and scale value `!important`; without that, a pack's own `:root` fallback wins on
source order. The host's sheet is the contract, and a pack that ships a fallback still
loses to it.

Desk's legacy page cannot take the unlayered preflight that Go and the packs import.
The host declares the small reset it needs in the `base` layer: `button`, `input`,
`select` and `textarea` unstyled, and no anchor underline. A control that styles itself
still wins.

## Layout and density

- Desktop breakpoint is `>= 1200`; tablet is `768–1199`; phone is `< 768`.
- Default density is `cozy`. The person can choose `compact`, `cozy` or `comfortable`.
- Legibility is `default` unless the host opts into the tablet axis.
- The desktop navigation column is `--shell-nav-width` (default `14rem`); a pack that
  lets a person resize its rail sets that variable instead of forking the frame.

## Boundaries

- Packs import `@suite/ui`; Desk imports `@suite/ui/chrome`.
- The host never parses a `.canvas`, `.planner`, `.budget` or pack document.
- A pack never receives an absolute path.
- A workbench story is not proof the window renders correctly; the host proof run is.

## Story root

Host chrome belongs to the host-chrome story root (`Chrome/` as the consolidation
lands). Until then, its stories are split across `Components/` and `Workbench/`; the
boundary is the `@suite/ui/chrome` entry, not the title.
