import type { MiniappCapability } from "@suite/miniapp";
import { describe, expect, it } from "vitest";
import type { CatalogueMiniapp } from "./catalogue.js";
import { reviewedArchiveChange, reviewedCatalogueRow } from "./firstRunInstall.js";

/** A catalogue row shaped only as the resolver reads it. */
const row = (version: string, fingerprint: string, trusted = true): CatalogueMiniapp =>
  ({
    id: "planner",
    version,
    trusted,
    capabilities: ["documents"],
    publisher: { id: "suite", fingerprint },
  }) as unknown as CatalogueMiniapp;

const reviewed = (fingerprint: string, capabilities: readonly MiniappCapability[]) => ({
  capabilities,
  publisher: { id: "suite", fingerprint },
});

const installed = (
  fingerprint: string,
  requiredCapabilities: readonly MiniappCapability[],
  optionalCapabilities: readonly MiniappCapability[] = [],
) => ({
  requiredCapabilities,
  // The effective list the installed record carries for display.
  capabilities: [...requiredCapabilities, ...optionalCapabilities],
  publisher: { id: "suite", fingerprint },
});

describe("the first-run install row", () => {
  it("resolves the reviewed version, not the first row for the id", () => {
    // The lower version comes first, with a different key.
    const catalogue = [row("0.4.1", "key-b"), row("0.5.2", "key-a")];

    expect(reviewedCatalogueRow(catalogue, "planner", "0.5.2")?.publisher?.fingerprint).toBe(
      "key-a",
    );
    expect(reviewedCatalogueRow(catalogue, "planner", "0.4.1")?.publisher?.fingerprint).toBe(
      "key-b",
    );
    expect(reviewedCatalogueRow(catalogue, "planner", "0.5.2")).toBe(catalogue[1]);
  });

  it("refuses an untrusted or absent version", () => {
    const catalogue = [row("0.5.2", "key-a", false)];

    expect(reviewedCatalogueRow(catalogue, "planner", "0.5.2")).toBeUndefined();
    expect(reviewedCatalogueRow(catalogue, "planner", "9.9.9")).toBeUndefined();
  });
});

describe("the first-run post-install check", () => {
  it("catches a different publisher key after the review", () => {
    expect(
      reviewedArchiveChange(reviewed("key-a", ["documents"]), installed("key-b", ["documents"])),
    ).toBe("publisher");
  });

  it("catches a changed capability list after the review", () => {
    expect(
      reviewedArchiveChange(
        reviewed("key-a", ["documents"]),
        installed("key-a", ["documents", "files"]),
      ),
    ).toBe("capabilities");
  });

  it("passes an archive that matches the review", () => {
    expect(
      reviewedArchiveChange(reviewed("key-a", ["documents"]), installed("key-a", ["documents"])),
    ).toBeNull();
  });

  it("does not treat a manifest's optional capabilities as a changed review", () => {
    // Canvas and Planner declare optional services (relay, recents, commands). The
    // catalogue row carries the required list, so those must not look like a swap.
    expect(
      reviewedArchiveChange(
        reviewed("key-a", ["documents", "files"]),
        installed("key-a", ["documents", "files"], ["relay", "recents"]),
      ),
    ).toBeNull();
  });

  it("still catches a required capability the review did not show", () => {
    expect(
      reviewedArchiveChange(
        reviewed("key-a", ["documents", "files"]),
        installed("key-a", ["documents", "files", "network"], ["relay"]),
      ),
    ).toBe("capabilities");
  });
});
