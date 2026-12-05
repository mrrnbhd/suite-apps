import { randomUUID } from "node:crypto";
import { isTrustedSender } from "@suite/superapp-runtime/electron";
import { type IpcMainEvent, type IpcMainInvokeEvent, ipcMain, type WebContents } from "electron";
import type {
  DocumentEntryRunner,
  ScopedDocumentHandle,
  ScopedProjectionHandle,
} from "./documentMigrations.js";
import { miniappOrigin } from "./miniapps.js";
import { type MiniappSender, miniappSender } from "./senders.js";
import { MINIAPP_PROJECTION } from "./shared.js";

/**
 * The superapp's side of a declared projection entry (S6.3).
 *
 * A miniapp is renderer-only, so the superapp does not import its code. The superapp asks
 * the miniapp's own renderer to run the entry the manifest named, with a handle
 * scoped to the one document the superapp resolved. The reply is the miniapp's display
 * rows; the superapp validates them and never parses the document itself.
 *
 * The call runs in the live renderer, not a hidden one. A fresh renderer per
 * save would be the expensive thing this seam exists to avoid; the miniapp's save
 * is already debounced, and its projection returns a list rather than a graph.
 */

interface PendingProjection {
  readonly webContentsId: number;
  readonly read: () => Promise<Uint8Array>;
  readonly resolve: (bytes: Uint8Array) => void;
  readonly reject: (error: Error) => void;
  readonly timer: NodeJS.Timeout;
}

const pending = new Map<string, PendingProjection>();
/** Projection entries each renderer has bound. */
const registered = new Map<number, Set<string>>();

/** How long a miniapp gets to answer a projection before the superapp gives up. */
export const PROJECTION_TIMEOUT_MS = 5_000;

function trusted(event: IpcMainInvokeEvent | IpcMainEvent): MiniappSender | null {
  const sender = miniappSender(event.sender.id);
  if (sender === undefined) return null;
  if (
    !isTrustedSender(event.senderFrame?.url, [miniappOrigin(sender.miniappId, sender.containerId)])
  ) {
    return null;
  }
  return sender;
}

/** Register the projection channels once, before any miniapp is loaded. */
export function registerProjectionChannels(): void {
  ipcMain.on(MINIAPP_PROJECTION.register, (event, entry) => {
    if (trusted(event) === null || typeof entry !== "string") return;
    const entries = registered.get(event.sender.id) ?? new Set<string>();
    entries.add(entry);
    registered.set(event.sender.id, entries);
  });

  ipcMain.on(MINIAPP_PROJECTION.unregister, (event, entry) => {
    if (typeof entry !== "string") return;
    registered.get(event.sender.id)?.delete(entry);
  });

  ipcMain.handle(MINIAPP_PROJECTION.read, async (event, requestId) => {
    if (typeof requestId !== "string") throw new Error("invalid projection request");
    const request = pending.get(requestId);
    if (request === undefined || request.webContentsId !== event.sender.id) {
      throw new Error("that projection request is not open");
    }
    return request.read();
  });

  ipcMain.handle(MINIAPP_PROJECTION.done, (event, requestId, value) => {
    if (typeof requestId !== "string") return;
    const request = pending.get(requestId);
    if (request === undefined || request.webContentsId !== event.sender.id) return;
    settle(requestId, request);
    try {
      request.resolve(new TextEncoder().encode(JSON.stringify(value)));
    } catch (error) {
      request.reject(error instanceof Error ? error : new Error(String(error)));
    }
  });

  ipcMain.handle(MINIAPP_PROJECTION.failed, (event, requestId, message) => {
    if (typeof requestId !== "string") return;
    const request = pending.get(requestId);
    if (request === undefined || request.webContentsId !== event.sender.id) return;
    settle(requestId, request);
    request.reject(new Error(typeof message === "string" ? message : "the projection failed"));
  });
}

function settle(requestId: string, request: PendingProjection): void {
  pending.delete(requestId);
  clearTimeout(request.timer);
}

/** Forget a renderer's entries when its view is destroyed. */
export function clearProjectionEntries(webContentsId: number): void {
  registered.delete(webContentsId);
  for (const [requestId, request] of pending) {
    if (request.webContentsId !== webContentsId) continue;
    settle(requestId, request);
    request.reject(new Error("the miniapp closed before its projection answered"));
  }
}

/**
 * The `DocumentEntryRunner` bound to one miniapp renderer.
 *
 * `migrate` is deliberately refused: this slice binds projections, which are
 * read-only. A migration still needs an entry that can write, and it arrives
 * with its own seam.
 */
export class RendererProjectionRunner implements DocumentEntryRunner {
  readonly #sender: MiniappSender;
  readonly #timeoutMs: number;

  constructor(sender: MiniappSender, timeoutMs = PROJECTION_TIMEOUT_MS) {
    this.#sender = sender;
    this.#timeoutMs = timeoutMs;
  }

  async migrate(_entry: string, _document: ScopedDocumentHandle): Promise<void> {
    throw new Error("this superapp binds projections, not migrations, in a miniapp renderer");
  }

  project(entry: string, document: ScopedProjectionHandle): Promise<Uint8Array> {
    const sender = this.#sender;
    if (!registered.get(sender.webContentsId)?.has(entry)) {
      throw new Error(`${sender.miniappId} has not bound the projection ${entry}`);
    }

    const requestId = randomUUID();
    const webContents: WebContents = sender.webContents;
    return new Promise<Uint8Array>((resolve, reject) => {
      const timer = setTimeout(() => {
        const request = pending.get(requestId);
        if (request === undefined) return;
        settle(requestId, request);
        request.reject(new Error(`${sender.miniappId} did not answer the projection ${entry}`));
      }, this.#timeoutMs);

      pending.set(requestId, {
        webContentsId: sender.webContentsId,
        read: () => document.read(),
        resolve,
        reject,
        timer,
      });

      try {
        webContents.send(MINIAPP_PROJECTION.invoke, {
          requestId,
          entry,
          id: document.id,
          version: document.version,
        });
      } catch (error) {
        const request = pending.get(requestId);
        if (request !== undefined) settle(requestId, request);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }
}
