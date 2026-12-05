import { Effect, Option } from "effect";
import {
  parseHostMessage,
  type RelayWebSocket,
  type RelayWebSocketFactory,
} from "@suite/sync";

export interface ObservedGap {
  readonly missingFrom: number;
  readonly oldestIndex: number;
}

export interface GapSocketOptions {
  readonly base: RelayWebSocketFactory;
  /** The durable cursor, read when the relay greets this device. */
  readonly cursor: () => Promise<number | null>;
  readonly onGap: (gap: ObservedGap) => void;
}

/** Parse one text message without letting a malformed one throw through a socket callback. */
function parseText(text: string): unknown {
  const parsed = Effect.runSync(
    Effect.option(
      Effect.try({
        try: (): unknown => JSON.parse(text),
        catch: () => null,
      }),
    ),
  );
  return Option.isNone(parsed) ? null : parsed.value;
}

/**
 * A relay socket that also notices a retention gap.
 *
 * The shared lifecycle requests a catch-up from the durable cursor, which is the
 * right answer while the relay still holds what the device missed. When the
 * relay's oldest position is beyond the cursor, the missing frame can never be
 * fetched; the lifecycle cannot say that, so this wrapper reads the `joined`
 * greeting and reports it to Chat.
 *
 * It is a wrapper, not a second socket: every listener is registered here and the
 * base socket is only read once, so the lifecycle still owns the connection.
 */
export function createGapObservingFactory(options: GapSocketOptions): RelayWebSocketFactory {
  return (url) => {
    const base = options.base(url);
    const open: Array<() => void> = [];
    const message: Array<(event: { data: unknown }) => void> = [];
    const close: Array<() => void> = [];
    const error: Array<(event: { error?: Error }) => void> = [];

    const inspect = (text: string): void => {
      const greeting = parseHostMessage(parseText(text));
      if (greeting === null || greeting.type !== "joined") return;
      const oldestIndex = greeting.oldestIndex;
      if (oldestIndex === undefined) return;
      void Effect.runPromise(
        Effect.gen(function* () {
          const cursor = yield* Effect.option(
            Effect.tryPromise({
              try: () => options.cursor(),
              catch: () => null,
            }),
          );
          const last = Option.isNone(cursor) ? null : cursor.value;
          const missingFrom = last === null ? 0 : last + 1;
          if (missingFrom < oldestIndex) options.onGap({ missingFrom, oldestIndex });
        }),
      );
    };

    base.addEventListener("open", () => {
      for (const listener of open) listener();
    });
    base.addEventListener("message", (event) => {
      inspect(String(event.data));
      for (const listener of message) listener(event);
    });
    base.addEventListener("close", () => {
      for (const listener of close) listener();
    });
    base.addEventListener("error", (event) => {
      for (const listener of error) listener(event);
    });

    return {
      send: (data: string) => base.send(data),
      close: () => base.close(),
      addEventListener(type: string, listener: never) {
        switch (type) {
          case "open":
            open.push(listener as () => void);
            return;
          case "message":
            message.push(listener as (event: { data: unknown }) => void);
            return;
          case "close":
            close.push(listener as () => void);
            return;
          case "error":
            error.push(listener as (event: { error?: Error }) => void);
            return;
        }
      },
    } as RelayWebSocket;
  };
}
