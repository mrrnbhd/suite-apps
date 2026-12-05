import { createPackHost, installPackHost } from "@suite/miniapp-runtime";
import { decodePackContext } from "./packContext.js";
import { createGoPackTransport } from "./packTransport.js";

/**
 * The script Go puts in front of a pack.
 *
 * It runs in the pack's own document, before the pack's entry module, and is the
 * only thing that assigns `window.suite`. Everything after this is the same
 * request mapping the module contract already used; the pack writes against the
 * host-agnostic surface, and this bootstrap makes it exist.
 *
 * No context means no host: the pack keeps its own `window.suite` undefined and
 * draws whatever a standalone window draws. That is the honest answer, not a
 * half-installed object.
 */
const scope = globalThis as {
  document?: {
    querySelector(selector: string): { getAttribute(name: string): string | null } | null;
  };
};
const tag = scope.document?.querySelector("script[data-suite-bootstrap]") ?? null;
const context = decodePackContext(tag?.getAttribute("data-suite-context") ?? "");

if (context === null) {
  console.error("Suite Go: no pack context reached the bootstrap; window.suite was not installed.");
} else {
  const transport = createGoPackTransport({ context });
  installPackHost(
    createPackHost(transport, { declaredCapabilities: context.declaredCapabilities }),
  );
}
