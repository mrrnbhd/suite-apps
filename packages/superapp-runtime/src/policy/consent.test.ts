import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConsentRecordError, parseConsentRecord } from "./consent.js";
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
 * The stored record's two decode rules, which are deliberately different.
 *
 * **The outer shape refuses.** A record that is not `{ version: 1, entries: [...] }`
 * is not this build's record, so opening it quarantines it and re-asks every
 * capability. The alternative — decoding it as "no answers" — is worse than a
 * question: it silently forgets a denial, and the person who said no is asked
 * again. Without this test the outer schema could be widened to `Schema.Unknown`
 * and the whole suite would still pass.
 *
 * **The inner entry drops.** One stored answer that does not decode is dropped on
 * its own, because dropping an answer costs a question while refusing the record
 * would cost every answer. Those two rules are easy to confuse, so they are
 * pinned side by side below.
 */
describe("the stored consent record", () => {
  function parseFailure(text: string): ConsentRecordError {
    return Effect.runSync(Effect.flip(parseConsentRecord(text)));
  }

  function entry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      publisherId: "suite",
      miniappId: "canvas",
      version: "1.0.0",
      capability: "notifications",
      tier: "token",
      reason: "show reminders after the app is closed",
      answer: "denied",
      shownAt: 1_000,
      answeredAt: 1_000,
      expiresAt: null,
      source: "asked",
      ...overrides,
    };
  }

  it.each([
    ["entries is not an array", '{"version":1,"entries":"nope"}'],
    ["entries is missing", '{"version":1}'],
    ["version is missing", '{"entries":[]}'],
    ["version is another number", '{"version":2,"entries":[]}'],
    ["migrations is a string", '{"version":1,"migrations":"nope","entries":[]}'],
    ["the record is an array", "[]"],
    ["the record is a string", '"a string"'],
    ["the record is null", "null"],
  ])("refuses %s as an invalid record, not as an empty one", (_name, text) => {
    const failure = parseFailure(text);
    expect(failure).toBeInstanceOf(ConsentRecordError);
    expect(failure.code).toBe("invalid-record");
  });

  it("refuses a record that is not JSON at all", () => {
    const failure = parseFailure("{ not json");
    expect(failure.code).toBe("invalid-record");
  });

  it("drops one answer that does not decode and keeps the answers around it", () => {
    const text = JSON.stringify({
      version: 1,
      entries: [
        { publisherId: "suite", miniappId: "canvas" },
        entry(),
        entry({ miniappId: "planner", capability: "recents" }),
      ],
    });

    const data = Effect.runSync(parseConsentRecord(text));

    // Two of the three survive; the malformed one cost a question, not the record.
    expect(data.entries.map((stored) => `${stored.miniappId}:${stored.capability}`)).toEqual([
      "canvas:notifications",
      "planner:recents",
    ]);
  });

  it("keeps a denial through a reopen, which is why the outer shape must refuse", () => {
    const data = Effect.runSync(
      parseConsentRecord(JSON.stringify({ version: 1, entries: [entry()] })),
    );

    const denied = data.entries.find((stored) => stored.capability === "notifications");
    expect(denied?.answer).toBe("denied");
  });

  it("reads the migration flags only from a record that has them as booleans", () => {
    const migrated = Effect.runSync(
      parseConsentRecord(
        JSON.stringify({
          version: 1,
          migrations: { recents: true, notifications: false },
          entries: [],
        }),
      ),
    );
    expect(migrated.migrations).toEqual({ recents: true, notifications: false });

    const unmigrated = Effect.runSync(parseConsentRecord('{"version":1,"entries":[]}'));
    expect(unmigrated.migrations).toEqual({ recents: false, notifications: false });
  });
});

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
