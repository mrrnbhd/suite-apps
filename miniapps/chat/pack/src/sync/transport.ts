import type { RelayService } from "@suite/miniapp-runtime";
import { PIN_REQUIRED_MESSAGE, RelayPinError } from "@suite/miniapp-runtime/relay";
import type { RelayWebSocket, RelayWebSocketFactory } from "@suite/sync";

/**
 * The relay as a WebSocket, over the host's opaque-frame service.
 *
 * Chat's protocol speaks JSON text; the superapp forwards bytes. This adapter is
 * the only place a frame becomes bytes or bytes become a frame, and it never
 * learns a conversation id, a title or a message.
 *
 * The socket shape is synchronous because the relay client builds a socket before
 * it awaits anything. `relay.connect` is asynchronous, so frames sent while the
 * host opens are queued in order and flushed once the connection resolves.
 */
export interface HostRelaySocketOptions {
  readonly relay: RelayService | undefined;
  /** The certificate a `wss://` connection must present, read at connect time. */
  readonly pinFor: (url: string) => string | null;
}

type OpenListener = () => void;
type MessageListener = (event: { data: unknown }) => void;
type CloseListener = () => void;
type ErrorListener = (event: { error?: Error }) => void;

export function createHostRelayWebSocketFactory(
  options: HostRelaySocketOptions,
): RelayWebSocketFactory {
  return (url) => openSocket(options, url);
}

function refusal(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return /capabilit|certificate|fingerprint|malformed|only to this host/iu.test(message)
    ? new RelayPinError(message)
    : error instanceof Error
      ? error
      : new Error(message);
}

function openSocket(options: HostRelaySocketOptions, url: string): RelayWebSocket {
  const open: OpenListener[] = [];
  const message: MessageListener[] = [];
  const close: CloseListener[] = [];
  const failure: ErrorListener[] = [];
  const queue: string[] = [];
  let ready = false;
  let closed = false;
  let closeEmitted = false;
  let connection: Awaited<ReturnType<RelayService["connect"]>> | null = null;

  const emitClose = (): void => {
    if (closeEmitted) return;
    closeEmitted = true;
    for (const listener of close) listener();
  };

  const emitError = (error: Error): void => {
    for (const listener of failure) listener({ error });
  };

  const drain = (): void => {
    if (connection === null) return;
    while (queue.length > 0) {
      const next = queue.shift();
      if (next === undefined) continue;
      void connection.send(new TextEncoder().encode(next)).then(
        () => undefined,
        (error: unknown) => emitError(refusal(error)),
      );
    }
  };

  const relay = options.relay;
  if (relay === undefined) {
    queueMicrotask(() => {
      emitError(new RelayPinError("This host does not offer the relay capability."));
      emitClose();
    });
  } else {
    const pin = options.pinFor(url);
    if (/^wss:\/\//iu.test(url) && pin === null) {
      queueMicrotask(() => {
        emitError(new RelayPinError(PIN_REQUIRED_MESSAGE));
        emitClose();
      });
    } else {
      void relay
        .connect({
          url,
          ...(pin === null ? {} : { certificateSha256: pin }),
        })
        .then(
          (opened) => {
            if (closed) {
              void opened.close();
              return;
            }
            connection = opened;
            opened.onFrame((frame) => {
              if (closed) return;
              const data = new TextDecoder().decode(frame);
              for (const listener of message) listener({ data });
            });
            opened.onClose(() => {
              if (closed) return;
              closed = true;
              emitClose();
            });
            ready = true;
            drain();
            for (const listener of open) listener();
          },
          (error: unknown) => {
            if (closed) return;
            emitError(refusal(error));
            emitClose();
          },
        );
    }
  }

  return {
    send(data: string) {
      if (closed) return;
      if (!ready || connection === null) {
        queue.push(data);
        return;
      }
      void connection.send(new TextEncoder().encode(data)).then(
        () => undefined,
        (error: unknown) => emitError(refusal(error)),
      );
    },

    close() {
      if (closed) return;
      closed = true;
      queue.length = 0;
      void connection?.close().then(
        () => undefined,
        () => undefined,
      );
      emitClose();
    },

    addEventListener(type: string, listener: unknown) {
      switch (type) {
        case "open":
          open.push(listener as OpenListener);
          if (ready) queueMicrotask(() => (listener as OpenListener)());
          return;
        case "message":
          message.push(listener as MessageListener);
          return;
        case "close":
          close.push(listener as CloseListener);
          if (closed) queueMicrotask(() => (listener as CloseListener)());
          return;
        case "error":
          failure.push(listener as ErrorListener);
          return;
      }
    },
  } as RelayWebSocket;
}
