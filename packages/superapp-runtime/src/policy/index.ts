/**
 * `@suite/superapp-runtime/policy` — the pure superapp policy Suite Desk and Suite Go share.
 *
 * Two concerns: the consent record (S4.2, S4.3) and the encrypted superapp backup
 * container (S14.1, S14.5, S14.6). Every platform concern is a port, so nothing
 * here reads a file, a key-value store, a clock or a dialog.
 */

export * from "./backup.js";
export * from "./consent.js";
