import { describe, expect, it, vi } from "vitest";
import { DOCUMENT_PROBE_TIMEOUT_MS, documentsPresent } from "./documents.js";
import { firstRunDecision } from "./onboarding.js";

/**
 * The first-run upgrade probe.
 *
 * The shell used to call `list()`, which `getAll()`s every record including its
 * bytes. A blocked IndexedDB open then left the splash on "Opening Suite…" with no
 * way out. The probe asks for a row count and answers, or rejects at a bound.
 */
describe("the first-run document probe", () => {
  it("counts rows without reading a payload", async () => {
    const count = vi.fn(async () => 2);
    await expect(documentsPresent({ count })).resolves.toBe(true);
    expect(count).toHaveBeenCalledTimes(1);
  });

  it("reports an empty store as no documents", async () => {
    await expect(documentsPresent({ count: async () => 0 })).resolves.toBe(false);
  });

  it("rejects at the timeout when the store never answers", async () => {
    const count = () => new Promise<number>(() => undefined);
    await expect(documentsPresent({ count, timeoutMs: 20 })).rejects.toThrow(
      /did not answer within 20 ms/u,
    );
  });

  it("bounds a slow store by default", async () => {
    expect(DOCUMENT_PROBE_TIMEOUT_MS).toBe(3_000);
  });

  it("still calls a profile with a document an upgrade, not a first run", async () => {
    const hasDocuments = await documentsPresent({ count: async () => 1 });
    expect(firstRunDecision("new", { hasDocuments, hasTheme: false, hasMiniapps: false })).toBe(
      "chrome",
    );
    expect(
      firstRunDecision("new", { hasDocuments: false, hasTheme: false, hasMiniapps: false }),
    ).toBe("wizard");
  });
});
