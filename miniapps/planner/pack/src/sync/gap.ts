import { Result } from "effect";
import { parseHostMessage, type RelayWebSocket, type RelayWebSocketFactory } from "@suite/sync";

/**
 * A retention gap: frames this device missed that the relay no longer keeps.
 *
 * The lifecycle asks for a catch-up from the durable cursor, which is right while
 * the relay still holds what was missed. When the relay's oldest position is past
 * the cursor, the missing frames can never be fetched. The socket wrapper reads the
 * `joined` greeting and reports that once, so Planner can say so instead of letting
 * the lifecycle ask for frames that cannot be applied.
 */
export interface PlannerGap {
  readonly missingFrom: number;
  readonly oldestIndex: number;
}

export interface GapObservingOptions {
  readonly base: RelayWebSocketFactory;
  /** The durable cursor, read when the relay greets this device. */
  readonly cursor: () => Promise<number | null>;
  readonly onGap: (gap: PlannerGap) => void;
}

/**
 * The frame the next catch-up would need, or null when the relay still holds it.
 *
 * `null` is a device that has applied nothing; its first needed frame is 0. A gap
 * exists only when the relay's oldest surviving frame is newer than that.
 */
export function gapFrom(cursor: number | null, oldestIndex: number | undefined): PlannerGap | null {
  if (oldestIndex === undefined) return null;
  const missingFrom = cursor === null ? 0 : cursor + 1;
  return missingFrom < oldestIndex ? { missingFrom, oldestIndex } : null;
}

function parseText(text: string): unknown {
  const parsed = Result.try({
    try: (): unknown => JSON.parse(text),
    catch: () => null,
  });
  return Result.isFailure(parsed) ? null : parsed.success;
}

/**
 * A relay socket that also notices a retention gap.
 *
 * It is a wrapper, not a second socket: every listener is registered here and the
 * base socket is only read once, so the lifecycle still owns the connection.
 */
export function createGapObservingFactory(options: GapObservingOptions): RelayWebSocketFactory {
  return (url) => {
    const base = options.base(url);
    const open: Array<() => void> = [];
    const message: Array<(event: { data: unknown }) => void> = [];
    const close: Array<() => void> = [];
    const error: Array<(event: { error?: Error }) => void> = [];
    /** The gap already reported on this socket, so a repeated greeting is not a second event. */
    let reported: PlannerGap | null = null;

    const inspect = (text: string): void => {
      const greeting = parseHostMessage(parseText(text));
      if (greeting === null || greeting.type !== "joined") return;
      const oldestIndex = greeting.oldestIndex;
      void options.cursor().then((cursor) => {
        const next = gapFrom(cursor, oldestIndex);
        if (next === null) return;
        if (reported !== null && reported.missingFrom === next.missingFrom) return;
        reported = next;
        options.onGap(next);
      }, () => undefined);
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

/** What a person sees when the relay cannot supply the frames this device missed. */
export const GAP_MESSAGE =
  "This device was away longer than the relay keeps changes, so the missing history can no longer arrive through it. " +
  "Open a copy of this workspace from a device that has it, or start again from this device's file.";
