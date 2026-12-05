/**
 * The Node side of the miniapp card sidecar.
 *
 * The format, URL rule and validation live in `@suite/miniapp` (`card.ts`), where
 * the phone can import them. This module re-exports those helpers for the
 * release scripts and keeps what only a build machine can do: read the icon
 * artwork, choose the shelf order, and write the JSON beside the archive.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CARD_SUFFIX,
  cardFileNameFor,
  cardUrlForArchiveUrl,
  MAX_CARD_BYTES,
  MINIAPP_CARD_FORMAT,
  MINIAPP_CARD_VERSION,
  parseMiniappCard,
} from "@suite/miniapp";

export {
  CARD_SUFFIX,
  cardFileNameFor,
  cardUrlForArchiveUrl,
  MAX_CARD_BYTES,
  MINIAPP_CARD_FORMAT as CARD_FORMAT,
  MINIAPP_CARD_VERSION as CARD_VERSION,
  parseMiniappCard,
};

/** The card path beside an archive path. */
export function cardPathForArchive(archivePath) {
  return join(dirname(archivePath), cardFileNameFor(basename(archivePath)));
}

/**
 * The tile every card mark is drawn on.
 *
 * A card icon is a stand-alone data URI rendered on a page this build never
 * sees, so it cannot read a CSS custom property. The values are the default
 * Suite preset's light `accent`/`on-accent` pair: a near-black tile with a
 * near-white glyph, which clears the text floor on both a light and a dark
 * page. The in-app marks keep using `var(--accent)`/`var(--on-accent)`, so a
 * superapp's preset still repaints those.
 */
const TILE = {
  size: 48,
  radius: 12,
  inset: 9,
  background: "#1f1e1c",
  foreground: "#fcfbf9",
};

/** The `d` paths a mark file draws, with its own display fills removed. */
function artworkOf(svg, path) {
  const viewBox = /viewBox="([^"]+)"/u.exec(svg)?.[1];
  if (viewBox === undefined) {
    throw new Error(`${path} has no viewBox, so its mark cannot be placed on a card tile.`);
  }
  // The app icons carry a full-size `fill="none"` rectangle for hit area. A
  // tile of its own would hide the glyph, so only real drawing paths count.
  const paths = [...svg.matchAll(/<path\b[^>]*?\bd="([^"]+)"[^>]*>/gu)]
    .filter((match) => !/\bfill="none"/u.test(match[0]))
    .map((match) => match[1]);
  if (paths.length === 0) {
    throw new Error(`${path} draws no path, so its card would be blank.`);
  }
  // Help draws its headset in a 24-unit group scaled into a 512-unit file. The
  // transform is part of the artwork's own padding, so it is kept rather than
  // flattened: the tile then adds no second inset around it.
  const transform = /<g\b[^>]*\btransform="([^"]+)"[^>]*>/u.exec(svg)?.[1];
  return { viewBox, paths, ...(transform === undefined ? {} : { transform }) };
}

/** One piece of artwork, centred on the card tile with the suite's radius. */
function iconFromArtwork({ viewBox, paths, transform }) {
  const [minX = 0, minY = 0, width = TILE.size, height = TILE.size] = viewBox
    .trim()
    .split(/\s+/u)
    .map(Number);
  const inner = TILE.size - (transform === undefined ? TILE.inset * 2 : 0);
  const scale = Math.min(inner / width, inner / height);
  const x = (TILE.size - width * scale) / 2 - minX * scale;
  const y = (TILE.size - height * scale) / 2 - minY * scale;
  const round = (value) => Number(value.toFixed(4));
  const drawing = paths.map((path) => `<path d="${path}"/>`).join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TILE.size} ${TILE.size}">` +
    `<rect width="${TILE.size}" height="${TILE.size}" rx="${TILE.radius}" fill="${TILE.background}"/>` +
    `<g transform="translate(${round(x)} ${round(y)}) scale(${round(scale)})">` +
    `<g${transform === undefined ? "" : ` transform="${transform}"`} fill="${TILE.foreground}">` +
    drawing +
    `</g></g>` +
    `</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

/**
 * An app's own `icon.svg`, placed on the card tile.
 *
 * The file stays the one source of the drawing: the helper keeps its `viewBox`
 * and path data and drops any background the file paints itself, so Help's
 * opaque square and the three transparent glyphs are treated the same way.
 */
export function iconFromSvgFile(path) {
  return iconFromArtwork(artworkOf(readFileSync(path, "utf8"), path));
}

/**
 * Every published miniapp ships the artwork a person already sees on its card.
 * These are the official files, kept with the miniapp that owns the app.
 */
const CANVAS_ICON = fileURLToPath(
  new URL("../../miniapps/canvas/assets/icon.svg", import.meta.url),
);
const PLANNER_ICON = fileURLToPath(
  new URL("../../miniapps/planner/assets/icon.svg", import.meta.url),
);
const BUDGET_ICON = fileURLToPath(
  new URL("../../miniapps/budget/assets/icon.svg", import.meta.url),
);
const HELP_ICON = fileURLToPath(new URL("../../miniapps/help/assets/icon.svg", import.meta.url));

/** The shelf order and artwork each published card carries. */
export const MINIAPP_CARD_META = {
  canvas: {
    shelf: 1,
    icon: iconFromSvgFile(CANVAS_ICON),
  },
  planner: {
    shelf: 2,
    icon: iconFromSvgFile(PLANNER_ICON),
  },
  budget: {
    shelf: 3,
    icon: iconFromSvgFile(BUDGET_ICON),
  },
  help: {
    shelf: 4,
    icon: iconFromSvgFile(HELP_ICON),
  },
};

/** The card for one manifest, with the metadata this repository publishes. */
export function cardForManifest(manifest, { shelf, icon }) {
  if (manifest === null || typeof manifest !== "object") {
    throw new Error("A card needs a built manifest.");
  }
  if (typeof manifest.description !== "string" || manifest.description.trim().length === 0) {
    throw new Error(
      `${manifest.id ?? "The miniapp"} has no description, so its card has no one-liner.`,
    );
  }
  return {
    format: MINIAPP_CARD_FORMAT,
    version: MINIAPP_CARD_VERSION,
    id: manifest.id,
    miniappVersion: manifest.version,
    name: manifest.name,
    description: manifest.description,
    shelf,
    icon,
  };
}

/** The card for a manifest whose id has an entry in `MINIAPP_CARD_META`. */
export function cardFor(manifest) {
  const meta = MINIAPP_CARD_META[manifest?.id];
  if (meta === undefined) {
    throw new Error(
      `No card artwork for ${JSON.stringify(manifest?.id)}; add it to MINIAPP_CARD_META in scripts/lib/miniappCard.mjs.`,
    );
  }
  return cardForManifest(manifest, meta);
}

/**
 * Write the card beside its archive and return what was written.
 *
 * The JSON is formatted once and parsed before it is written, so a card this
 * build cannot read is never published next to an archive a superapp can install.
 */
export function writeMiniappCard({ archivePath, manifest }) {
  const card = cardFor(manifest);
  const text = `${JSON.stringify(card, null, 2)}\n`;
  const parsed = parseMiniappCard(text);
  if (!parsed.ok) {
    throw new Error(
      `The card for ${manifest.id} would be invalid: ${parsed.issues
        .map((issue) => `${issue.path}: ${issue.message}`)
        .join("; ")}`,
    );
  }
  const path = cardPathForArchive(archivePath);
  writeFileSync(path, text);
  return { path, card: parsed.value, text };
}
