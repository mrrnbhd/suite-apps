import { scrypt } from "@noble/hashes/scrypt.js";
import { describe, expect, it } from "vitest";
import {
  BACKUP_MAGIC,
  BackupError,
  type BackupInputEntry,
  type BackupKdfParameters,
  classifyBackupPath,
  createBackup,
  DEFAULT_BACKUP_KDF,
  openBackup,
} from "./backup.js";

const FAST_KDF: BackupKdfParameters = { ...DEFAULT_BACKUP_KDF, N: 2 ** 10 };

/** ASCII bytes are enough for the JSON, hashes and prose these tests use. */
function bytes(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);
}

function text(bytesIn: Uint8Array): string {
  return String.fromCharCode(...bytesIn);
}

interface TestKey {
  readonly type: string;
}

interface TestSubtle {
  importKey(
    format: "raw",
    keyData: Uint8Array,
    algorithm: string | { readonly name: string },
    extractable: boolean,
    keyUsages: readonly string[],
  ): Promise<TestKey>;
  encrypt(
    algorithm: {
      readonly name: string;
      readonly iv: Uint8Array;
      readonly additionalData?: Uint8Array;
      readonly tagLength?: number;
    },
    key: TestKey,
    data: Uint8Array,
  ): Promise<ArrayBuffer>;
  decrypt(
    algorithm: {
      readonly name: string;
      readonly iv: Uint8Array;
      readonly additionalData?: Uint8Array;
      readonly tagLength?: number;
    },
    key: TestKey,
    data: Uint8Array,
  ): Promise<ArrayBuffer>;
}

function testCrypto(): { readonly subtle: TestSubtle } {
  return (globalThis as unknown as { readonly crypto: { readonly subtle: TestSubtle } }).crypto;
}

function entries(): readonly BackupInputEntry[] {
  return [
    { kind: "state", path: "state/theme.json", bytes: bytes('{"preset":"suite"}') },
    { kind: "document", path: "documents/suite/planner/notes", bytes: bytes("SUITEDOC planner") },
    {
      kind: "miniapp-file",
      path: "files/suite/canvas/assets/a.png",
      bytes: Uint8Array.of(0, 1, 2, 3),
    },
    {
      kind: "identity",
      path: "identity/device.json",
      bytes: bytes('{"version":1,"secretKey":"AA==","publicKey":"AA=="}'),
    },
  ];
}

function parse(bytesIn: Uint8Array): {
  headerJson: string;
  header: Record<string, unknown>;
  headerLength: number;
  ciphertext: Uint8Array;
} {
  const headerLength =
    ((bytesIn[10] ?? 0) * 2 ** 24 +
      ((bytesIn[11] ?? 0) << 16) +
      ((bytesIn[12] ?? 0) << 8) +
      (bytesIn[13] ?? 0)) >>>
    0;
  const headerBytes = bytesIn.subarray(14, 14 + headerLength);
  return {
    headerJson: text(headerBytes),
    header: JSON.parse(text(headerBytes)) as Record<string, unknown>,
    headerLength,
    ciphertext: bytesIn.subarray(14 + headerLength),
  };
}

/** Replace the readable header and keep the ciphertext; parse checks run first. */
function replaceHeader(bundle: Uint8Array, header: Record<string, unknown>): Uint8Array {
  const headerBytes = bytes(JSON.stringify(header));
  const { ciphertext } = parse(bundle);
  const out = new Uint8Array(14 + headerBytes.byteLength + ciphertext.byteLength);
  out.set(bundle.subarray(0, 10), 0);
  out[10] = (headerBytes.byteLength >>> 24) & 0xff;
  out[11] = (headerBytes.byteLength >>> 16) & 0xff;
  out[12] = (headerBytes.byteLength >>> 8) & 0xff;
  out[13] = headerBytes.byteLength & 0xff;
  out.set(headerBytes, 14);
  out.set(ciphertext, 14 + headerBytes.byteLength);
  return out;
}

