import { DEFAULT_WORKSPACE_NAME } from "../graph/index.js";
import { LoroDoc } from "loro-crdt";
import type { BridgeDocumentInfo, DesktopBridge } from "../host/bridge";
import { configureSession, getSession, standaloneSession } from "./session";

/**
 * The document the shell has open, resolved before the store loads.
 *
 * On the desktop the file *is* the document: the workspace id lives inside the
 * envelope, not in the address bar, so it cannot be read from a query parameter.
 * It has to arrive before `./store` is imported, because that module reads the
 * session once at import time to pick its room and its persistence.
 *
 * The snapshot is kept here rather than fetched again by the adapter. A large
 * document crossing the IPC boundary twice on open is a cost paid on every open,
 * for bytes that were already in hand.
 */

export interface DesktopBoot {
  readonly info: BridgeDocumentInfo;
  readonly snapshot: Uint8Array;
}

let boot: DesktopBoot | null = null;

/**
 * The boot snapshot, once.
 *
 * Taken rather than read: a second caller asking for it would be a bug worth
 * surfacing, not a second copy to hand out.
 */
export function takeDesktopBoot(): DesktopBoot | null {
  const current = boot;
  boot = null;
  return current;
}

/**
 * Ask the shell what is open and configure the session for it.
 *
 * Returns `"document"` when the shell opened one, and `"new"` when the host has
 * nothing to open. A pack host mounts the pack with no file picker and no shell
 * window to hand a file to, so a fresh install lists no documents; the honest
 * reading of that is a new workspace, not no workspace. The pack asks the host
 * for the first document here, before the renderer's store loads: the store
 * reads its room id once at import time, and a session configured afterwards
 * would leave it persisting nowhere. Desk already routes an ordinary pack open
 * to a recent, first or new document before it mounts the pack, so this branch
 * does not change a document Desk opened.
 */
export async function configureDesktopSession(
  bridge: DesktopBridge,
): Promise<"document" | "new"> {
  const opened = await bridge.loadDocument();
  boot = opened === null ? null : { info: opened.info, snapshot: opened.snapshot };

  const current = getSession();
  if (opened === null) {
    // A direct URL can name a workspace before its document exists; keep that id
    // and create it, exactly as a browser tab does.
    const workspaceId = current.workspaceId ?? freshWorkspaceId();
    const created = await bridge.createDocument({
      workspaceId,
      title: DEFAULT_WORKSPACE_NAME,
      snapshot: new LoroDoc().export({ mode: "snapshot" }),
      manifest: { boards: 0, cards: 0, types: 0, tags: 0 },
    });
    if (!created.ok) {
      // The boot cannot show a workspace that was not stored; say why instead of
      // configuring a session that would render an empty frame.
      throw new Error(created.reason);
    }
    configureSession({
      ...standaloneSession(current),
      workspaceId,
      roomId: workspaceId,
      // A desktop build is the local profile: no share, no account, no socket.
      share: null,
      credential: "none",
    });
    return "new";
  }

  configureSession({
    ...standaloneSession(current),
    workspaceId: opened.info.workspaceId,
    roomId: opened.info.workspaceId,
    // A desktop build is the local profile: no share, no account, no socket.
    share: null,
    credential: "none",
  });
  return "document";
}

/** The same fallback the pack bridge uses for a host without `crypto.randomUUID`. */
function freshWorkspaceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `canvas-${Date.now().toString(36)}`;
}
