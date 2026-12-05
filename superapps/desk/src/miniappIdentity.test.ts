import { describe, expect, it } from "vitest";
import {
  documentScopeLabel,
  documentsRootFor,
  FIRST_PARTY_PUBLISHER_ID,
  miniappStorageKey,
} from "./miniappIdentity.js";
import { miniappPartition } from "./miniapps.js";

describe("publisher-scoped storage", () => {
  // spec: S2.2
  it("keeps the first-party publisher on its pre-S2.1 path", () => {
    // Existing documents and files are not moved: the first-party segment stays
    // the bare miniapp id, and only the pinned key can reach it.
    expect(FIRST_PARTY_PUBLISHER_ID).toBe("suite");
    expect(miniappStorageKey("suite", "canvas")).toBe("canvas");
    expect(documentsRootFor("/data", "suite")).toBe("/data/documents");
    expect(documentScopeLabel("suite")).toBeNull();
    expect(miniappPartition("canvas", "default", "suite")).toBe("persist:default:canvas");
  });

  // spec: S2.2
  it("gives another publisher a different segment, root and session", () => {
    expect(miniappStorageKey("acme", "canvas")).toBe("acme~canvas");
    expect(documentsRootFor("/data", "acme")).toBe("/data/documents/acme");
    expect(documentScopeLabel("acme")).toBe("acme");
    expect(miniappPartition("canvas", "default", "acme")).not.toBe(
      miniappPartition("canvas", "default", "suite"),
    );
    expect(miniappPartition("canvas", "default", "acme")).not.toBe(
      miniappPartition("canvas", "default", "other"),
    );
  });

  // spec: S2.2
  it("refuses an id that would leave the storage root", () => {
    expect(() => miniappStorageKey("../acme", "canvas")).toThrow(/publisher id/u);
    expect(() => miniappStorageKey("acme", "../canvas")).toThrow(/miniapp id/u);
    expect(() => documentsRootFor("/data", "Acme")).toThrow(/publisher id/u);
    expect(() => miniappStorageKey("suite", "canvas")).not.toThrow();
  });
});
