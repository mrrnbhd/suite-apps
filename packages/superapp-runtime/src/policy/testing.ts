import type { MiniappCapability } from "@suite/miniapp/capabilities";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type ConsentCopy,
  ConsentDeniedError,
  ConsentRecord,
  type ConsentRequest,
  type ConsentStorage,
  consentTierFor,
  TOKEN_LIFETIME_MS,
} from "./consent.js";

/**
 * The rules, once, run against every superapp's adapter.
 *
 * A superapp test names its own storage — the desktop's JSON file, Go's key-value
 * store — and this suite opens the record through it. That is the point of the
 * package: the assertions below are the same rules under both platforms, and a
 * superapp that cannot pass them has an adapter bug rather than its own consent
 * policy.
 */

export interface ConsentHarnessOptions {
  readonly now?: () => number;
  readonly tokenLifetime?: number;
}

export interface ConsentHandle {
  readonly record: ConsentRecord;
  /** What the superapp's storage holds now, as the policy wrote it. */
  read(): Promise<string | null>;
  /** Open the same storage again, as a restart does. */
  reopen(options?: ConsentHarnessOptions): Promise<ConsentRecord>;
  /** Whether the superapp moved a malformed record aside while opening. */
  quarantined(): Promise<boolean>;
}

export interface ConsentHarness {
  /** The adapter under test, named for the report. */
  readonly name: string;
  /** The superapp's refusal sentence for a remembered `recents` denial. */
  readonly denialSentence: string;
  /** Prepare fresh, empty storage. */
  setUp(): Promise<void>;
  /** Release the storage's resources. */
  tearDown(): Promise<void>;
  /** Open a record over the fresh storage, preloaded with `raw` when given. */
  open(raw?: string | null, options?: ConsentHarnessOptions): Promise<ConsentHandle>;
}

function request(overrides: Partial<ConsentRequest> = {}): ConsentRequest {
  return {
    publisherId: "suite",
    miniappId: "canvas",
    version: "1.0.0",
    capability: "recents",
    reason: "read the superapp's recent-files list",
    ...overrides,
  };
}

function answers(values: readonly boolean[]): () => Promise<boolean> {
  let index = 0;
  return async () => {
    const value = values[index] ?? values[values.length - 1] ?? false;
    index += 1;
    return value;
  };
}

function noNowFn(): () => number {
  return () => Date.now();
}

