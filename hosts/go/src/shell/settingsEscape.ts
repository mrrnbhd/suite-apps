/**
 * The keyboard close for the Settings surface.
 *
 * Go has no modal focus trap: Settings is a page-owned section, and the Android back button
 * is handled by the container. This is the desktop/web form of the same close, kept out of
 * the component so the decision is testable without a window.
 */
export interface SettingsKeyEvent {
  readonly key: string;
  preventDefault(): void;
}

/** Close Settings on Escape; return true when the key was taken. */
export function handleSettingsEscape(event: SettingsKeyEvent, close: () => void): boolean {
  if (event.key !== "Escape") return false;
  event.preventDefault();
  close();
  return true;
}
