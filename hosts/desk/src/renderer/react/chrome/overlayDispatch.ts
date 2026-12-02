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
