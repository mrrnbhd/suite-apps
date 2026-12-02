/**
 * The channel identities shared by the release and Flatpak paths.
 *
 * Stable keeps the id a shipped install already has. Each pre-release channel
 * has an id of its own — `run.suite.<channel>.<app>` — on its own branch, so
 * stable, slop, nightly and preview are four installs that sit side by side and
 * each carries its own data root. `canary` and `beta` were the old names and are
 * refused rather than silently aliased, so a stale command fails where it is
 * typed.
 *
 * Pure string work lives here so both scripts describe the same identity and a
 * test can prove the desktop entry registers no MIME type or scheme handler.
 */

/** The released channel, and the one whose id predates the channels. */
export const STABLE_CHANNEL = "stable";

/** Pre-release channels, in promotion order. */
export const PRE_RELEASE_CHANNELS = ["slop", "nightly", "preview"];

/** Every channel the scripts accept. */
export const CHANNELS = [STABLE_CHANNEL, ...PRE_RELEASE_CHANNELS];

/** True when this channel is one of the pre-release channels. */
export function isPreRelease(channel) {
  return PRE_RELEASE_CHANNELS.includes(channel);
}

/**
 * Why this channel cannot be used, or null.
 *
 * The value comes from argv, so an unknown name is refused before a build or a
 * commit rather than being written into an id.
 */
export function channelProblem(channel) {
  if (CHANNELS.includes(channel)) return null;
  return `unknown channel ${JSON.stringify(channel)}; known: ${CHANNELS.join(", ")}`;
}

/** The Flatpak application id for one app on one channel. */
export function flatpakId(app, channel) {
  const problem = channelProblem(channel);
  if (problem !== null) throw new Error(problem);
  return isPreRelease(channel) ? `run.suite.${channel}.${app}` : `run.suite.${app}`;
}

/** The name a person reads, which names the pre-release channel. */
export function displayName(name, channel) {
  return isPreRelease(channel) ? `${name} (${channel})` : name;
}

/**
 * The OSTree branch the channel publishes on.
 *
 * Stable still uses `master`, which is what the existing `suite-local` remote
 * carries. A pre-release channel uses its own name, so the branch and the
 * channel cannot drift.
 */
export function branchFor(channel) {
  return isPreRelease(channel) ? channel : "master";
}

/** The release tag for one app on one channel. */
export function releaseTag(appId, version, channel = STABLE_CHANNEL) {
  return isPreRelease(channel)
    ? `${channel}-${appId}-v${version}`
    : `${appId}-v${version}`;
}

/** The artifact stem, distinct per channel so two tags cannot collide locally. */
export function artifactStem(appId, channel = STABLE_CHANNEL) {
  return isPreRelease(channel) ? `suite-${appId}-${channel}` : `suite-${appId}`;
}

/**
 * The pre-release desktop entry.
 *
 * No `MimeType` and no `x-scheme-handler/*` line: a pre-release channel must not
 * claim the stable documents or the suite link. `NoDisplay=false` keeps the card visible
 * beside stable, and the icon name is the app id so a taskbar can find it.
 */
export function desktopEntry({
  id,
  name,
  comment,
  categories = "Office;",
  startupClass = id,
}) {
  return [
    "[Desktop Entry]",
    `Name=${name}`,
    `Comment=${comment}`,
    `Exec=${id} %U`,
    `Icon=${id}`,
    "Terminal=false",
    "Type=Application",
    `Categories=${categories}`,
    "NoDisplay=false",
    `StartupWMClass=${startupClass}`,
    "",
  ].join("\n");
}

/** The wrapper Flatpak runs; the app's own binary is unchanged. */
export function launcherScript({ id, folder, binary }) {
  return [
    "#!/bin/sh",
    `# ${id}: the pre-release launcher. The binary is the same build stable runs.`,
    `exec zypak-wrapper.sh /app/${folder}/${binary} "$@"`,
    "",
  ].join("\n");
}

/** Rewrite a stable AppStream record for the pre-release id. */
export function preReleaseMetainfo(text, { stableId, id, name }) {
  return text
    .replace(new RegExp(`<id>${escapeRegExp(stableId)}</id>`, "gu"), `<id>${id}</id>`)
    .replace(/<name>[^<]*<\/name>/u, `<name>${name}</name>`)
    .replace(
      new RegExp(`(<launchable type="desktop-id">)${escapeRegExp(stableId)}`, "gu"),
      `$1${id}`,
    );
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}
