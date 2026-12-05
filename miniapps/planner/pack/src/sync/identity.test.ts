import * as ed from "@noble/ed25519";
import { encodeBase64, deriveFriendCode, friendInvitePayload, type FriendInvite } from "@suite/sync";
import type { FilesService } from "@suite/miniapp-runtime";
import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { memoryScopedFiles } from "../test/scopedFiles";
import { packStoreFiles } from "./files";
import { deviceIdFrom, loadOrCreateIdentity, resolveInvite, verifyEd25519 } from "./identity";

const workspaceId = "a".repeat(64);

function signedInvite(overrides: Record<string, unknown> = {}): FriendInvite {
  const { publicKey, secretKey } = ed.keygen();
  const body = {
    from: { deviceId: deviceIdFrom(encodeBase64(publicKey)), publicKey: encodeBase64(publicKey) },
    relay: { url: "ws://127.0.0.1:8787/sync", fingerprint: null },
    workspace: workspaceId,
    invite: "i".repeat(32),
    expiresAt: "2099-01-01T00:00:00.000Z",
    nonce: "n".repeat(16),
    ...overrides,
  } as Parameters<typeof friendInvitePayload>[0];
  return {
    ...body,
    signature: encodeBase64(ed.sign(new TextEncoder().encode(friendInvitePayload(body)), secretKey)),
  } as FriendInvite;
}

describe("the pack's sync identity", () => {
  it("keeps one installation key in the pack's own files root", () => {
    const store = memoryScopedFiles();
    return Effect.runPromise(
      Effect.gen(function* () {
        const files = packStoreFiles(store.service as unknown as FilesService);
        const first = yield* loadOrCreateIdentity(files);
        const second = yield* loadOrCreateIdentity(files);

        expect(second.deviceId).toBe(first.deviceId);
        expect(second.publicKey).toBe(first.publicKey);
        expect(second.path).toBe("sync/identity.json");
        expect(store.paths).toContain("sync/identity.json");
        expect(store.files.has("sync/identity.json")).toBe(true);
        expect(
          JSON.parse(new TextDecoder().decode(store.files.get("sync/identity.json"))),
        ).toMatchObject({ version: 1 });
      }),
    );
  });

  it("refuses a stored key of the wrong length instead of inventing a device id", () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const store = memoryScopedFiles({
          "sync/identity.json": new TextEncoder().encode(
            JSON.stringify({ version: 1, publicKey: "AAAA", privateKey: "AAAA" }),
          ),
        });
        const failed = yield* Effect.flip(
          loadOrCreateIdentity(packStoreFiles(store.service as unknown as FilesService)),
        );
        expect(failed.message).toMatch(/identity key/u);
      }),
    ));

  it("ignores a damaged identity file and makes a fresh key", () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const store = memoryScopedFiles({
          "sync/identity.json": new TextEncoder().encode("not json"),
        });
        const identity = yield* loadOrCreateIdentity(
          packStoreFiles(store.service as unknown as FilesService),
        );
        expect(identity.deviceId).toHaveLength(64);
      }),
    ));

  it("signs a frame header with a signature the same key verifies", () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const store = memoryScopedFiles();
        const identity = yield* loadOrCreateIdentity(packStoreFiles(store.service as unknown as FilesService));
        const payload = new TextEncoder().encode("suite:frame:test");
        const signature = identity.sign(payload);

        expect(verifyEd25519("suite:frame:test", signature, identity.publicKey)).toBe(true);
        expect(verifyEd25519("suite:frame:changed", signature, identity.publicKey)).toBe(false);
      }),
    ));
});

describe("resolving a signed invitation", () => {
  it("refuses a signature it cannot verify", () => {
    const invite = { ...signedInvite(), signature: encodeBase64(new Uint8Array(64)) };
    expect(resolveInvite(invite, [], deriveFriendCode("A".repeat(43)))).toMatchObject({
      ok: false,
    });
  });

  it("names an unknown friend code instead of trusting it on first use", () => {
    const invite = signedInvite();
    const resolution = resolveInvite(invite, [], deriveFriendCode("A".repeat(43)));
    expect(resolution.ok).toBe(false);
    if (!resolution.ok) expect(resolution.reason).toMatch(/contacts first/u);
  });
});
