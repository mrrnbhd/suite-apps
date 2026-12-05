/**
 * The chrome page's overlays, as one answer for the superapp.
 *
 * Every surface here is HTML drawn inside the chrome page. A miniapp is a native
 * `WebContentsView` layered above that page, so any surface that reaches into the content
 * area is behind it unless the superapp hides the active view. The superapp needs one boolean, not
 * three: two overlays opening in turn must not restore the view when the first closes.
 *
 * This is the failed-overlay fallback only. Settings, the sync panel and the Command
 * Surface are drawn by the transparent overlay view above every miniapp in normal use; the
 * only source of `popover(true)` is a bar popover or the inline Command Surface that
 * exists because the overlay page failed to load. The miniapp is still hidden for those,
 * because they really are inside this page, but no working overlay is ever behind one.
 */
export interface ChromeOverlaySources {
  /** The fallback bar menus and new-tab picker. */
  readonly bar: boolean;
  /** The fallback Command Surface. */
  readonly command: boolean;
}

/** True while at least one chrome surface covers the miniapp area. */
export function chromeOverlayOpen(sources: ChromeOverlaySources): boolean {
  return sources.bar || sources.command;
}

/**
 * Coalesce the OR into the one message the superapp needs.
 *
 * The superapp is told on the first open and the last close only. A surface opening while
 * another is already up sends nothing, and closing it sends nothing either, so a
 * last-write-wins caller cannot bring the miniapp back underneath a surface that is still up.
 */
export function overlayReporter(report: (open: boolean) => void): (open: boolean) => void {
  let last = false;
  return (open: boolean): void => {
    if (open === last) return;
    last = open;
    report(open);
  };
}
