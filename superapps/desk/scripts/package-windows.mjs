#!/usr/bin/env node
/**
 * Package the Windows release installer for one channel.
 *
 * The Flatpak and the APK already use channel-scoped identities
 * (`run.suite.nightly.desk`, `run.suite.nightly.go`). Windows has to do the
 * same or a nightly installer would replace a stable install and share its data
 * root. electron-builder takes the identity from its config, so this script
 * passes the channel's `appId`, product name, shortcuts and artifact name on
 * the command line rather than shipping four config files.
 *
 * Stable keeps the shipped identity. A pre-release names its channel in the
 * app id, the product name, the Start-menu entry and the installer file. The
 * channel is also written into the packaged app's own package metadata, so the
 * runtime can name itself after the channel and give it its own Electron
 * `userData` root.
 *
 * Usage:
 *   node scripts/package-windows.mjs --channel stable
 *   node scripts/package-windows.mjs --channel nightly
 *
 * The tree has no Authenticode certificate, so the installer is unsigned and
 * SmartScreen may warn. Stable, nightly and preview install a newer build by
 * hand; a packaged slop build checks its own release page for one. The release
 * notes say so, and the slop check is described in the superapp README.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const CHANNELS = new Set(["stable", "slop", "nightly", "preview"]);

function takeValue(argv, index, flag) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${flag} needs a value`);
  }
  return value;
}

function parse(argv) {
  const options = { channel: "stable", revision: undefined, builtAt: undefined };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--channel") {
      options.channel = takeValue(argv, index, arg);
      index += 1;
    } else if (arg === "--revision") {
      options.revision = takeValue(argv, index, arg);
      index += 1;
    } else if (arg === "--built-at") {
      options.builtAt = takeValue(argv, index, arg);
      index += 1;
    } else if (arg === "--help" || arg === "-h") {
      process.stdout.write(
        "usage: node scripts/package-windows.mjs --channel <stable|slop|nightly|preview> [--revision <sha7>] [--built-at <iso>]\n",
      );
      process.exit(0);
    } else {
      throw new Error(`unknown option ${arg}`);
    }
  }
  if (!CHANNELS.has(options.channel)) {
    throw new Error(`--channel ${options.channel} is not one of ${[...CHANNELS].join(", ")}`);
  }
  return options;
}

export function windowsIdentity(channel, version) {
  const capital = channel === "stable" ? "" : ` ${channel[0].toUpperCase()}${channel.slice(1)}`;
  const productName = channel === "stable" ? "Suite Desk" : `Suite Desk${capital}`;
  const appId = channel === "stable" ? "run.suite.desk" : `run.suite.${channel}.desk`;
  const artifactBase =
    channel === "stable"
      ? "Suite-Desk-Setup"
      : `Suite-Desk-${channel[0].toUpperCase()}${channel.slice(1)}-Setup`;
  return {
    appId,
    productName,
    shortcutName: productName,
    artifactName:
      channel === "stable"
        ? `${artifactBase}-${version}.exe`
        : `${artifactBase}-${version}-${channel}.exe`,
  };
}

/**
 * The electron-builder CLI arguments for one channel.
 *
 * `-c.extraMetadata.suiteChannel` is what the packaged app reads back from its
 * own `package.json` to name itself for the channel at runtime. It is metadata,
 * not a trust boundary. `suiteRevision` and `suiteBuiltAt` are what the slop
 * updater compares: a slop page carries one app version for many commits, so the
 * commit and its package time are the only facts that order two builds.
 */
export function windowsBuildArgs(channel, version, options = {}) {
  const identity = windowsIdentity(channel, version);
  const builtAt = options.builtAt;
  const revision = options.revision;
  const extra = [
    `-c.extraMetadata.suiteChannel=${channel}`,
    ...(revision === undefined ? [] : [`-c.extraMetadata.suiteRevision=${revision}`]),
    ...(builtAt === undefined ? [] : [`-c.extraMetadata.suiteBuiltAt=${builtAt}`]),
  ];
  return [
    "--win",
    "nsis",
    "--publish",
    "never",
    `-c.appId=${identity.appId}`,
    `-c.productName=${identity.productName}`,
    `-c.nsis.shortcutName=${identity.shortcutName}`,
    `-c.nsis.uninstallDisplayName=${identity.productName}`,
    `-c.nsis.artifactName=${identity.artifactName}`,
    ...extra,
  ];
}

/** The short commit a build records, from an explicit value or the CI environment. */
export function revisionFrom(revision, env = process.env) {
  if (revision !== undefined && revision.trim().length > 0) return revision.trim().slice(0, 7);
  const sha = env.GITHUB_SHA?.trim();
  if (sha !== undefined && sha.length >= 7) return sha.slice(0, 7);
  return undefined;
}

function main(argv) {
  const { channel, revision, builtAt } = parse(argv);
  const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  const identity = windowsIdentity(channel, version);
  const shortRevision = revisionFrom(revision);
  const args = windowsBuildArgs(channel, version, {
    ...(shortRevision === undefined ? {} : { revision: shortRevision }),
    builtAt: builtAt ?? new Date().toISOString(),
  });
  process.stdout.write(
    `packaging ${identity.productName} ${version} for ${channel}\n` +
      `  appId      ${identity.appId}\n` +
      `  installer  ${identity.artifactName}\n`,
  );
  // Run electron-builder's CLI through Node, not the `.cmd` shim. A shell
  // would split `-c.productName=Suite Desk Nightly` at its spaces; `execFile`
  // with this path keeps every argument whole on Windows and Linux alike.
  const cli = join(root, "node_modules", "electron-builder", "cli.js");
  execFileSync(process.execPath, [cli, ...args], { cwd: root, stdio: "inherit" });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}
