/**
 * Where the miniapp bootstrap is served from.
 *
 * A build emits it at the app root as `miniapp-bootstrap.js`; the dev server
 * serves the same module from source. Both are same-origin with the miniapp
 * wrapper, which is what makes the miniapp's own CSP allow it without a second
 * policy.
 */
export function miniappBootstrapUrl(): string {
  if (import.meta.env.DEV) {
    // The dev server serves the module from source; building the URL by hand
    // keeps Vite from also emitting this file as a static asset.
    const here = import.meta.url;
    return `${here.slice(0, here.lastIndexOf("/") + 1)}miniappBootstrap.ts`;
  }
  return new URL("miniapp-bootstrap.js", document.baseURI).href;
}
