import { describe, expect, it } from "vitest";
import {
  isOverlayAction,
  isOverlayCloseReason,
  isOverlayDescriptor,
  type OverlayDescriptor,
} from "./shared.js";

const anchor = { x: 12, y: 44, width: 28, height: 28 };

const tabSwitch: OverlayDescriptor = {
  kind: "tab-switch",
  trigger: "tab-switch",
  anchor,
  payload: {
    rows: [{ id: "canvas", title: "Canvas", kind: "pack", active: true }],
  },
};

const packFold: OverlayDescriptor = {
  kind: "pack-fold",
  trigger: "pack-fold",
  anchor,
  payload: {
    groups: [
      {
        key: "canvas.boards",
        group: "Boards",
        rows: [
          {
            key: "canvas.boards.q3",
            label: "Q3",
            role: "choice",
            checked: true,
            action: { id: "canvas.boards", item: "canvas.boards.q3" },
          },
        ],
      },
    ],
  },
};

const newTab: OverlayDescriptor = {
  kind: "new-tab",
  trigger: "new-tab",
  anchor,
  payload: {
    packs: [
      {
        id: "canvas",
        name: "Canvas",
        description: null,
        noun: { singular: "canvas", plural: "canvases" },
        documents: [{ id: "q3", name: "Q3", openedAt: 1 }],
        unavailable: false,
      },
    ],
    screens: [{ id: "home", name: "Home" }],
    openDocuments: [{ packId: "canvas", documentId: "q3" }],
  },
};

describe("the overlay descriptor", () => {
  it("accepts the three bar surfaces the first pass moves", () => {
    expect(isOverlayDescriptor(tabSwitch)).toBe(true);
    expect(isOverlayDescriptor(packFold)).toBe(true);
    expect(isOverlayDescriptor(newTab)).toBe(true);
  });

  it("refuses a descriptor with no finite anchor or an unknown surface", () => {
    expect(isOverlayDescriptor({ ...tabSwitch, anchor: { ...anchor, x: Number.NaN } })).toBe(false);
    expect(isOverlayDescriptor({ ...tabSwitch, kind: "settings" })).toBe(false);
    expect(isOverlayDescriptor(null)).toBe(false);
  });

  it("keeps a document and a path out of a descriptor", () => {
    // The payload is display rows only: an extra field would have to be declared by the
    // validator before it could cross, and there is no document or path field to add.
    expect(Object.keys(tabSwitch.payload)).toEqual(["rows"]);
    expect(isOverlayDescriptor({ ...tabSwitch, payload: { rows: [], bytes: [1, 2, 3] } })).toBe(
      true,
    );
    expect(JSON.stringify(tabSwitch)).not.toContain("bytes");
    expect(JSON.stringify(tabSwitch)).not.toContain("/");
  });

  it("accepts a fold row only when it carries the pack's own id", () => {
    const withoutAction = {
      ...packFold,
      payload: {
        groups: [{ key: "g", rows: [{ key: "one", label: "One", role: "command" }] }],
      },
    };
    expect(isOverlayDescriptor(withoutAction)).toBe(false);
  });
});

describe("the overlay action", () => {
  it("accepts every choice a bar surface can make", () => {
    for (const action of [
      { type: "activate-tab", tabId: "canvas" },
      { type: "pack-menu", action: { id: "canvas.explain" } },
      { type: "open-pack", packId: "canvas" },
      { type: "open-document", packId: "canvas", documentId: "q3" },
      { type: "new-document", packId: "canvas" },
      { type: "open-screen", screenId: "home" },
      { type: "new-screen" },
      { type: "open-settings" },
    ]) {
      expect(isOverlayAction(action)).toBe(true);
    }
  });

  it("refuses an unknown type or a malformed pack id", () => {
    expect(isOverlayAction({ type: "install-pack", packId: "canvas" })).toBe(false);
    expect(isOverlayAction({ type: "activate-tab" })).toBe(false);
    expect(isOverlayAction({ type: "pack-menu", action: {} })).toBe(false);
  });

  it("accepts only the close reasons the overlay page may send", () => {
    expect(isOverlayCloseReason("escape")).toBe(true);
    expect(isOverlayCloseReason("click-away")).toBe(true);
    expect(isOverlayCloseReason("action")).toBe(true);
    expect(isOverlayCloseReason("blur")).toBe(true);
    expect(isOverlayCloseReason("host")).toBe(false);
  });
});
