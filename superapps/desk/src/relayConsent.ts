import { CAPABILITY_DENIALS, ConsentDeniedError } from "./consent.js";

/**
 * The relay gate after the manifest check.
 *
 * `miniappAllows` answers what the manifest declares; this answers what the person
 * has agreed to. A denied or unanswered prompt must stop the connection before
 * the broker opens it. The callback is where the handler asks the record and
 * repaints the miniapp card, so this helper is the one decision a test can hold.
 */
export async function requireRelayConsent(decide: () => Promise<boolean>): Promise<void> {
  if (await decide()) return;
  throw new ConsentDeniedError(
    "relay",
    CAPABILITY_DENIALS.relay ?? "Sync relay is off for this app; ask again in Settings → Apps.",
  );
}
