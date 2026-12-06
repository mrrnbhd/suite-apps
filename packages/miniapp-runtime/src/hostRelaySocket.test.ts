import { describe, expect, it } from "vitest";
import { RelayPinError } from "./core.js";

import { createHostRelaySocketFactory } from "./hostRelaySocket.js";
import type { RelayConnection, RelayConnectOptions, RelayService } from "./services.js";

function fakeRelay(options: { readonly refuse?: string } = {}): {
  readonly relay: RelayService;
  readonly sent: Uint8Array[];
  readonly connects: RelayConnectOptions[];
  deliver(frame: Uint8Array): void;
  close(): void;
} {
  const sent: Uint8Array[] = [];
  const connects: RelayConnectOptions[] = [];
  let frameListener: ((frame: Uint8Array) => void) | null = null;
  let closeListener: ((reason: string) => void) | null = null;

  const relay: RelayService = {
    async connect(request): Promise<RelayConnection> {
      connects.push(request);
      if (options.refuse !== undefined) throw new Error(options.refuse);
      return {
        async send(frame) {
          sent.push(new Uint8Array(frame));
        },
        onFrame(listener) {
          frameListener = listener;
          return () => {
            frameListener = null;
          };
        },
        onClose(listener) {
          closeListener = listener;
          return () => {
            closeListener = null;
          };
        },
        async close() {
          closeListener?.("closed");
        },
      };
    },
  };

  return {
    relay,
    sent,
    connects,
    deliver(frame) {
      frameListener?.(frame);
    },
    close() {
      closeListener?.("closed");
    },
  };
}

function opened(socket: ReturnType<ReturnType<typeof createHostRelaySocketFactory>>) {
  return new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve());
    socket.addEventListener("error", (event) => reject(event.error));
  });
}

describe("the superapp relay as a WebSocket", () => {
  it("forwards bytes both ways and reports the host's close", async () => {
    const host = fakeRelay();
    const socket = createHostRelaySocketFactory({ relay: host.relay, fingerprint: null })(
      "ws://127.0.0.1:8787/sync",
    );
    await opened(socket);

    const frames: string[] = [];
    let closed = false;
    socket.addEventListener("message", (event) => frames.push(String(event.data)));
    socket.addEventListener("close", () => {
      closed = true;
    });

    socket.send("a sealed frame");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(host.sent).toHaveLength(1);
    expect(new TextDecoder().decode(host.sent[0])).toBe("a sealed frame");

    host.deliver(new TextEncoder().encode('{"type":"joined"}'));
    expect(frames).toEqual(['{"type":"joined"}']);

    host.close();
    expect(closed).toBe(true);
  });

  it("hands the host the certificate pin it was given", async () => {
    const host = fakeRelay();
    const socket = createHostRelaySocketFactory({
      relay: host.relay,
      fingerprint: "ab".repeat(32),
    })("wss://relay.example/sync");
    await opened(socket);
    expect(host.connects[0]?.certificateSha256).toBe("ab".repeat(32));
  });

  it("turns a missing relay capability into a final refusal, not a retry", async () => {
    const host = fakeRelay({ refuse: "the relay capability is not enabled for this pack" });
    const socket = createHostRelaySocketFactory({ relay: host.relay, fingerprint: null })(
      "ws://127.0.0.1:8787/sync",
    );

    const failure = await new Promise<Error>((resolve) => {
      socket.addEventListener("error", (event) => resolve(event.error ?? new Error("no error")));
    });

    expect(failure).toBeInstanceOf(RelayPinError);
    expect(failure.message).toMatch(/relay capability/u);
  });
});

