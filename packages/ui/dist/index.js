/**
 * `@suite/ui` — the one component base the suite shares.
 *
 * Every component is a typed export over plain elements and, where a primitive already owns
 * the hard part, Radix. Nothing here reads a store, remembers a theme, or ships a stylesheet:
 * colour, type, space, radius, elevation and motion arrive as the custom properties
 * `@suite/theme` publishes, so one component works in every pack and every preset.
 *
 * ## Consuming this
 *
 * 1. Add the package at a tag, like `@suite/miniapp/contracts`.
 * 2. Teach Tailwind to scan the built package, or every class compiles to nothing:
 *
 *    ```css
 *    @source "../../node_modules/@suite/ui/dist";
 *    ```
 *
 * 3. Publish the token layers on the view that hosts the component. One `:root` sheet carries
 *    both: the colour roles from `cssVariables(preset, mode)` and the type, density, radius,
 *    shadow and motion layers from `scaleVariables(density, legibility)`. `legibility` is
 *    optional and defaults to `"default"`, which publishes nothing; `"tablet"` is the additive
 *    axis that raises type and control sizes. `themeCss()` in `superapps/desk` writes both before
 *    first paint, so a pack reads `var(--token)` and imports nothing. `@suite/ui` falls back to
 *    the values that shipped when a document has no host sheet.
 *
 * 4. React 19 is a peer, not a dependency.
 */
export { AppMark } from "./AppMark.js";
export { AppShell, } from "./AppShell.js";
export { Button } from "./Button.js";
export { cx } from "./cx.js";
export { DetailView } from "./DetailView.js";
export { Drawer } from "./Drawer.js";
export { EmptyState } from "./EmptyState.js";
export { Field } from "./Field.js";
export { IconButton } from "./IconButton.js";
export { Launch } from "./Launch.js";
export { ListView, } from "./ListView.js";
export { MasterDetail, } from "./MasterDetail.js";
export { Modal } from "./Modal.js";
export { MenuBar } from "./menu/MenuBar.js";
export { focusFirstMenuItem, handleMenuBarKeyDown, menuBarKeyDown, menuItemsIn, menuKeyDown, } from "./menu/menuKeys.js";
export { SyncPill } from "./menu/SyncPill.js";
export { menuBarBridge, useMenuAction, useMenuSlots, } from "./menu/useMenuSlots.js";
export { PrivacyLine } from "./PrivacyLine.js";
export { Sheet } from "./Sheet.js";
export { TextInput } from "./TextInput.js";
export { Toast } from "./Toast.js";
export { FOCUS_RING, MOTION } from "./tokens.js";
export { BREAKPOINTS, readViewport, useViewport, VIEWPORT_QUERIES, VIEWPORT_SIZES, viewportFor, } from "./viewport.js";
//# sourceMappingURL=index.js.map