/**
 * The wrapper page Go loads a miniapp through.
 *
 * A miniapp is installed as the directory it was built in, so its relative asset
 * URLs resolve from the entry's own location. The superapp cannot set
 * `window.suite` from outside the frame before the miniapp's script runs, so it
 * writes a sibling page that loads the bootstrap first and then the miniapp's own
 * markup, untouched.
 *
 * The page is not part of the signed manifest: it is superapp-generated from the
 * verified entry every time a frame is mounted, and a modified entry fails the
 * digest check before discovery ever calls this.
 */

/** The sibling name. A miniapp never declares it, and a manifest entry cannot collide silently. */
export const MINIAPP_BOOTSTRAP_ENTRY = "__suite-superapp.html";

const BOOTSTRAP_MARKER = "data-suite-bootstrap";

function escapeAttribute(value: string): string {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/"/gu, "&quot;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;");
}

/**
 * Put the bootstrap script before the miniapp's first script.
 *
 * Module scripts run in document order, so a tag ahead of the entry is enough
 * to make `window.suite` exist on the miniapp's first line. The miniapp's CSP is left
 * alone: the wrapper sits in the miniapp's own directory, the bootstrap is served
 * from the same origin, and `script-src 'self'` already allows it.
 */
export function miniappEntryDocument(
  source: string,
  bootstrapUrl: string,
  contextToken: string,
): string {
  if (source.includes(BOOTSTRAP_MARKER)) return source;
  const tag = `<script type="module" src="${escapeAttribute(bootstrapUrl)}" ${BOOTSTRAP_MARKER} data-suite-context="${escapeAttribute(contextToken)}"></script>`;

  const firstScript = source.search(/<script\b/iu);
  if (firstScript >= 0) {
    return `${source.slice(0, firstScript)}${tag}\n${source.slice(firstScript)}`;
  }

  const headClose = source.search(/<\/head\s*>/iu);
  if (headClose >= 0) {
    return `${source.slice(0, headClose)}${tag}\n${source.slice(headClose)}`;
  }

  const bodyClose = source.search(/<\/body\s*>/iu);
  if (bodyClose >= 0) {
    return `${source.slice(0, bodyClose)}${tag}\n${source.slice(bodyClose)}`;
  }

  return `${source}\n${tag}`;
}
