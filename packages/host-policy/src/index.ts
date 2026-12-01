/**
 * `@suite/host-policy` — the pure host policy Suite Desk and Suite Go share.
 *
 * One module today: the consent record (S4.2, S4.3). Every platform concern is a
 * port, so nothing here reads a file, a key-value store, a clock or a dialog.
 */
export * from "./consent.js";
