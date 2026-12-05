import { Effect, Schema } from "effect";
import { suiteAppIdSchema } from "./appManifest.js";
import { type ContractParse, parseWith, strictRecord, strictSchema } from "./parse.js";

/**
 * `suite.deployment` — what a control plane says it is.
 *
 * This is the document that replaces a local "self-superapp" boolean. A flag in a
 * config file can be flipped and cannot be an entitlement boundary, so the flag
 * moves into a document the operator signs and the app verifies.
 *
 * It is still **not** an entitlement. It names endpoints and says which
 * deployment features exist; what an account may do is decided by the control
 * plane and the relay on every request. Tampering with a cached copy can point
 * an app at a different server, which then refuses it — it cannot grant a right.
 *
 * Local-only mode reads no document at all: an app with no control plane simply
 * does not sync.
 */
export const SUITE_DEPLOYMENT_FORMAT = "suite.deployment";
export const SUITE_DEPLOYMENT_FORMAT_VERSION = 1;

const urlSchema = Schema.String.check(
  Schema.makeFilter((value) => (URL.canParse(value) ? undefined : "expected a URL"), {
    expected: "a URL",
  }),
);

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

const webSocketUrlSchema = urlSchema.check(
  Schema.makeFilter((value) =>
    value.startsWith("wss://") || value.startsWith("ws://")
      ? undefined
      : "a relay URL is ws:// or wss://",
  ),
);

export const suiteDeploymentAuthSchema = strictSchema(
  Schema.Struct({
    issuer: urlSchema,
    jwks: urlSchema,
    clientId: Schema.String.check(Schema.isMinLength(1)),
  }),
);

/**
 * Deployment capabilities. `billing` says the operator runs a paid plan at all;
 * `selfSuperapp` says this deployment is the operator's own rather than the hosted
 * one. Neither is a licence: a self-hosted control plane still mints and checks
 * entitlements, it just does not sell them.
 */
export const suiteDeploymentFeaturesSchema = strictSchema(
  Schema.Struct({
    billing: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
    bundles: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
    selfSuperapp: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
  }),
);

export const suiteDeploymentSchema = strictSchema(
  Schema.Struct({
    format: Schema.Literal(SUITE_DEPLOYMENT_FORMAT),
    formatVersion: Schema.Literal(SUITE_DEPLOYMENT_FORMAT_VERSION),
    mode: Schema.Literals(["hosted", "self-hosted"]),
    controlPlane: urlSchema,
    auth: suiteDeploymentAuthSchema,
    /** Keyed by app id, so a fourth app needs no contract change. */
    relays: strictRecord(suiteAppIdSchema, webSocketUrlSchema).pipe(
      Schema.withDecodingDefault(Effect.succeed({})),
    ),
    features: suiteDeploymentFeaturesSchema,
    catalog: Schema.optional(urlSchema),
    issuedAt: isoDateTimeSchema,
    /** Ed25519 over the document minus this field; the app pins the operator key. */
    signature: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
  }),
);

export type SuiteDeployment = typeof suiteDeploymentSchema.Type;
export type SuiteDeploymentFeature = keyof SuiteDeployment["features"];

/** Parse a fetched deployment document without throwing. */
export function parseDeployment(value: unknown): ContractParse<SuiteDeployment> {
  return parseWith(suiteDeploymentSchema, value);
}

/** The relay an app should join, or null when this deployment runs none for it. */
export function relayFor(deployment: SuiteDeployment, appId: string): string | null {
  return deployment.relays[appId] ?? null;
}

/** Whether the deployment says the feature exists. Not an entitlement check. */
export function deploymentAllows(
  deployment: SuiteDeployment,
  feature: SuiteDeploymentFeature,
): boolean {
  return deployment.features[feature];
}

/** True when this deployment sells plans; a self-hosted one usually does not. */
export function sellsPlans(deployment: SuiteDeployment): boolean {
  return deployment.features.billing;
}