/** Register the policy suite against one superapp's adapters. */
export function describeConsentRecord(harness: ConsentHarness): void {
  describe(harness.name, () => {
    beforeEach(async () => {
      await harness.setUp();
    });

    afterEach(async () => {
      await harness.tearDown();
    });

    // spec: S4.2
    it("records install-tier capabilities from the install confirmation and leaves the others unasked", async () => {
      const handle = await harness.open();
      await handle.record.recordInstall({
        miniapp: { publisherId: "suite", miniappId: "canvas", version: "1.0.0" },
        capabilities: ["documents", "files", "recents", "notifications"],
        at: 900,
      });

      expect(handle.record.state(request({ capability: "documents" }))).toBe("granted");
      expect(handle.record.entryFor(request({ capability: "documents" }))?.source).toBe("install");
      // A first-use capability is not answered by installing; it is asked where used.
      expect(handle.record.state(request())).toBe("unanswered");
      expect(handle.record.state(request({ capability: "notifications" }))).toBe("unanswered");
    });

    // spec: S4.3
    it("records what was shown, the answer and when, and survives a reopen", async () => {
      const handle = await harness.open(null, { now: () => 1_000 });

      expect(await handle.record.ensure(request(), answers([true]))).toBe(true);

      const written = JSON.parse((await handle.read()) ?? "{}") as {
        version: number;
        entries: readonly Record<string, unknown>[];
      };
      expect(written.version).toBe(1);
      expect(written.entries).toHaveLength(1);
      expect(written.entries[0]).toMatchObject({
        publisherId: "suite",
        miniappId: "canvas",
        version: "1.0.0",
        capability: "recents",
        tier: "first-use",
        reason: "read the superapp's recent-files list",
        answer: "granted",
        shownAt: 1_000,
        answeredAt: 1_000,
        expiresAt: null,
        source: "asked",
      });

      const reopened = await handle.reopen();
      let askedAgain = false;
      const secondAsk = async (): Promise<boolean> => {
        askedAgain = true;
        return true;
      };
      expect(await reopened.ensure(request(), secondAsk)).toBe(true);
      expect(askedAgain).toBe(false);
    });

    // spec: S4.2
    it("remembers a first-use denial as an entry and never asks again", async () => {
      const handle = await harness.open();

      expect(await handle.record.ensure(request(), answers([false]))).toBe(false);
      expect(handle.record.state(request())).toBe("denied");

      const reopened = await handle.reopen();
      let asked = 0;
      const second = async (): Promise<boolean> => {
        asked += 1;
        return true;
      };
      expect(await reopened.ensure(request(), second)).toBe(false);
      expect(asked).toBe(0);
      expect(reopened.entryFor(request())?.answer).toBe("denied");
    });

    // spec: S4.2
    it("allows an install-tier capability recorded at install without asking", async () => {
      const handle = await harness.open();
      await handle.record.recordInstall({
        miniapp: { publisherId: "suite", miniappId: "canvas", version: "1.0.0" },
        capabilities: ["documents"],
        at: 900,
      });

      let asked = 0;
      const ask = async (): Promise<boolean> => {
        asked += 1;
        return false;
      };

      expect(await handle.record.ensure(request({ capability: "documents" }), ask)).toBe(true);
      expect(asked).toBe(0);
      expect(handle.record.entryFor(request({ capability: "documents" }))?.source).toBe("install");
    });

    // spec: S4.2
    it("asks once for an unrecorded install-tier capability and remembers the grant", async () => {
      const handle = await harness.open(null, { now: () => 1_000 });
      const relay = request({ capability: "relay", reason: "use the relay" });
      let asked = 0;
      const ask = async (): Promise<boolean> => {
        asked += 1;
        return true;
      };

      expect(await handle.record.ensure(relay, ask)).toBe(true);
      expect(asked).toBe(1);
      expect(handle.record.entryFor(relay)).toMatchObject({
        tier: "install",
        answer: "granted",
        source: "asked",
        shownAt: 1_000,
        answeredAt: 1_000,
        expiresAt: null,
      });

      const reopened = await handle.reopen();
      let askedAgain = 0;
      expect(
        await reopened.ensure(relay, async () => {
          askedAgain += 1;
          return false;
        }),
      ).toBe(true);
      expect(askedAgain).toBe(0);
    });

    // spec: S4.2
    it("remembers an install-tier denial and blocks every later use", async () => {
      const handle = await harness.open();
      const commands = request({ capability: "commands", reason: "run commands" });
      let asked = 0;

      expect(
        await handle.record.ensure(commands, async () => {
          asked += 1;
          return false;
        }),
      ).toBe(false);
      expect(asked).toBe(1);
      expect(handle.record.state(commands)).toBe("denied");
      expect(handle.record.entryFor(commands)?.tier).toBe("install");

      const reopened = await handle.reopen();
      let askedAgain = 0;
      expect(
        await reopened.ensure(commands, async () => {
          askedAgain += 1;
          return true;
        }),
      ).toBe(false);
      expect(askedAgain).toBe(0);
    });

    // spec: S4.2
    it("asks every use and records the latest answer", async () => {
      let now = 1_000;
      const handle = await harness.open(null, { now: () => now });
      const ask = answers([true, false]);
      // The media family is in the tier table but not yet served, so this
      // reaches the every-use rule deliberately.
      const camera = request({ capability: "media.camera" as MiniappCapability });

      expect(await handle.record.ensure(camera, ask)).toBe(true);
      now = 2_000;
      expect(await handle.record.ensure(camera, ask)).toBe(false);
      expect(handle.record.state(camera)).toBe("denied");
      expect(handle.record.entryFor(camera)?.tier).toBe("every-use");
      expect(handle.record.entryFor(camera)?.answeredAt).toBe(2_000);
      expect(handle.record.entries()).toHaveLength(1);
    });

    // spec: S4.2
    it("expires a token grant and asks again at the next use", async () => {
      let now = 1_000;
      const handle = await harness.open(null, { now: () => now });
      const notifications = request({ capability: "notifications" });
      const ask = answers([true, true]);

      expect(await handle.record.ensure(notifications, ask)).toBe(true);
      const entry = handle.record.entryFor(notifications);
      expect(entry?.tier).toBe("token");
      expect(entry?.expiresAt).toBe(1_000 + TOKEN_LIFETIME_MS);

      now = 1_000 + TOKEN_LIFETIME_MS - 1;
      expect(handle.record.state(notifications)).toBe("granted");

      now = 1_000 + TOKEN_LIFETIME_MS;
      expect(handle.record.state(notifications)).toBe("expired");
      expect(await handle.record.ensure(notifications, ask)).toBe(true);
      expect(handle.record.entryFor(notifications)?.answeredAt).toBe(now);
    });

    // spec: S4.3
    it("keys the answer by version, so an update pauses on a fresh question", async () => {
      const handle = await harness.open();
      const ask = answers([true, true]);

      expect(await handle.record.ensure(request(), ask)).toBe(true);
      const updated = request({ version: "1.1.0" });
      expect(handle.record.state(updated)).toBe("unanswered");
      expect(await handle.record.ensure(updated, ask)).toBe(true);
      expect(handle.record.answersFor({ publisherId: "suite", miniappId: "canvas" })).toHaveLength(
        2,
      );
    });

    // spec: S4.3
    it("gives a miniapp its own answers only, never another miniapp's or publisher's", async () => {
      const handle = await harness.open();
      const ask = answers([true]);
      await handle.record.ensure(request(), ask);
      await handle.record.ensure(request({ miniappId: "planner" }), ask);
      await handle.record.ensure(request({ publisherId: "other" }), ask);

      expect(
        handle.record
          .answersFor({ publisherId: "suite", miniappId: "canvas" })
          .map((entry) => entry.miniappId),
      ).toEqual(["canvas"]);
      expect(
        handle.record
          .answersFor({ publisherId: "other", miniappId: "canvas" })
          .map((entry) => entry.publisherId),
      ).toEqual(["other"]);
    });

    // spec: S4.3
    it("clears a miniapp's grants and refusals when the miniapp is removed", async () => {
      const handle = await harness.open();
      const ask = answers([true, false]);
      await handle.record.ensure(request(), ask);
      await handle.record.ensure(request({ capability: "notifications" }), ask);
      await handle.record.ensure(request({ miniappId: "planner" }), ask);

      await handle.record.clearForMiniapp("canvas");

      expect(handle.record.answersFor({ publisherId: "suite", miniappId: "canvas" })).toEqual([]);
      expect(handle.record.answersFor({ publisherId: "suite", miniappId: "planner" })).toHaveLength(
        1,
      );
    });

    // spec: S4.2
    it("forgets one answer only when the person deliberately asks again", async () => {
      const handle = await harness.open();
      await handle.record.ensure(request(), answers([false]));

      await handle.record.forget(request());

      expect(handle.record.state(request())).toBe("unanswered");
      expect(handle.record.entryFor(request())).toBeNull();
    });

    // spec: S4.3
    it("shows a denial and an expired token on the miniapp's card", async () => {
      let now = 1_000;
      const handle = await harness.open(null, { now: () => now });
      const ask = answers([false, true]);
      await handle.record.ensure(request({ capability: "notifications" }), ask);
      expect(
        handle.record.viewsFor({ publisherId: "suite", miniappId: "canvas", version: "1.0.0" }),
      ).toEqual([
        expect.objectContaining({ capability: "notifications", answer: "denied", tier: "token" }),
      ]);

      await handle.record.forget(request({ capability: "notifications" }));
      await handle.record.ensure(request({ capability: "notifications" }), ask);
      now += TOKEN_LIFETIME_MS;
      expect(
        handle.record.viewsFor({ publisherId: "suite", miniappId: "canvas", version: "1.0.0" }),
      ).toEqual([expect.objectContaining({ capability: "notifications", answer: "expired" })]);
    });

    it("throws the superapp's refusal sentence a miniapp can show", async () => {
      const handle = await harness.open();
      const refused = handle.record.require(request(), answers([false]));

      await expect(refused).rejects.toBeInstanceOf(ConsentDeniedError);
      await expect(handle.record.require(request(), answers([false]))).rejects.toThrow(
        harness.denialSentence,
      );
      await expect(handle.record.require(request(), answers([false]))).rejects.toMatchObject({
        capability: "recents",
      });
    });

    // spec: S4.3
    it("attaches a recents answer to the installed version and re-asks an unknown miniapp", async () => {
      const handle = await harness.open();
      const result = await handle.record.migrateLegacy({
        recents: [
          {
            containerId: "default",
            publisherId: "suite",
            miniappId: "canvas",
            state: "granted",
            askedAt: 900,
          },
          {
            containerId: "default",
            publisherId: "suite",
            miniappId: "missing",
            state: "denied",
            askedAt: 900,
          },
        ],
        notifications: null,
        installed: [{ publisherId: "suite", miniappId: "canvas", version: "1.0.0" }],
      });

      expect(result).toEqual({ recentsMapped: 1, recentsReasked: 1, notifications: "none" });
      expect(handle.record.entryFor(request())).toMatchObject({
        capability: "recents",
        tier: "first-use",
        answer: "granted",
        source: "recents-v1",
        shownAt: 900,
      });
      expect(handle.record.state(request())).toBe("granted");
    });

    // spec: S4.3
    it("does not copy the superapp-wide reminder answer onto a miniapp and re-asks instead", async () => {
      const handle = await harness.open();
      const result = await handle.record.migrateLegacy({
        recents: [],
        notifications: { state: "granted", askedAt: 900 },
        installed: [{ publisherId: "suite", miniappId: "canvas", version: "1.0.0" }],
      });

      expect(result.notifications).toBe("reasked");
      // Nothing was granted: the old answer named no miniapp, so guessing one would
      // silently re-grant every miniapp. The next use asks through the one surface.
      expect(handle.record.entries()).toEqual([]);
      expect(handle.record.state(request({ capability: "notifications" }))).toBe("unanswered");

      let asked = 0;
      const ask = async (): Promise<boolean> => {
        asked += 1;
        return true;
      };
      expect(await handle.record.ensure(request({ capability: "notifications" }), ask)).toBe(true);
      expect(asked).toBe(1);
    });

    // spec: S4.3
    it("runs the migration once, so a later deliberate denial is not overwritten", async () => {
      const handle = await harness.open();
      await handle.record.migrateLegacy({
        recents: [
          {
            containerId: "default",
            publisherId: "suite",
            miniappId: "canvas",
            state: "granted",
            askedAt: 900,
          },
        ],
        notifications: null,
        installed: [{ publisherId: "suite", miniappId: "canvas", version: "1.0.0" }],
      });
      await handle.record.forget(request());

      const reopened = await handle.reopen();
      const result = await reopened.migrateLegacy({
        recents: [
          {
            containerId: "default",
            publisherId: "suite",
            miniappId: "canvas",
            state: "granted",
            askedAt: 900,
          },
        ],
        notifications: { state: "granted", askedAt: 900 },
        installed: [{ publisherId: "suite", miniappId: "canvas", version: "1.0.0" }],
      });

      expect(result.notifications).toBe("none");
      expect(reopened.state(request())).toBe("unanswered");
      expect(reopened.entries()).toEqual([]);
    });

    it("moves a malformed record aside and asks every capability again", async () => {
      const handle = await harness.open("{not json");

      expect(await handle.quarantined()).toBe(true);
      expect(handle.record.entries()).toEqual([]);
      let asked = 0;
      expect(
        await handle.record.ensure(request({ capability: "documents" }), async () => {
          asked += 1;
          return false;
        }),
      ).toBe(false);
      expect(asked).toBe(1);
      expect(handle.record.state(request({ capability: "documents" }))).toBe("denied");
    });
  });
}

