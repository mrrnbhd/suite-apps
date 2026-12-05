import {
  hashes,
  keygen,
  getPublicKey as noblePublicKey,
  sign as nobleSign,
  verify as nobleVerify,
} from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha2.js";
import {
  canonicalManifestBytes,
  compareMiniappPaths,
  type MiniappFile,
  type MiniappManifest,
  type MiniappManifestCore,
} from "./manifest.js";

/**
 * Ed25519 over the manifest, and SHA-256 over the files.
 *
 * A pure implementation, explicitly configured, rather than WebCrypto: a WebView
 * without Ed25519 used to answer `false` and blame the miniapp for the superapp's
 * shortcoming. `@noble` is the same family the sync protocol uses.
 */
hashes.sha512 = sha512;

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A fresh Ed25519 pair, base64. The secret half is a release secret. */
export async function generateMiniappKeyPair(): Promise<{
  readonly secretKeyBase64: string;
  readonly publicKeyBase64: string;
}> {
  const keys = await keygen();
  return {
    secretKeyBase64: bytesToBase64(keys.secretKey),
    publicKeyBase64: bytesToBase64(keys.publicKey),
  };
}

/** The public half of an Ed25519 signing key, standard base64. */
export function publicKeyFromSecret(privateKeyBase64: string): string {
  return bytesToBase64(noblePublicKey(base64ToBytes(privateKeyBase64)));
}

/**
 * Sign bytes. The manifest, the catalogue index, a key rotation statement and a
 * revocation advisory are separate documents, but all are Ed25519 over
 * canonical bytes with standard base64 (S2.3, S2.4).
 */
export function signBytes(bytes: Uint8Array, privateKeyBase64: string): string {
  return bytesToBase64(nobleSign(bytes, base64ToBytes(privateKeyBase64)));
}

/** Verify bytes against a standard-base64 Ed25519 signature. A malformed value is a refusal. */
export function verifyBytes(
  bytes: Uint8Array,
  signatureBase64: string,
  publicKeyBase64: string,
): boolean {
  try {
    return nobleVerify(base64ToBytes(signatureBase64), bytes, base64ToBytes(publicKeyBase64));
  } catch {
    return false;
  }
}

/** Sign a manifest core. The build script adds the returned `signature`. */
export function signMiniappManifest(
  manifest: MiniappManifestCore,
  privateKeyBase64: string,
): string {
  return signBytes(canonicalManifestBytes(manifest), privateKeyBase64);
}

export async function verifyMiniappSignature(
  manifest: MiniappManifest,
  publicKeyBase64: string,
): Promise<boolean> {
  return verifyBytes(canonicalManifestBytes(manifest), manifest.signature, publicKeyBase64);
}

export interface MiniappFileMismatch {
  readonly path: string;
  readonly reason: "missing" | "hash" | "size";
}

export async function verifyMiniappFiles(
  manifest: MiniappManifest,
  read: (path: string) => Promise<Uint8Array | null>,
): Promise<readonly MiniappFileMismatch[]> {
  const mismatches: MiniappFileMismatch[] = [];
  for (const file of manifest.files) {
    const bytes = await read(file.path);
    if (bytes === null) {
      mismatches.push({ path: file.path, reason: "missing" });
      continue;
    }
    if (bytes.byteLength !== file.bytes) {
      mismatches.push({ path: file.path, reason: "size" });
      continue;
    }
    if ((await sha256Hex(bytes)) !== file.sha256) {
      mismatches.push({ path: file.path, reason: "hash" });
    }
  }
  return mismatches;
}

/** Hash a set of files for a manifest. Paths are relative and slash-separated. */
export async function digestMiniappFiles(
  files: Readonly<Record<string, Uint8Array>>,
): Promise<readonly MiniappFile[]> {
  const entries: MiniappFile[] = [];
  for (const [path, bytes] of Object.entries(files)) {
    entries.push({ path, sha256: await sha256Hex(bytes), bytes: bytes.byteLength });
  }
  return entries.sort((left, right) => compareMiniappPaths(left.path, right.path));
}
