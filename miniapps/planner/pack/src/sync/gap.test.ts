import { describe, expect, it } from "@effect/vitest";
import fc from "fast-check";
import type { RelayWebSocket, RelayWebSocketFactory } from "@suite/sync";

import { createGapObservingFactory, gapFrom } from "./gap";

function fakeSocket(): {
  factory: RelayWebSocketFactory;
  deliver(text: string): void;
  messages: unknown[];
} {
  const listeners: Array<(event: { data: unknown }) => void> = [];
  const messages: unknown[] = [];
  const socket = {
    send: () => undefined,
    close: () => undefined,
    addEventListener(type: string, listener: never) {
      if (type === "message") listeners.push(listener as (event: { data: unknown }) => void);
    },
  } as RelayWebSocket;
  return {
    factory: () => socket,
    deliver(text) {
      for (const listener of listeners) listener({ data: text });
    },
    messages,
  };
}

describe("retention gaps", () => {
  it("names the first frame the relay can no longer serve", () => {
    expect(gapFrom(null, undefined)).toBeNull();
    expect(gapFrom(null, 0)).toBeNull();
    expect(gapFrom(null, 3)).toEqual({ missingFrom: 0, oldestIndex: 3 });
    expect(gapFrom(2, 3)).toBeNull();
    expect(gapFrom(2, 5)).toEqual({ missingFrom: 3, oldestIndex: 5 });
  });

  it("is monotone: a newer cursor never invents a gap the older one did not have", () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 1_000 }),
        fc.nat({ max: 1_000 }),
        fc.nat({ max: 32 }),
        (cursor, oldestIndex, ahead) => {
          const older = gapFrom(cursor, oldestIndex);
          const newer = gapFrom(cursor + ahead, oldestIndex);
          if (older === null) return true;
          return newer === null || newer.oldestIndex >= older.oldestIndex;
        },
      ),
    );
  });

  it("reports the gap from the relay's joined greeting once", async () => {
    const base = fakeSocket();
    const gaps: Array<{ missingFrom: number; oldestIndex: number }> = [];
    const factory = createGapObservingFactory({
      base: base.factory,
      cursor: async () => 2,
      onGap: (gap) => gaps.push(gap),
    });
    const socket = factory("ws://127.0.0.1:8787/sync");
    const seen: unknown[] = [];
    socket.addEventListener("message", (event) => seen.push(event.data));

    base.deliver(
      JSON.stringify({
        type: "joined",
        protocolVersion: 4,
        workspaceId: "a".repeat(64),
        newestEpoch: 1,
        frames: 10,
        oldestIndex: 7,
        members: [],
      }),
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(gaps).toEqual([{ missingFrom: 3, oldestIndex: 7 }]);
    expect(seen).toHaveLength(1);
  });
});