async function keyFor(header: Record<string, unknown>, passphrase: string): Promise<TestKey> {
  const kdf = header.kdf as BackupKdfParameters;
  const salt = Uint8Array.from(
    (header.salt as string).match(/.{2}/gu)?.map((pair) => Number.parseInt(pair, 16)) ?? [],
  );
  const raw = scrypt(bytes(passphrase), salt, {
    N: kdf.N,
    r: kdf.r,
    p: kdf.p,
    dkLen: kdf.dkLen,
  });
  return testCrypto().subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

function hex(bytesIn: Uint8Array): string {
  return [...bytesIn].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

interface TestManifest {
  entries: { kind: string; path: string; size: number; sha256: string }[];
}

/**
 * Re-encrypt a bundle with a mutated manifest.
 *
 * The public API cannot create a bundle that fails its own checks, which is the
 * point, so the read-side tests decrypt with the salt and KDF the header records,
 * change the manifest and seal it again with a new size and AAD.
 */
async function withManifest(
  bundle: Uint8Array,
  passphrase: string,
  mutate: (manifest: TestManifest, data: Uint8Array) => void,
): Promise<Uint8Array> {
  const { header, ciphertext, headerJson } = parse(bundle);
  const key = await keyFor(header, passphrase);
  const iv = Uint8Array.from(
    (header.iv as string).match(/.{2}/gu)?.map((pair) => Number.parseInt(pair, 16)) ?? [],
  );
  const plaintext = new Uint8Array(
    await testCrypto().subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: bytes(headerJson), tagLength: 128 },
      key,
      ciphertext,
    ),
  );
  const manifestLength =
    (plaintext[0] ?? 0) * 2 ** 24 +
    ((plaintext[1] ?? 0) << 16) +
    ((plaintext[2] ?? 0) << 8) +
    (plaintext[3] ?? 0);
  const manifest = JSON.parse(text(plaintext.subarray(4, 4 + manifestLength))) as TestManifest;
  const data = plaintext.subarray(4 + manifestLength);
  mutate(manifest, data);

  const manifestBytes = bytes(JSON.stringify(manifest));
  const lengthBytes = new Uint8Array(4);
  lengthBytes[0] = (manifestBytes.byteLength >>> 24) & 0xff;
  lengthBytes[1] = (manifestBytes.byteLength >>> 16) & 0xff;
  lengthBytes[2] = (manifestBytes.byteLength >>> 8) & 0xff;
  lengthBytes[3] = manifestBytes.byteLength & 0xff;
  const body = new Uint8Array(4 + manifestBytes.byteLength + data.byteLength);
  body.set(lengthBytes, 0);
  body.set(manifestBytes, 4);
  body.set(data, 4 + manifestBytes.byteLength);

  const nextHeader = { ...header, size: body.byteLength + 16 };
  const nextHeaderBytes = bytes(JSON.stringify(nextHeader));
  const sealed = new Uint8Array(
    await testCrypto().subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: nextHeaderBytes, tagLength: 128 },
      key,
      body,
    ),
  );
  const rebuilt = new Uint8Array(14 + nextHeaderBytes.byteLength + sealed.byteLength);
  rebuilt.set(bundle.subarray(0, 10), 0);
  rebuilt[10] = (nextHeaderBytes.byteLength >>> 24) & 0xff;
  rebuilt[11] = (nextHeaderBytes.byteLength >>> 16) & 0xff;
  rebuilt[12] = (nextHeaderBytes.byteLength >>> 8) & 0xff;
  rebuilt[13] = nextHeaderBytes.byteLength & 0xff;
  rebuilt.set(nextHeaderBytes, 14);
  rebuilt.set(sealed, 14 + nextHeaderBytes.byteLength);
  return rebuilt;
}

