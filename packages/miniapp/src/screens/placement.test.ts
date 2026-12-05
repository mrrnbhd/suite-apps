import { describe, expect, it } from "@effect/vitest";
import { type PlacedWidget, planPlacement } from "./screen.js";

const tile = (
  registryId: string,
  x: number,
  y: number,
  size: PlacedWidget["size"] = "1x1",
): PlacedWidget => ({ registryId, x, y, size });

describe("planning a drop", () => {
  it("leaves a free target alone", () => {
    const plan = planPlacement([tile("a", 0, 0)], {
      registryId: "b",
      x: 2,
      y: 1,
      size: "2x1",
    });
    expect(plan).toEqual({ ok: true, x: 2, y: 1, moves: [] });
  });

  it("moves a colliding tile to the first free cell below the target", () => {
    const plan = planPlacement([tile("a", 2, 1), tile("b", 0, 0)], {
      registryId: "moving",
      x: 1,
      y: 1,
      size: "2x1",
    });
    expect(plan).toEqual({
      ok: true,
      x: 1,
      y: 1,
      moves: [{ registryId: "a", x: 0, y: 2 }],
    });
  });

  it("moves both tiles under a full-width drop", () => {
    const plan = planPlacement([tile("a", 0, 0), tile("b", 2, 0)], {
      registryId: "moving",
      x: 0,
      y: 0,
      size: "full",
    });
    expect(plan).toMatchObject({
      ok: true,
      moves: [
        { registryId: "a", x: 0, y: 1 },
        { registryId: "b", x: 1, y: 1 },
      ],
    });
  });

  it("treats a row key as one occupied placement", () => {
    const plan = planPlacement([tile("#row-1", 0, 1, "full")], {
      registryId: "moving",
      x: 0,
      y: 1,
      size: "2x1",
    });
    expect(plan).toMatchObject({
      ok: true,
      moves: [{ registryId: "#row-1", x: 0, y: 2 }],
    });
  });

  it("counts a tall tile's height against the bottom bound", () => {
    const plan = planPlacement(
      [tile("tall", 0, 0, "1x2")],
      {
        registryId: "moving",
        x: 0,
        y: 0,
        size: "1x1",
      },
      { limit: 2 },
    );
    expect(plan).toMatchObject({ ok: false, reason: "full" });
  });

  it("ignores the tile being moved", () => {
    const plan = planPlacement([tile("moving", 0, 0)], {
      registryId: "moving",
      x: 2,
      y: 3,
      size: "1x1",
    });
    expect(plan).toEqual({ ok: true, x: 2, y: 3, moves: [] });
  });

  it("refuses an add at the placement ceiling", () => {
    const plan = planPlacement(
      [tile("a", 0, 0), tile("b", 1, 0)],
      {
        registryId: "c",
        x: 2,
        y: 0,
        size: "1x1",
      },
      { adding: true, limit: 2 },
    );
    expect(plan).toMatchObject({ ok: false, reason: "full" });
    if (plan.ok) return;
    expect(plan.message).toContain("2 widgets");
  });

  it("refuses a target outside the four columns", () => {
    const plan = planPlacement([], {
      registryId: "a",
      x: 3,
      y: 0,
      size: "2x1",
    });
    expect(plan).toMatchObject({ ok: false, reason: "outside" });
  });
});
