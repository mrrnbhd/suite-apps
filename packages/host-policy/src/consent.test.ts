import { describeConsentRecord, describeConsentTiers, memoryConsentHarness } from "./testing.js";

/**
 * The policy's own gate: the rules against a store that is only a map.
 *
 * The same suite runs in `hosts/desk` and `hosts/go` against their real
 * adapters, which is where a platform bug would show.
 */
describeConsentTiers();
describeConsentRecord(memoryConsentHarness());