/**
 * A store that is only a map, for the package's own run.
 *
 * The superapps use this same suite against their real adapters; this one proves the
 * policy without a platform underneath it.
 */
const MEMORY_KEY = "consent";

const MEMORY_COPY: ConsentCopy = {
  reasons: {
    recents: "read the superapp's recent-files list",
    notifications: "show reminders after the app is closed",
  },
  denials: {
    recents: "Recent documents are off; this app may not read the superapp's recent list.",
  },
  denialFallback: (capability) => `${capability} is off for this app; ask again.`,
};

export function memoryConsentHarness(): ConsentHarness {
  let values = new Map<string, string>();

  return {
    name: "the in-memory store",
    denialSentence: MEMORY_COPY.denials.recents ?? "",

    async setUp() {
      values = new Map();
    },

    async tearDown() {
      values.clear();
    },

    async open(raw = null, options: ConsentHarnessOptions = {}) {
      if (raw !== null) values.set(MEMORY_KEY, raw);
      const storage: ConsentStorage = {
        read: async () => values.get(MEMORY_KEY) ?? null,
        write: async (contents) => {
          values.set(MEMORY_KEY, contents);
        },
        quarantine: async () => {
          values.set(`${MEMORY_KEY}.corrupt-${Date.now()}`, values.get(MEMORY_KEY) ?? "");
          values.delete(MEMORY_KEY);
        },
      };
      const openRecord = (next: ConsentHarnessOptions = options): Promise<ConsentRecord> =>
        ConsentRecord.open({
          storage,
          copy: MEMORY_COPY,
          clock: { now: next.now ?? noNowFn() },
          log: { warn: () => undefined },
          ...(next.tokenLifetime === undefined ? {} : { tokenLifetime: next.tokenLifetime }),
        });

      return {
        record: await openRecord(),
        read: async () => values.get(MEMORY_KEY) ?? null,
        reopen: (next) => openRecord(next),
        quarantined: async () =>
          [...values.keys()].some((key) => key.startsWith(`${MEMORY_KEY}.corrupt-`)),
      };
    },
  };
}

/** The tier table is the policy's own; no adapter changes what it says. */
export function describeConsentTiers(): void {
  describe("the consent tiers", () => {
    // spec: S4.2
    it("asks each capability a superapp serves at the tier the spec names", () => {
      expect(consentTierFor("recents")).toBe("first-use");
      expect(consentTierFor("notifications")).toBe("token");
      expect(consentTierFor("documents")).toBe("install");
      expect(consentTierFor("files")).toBe("install");
      expect(consentTierFor("network")).toBe("install");
      expect(consentTierFor("identity.miniapp")).toBe("install");
      expect(consentTierFor("unknown-capability")).toBe("first-use");
    });
  });
}
