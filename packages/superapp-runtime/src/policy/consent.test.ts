import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { describeConsentRecord, describeConsentTiers, memoryConsentHarness } from "./testing.js";

/**
 * The policy's own gate: the rules against a store that is only a map.
 *
 * The same suite runs in `superapps/desk` and `superapps/go` against their real
 * adapters, which is where a platform bug would show.
 */
describeConsentTiers();
describeConsentRecord(memoryConsentHarness());

/**
 * The one install-tier rule the shared suite's general cases hide: a capability
 * that was not in the required list recorded at install has no answer, so its
 * first use must ask. A denial is an entry, and every later use is blocked
 * without a second prompt.
 */
describe("the install-tier first-use rule", () => {
  const memory = memoryConsentHarness();

  beforeEach(async () => {
    await memory.setUp();
  });

  afterEach(async () => {
    await memory.tearDown();
  });

  // spec: S4.2
  it("asks for an optional install-tier capability, remembers the denial, and blocks later use", async () => {
    const handle = await memory.open();
    const request = {
      publisherId: "suite",
      miniappId: "planner",
      version: "0.5.2",
      capability: "commands" as const,
      reason: "run commands",
    };
    let asked = 0;

    expect(
      await handle.record.ensure(request, async () => {
        asked += 1;
        return false;
      }),
    ).toBe(false);
    expect(asked).toBe(1);
    expect(handle.record.entryFor(request)).toMatchObject({
      tier: "install",
      answer: "denied",
      source: "asked",
      reason: "run commands",
    });

    const reopened = await handle.reopen();
    let askedAgain = 0;
    expect(
      await reopened.ensure(request, async () => {
        askedAgain += 1;
        return true;
      }),
    ).toBe(false);
    expect(askedAgain).toBe(0);
  });
});
