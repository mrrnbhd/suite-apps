/**
 * What a miniapp may ask the superapp for.
 *
 * One vocabulary for desktop and mobile. A superapp refuses a capability it does not
 * implement, rather than loading a miniapp into a half-working bridge.
 *
 * `files` is the miniapp's own scoped storage: relative paths inside the miniapp's
 * root, plus user-consented external file handles. `storage` is the small
 * key-value service the mobile container already exposes. `relay` is an opaque
 * frame transport, not a general socket.
 *
 * `identity.miniapp` is the per-miniapp derived identity (S2.6, S4.7); it names no
 * device key and carries no relay role. The media and `sync` families in the
 * spec table are still target capabilities and are not admitted here until a
 * superapp serves them.
 */
export const MINIAPP_CAPABILITIES = [
  "documents",
  "storage",
  "files",
  "recents",
  "notifications",
  "network",
  "relay",
  "commands",
  "identity.miniapp",
] as const;

export type MiniappCapability = (typeof MINIAPP_CAPABILITIES)[number];

export function isMiniappCapability(value: unknown): value is MiniappCapability {
  return typeof value === "string" && (MINIAPP_CAPABILITIES as readonly string[]).includes(value);
}
