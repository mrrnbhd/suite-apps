import { createSuperappServices, installSuperappServices } from "@suite/miniapp-runtime";
import { decodeMiniappContext } from "./miniappContext.js";
import { createGoMiniappTransport } from "./miniappTransport.js";

/**
 * The script Go puts in front of a miniapp.
 *
 * It runs in the miniapp's own document, before the miniapp's entry module, and is the
 * only thing that assigns `window.suite`. Everything after this is the same
 * request mapping the module contract already used; the miniapp writes against the
 * superapp-agnostic surface, and this bootstrap makes it exist.
 *
 * No context means no superapp: the miniapp keeps its own `window.suite` undefined and
 * draws whatever a standalone window draws. That is the honest answer, not a
 * half-installed object.
 */
const scope = globalThis as {
  document?: {
    querySelector(selector: string): { getAttribute(name: string): string | null } | null;
  };
};
const tag = scope.document?.querySelector("script[data-suite-bootstrap]") ?? null;
const context = decodeMiniappContext(tag?.getAttribute("data-suite-context") ?? "");

if (context === null) {
  console.error(
    "Suite Go: no miniapp context reached the bootstrap; window.suite was not installed.",
  );
} else {
  const transport = createGoMiniappTransport({ context });
  installSuperappServices(
    createSuperappServices(transport, { declaredCapabilities: context.declaredCapabilities }),
  );
}