async function withTamperedEntryHash(bundle: Uint8Array, passphrase: string): Promise<Uint8Array> {
  return withManifest(bundle, passphrase, (manifest) => {
    const first = manifest.entries[0];
    if (first === undefined) throw new Error("the test bundle has no entries");
    first.sha256 = `${first.sha256.slice(0, -1)}${first.sha256.endsWith("0") ? "1" : "0"}`;
  });
}

describe("backup codec", () => {
  it("round-trips documents, miniapp files, identity and state", async () => {
    const bundle = await createBackup(entries(), "correct horse battery staple", {
      superapp: "desk",
      kdf: FAST_KDF,
      createdAt: 1_700_000_000_000,
    });
    const opened = await openBackup(bundle, "correct horse battery staple");
    expect(opened.manifest.createdAt).toBe(1_700_000_000_000);
    expect(opened.entries).toHaveLength(4);
    expect(text(opened.entries[0]?.bytes ?? new Uint8Array())).toBe("SUITEDOC planner");
    expect(text(opened.entries[3]?.bytes ?? new Uint8Array())).toBe('{"preset":"suite"}');
    expect([...(opened.entries[1]?.bytes ?? [])]).toEqual([0, 1, 2, 3]);
  });

  it("orders the entry table deterministically", async () => {
    const bundle = await createBackup(entries(), "passphrase", { superapp: "desk", kdf: FAST_KDF });
    const opened = await openBackup(bundle, "passphrase");
    expect(opened.manifest.entries.map((entry) => entry.path)).toEqual([
      "documents/suite/planner/notes",
      "files/suite/canvas/assets/a.png",
      "identity/device.json",
      "state/theme.json",
    ]);

    const again = await createBackup([...entries()].reverse(), "passphrase", {
      superapp: "desk",
      kdf: FAST_KDF,
      createdAt: 42,
      salt: new Uint8Array(16),
      iv: new Uint8Array(12),
    });
    const shuffled = await openBackup(again, "passphrase");
    expect(shuffled.manifest.entries.map((entry) => entry.path)).toEqual(
      opened.manifest.entries.map((entry) => entry.path),
    );
  });

  it("refuses the wrong passphrase", async () => {
    const bundle = await createBackup(entries(), "right", { superapp: "desk", kdf: FAST_KDF });
    await expect(openBackup(bundle, "wrong")).rejects.toMatchObject({
      code: "wrong-passphrase",
    });
  });

  it("says there is no WebCrypto here, rather than blaming the passphrase", async () => {
    // The decrypt catch relabels every failure on that path as `wrong-passphrase`,
    // because only it knows the authentication failed. A host with no SubtleCrypto
    // never got that far: it has to keep `unavailable`, or a platform gap reads to a
    // person as their own mistyped passphrase.
    const bundle = await createBackup(entries(), "passphrase", { superapp: "desk", kdf: FAST_KDF });
    const real = Object.getOwnPropertyDescriptor(globalThis, "crypto");

    Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
    try {
      await expect(openBackup(bundle, "passphrase")).rejects.toMatchObject({
        code: "unavailable",
      });
    } finally {
      if (real !== undefined) Object.defineProperty(globalThis, "crypto", real);
    }
  });

  it("refuses one changed ciphertext byte", async () => {
    const bundle = await createBackup(entries(), "passphrase", { superapp: "desk", kdf: FAST_KDF });
    const tampered = new Uint8Array(bundle);
    const last = tampered.byteLength - 1;
    tampered[last] = (tampered[last] ?? 0) ^ 0xff;
    await expect(openBackup(tampered, "passphrase")).rejects.toBeInstanceOf(BackupError);
    await expect(openBackup(tampered, "passphrase")).rejects.not.toMatchObject({
      code: "damaged",
    });
  });

  it("refuses one changed entry hash even when the ciphertext authenticates", async () => {
    const bundle = await createBackup(entries(), "passphrase", { superapp: "desk", kdf: FAST_KDF });
    const tampered = await withTamperedEntryHash(bundle, "passphrase");
    await expect(openBackup(tampered, "passphrase")).rejects.toMatchObject({ code: "damaged" });
  });

  it("refuses a truncated file", async () => {
    const bundle = await createBackup(entries(), "passphrase", { superapp: "desk", kdf: FAST_KDF });
    await expect(
      openBackup(bundle.subarray(0, bundle.byteLength - 5), "passphrase"),
    ).rejects.toMatchObject({
      code: "incomplete",
    });
  });

  it("refuses an unknown format version", async () => {
    const bundle = await createBackup(entries(), "passphrase", { superapp: "desk", kdf: FAST_KDF });
    const future = new Uint8Array(bundle);
    future[8] = 0;
    future[9] = 2;
    await expect(openBackup(future, "passphrase")).rejects.toMatchObject({
      code: "unsupported-version",
    });
  });

  it("refuses a file that is not a backup", async () => {
    await expect(openBackup(bytes("not a backup at all"), "passphrase")).rejects.toMatchObject({
      code: "not-a-backup",
    });
  });

  it("records the superapp and refuses the other superapp's bundle before returning entries", async () => {
    const bundle = await createBackup(entries(), "passphrase", {
      superapp: "desk",
      kdf: FAST_KDF,
    });
    const opened = await openBackup(bundle, "passphrase", { expectedSuperapp: "desk" });
    expect(opened.manifest.superapp).toBe("desk");
    await expect(
      openBackup(bundle, "passphrase", { expectedSuperapp: "go" }),
    ).rejects.toMatchObject({
      code: "wrong-superapp",
    });
  });

  it("enforces the container, entry-count, per-entry and total budgets", async () => {
    const bundle = await createBackup(entries(), "passphrase", {
      superapp: "desk",
      kdf: FAST_KDF,
    });
    await expect(
      openBackup(bundle, "passphrase", {
        limits: { maxContainerBytes: bundle.byteLength - 1 },
      }),
    ).rejects.toMatchObject({ code: "too-large" });
    await expect(
      openBackup(bundle, "passphrase", { limits: { maxEntries: 1 } }),
    ).rejects.toMatchObject({ code: "too-large" });
    await expect(
      openBackup(bundle, "passphrase", { limits: { maxEntryBytes: 1 } }),
    ).rejects.toMatchObject({ code: "too-large" });
    await expect(
      openBackup(bundle, "passphrase", { limits: { maxTotalBytes: 1 } }),
    ).rejects.toMatchObject({ code: "too-large" });
  });

  it("refuses an escaped manifest path and a kind that does not match it", async () => {
    const bundle = await createBackup(entries(), "passphrase", {
      superapp: "desk",
      kdf: FAST_KDF,
    });
    const escaped = await withManifest(bundle, "passphrase", (manifest) => {
      const first = manifest.entries[0];
      if (first === undefined) throw new Error("the test bundle has no entries");
      first.path = "../escape";
    });
    await expect(openBackup(escaped, "passphrase")).rejects.toMatchObject({
      code: "invalid-entry",
    });

    const mismatched = await withManifest(bundle, "passphrase", (manifest) => {
      const first = manifest.entries[0];
      if (first === undefined) throw new Error("the test bundle has no entries");
      first.kind = "identity";
    });
    await expect(openBackup(mismatched, "passphrase")).rejects.toMatchObject({
      code: "invalid-entry",
    });
  });

  it("refuses a changed header byte and a changed entry size", async () => {
    const bundle = await createBackup(entries(), "passphrase", {
      superapp: "desk",
      kdf: FAST_KDF,
    });
    const { header } = parse(bundle);
    const salt = header.salt as string;
    const changedHeader = replaceHeader(bundle, {
      ...header,
      salt: `${salt.slice(0, -1)}${salt.endsWith("0") ? "1" : "0"}`,
    });
    await expect(openBackup(changedHeader, "passphrase")).rejects.toMatchObject({
      code: "wrong-passphrase",
    });

    const resized = await withManifest(bundle, "passphrase", (manifest) => {
      const first = manifest.entries[0];
      if (first === undefined) throw new Error("the test bundle has no entries");
      first.size += 1;
    });
    await expect(openBackup(resized, "passphrase")).rejects.toMatchObject({ code: "damaged" });
  });

  it("accepts the documented KDF ceiling and refuses a header above it", async () => {
    const bundle = await createBackup(entries(), "passphrase", {
      superapp: "desk",
      kdf: { ...DEFAULT_BACKUP_KDF, N: 2 ** 16 },
    });
    await expect(openBackup(bundle, "passphrase")).resolves.toBeDefined();

    const { header } = parse(bundle);
    const kdf = header.kdf as Record<string, unknown>;
    const oversized = replaceHeader(bundle, {
      ...header,
      kdf: { ...kdf, N: 2 ** 18 },
    });
    await expect(openBackup(oversized, "passphrase")).rejects.toMatchObject({
      code: "invalid-kdf",
    });
  }, 30_000);

  it("refuses to write a bundle above the KDF ceiling", async () => {
    await expect(
      createBackup(entries(), "passphrase", {
        superapp: "desk",
        kdf: { ...DEFAULT_BACKUP_KDF, N: 2 ** 18 },
      }),
    ).rejects.toMatchObject({ code: "invalid-kdf" });
  }, 30_000);

  it("names the exclusion rule for the superapp adapters", () => {
    expect(classifyBackupPath("documents/suite/planner/notes")).toBe("document");
    expect(classifyBackupPath("documents/suite/miniapps/notes")).toBe("document");
    expect(classifyBackupPath("documents/suite/cache/notes")).toBe("document");
    expect(classifyBackupPath("files/suite/canvas/a.png")).toBe("miniapp-file");
    expect(classifyBackupPath("miniapp-files/suite/canvas/a.png")).toBe("miniapp-file");
    expect(classifyBackupPath("identity/device.json")).toBe("identity");
    expect(classifyBackupPath("theme.json")).toBe("state");
    expect(classifyBackupPath("trust/publishers.json")).toBe("state");
    expect(classifyBackupPath("cache/blob")).toBeNull();
    expect(classifyBackupPath("miniapps/suite/planner/1.0.0/index.html")).toBeNull();
    expect(classifyBackupPath("catalogue/miniapp.suiteminiapp")).toBeNull();
    expect(classifyBackupPath("relay/frames.jsonl")).toBeNull();
    expect(classifyBackupPath("documents/suite/planner/.dev/note")).toBeNull();
    expect(classifyBackupPath("documents/suite/node_modules/note")).toBeNull();
    expect(classifyBackupPath("documents/suite/planner/notes.lock")).toBeNull();
    expect(classifyBackupPath("documents/suite/planner/notes.tmp-123")).toBeNull();
    expect(classifyBackupPath("documents/suite/planner/notes.corrupt-123")).toBeNull();
    expect(classifyBackupPath("../escape")).toBeNull();
    expect(classifyBackupPath("/etc/passwd")).toBeNull();
  });

  it("refuses an entry whose kind does not match its path", async () => {
    await expect(
      createBackup(
        [{ kind: "document", path: "identity/device.json", bytes: new Uint8Array() }],
        "passphrase",
        { superapp: "desk", kdf: FAST_KDF },
      ),
    ).rejects.toMatchObject({ code: "invalid-entry" });
  });

  it("keeps the header readable without exposing an entry path", async () => {
    const bundle = await createBackup(entries(), "passphrase", { superapp: "desk", kdf: FAST_KDF });
    const header = text(bundle.subarray(0, bundle.byteLength)).slice(0, 600);
    expect(header).toContain("AES-256-GCM");
    expect(header).toContain("scrypt");
    expect(header).not.toContain("planner");
    expect(header).not.toContain("device.json");
    expect(hex(bundle.subarray(0, 8))).toBe(hex(bytes(BACKUP_MAGIC)));
  });
});