describe("the adapter before the host answers", () => {
  it("queues sends until the host has opened the connection", async () => {
    const sent: Uint8Array[] = [];
    const waiting: { resolve?: (connection: RelayConnection) => void } = {};
    const relay: RelayService = {
      connect(): Promise<RelayConnection> {
        return new Promise((resolve) => {
          waiting.resolve = resolve;
        });
      },
    };
    const socket = createHostRelaySocketFactory({ relay, fingerprint: null })(
      "ws://127.0.0.1:8787/sync",
    );
    socket.send("sent before open");
    expect(sent).toHaveLength(0);

    waiting.resolve?.({
      async send(frame) {
        sent.push(new Uint8Array(frame));
      },
      onFrame() {
        return () => undefined;
      },
      onClose() {
        return () => undefined;
      },
      async close() {
        return;
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sent).toHaveLength(1);
    expect(new TextDecoder().decode(sent[0])).toBe("sent before open");
  });

  it("delivers queued sends in the order they were written, not the order they drained", async () => {
    // The queue is the reason the adapter is correct: a caller may publish several
    // frames before the host answers, and the relay's ordering is what makes a
    // join, an invite and an update mean the same thing on the other device.
    const sent: Uint8Array[] = [];
    const waiting: { resolve?: (connection: RelayConnection) => void } = {};
    const relay: RelayService = {
      connect(): Promise<RelayConnection> {
        return new Promise((resolve) => {
          waiting.resolve = resolve;
        });
      },
    };
    const socket = createHostRelaySocketFactory({ relay, fingerprint: null })(
      "ws://127.0.0.1:8787/sync",
    );
    socket.send("first");
    socket.send("second");
    socket.send("third");

    waiting.resolve?.({
      async send(frame) {
        sent.push(new Uint8Array(frame));
      },
      onFrame() {
        return () => undefined;
      },
      onClose() {
        return () => undefined;
      },
      async close() {
        return;
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sent.map((frame) => new TextDecoder().decode(frame))).toEqual([
      "first",
      "second",
      "third",
    ]);
  });

  it("does not throw when a frame is sent before the host answers", () => {
    // The drift this settles: Canvas's copy threw `the relay connection is not
    // open`, Planner's queued. The socket is built synchronously and `relay.connect`
    // is a promise, so a throw would make the first frame depend on a scheduling
    // accident. Sending before the connection is a value, not an exception.
    const relay: RelayService = {
      connect(): Promise<RelayConnection> {
        return new Promise(() => undefined);
      },
    };
    const socket = createHostRelaySocketFactory({ relay, fingerprint: null })(
      "ws://127.0.0.1:8787/sync",
    );
    expect(() => socket.send("early")).not.toThrow();
  });

  it("drops what was queued when the socket is closed before the host answers", async () => {
    // A frame queued for a socket the caller has since closed is already lost: the
    // connection is closed on arrival, and nothing should be sent on it. The queue
    // is cleared rather than drained into a dead socket.
    const sent: Uint8Array[] = [];
    let closed = false;
    const waiting: { resolve?: (connection: RelayConnection) => void } = {};
    const relay: RelayService = {
      connect(): Promise<RelayConnection> {
        return new Promise((resolve) => {
          waiting.resolve = resolve;
        });
      },
    };
    const socket = createHostRelaySocketFactory({ relay, fingerprint: null })(
      "ws://127.0.0.1:8787/sync",
    );
    socket.send("dropped");
    socket.close();

    waiting.resolve?.({
      async send(frame) {
        sent.push(new Uint8Array(frame));
      },
      onFrame() {
        return () => undefined;
      },
      onClose() {
        return () => undefined;
      },
      async close() {
        closed = true;
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(closed).toBe(true);
    expect(sent).toHaveLength(0);
  });

  it("closes a connection the caller abandoned before it opened", async () => {
    let closed = false;
    const waiting: { resolve?: (connection: RelayConnection) => void } = {};
    const relay: RelayService = {
      connect(): Promise<RelayConnection> {
        return new Promise((resolve) => {
          waiting.resolve = resolve;
        });
      },
    };
    const socket = createHostRelaySocketFactory({ relay, fingerprint: null })(
      "ws://127.0.0.1:8787/sync",
    );
    socket.close();
    waiting.resolve?.({
      async send() {
        return;
      },
      onFrame() {
        return () => undefined;
      },
      onClose() {
        return () => undefined;
      },
      async close() {
        closed = true;
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(closed).toBe(true);
  });
});
