/**
 * Where the pack bootstrap is served from.
 *
 * A build emits it at the app root as `pack-bootstrap.js`; the dev server
 * serves the same module from source. Both are same-origin with the pack
 * wrapper, which is what makes the pack's own CSP allow it without a second
 * policy.
 */
export function packBootstrapUrl(): string {
  if (import.meta.env.DEV) {
    // The dev server serves the module from source; building the URL by hand
    // keeps Vite from also emitting this file as a static asset.
    const here = import.meta.url;
    return `${here.slice(0, here.lastIndexOf("/") + 1)}packBootstrap.ts`;
  }
  return new URL("pack-bootstrap.js", document.baseURI).href;
}
