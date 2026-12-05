/**
 * The Windows tray menu model.
 *
 * The superapp chrome owns tabs, Settings and sync; the tray is a way back to that
 * one window and the two Windows-specific actions beside it (check for a slop
 * update, quit). It is deliberately not a second control surface: no miniapp is
 * listed, no document is named and no state is stored here. Linux keeps the
 * window as the only surface, which is why this menu is built only on Windows.
 */

export const TRAY_IDS = {
  show: "tray.show",
  newTab: "tray.new-tab",
  settings: "tray.settings",
  checkUpdates: "tray.check-updates",
  autoUpdate: "tray.auto-update",
  quit: "tray.quit",
} as const;

export type TrayItemId = (typeof TRAY_IDS)[keyof typeof TRAY_IDS];

export interface TrayMenuItemModel {
  readonly id: TrayItemId | null;
  readonly label?: string;
  readonly type?: "normal" | "separator" | "checkbox";
  readonly checked?: boolean;
  readonly enabled?: boolean;
}

export interface TrayMenuInput {
  /** Whether this build may check the slop feed (packaged Windows slop). */
  readonly updateEligible: boolean;
  readonly autoUpdate: boolean;
  /** A window exists and can be focused. */
  readonly hasWindow: boolean;
}

/** The menu in display order. `main` maps each id to the same helper a menu item calls. */
export function trayMenuTemplate(input: TrayMenuInput): readonly TrayMenuItemModel[] {
  return [
    { id: TRAY_IDS.show, label: input.hasWindow ? "Show Suite Desk" : "Open Suite Desk" },
    { id: TRAY_IDS.newTab, label: "New Tab" },
    { id: TRAY_IDS.settings, label: "Settings…" },
    { id: null, type: "separator" },
    ...(input.updateEligible
      ? ([
          { id: TRAY_IDS.checkUpdates, label: "Check for Updates…" },
          {
            id: TRAY_IDS.autoUpdate,
            label: "Update Automatically",
            type: "checkbox",
            checked: input.autoUpdate,
          },
        ] as const)
      : []),
    { id: null, type: "separator" },
    { id: TRAY_IDS.quit, label: "Quit Suite Desk" },
  ];
}

/** The tooltip a person sees over the icon. No version is restated here. */
export function trayTooltip(productName: string): string {
  return `${productName} — signed miniapps, one window`;
}
