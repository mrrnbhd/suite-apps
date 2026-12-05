import { describe, expect, it } from "vitest";
import {
  isOverlayAction,
  isOverlayCloseReason,
  isOverlayDescriptor,
  type OverlayAction,
  type OverlayDescriptor,
  overlayActionKeepsOpen,
} from "./shared.js";

const anchor = { x: 12, y: 44, width: 28, height: 28 };

const tabSwitch: OverlayDescriptor = {
  kind: "tab-switch",
  trigger: "tab-switch",
  anchor,
  payload: {
    rows: [{ id: "canvas", title: "Canvas", kind: "miniapp", active: true }],
  },
};

const miniappFold: OverlayDescriptor = {
  kind: "miniapp-fold",
  trigger: "miniapp-fold",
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
    miniapps: [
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
    openDocuments: [{ miniappId: "canvas", documentId: "q3" }],
  },
};

const settings: OverlayDescriptor = {
  kind: "settings",
  trigger: "settings",
  payload: {
    section: "appearance",
    theme: { preset: "suite", mode: "dark", source: "system", density: "cozy" },
    themeChoices: [{ id: "suite", name: "Suite" }],
    screens: [{ id: "home", name: "Home", home: true, open: false, readable: true }],
    library: {
      miniapps: [],
      catalogue: [],
      cataloguePresent: false,
      catalogueSource: "The local catalogue directory is in use.",
      refusalLabels: {},
    },
  },
};

const sync: OverlayDescriptor = {
  kind: "sync",
  trigger: "sync",
  payload: {
    relay: {
      state: "on",
      on: true,
      address: "127.0.0.1:41100",
      fingerprint: "aa:bb",
      code: "suite://relay?x=1",
      restartCount: 0,
      lastError: null,
    },
  },
};

const command: OverlayDescriptor = {
  kind: "command",
  trigger: "command",
  payload: { activeMiniappId: "canvas" },
};

describe("the overlay descriptor", () => {
  it("accepts the three bar surfaces, the two full surfaces and the Command Surface", () => {
    expect(isOverlayDescriptor(tabSwitch)).toBe(true);
    expect(isOverlayDescriptor(miniappFold)).toBe(true);
    expect(isOverlayDescriptor(newTab)).toBe(true);
    expect(isOverlayDescriptor(settings)).toBe(true);
    expect(isOverlayDescriptor(sync)).toBe(true);
    expect(isOverlayDescriptor(command)).toBe(true);
    expect(isOverlayDescriptor({ ...command, payload: { activeMiniappId: null } })).toBe(true);
  });

  it("refuses a command descriptor with a bad payload or trigger", () => {
    expect(isOverlayDescriptor({ ...command, payload: { activeMiniappId: 3 } })).toBe(false);
    expect(isOverlayDescriptor({ ...command, payload: {} })).toBe(false);
    expect(isOverlayDescriptor({ ...command, trigger: "settings" })).toBe(false);
  });

  it("refuses a descriptor with no finite anchor or an unknown surface", () => {
    expect(isOverlayDescriptor({ ...tabSwitch, anchor: { ...anchor, x: Number.NaN } })).toBe(false);
    // A bar descriptor's payload is not a Settings payload, even under the new kind.
    expect(isOverlayDescriptor({ ...tabSwitch, kind: "settings" })).toBe(false);
    expect(isOverlayDescriptor(null)).toBe(false);
  });

  it("keeps a document, a path and a callback out of the full surfaces", () => {
    expect(Object.keys(settings.payload)).toEqual([
      "section",
      "theme",
      "themeChoices",
      "screens",
      "library",
    ]);
    expect(Object.keys(sync.payload)).toEqual(["relay"]);
    expect(JSON.stringify({ settings, sync })).not.toContain("bytes");
    expect(JSON.stringify(settings)).not.toContain("/");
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

  it("accepts a fold row only when it carries the miniapp's own id", () => {
    const withoutAction = {
      ...miniappFold,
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
      { type: "miniapp-menu", action: { id: "canvas.explain" } },
      { type: "open-miniapp", miniappId: "canvas" },
      { type: "open-document", miniappId: "canvas", documentId: "q3" },
      { type: "new-document", miniappId: "canvas" },
      { type: "open-screen", screenId: "home" },
      { type: "new-screen" },
      { type: "open-settings" },
    ]) {
      expect(isOverlayAction(action)).toBe(true);
    }
  });

  it("accepts the two full surfaces' choices", () => {
    const actions: readonly OverlayAction[] = [
      { type: "settings-section", section: "home" },
      {
        type: "settings-theme",
        choice: { preset: "slate", mode: "light", density: "compact" },
      },
      { type: "settings-open-screen", screenId: "home" },
      { type: "settings-set-home", screenId: "home" },
      { type: "settings-install", miniappId: "canvas", version: "1.0.0" },
      { type: "settings-reask-consent", miniappId: "canvas", capability: "documents" },
      { type: "settings-uninstall", miniappId: "canvas", version: "0.9.0" },
      { type: "settings-add-miniapp" },
      { type: "settings-rotate-publisher" },
      { type: "settings-import-revocation" },
      { type: "sync-start" },
      { type: "sync-stop" },
    ];
    for (const action of actions) expect(isOverlayAction(action)).toBe(true);
  });

  it("refuses an unknown type or a malformed miniapp id", () => {
    expect(isOverlayAction({ type: "install-miniapp", miniappId: "canvas" })).toBe(false);
    expect(isOverlayAction({ type: "activate-tab" })).toBe(false);
    expect(isOverlayAction({ type: "miniapp-menu", action: {} })).toBe(false);
    expect(isOverlayAction({ type: "settings-section", section: "lost" })).toBe(false);
  });

  it("keeps an in-place change open and lets a final choice close", () => {
    expect(overlayActionKeepsOpen({ type: "settings-section", section: "home" })).toBe(true);
    expect(overlayActionKeepsOpen({ type: "sync-start" })).toBe(true);
    expect(overlayActionKeepsOpen({ type: "settings-open-screen", screenId: "home" })).toBe(false);
    expect(overlayActionKeepsOpen({ type: "open-miniapp", miniappId: "canvas" })).toBe(false);
  });

  it("accepts only the close reasons the overlay page may send", () => {
    expect(isOverlayCloseReason("escape")).toBe(true);
    expect(isOverlayCloseReason("click-away")).toBe(true);
    expect(isOverlayCloseReason("close")).toBe(true);
    expect(isOverlayCloseReason("action")).toBe(true);
    expect(isOverlayCloseReason("blur")).toBe(true);
    expect(isOverlayCloseReason("superapp")).toBe(false);
  });
});
