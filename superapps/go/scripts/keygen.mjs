#!/usr/bin/env node
/**
 * Make a miniapp-signing keypair, once.
 *
 * Prints the public half for `SUITE_MINIAPP_PUBLIC_KEY` in `packages/miniapp/src/pinnedKey.ts` and the
 * private half for wherever release secrets live. `MINIAPP_PUBLIC_KEY` in `superapps/go/src/superapp/miniapps.ts`
 * re-exports the pin, so a rotation edits the shared constant and rebuilds every miniapp. Nothing here
 * is stored: a key this script wrote to disk would be a key in a repository, and this repository is
 * public.
 *
 *   pnpm miniapp:keygen
 */
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const rawPublic = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
const b64 = (bytes) => Buffer.from(bytes).toString("base64");

console.log(`public  SUITE_MINIAPP_PUBLIC_KEY : ${b64(rawPublic)}`);
console.log(`private (keep secret)         : ${b64(pkcs8)}`);
console.log(
  "\nThe private key is a release secret. Do not commit it, and do not paste it into an issue.",
);
