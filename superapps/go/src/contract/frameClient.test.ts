import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FRAME_PROTOCOL, type FrameEnvelope } from "./frame.js";
import { createFrameSuperapp } from "./frameClient.js";

/**
 * What a miniapp actually asks the shell for.
 *
 * These tests exist because of a shipped bug: `documents.list()` took a `moduleId` and dropped it
 * on the way to the wire, so a miniapp asking for its own documents received every domain's. A caller
 * then opened the first one and got somebody else's file. The type was right; the wire was not, and
 * neither the miniapp nor the shell could see it from their own side.
 */

type Listener = (event: { data: unknown }) => void;

let listeners: Set<Listener>;
let sent: FrameEnvelope[];

beforeEach(() => {
  listeners = new Set();
  sent = [];
  // Node has no `globalThis.addEventListener`, and the client installs its reply listener there.
  (globalThis as unknown as { addEventListener: unknown }).addEventListener = (
    _type: string,
    listener: Listener,
  ) => listeners.add(listener);
  (globalThis as unknown as { removeEventListener: unknown }).removeEventListener = (
    _type: string,
    listener: Listener,
  ) => listeners.delete(listener);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "addEventListener");
  Reflect.deleteProperty(globalThis, "removeEventListener");
});

/** Answer the next request the way the shell would. */
function answerWith(value: unknown): void {
  const last = sent.at(-1);
  if (last === undefined) throw new Error("nothing was sent");
  const reply = { protocol: FRAME_PROTOCOL, id: last.id, ok: true, value };
  // Delivered on the next turn, as a real `postMessage` would be.
  queueMicrotask(() => {
    for (const listener of listeners) listener({ data: reply });
  });
}

function frameSuperapp(requestTimeoutMs?: number) {
  const parent = {
    postMessage: (envelope: FrameEnvelope) => {
      sent.push(envelope);
    },
  } as unknown as Window;
  return createFrameSuperapp({
    moduleId: "planner",
    parent,
    ...(requestTimeoutMs === undefined ? {} : { requestTimeoutMs }),
  });
}

describe("the miniapp's half of the frame bridge", () => {
  it("carries the module id when a miniapp asks for one domain's documents", async () => {
    const superapp = frameSuperapp();
    const pending = superapp.documents.list("planner");
    await Promise.resolve();
    answerWith([]);
    await pending;

    expect(sent.at(-1)?.request).toEqual({ method: "documents.list", moduleId: "planner" });
  });

  it("omits the module id for the recents query, which spans domains", async () => {
    const superapp = frameSuperapp();
    const pending = superapp.documents.list();
    await Promise.resolve();
    answerWith([]);
    await pending;

    expect(sent.at(-1)?.request).toEqual({ method: "documents.list" });
  });

  it("hands back document bytes as a Uint8Array, not a base64 string (#149)", async () => {
    const superapp = frameSuperapp();
    const pending = superapp.documents.open("doc-1");
    await Promise.resolve();
    answerWith({
      id: "doc-1",
      moduleId: "planner",
      bytes: new TextEncoder().encode("hello"),
    });
    const record = await pending;

    expect(record?.bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(record?.bytes)).toBe("hello");
  });

  it("refuses a string document reply instead of decoding it as base64", async () => {
    const superapp = frameSuperapp();
    const pending = superapp.documents.open("doc-1");
    await Promise.resolve();
    answerWith({ id: "doc-1", moduleId: "planner", bytes: "aGVsbG8=" });

    await expect(pending).rejects.toThrow(/not a Uint8Array/u);
  });

  it("sends document bytes in the envelope and leaves payload for files", async () => {
    const superapp = frameSuperapp();
    const bytes = new TextEncoder().encode("snapshot");
    const pending = superapp.documents.save("doc-1", { bytes });
    await Promise.resolve();
    answerWith({ id: "doc-1", moduleId: "planner", name: "p.planner", title: "p", savedAt: 1 });
    await pending;

    const sentEnvelope = sent.at(-1);
    expect(sentEnvelope?.bytes).toBeInstanceOf(Uint8Array);
    expect(sentEnvelope?.payload).toBeUndefined();
    expect(new TextDecoder().decode(sentEnvelope?.bytes)).toBe("snapshot");
    // The caller's buffer is not detached by the transfer.
    expect(new TextDecoder().decode(bytes)).toBe("snapshot");
  });
});

describe("a request the shell never answers", () => {
  it("is rejected, rather than waiting forever", async () => {
    // Requests are serialised through one chain, so an unanswered one used to stall every later
    // request including the debounced save. A reply is dropped when the frame's window is gone,
    // which makes this reachable rather than theoretical.
    const superapp = frameSuperapp(20);
    await expect(superapp.documents.list("planner")).rejects.toThrow(
      /did not answer documents\.list/u,
    );
  });

  it("names the method, so a log says which call hung", async () => {
    const superapp = frameSuperapp(20);
    // `moduleId` is in the type because the superapp surface carries it, and the bridge drops it on the
    // way out: the shell already knows which module it is serving.
    await expect(
      superapp.documents.create({ moduleId: "planner", name: "Planner.planner" }),
    ).rejects.toThrow(/documents\.create/u);
  });

  it("lets the queue continue after one request fails", async () => {
    const superapp = frameSuperapp(20);
    const stalled = superapp.documents.list("planner");
    // Answer the *second* request while the first is still waiting, then let the first expire.
    const recovered = superapp.storage.get("k").then(
      (value) => `resolved:${String(value)}`,
      (error: Error) => `rejected:${error.message}`,
    );
    await expect(stalled).rejects.toThrow(/did not answer/u);
    await Promise.resolve();
    const next = sent.at(-1);
    if (next === undefined) throw new Error("nothing was sent");
    queueMicrotask(() => {
      for (const listener of listeners) {
        listener({ data: { protocol: FRAME_PROTOCOL, id: next.id, ok: true, value: "v" } });
      }
    });
    // The chain recovers: the next request is answered normally.
    expect(await recovered).toBe("resolved:v");
  });

  it("rejects everything pending when the module is released", async () => {
    const superapp = frameSuperapp(10_000);
    const pendingCall = superapp.documents.list("planner");
    await Promise.resolve();
    superapp.dispose();
    await expect(pendingCall).rejects.toThrow(/released this module/u);
  });
});

describe("the shell's flush boundary", () => {
  it("runs every flush listener and answers the shell before tearing the frame down", async () => {
    const superapp = frameSuperapp();
    const order: string[] = [];
    superapp.onFlush(async () => {
      await Promise.resolve();
      order.push("first");
    });
    superapp.onFlush(() => {
      order.push("second");
    });

    for (const listener of listeners) {
      listener({ data: { protocol: FRAME_PROTOCOL, id: -3, control: "flush" } });
    }
    // Let both handlers settle before looking at the reply.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(order).toEqual(["first", "second"]);
    expect(sent.at(-1)).toMatchObject({ protocol: FRAME_PROTOCOL, id: -3, ok: true });
  });

  it("answers a failure rather than leaving the shell waiting", async () => {
    const superapp = frameSuperapp();
    superapp.onFlush(() => {
      throw new Error("disk full");
    });

    for (const listener of listeners) {
      listener({ data: { protocol: FRAME_PROTOCOL, id: -4, control: "flush" } });
    }
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sent.at(-1)).toMatchObject({
      protocol: FRAME_PROTOCOL,
      id: -4,
      ok: false,
      message: "disk full",
    });
  });
});
