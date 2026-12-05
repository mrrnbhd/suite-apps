import { pathToFileURL } from "node:url";
import { desktopCsp } from "@suite/superapp-runtime/electron";
import { net, type Session } from "electron";
import { DEFAULT_CONTAINER_ID } from "./container.js";
import { type MiniappInfo, resolveMiniappRequest } from "./miniapps.js";
import { MINIAPP_SCHEME } from "./shared.js";

/**
 * Serve one miniapp from its own session.
 *
 * A custom partition has its own protocol table: registering `suite-miniapp` on the
 * default session would leave a sandboxed miniapp with no handler at all. This
 * registers the scheme on the miniapp's session and answers only that miniapp's
 * `<container>.<miniapp>` superapp, so one session cannot borrow another miniapp's origin.
 */
export function registerMiniappProtocol(
  miniappSession: Session,
  miniapp: MiniappInfo,
  containerId = DEFAULT_CONTAINER_ID,
): void {
  miniappSession.protocol.handle(MINIAPP_SCHEME, async (request) => {
    const resolved = resolveMiniappRequest(request.url, [miniapp], containerId);
    if (resolved === null) return new Response("not found", { status: 404 });

    const network = miniapp.capabilities.includes("network");
    const csp = network
      ? desktopCsp({ wasm: true, connectSrc: ["https:", "wss:"] })
      : desktopCsp({ wasm: true });
    const response = await net.fetch(pathToFileURL(resolved.file).toString());
    const headers = new Headers(response.headers);
    headers.set("Content-Security-Policy", csp);
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(response.body, { status: response.status, headers });
  });
}
