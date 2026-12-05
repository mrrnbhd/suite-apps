/**
 * The desktop app's runtime identity per channel.
 *
 * Electron derives `app.getPath("userData")` from the application name on
 * Windows, so the name is what keeps two channels' profiles apart. The packaged
 * app carries the channel as `suiteChannel` in its package metadata, written by
 * `scripts/package-windows.mjs` at build time. The marker is not a security
 * boundary: it only selects which local profile the app opens.
 *
 * Stable keeps the shipped name, "Suite Desk", so a stable profile stays at its
 * current root. Every other platform, and a checkout with no marker, reads as
 * stable.
 */

/** The Windows product name for one channel. Unknown or missing means stable. */
export function productNameForChannel(channel: unknown): string {
  switch (channel) {
    case "slop":
      return "Suite Desk Slop";
    case "nightly":
      return "Suite Desk Nightly";
    case "preview":
      return "Suite Desk Preview";
    default:
      return "Suite Desk";
  }
}

/**
 * The runtime name to give `app.setName`. Only Windows reads the channel marker;
 * Linux (including the Flatpak) keeps the stable name and is unchanged.
 */
export function runtimeProductName(platform: NodeJS.Platform, channel: unknown): string {
  if (platform !== "win32") return "Suite Desk";
  return productNameForChannel(channel);
}

/**
 * The Windows application id per channel, matching the installer identity that
 * `scripts/package-windows.mjs` passes to electron-builder. The taskbar and
 * notifications group by this id, so it has to match the installed app.
 */
export function appIdForChannel(channel: unknown): string {
  switch (channel) {
    case "slop":
      return "run.suite.slop.desk";
    case "nightly":
      return "run.suite.nightly.desk";
    case "preview":
      return "run.suite.preview.desk";
    default:
      return "run.suite.desk";
  }
}

/** Read the channel marker out of a parsed package.json, or `undefined` when absent. */
export function suiteChannelFromMetadata(metadata: unknown): string | undefined {
  if (metadata === null || typeof metadata !== "object" || !("suiteChannel" in metadata)) {
    return undefined;
  }
  const marker = (metadata as { suiteChannel?: unknown }).suiteChannel;
  return typeof marker === "string" ? marker : undefined;
}
