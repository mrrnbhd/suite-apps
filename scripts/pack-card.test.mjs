import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, it } from "node:test";
import {
  CARD_FORMAT,
  CARD_SUFFIX,
  CARD_VERSION,
  MAX_CARD_BYTES,
  PACK_CARD_META,
  cardFileNameFor,
  cardPathForArchive,
  cardUrlForArchiveUrl,
  parsePackCard,
  writePackCard,
} from "./lib/packCard.mjs";

const roots = [];
const repo = dirname(dirname(fileURLToPath(import.meta.url)));

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** The SVG text inside a base64 `data:image/svg+xml` card icon. */
function decodeIcon(uri) {
  assert.match(uri, /^data:image\/svg\+xml;base64,/u);
  return Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64").toString("utf8");
}

/** WCAG relative luminance and contrast, for the tile's own two colours. */
function luminance(hex) {
  const channels = hex
    .replace("#", "")
    .match(/.{2}/gu)
    .map((channel) => Number.parseInt(channel, 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function ratio(left, right) {
  const [bright, dark] = [luminance(left), luminance(right)].sort((a, b) => b - a);
  return (bright + 0.05) / (dark + 0.05);
}

const OFFICIAL_ICONS = {
  canvas: join(repo, "miniapps", "canvas", "assets", "icon.svg"),
  planner: join(repo, "miniapps", "planner", "assets", "icon.svg"),
  budget: join(repo, "miniapps", "budget", "assets", "icon.svg"),
  help: join(repo, "miniapps", "help", "assets", "icon.svg"),
};

function workspace() {
  const root = mkdtempSync(join(tmpdir(), "suite-pack-card-"));
  roots.push(root);
  return root;
}

const manifest = {
  id: "canvas",
  name: "Suite Canvas",
  description: "A local-first canvas of boards, cards and links.",
  version: "0.1.13",
};

function card(overrides = {}) {
  return {
    format: CARD_FORMAT,
    version: CARD_VERSION,
    id: manifest.id,
    packVersion: manifest.version,
    name: manifest.name,
    description: manifest.description,
    shelf: 1,
    icon: PACK_CARD_META.canvas.icon,
    ...overrides,
  };
}

describe("the pack card sidecar", () => {
  it("names the card beside the archive and derives its URL from the archive URL", () => {
    assert.equal(cardFileNameFor("canvas-0.1.13.suiteminiapp"), `canvas-0.1.13${CARD_SUFFIX}`);
    assert.equal(
      cardPathForArchive("/tmp/packs/canvas-0.1.13.suiteminiapp"),
      `/tmp/packs/canvas-0.1.13${CARD_SUFFIX}`,
    );
    assert.equal(
      cardUrlForArchiveUrl("https://flatpak.suite.run/packs/canvas-0.1.13.suiteminiapp"),
      `https://flatpak.suite.run/packs/canvas-0.1.13${CARD_SUFFIX}`,
    );
    // A query survives; a fragment never reaches a server and is dropped.
    assert.equal(
      cardUrlForArchiveUrl("https://flatpak.suite.run/packs/canvas-0.1.13.suiteminiapp?v=1#x"),
      `https://flatpak.suite.run/packs/canvas-0.1.13${CARD_SUFFIX}?v=1`,
    );
    assert.throws(() => cardFileNameFor("canvas.zip"), /\.suiteminiapp/u);
    assert.throws(() => cardUrlForArchiveUrl("https://flatpak.suite.run/packs/canvas.zip"), /\.suiteminiapp/u);
  });

  it("writes a readable card beside the archive", () => {
    const root = workspace();
    const archivePath = join(root, "canvas-0.1.13.suiteminiapp");
    const written = writePackCard({ archivePath, manifest });

    assert.equal(written.path, join(root, `canvas-0.1.13${CARD_SUFFIX}`));
    assert.equal(written.card.shelf, 1);
    const parsed = parsePackCard(readFileSync(written.path, "utf8"));
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.deepEqual(parsed.value, written.card);
      assert.match(parsed.value.icon, /^data:image\/svg\+xml;base64,/u);
    }
  });

  it("gives every published pack its shelf order and artwork", () => {
    const manifests = {
      canvas: { ...manifest, id: "canvas" },
      planner: {
        id: "planner",
        name: "Suite Planner",
        description: "A local-first day plan in one file.",
        version: "0.5.2",
      },
      budget: {
        id: "budget",
        name: "Suite Budget",
        description: "A local-first envelope budget.",
        version: "0.4.2",
      },
      help: {
        id: "help",
        name: "Suite Help",
        description: "The repository handbook and code explorer, offline in one pack.",
        version: "0.1.3",
      },
    };

    const shelves = [];
    for (const [id, value] of Object.entries(manifests)) {
      const written = writePackCard({
        archivePath: join(workspace(), `${id}-${value.version}.suiteminiapp`),
        manifest: value,
      });
      assert.equal(written.card.id, id);
      assert.equal(written.card.packVersion, value.version);
      assert.equal(written.card.description, value.description);
      assert.match(written.card.icon, /^data:image\/(?:svg\+xml|png);base64,/u);
      shelves.push(written.card.shelf);
    }
    assert.deepEqual(shelves, [1, 2, 3, 4]);
  });

  it("draws every card on one suite tile from the app's own icon.svg", () => {
    for (const [id, path] of Object.entries(OFFICIAL_ICONS)) {
      const svg = decodeIcon(PACK_CARD_META[id].icon);
      // One size, one radius, one background for all four: Help's own opaque square is
      // replaced by the tile, not layered inside it.
      assert.match(svg, /viewBox="0 0 48 48"/u, id);
      assert.match(svg, /<rect width="48" height="48" rx="12" fill="#1f1e1c"\/>/u, id);

      const source = readFileSync(path, "utf8");
      const drawn = [...source.matchAll(/<path\b[^>]*?\bd="([^"]+)"[^>]*>/gu)]
        .filter((match) => !/\bfill="none"/u.test(match[0]))
        .map((match) => match[1]);
      assert.ok(drawn.length > 0, `${id} draws no path`);
      for (const pathData of drawn) {
        assert.ok(svg.includes(`d="${pathData}"`), `${id} keeps its own drawing`);
      }
    }

    // The tile is opaque, so the glyph clears the text floor in both host modes.
    assert.ok(ratio("#fcfbf9", "#1f1e1c") >= 7, "the card mark is not legible on its tile");
  });

  it("refuses an unknown field, a bad format and a multi-line description", () => {
    assert.equal(parsePackCard({ ...card(), extra: true }).ok, false);
    assert.equal(parsePackCard({ ...card(), format: "suite.card" }).ok, false);
    assert.equal(parsePackCard({ ...card(), description: "two\nlines" }).ok, false);
    assert.equal(parsePackCard({ ...card(), icon: "not-a-data-uri" }).ok, false);
    assert.equal(parsePackCard({ ...card(), shelf: 0 }).ok, false);
    assert.equal(parsePackCard({ ...card(), packVersion: "latest" }).ok, false);
  });

  it("refuses a card larger than the cap before parsing it", () => {
    const huge = `${" ".repeat(MAX_CARD_BYTES)}${JSON.stringify(card())}`;
    const parsed = parsePackCard(huge);
    assert.equal(parsed.ok, false);
    assert.match(parsed.issues[0]?.message ?? "", /larger than/u);
  });
});
