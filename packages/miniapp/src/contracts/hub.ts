import { Schema } from "effect";
import { type ContractParse, parseWith, strictSchema } from "./parse.js";
import type { SuitePathOptions } from "./paths.js";
import { joinPath, suitePaths } from "./paths.js";

/**
 * `suite.hub` — what the hub says about where it can be reached.
 *
 * The hub knows two things no app can work out for itself: whether it is running, and the
 * address a *device* would be given. That address is not the one the listener is bound to —
 * a superapp on `0.0.0.0` is reachable at an interface address, and only the machine knows which
 * one — so an app that guessed would hand out a link that works nowhere.
 *
 * This is the `suite.update-state` pattern rather than a shared store: the hub writes a report
 * about itself into its own data directory, and any app that needs it reads it. Nothing can
 * make the hub do anything by writing this file, and a stale report is visible as a stale
 * `updatedAt`.
 */
export const SUITE_HUB_FORMAT = "suite.hub";

/** The file's name inside the hub's data directory. */
export const SUITE_HUB_FILE = "hub.json";

export const suiteHubScopeSchema = Schema.Literals(["loopback", "network"]);

export type SuiteHubScope = typeof suiteHubScopeSchema.Type;

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

const isoDateTimeSchema = Schema.String.check(
  Schema.makeFilter(
    (value) =>
      ISO_DATETIME.test(value) && Number.isFinite(Date.parse(value))
        ? undefined
        : "expected an ISO 8601 UTC timestamp",
    { expected: "an ISO 8601 UTC timestamp" },
  ),
);

export const suiteHubSchema = strictSchema(
  Schema.Struct({
    format: Schema.Literal(SUITE_HUB_FORMAT),
    running: Schema.Boolean,
    scope: suiteHubScopeSchema,
    port: Schema.Int.check(Schema.isGreaterThan(0)),
    /** The `ws://` address another device would be given, or null while the hub is stopped. */
    address: Schema.NullOr(Schema.String.check(Schema.isMinLength(1))),
    /** When the hub last started, so a reader can tell a restart from a long life. */
    startedAt: Schema.NullOr(isoDateTimeSchema),
    updatedAt: isoDateTimeSchema,
  }),
);

export type SuiteHub = typeof suiteHubSchema.Type;

/** Parse a hub report read from disk without throwing; a bad file is a "no answer". */
export function parseHubState(value: unknown): ContractParse<SuiteHub> {
  return parseWith(suiteHubSchema, value);
}

/**
 * Where the hub's report lives, given the same path options every app resolves with.
 *
 * Named rather than remembered: a reader that hard-coded `~/.local/share/suite/start` would be
 * right on one platform and wrong on two.
 */
export function hubReportPath(options: SuitePathOptions): string {
  return joinPath(options.platform, suitePaths("Start", options).data, SUITE_HUB_FILE);
}
