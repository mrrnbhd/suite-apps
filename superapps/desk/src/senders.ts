import type { WebContents } from "electron";
import type { MiniappInfo } from "./miniapps.js";

/**
 * Which miniapp and tab a renderer belongs to.
 *
 * The superapp never trusts a miniapp to say who it is. The mapping is written when the
 * view is created, from the main process, and every document or file call is
 * scoped by the miniapp id found here. A renderer with no entry gets nothing.
 *
 * `webContents` is the superapp's handle to that renderer. A declared projection is
 * run in the miniapp's own page, so the sender carries the handle rather than the
 * handler hunting for it by id.
 */
export interface MiniappSender {
  readonly containerId: string;
  readonly miniappId: string;
  readonly tabId: string;
  readonly miniapp: MiniappInfo;
  readonly webContentsId: number;
  readonly webContents: WebContents;
}

const senders = new Map<number, MiniappSender>();

export function setMiniappSender(webContentsId: number, sender: MiniappSender): void {
  senders.set(webContentsId, sender);
}

export function miniappSender(webContentsId: number): MiniappSender | undefined {
  return senders.get(webContentsId);
}

/** The live renderer for a miniapp, or null when no tab has it open. */
export function miniappSenderForMiniapp(miniappId: string): MiniappSender | null {
  let found: MiniappSender | null = null;
  for (const sender of senders.values()) {
    if (sender.miniappId === miniappId) found = sender;
  }
  return found;
}

export function clearMiniappSender(webContentsId: number): void {
  senders.delete(webContentsId);
}
