import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { ConsentDeniedError } from "./consent.js";
import { requireRelayConsent } from "./relayConsent.js";

/**
 * The relay decision and the handler that uses it.
 *
 * The Electron IPC channel has no small seam in `main.ts`, so the behaviour test
 * holds the decision helper and the source assertion holds the handler's order.
 * The channel itself is not claimed as exercised here.
 */
describe("relay consent", () => {
  it("stops the connection when the person denies", async () => {
    const decide = vi.fn(async () => false);

    await expect(requireRelayConsent(decide)).rejects.toBeInstanceOf(ConsentDeniedError);
    expect(decide).toHaveBeenCalledTimes(1);
  });

  it("continues when the decision is an allowed or recorded grant", async () => {
    const decide = vi.fn(async () => true);

    await expect(requireRelayConsent(decide)).resolves.toBeUndefined();
    expect(decide).toHaveBeenCalledTimes(1);
  });

  it("refuses with the relay sentence, not a generic failure", async () => {
    await expect(requireRelayConsent(async () => false)).rejects.toMatchObject({
      name: "ConsentDeniedError",
      capability: "relay",
      message: "Sync relay is off for this app; it may not use the superapp's relay connection.",
    });
  });

  it("awaits the guard before the handler opens the relay", async () => {
    const source = await readFile(new URL("./main.ts", import.meta.url), "utf8");
    const handler = source.slice(
      source.indexOf("onMiniapp(MINIAPP_IPC.relayConnect"),
      source.indexOf("onMiniapp(MINIAPP_IPC.relaySend"),
    );

    expect(handler).toContain("await requireRelayConsent(");
    expect(handler).toContain("publishMiniappData()");
    expect(handler.indexOf("await requireRelayConsent(")).toBeLessThan(
      handler.indexOf("relayBroker.connect("),
    );
  });
});
