import { describe, expect, it } from "@effect/vitest";
import {
  CARD_SUFFIX,
  cardFileNameFor,
  cardUrlForArchiveUrl,
  MAX_CARD_BYTES,
  MINIAPP_CARD_FORMAT,
  MINIAPP_CARD_VERSION,
  type MiniappCard,
  parseMiniappCard,
} from "./index.js";

function card(overrides: Partial<MiniappCard> = {}): MiniappCard {
  return {
    format: MINIAPP_CARD_FORMAT,
    version: MINIAPP_CARD_VERSION,
    id: "canvas",
    miniappVersion: "0.1.13",
    name: "Suite Canvas",
    description: "A local-first canvas of boards, cards and links.",
    shelf: 1,
    icon: "data:image/svg+xml;base64,PHN2Zy8+",
    ...overrides,
  };
}

describe("miniapp cards", () => {
  it("names the card beside the archive and derives its URL from the archive URL", () => {
    expect(cardFileNameFor("canvas-0.1.13.suiteminiapp")).toBe(`canvas-0.1.13${CARD_SUFFIX}`);
    expect(
      cardUrlForArchiveUrl("https://flatpak.suite.run/miniapps/canvas-0.1.13.suiteminiapp"),
    ).toBe(`https://flatpak.suite.run/miniapps/canvas-0.1.13${CARD_SUFFIX}`);
    // A query survives; a fragment never reaches a server and is dropped.
    expect(
      cardUrlForArchiveUrl("https://flatpak.suite.run/miniapps/canvas-0.1.13.suiteminiapp?v=1#x"),
    ).toBe(`https://flatpak.suite.run/miniapps/canvas-0.1.13${CARD_SUFFIX}?v=1`);
    expect(() => cardFileNameFor("canvas.zip")).toThrow(/\.suiteminiapp/u);
    expect(() => cardUrlForArchiveUrl("https://flatpak.suite.run/miniapps/canvas.zip")).toThrow(
      /\.suiteminiapp/u,
    );
  });

  it("accepts an object and the same card as JSON text", () => {
    const value = card();
    expect(parseMiniappCard(value)).toEqual({ ok: true, value });
    expect(parseMiniappCard(JSON.stringify(value))).toEqual({ ok: true, value });
  });

  it("refuses a closed field set the superapp does not implement", () => {
    const parsed = parseMiniappCard({ ...card(), extra: true });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.issues.some((issue) => issue.path === "extra")).toBe(true);
    }
  });

  it("refuses a wrong format, version, id, miniapp version or shelf", () => {
    const cases: Array<Partial<MiniappCard>> = [
      { format: "suite.card" as never },
      { version: 2 as never },
      { id: "Not Safe" },
      { miniappVersion: "latest" },
      { shelf: 0 },
    ];
    for (const overrides of cases) {
      expect(parseMiniappCard(card(overrides)).ok).toBe(false);
    }
  });

  it("requires a one-line description and a base64 icon data URI", () => {
    expect(parseMiniappCard(card({ description: "two\nlines" })).ok).toBe(false);
    expect(parseMiniappCard(card({ description: "" })).ok).toBe(false);
    expect(parseMiniappCard(card({ icon: "not-a-data-uri" })).ok).toBe(false);
    expect(parseMiniappCard(card({ name: "" })).ok).toBe(false);
  });

  it("refuses a card larger than the cap before parsing it", () => {
    const huge = `${" ".repeat(MAX_CARD_BYTES)}${JSON.stringify(card())}`;
    const parsed = parseMiniappCard(huge);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.issues[0]?.message).toMatch(/larger than/u);
  });

  it("refuses text that is not JSON or not an object", () => {
    expect(parseMiniappCard("{not json").ok).toBe(false);
    expect(parseMiniappCard("[]").ok).toBe(false);
    expect(parseMiniappCard(null).ok).toBe(false);
  });
});
