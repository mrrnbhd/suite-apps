import type { MenuSlotAction } from "@suite/miniapp/contracts";
import type { PackSettingsSection, ThemeChoice } from "@suite/ui/chrome";
import type { OverlayAction, OverlayClosedMessage } from "../../../shared.js";

/**
 * Deliver one overlay close in the order the person expects.
 *
 * Focus returns to the trigger the descriptor named first, so the page is already back
 * where it was when a chosen row starts work. A test can pass a focus function and an
 * action runner and see the order; the chrome page passes its own.
 */
export function routeOverlayClose(
  message: Pick<OverlayClosedMessage, "trigger" | "action">,
  focusTrigger: (trigger: string) => void,
  dispatch: (action: OverlayAction) => void,
): void {
  focusTrigger(message.trigger);
  if (message.action !== null) dispatch(message.action);
}

/**
 * The element that opened a surface, for the close route to focus again.
 *
 * Settings and the sync panel are opened by bar controls that hand over their own element,
 * so a reloaded bar is checked for connection before it is used. The three bar menus and
 * the Command Surface's bar button own a stable `data-overlay-trigger` attribute and need
 * no reference.
 */
export function resolveOverlayTrigger(
  trigger: string,
  refs: { readonly settings: HTMLElement | null; readonly sync: HTMLElement | null },
): HTMLElement | null {
  if (trigger === "settings") return refs.settings?.isConnected === true ? refs.settings : null;
  if (trigger === "sync") return refs.sync?.isConnected === true ? refs.sync : null;
  return document.querySelector<HTMLElement>(`[data-overlay-trigger="${trigger}"]`);
}

/**
 * What the chrome must do for one overlay action.
 *
 * The overlay names the row; this page owns every decision. It is the same set of
 * handlers the inline surfaces call, so an in-place change and a final choice cannot
 * drift into two policies. A live action arrives on the overlay-action channel and a
 * final one on the close message; both go through here.
 */
export interface OverlayActionTargets {
  readonly activateTab: (tabId: string) => void;
  readonly packMenu: (action: MenuSlotAction) => void;
  readonly openPack: (packId: string) => void;
  readonly openDocument: (packId: string, documentId: string) => void;
  readonly newDocument: (packId: string) => void;
  readonly openScreen: (screenId: string) => void;
  readonly newScreen: () => void;
  readonly openSettings: (section?: string) => void;
  readonly settingsSection: (section: PackSettingsSection) => void;
  readonly settingsTheme: (choice: ThemeChoice) => void;
  readonly settingsSetHome: (screenId: string) => void;
  readonly installPack: (packId: string, version: string) => void;
  readonly reaskConsent: (packId: string, capability: string) => void;
  readonly uninstallPack: (packId: string, version: string) => void;
  readonly addPack: () => void;
  readonly rotatePublisher: () => void;
  readonly importRevocation: () => void;
  readonly syncStart: () => void;
  readonly syncStop: () => void;
}

export function routeOverlayAction(action: OverlayAction, targets: OverlayActionTargets): void {
  switch (action.type) {
    case "activate-tab":
      targets.activateTab(action.tabId);
      break;
    case "pack-menu":
      targets.packMenu(action.action);
      break;
    case "open-pack":
      targets.openPack(action.packId);
      break;
    case "open-document":
      targets.openDocument(action.packId, action.documentId);
      break;
    case "new-document":
      targets.newDocument(action.packId);
      break;
    case "open-screen":
      targets.openScreen(action.screenId);
      break;
    case "new-screen":
      targets.newScreen();
      break;
    case "open-settings":
      targets.openSettings(action.section);
      break;
    case "settings-section":
      targets.settingsSection(action.section);
      break;
    case "settings-theme":
      targets.settingsTheme(action.choice);
      break;
    case "settings-open-screen":
      targets.openScreen(action.screenId);
      break;
    case "settings-set-home":
      targets.settingsSetHome(action.screenId);
      break;
    case "settings-install":
      targets.installPack(action.packId, action.version);
      break;
    case "settings-reask-consent":
      targets.reaskConsent(action.packId, action.capability);
      break;
    case "settings-uninstall":
      targets.uninstallPack(action.packId, action.version);
      break;
    case "settings-add-pack":
      targets.addPack();
      break;
    case "settings-rotate-publisher":
      targets.rotatePublisher();
      break;
    case "settings-import-revocation":
      targets.importRevocation();
      break;
    case "sync-start":
      targets.syncStart();
      break;
    case "sync-stop":
      targets.syncStop();
      break;
  }
}
