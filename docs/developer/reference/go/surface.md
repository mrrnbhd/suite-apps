---
audience: developer
---

# Suite Go surface brief

**Mode:** Operate. The person is on a phone or tablet, often one-handed, and expects the
Android surface to behave like the rest of the device.

## The container

Suite Go is the Android superapp built on Capacitor. It owns the shell, the tab model, the
launcher, Settings and the frame that mounts a miniapp. The container never reads a
document and never learns a domain name; a miniapp arrives through its manifest and the
frame bridge.

## Tokens

Go paints the resolved token values as inline style properties on the frame's root. That
already outranks the miniapp's document, so Go does not share the Electron cascade bug that
forced Desk's `!important` sheet. The values are the same `@suite/theme` records.

## Layout and density

- Default density is `comfortable`; the person can choose `compact`, `cozy` or
  `comfortable`.
- The tablet legibility axis is available and raises type and control floors to 44px /
  40px. It is additive, not a multiplier.
- Respect safe-area insets and the on-screen keyboard; `Modal` and `Sheet` use the
  dynamic viewport.
- Phone is `< 768`; tablet is `768–1199`.

## Boundaries

- Miniapps import `@suite/ui`; Go imports `@suite/ui/chrome`.
- The container never routes on a domain name and never parses a document.
- A miniapp's files live under its scoped root; a miniapp never receives another miniapp's path.
- Accessibility is verified with `pnpm android:ax`, which reads Chromium's tree. Do not
  judge a WebView by `uiautomator dump`.

## Story root

Superapp chrome stories live under `Chrome/<Name>`. A story is not proof of the device; the
emulator or device proof run is.
