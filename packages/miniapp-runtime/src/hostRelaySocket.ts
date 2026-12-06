import type { RelayWebSocket, RelayWebSocketFactory } from "@suite/sync";

import { RelayPinError } from "./core.js";
import type { RelayService } from "./services.js";

/**
 * The superapp's relay service as the WebSocket the protocol expects.
 *
 * The relay protocol speaks JSON text; the opaque-frame service carries bytes and
 * opens the connection for the miniapp. This module is the whole translation:
 * text out, bytes in, a close passed through, and a refusal named for what it is.
 *
 * It is the one adapter every opaque-frame host needs — Canvas and Planner both
 * hand-rolled it before this — so it lives beside the lifecycle rather than in an
 * app. The socket is built synchronously because `createRelayClient` constructs one
 * before it awaits anything; `relay.connect` is not, so sends wait in order until
 * the host's connection resolves.
 *
 * **A send before the host answers queues; it never throws.** That is the one
 * point the two hand-rolled copies disagreed on: Canvas's threw
 * `"the relay connection is not open"`, Planner's queued. Queueing is correct
 * because the socket is built synchronously and `relay.connect` is a promise, so
 * every caller's first frame — the client's own `join`, a presence beat, an
 * update published in the same tick the connection was asked for — would
 * otherwise depend on whether the host happened to resolve before it. A queued
 * frame is drained in order once the connection opens; a closed socket drops
 * what was queued, because a frame for a socket nobody holds is already lost.
 */
export interface HostRelaySocketOptions {
  readonly relay: RelayService;
  /** The certificate a `wss://` connection must present, or null for loopback. */
  readonly fingerprint: string | null;
}

type OpenListener = () => void;
type MessageListener = (event: { data: unknown }) => void;
type CloseListener = () => void;
type ErrorListener = (event: { error?: Error }) => void;

interface Listeners {
  readonly open: OpenListener[];
  readonly message: MessageListener[];
  readonly close: CloseListener[];
  readonly error: ErrorListener[];
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function createHostRelaySocketFactory(
  options: HostRelaySocketOptions,
): RelayWebSocketFactory {
  return (url) => connect(options, url);
}

function connect(options: HostRelaySocketOptions, url: string): RelayWebSocket {
  const listeners: Listeners = { open: [], message: [], close: [], error: [] };
  const queue: string[] = [];
  let connection: Awaited<ReturnType<RelayService["connect"]>> | null = null;
  let ready = false;
  let closed = false;
  let closeEmitted = false;

  const emitError = (error: Error): void => {
    for (const listener of listeners.error) listener({ error });
  };
  const emitClose = (): void => {
    if (closeEmitted) return;
    closeEmitted = true;
    for (const listener of listeners.close) listener();
  };
  const sendFailure = (cause: unknown): void => {
    emitError(cause instanceof Error ? cause : new Error(String(cause)));
  };
  const drain = (opened: Awaited<ReturnType<RelayService["connect"]>>): void => {
    while (queue.length > 0) {
      const next = queue.shift();
      if (next === undefined) continue;
      void opened.send(encoder.encode(next)).then(undefined, sendFailure);
    }
  };

  void options.relay
    .connect({
      url,
      ...(options.fingerprint === null ? {} : { certificateSha256: options.fingerprint }),
    })
    .then(
      (opened) => {
        // A caller that closed while the host was still opening must not leave it behind.
        if (closed) {
          void opened.close();
          return;
        }
        connection = opened;
        opened.onFrame((frame) => {
          if (closed) return;
          const data = decoder.decode(frame);
          for (const listener of listeners.message) listener({ data });
        });
        opened.onClose(() => {
          if (closed) return;
          closed = true;
          emitClose();
        });
        ready = true;
        drain(opened);
        for (const listener of listeners.open) listener();
      },
      (cause: unknown) => {
        if (closed) return;
        emitError(refusal(cause));
        closed = true;
        emitClose();
      },
    );

  return {
    send(data: string) {
      if (closed) return;
      if (!ready || connection === null) {
        queue.push(data);
        return;
      }
      void connection.send(encoder.encode(data)).then(undefined, sendFailure);
    },
    close() {
      if (closed) return;
      closed = true;
      queue.length = 0;
      void connection?.close();
      emitClose();
    },
    addEventListener(type: "open" | "message" | "close" | "error", listener: never) {
      switch (type) {
        case "open":
          listeners.open.push(listener as OpenListener);
          if (ready) queueMicrotask(() => (listener as OpenListener)());
          return;
        case "message":
          listeners.message.push(listener as MessageListener);
          return;
        case "close":
          listeners.close.push(listener as CloseListener);
          if (closed) queueMicrotask(() => (listener as CloseListener)());
          return;
        case "error":
          listeners.error.push(listener as ErrorListener);
          return;
      }
    },
  } as RelayWebSocket;
}

/**
 * Name a host refusal for what it is.
 *
 * A capability that was not granted, a certificate that did not match and a tab
 * that already holds as many connections as it may are decisions, not a relay that
 * went quiet: the lifecycle must publish `refused` with the host's sentence rather
 * than retry something that cannot work. Anything else keeps its own words and is
 * retried.
 */
function refusal(cause: unknown): Error {
  const message =
    cause instanceof Error && cause.message.length > 0
      ? cause.message
      : "the host could not open the relay connection";
  return /capabilit|certificate|fingerprint|malformed|only to this host|as many relay connections/iu.test(
    message,
  )
    ? new RelayPinError(message)
    : cause instanceof Error
      ? cause
      : new Error(message);
}
