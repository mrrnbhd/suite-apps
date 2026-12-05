import type { MiniappCapability } from "./capabilities.js";

/**
 * Superapp kinds and platform fit.
 *
 * `platforms` in a manifest is a declaration of intent: which superapp kinds the
 * miniapp is meant for. A superapp declares what it is — its kind and the capabilities
 * it actually serves — and the catalogue compares the two. The miniapp does not get
 * to say which capabilities this superapp implements, and a superapp does not get to
 * pretend it is another kind.
 *
 * Superapp kinds are an open vocabulary. `desktop` and `mobile` are today's superapps,
 * not the limit: a television, tablet, foldable, headset or car display is the
 * same question. A value this parser does not know is still a safe, opaque value;
 * it simply matches no superapp that has not declared that kind. That exception to
 * strict enum parsing is deliberate (see `manifest.schema.json`), because
 * rejecting the whole manifest would make a miniapp uninstallable everywhere.
 */

/** A superapp kind a superapp reports about itself, or a miniapp names in `platforms`. Opaque by design. */
export type SuperappKind = string;

/** One value in a miniapp's `platforms` declaration. The same open vocabulary as `SuperappKind`. */
export type MiniappPlatform = string;

const PLATFORM_KIND = /^[a-z][a-z0-9-]{0,31}$/u;

/** A lowercase kind such as `desktop`, `mobile`, `tv`, `tablet`, `foldable` or `xr`. */
export function isSafeMiniappPlatform(value: unknown): value is MiniappPlatform {
  return typeof value === "string" && PLATFORM_KIND.test(value);
}

/**
 * What one superapp is and what it actually serves.
 *
 * The capability list is a fact about this build, not a wish: a capability is
 * here only when a request for it has an enforcement point. The two superapps share
 * the declaration shape so the catalogue compares them with one rule instead of
 * copying a list into each catalogue.
 */
export interface SuperappDeclaration {
  /** A stable id for logs and tests; not a miniapp id. */
  readonly id: string;
  /** The name a person sees in a refusal: "Suite", "Go". */
  readonly name: string;
  /** The kind this superapp reports about itself. */
  readonly kind: SuperappKind;
  /** The capabilities this superapp serves today. A miniapp asking for more is refused. */
  readonly capabilities: readonly MiniappCapability[];
}

/** The desktop superapp: Suite Desk — Electron, its document and file services, and the miniapp bridge. */
export const DESK_SUPERAPP = {
  id: "desk",
  name: "Suite Desk",
  kind: "desktop",
  capabilities: [
    "documents",
    "files",
    "identity.miniapp",
    "network",
    "notifications",
    "recents",
    "commands",
    // The relay is desktop-only: Desk supervises the worker and forwards opaque
    // frames; a phone has no relay to supervise and says so by leaving it out.
    "relay",
  ],
} as const satisfies SuperappDeclaration;

/**
 * Suite Go on a phone. It serves its own scoped file store, so a miniapp that
 * declares `files` is mobile-ready; the picker and share sheet are the
 * person-consented half of the same capability.
 */
export const GO_SUPERAPP = {
  id: "go",
  name: "Go",
  kind: "mobile",
  capabilities: [
    "documents",
    "files",
    "storage",
    "recents",
    "notifications",
    "network",
    "identity.miniapp",
  ],
} as const satisfies SuperappDeclaration;

/** Every superapp build in this tree, for a checker that needs to judge a declaration. */
export const SUPERAPP_DECLARATIONS: readonly SuperappDeclaration[] = [DESK_SUPERAPP, GO_SUPERAPP];

/** The superapps that report a kind, in declaration order. Empty means this tree has no such superapp. */
export function hostsOfKind(kind: SuperappKind): readonly SuperappDeclaration[] {
  return SUPERAPP_DECLARATIONS.filter((superapp) => superapp.kind === kind);
}

/**
 * The miniapp fields a fit depends on.
 *
 * `platforms` is optional because a miniapp built before the field existed has no
 * declaration. That state is "unknown", never "available": treating an absent
 * declaration as universal is how the first mobile install fails at launch.
 */
export interface MiniappPlatformClaim {
  readonly platforms?: readonly string[];
  readonly capabilities: readonly MiniappCapability[];
}

export type PlatformFitState = "available" | "unavailable" | "unknown";

export interface PlatformFit {
  /** `unknown` when the miniapp declares nothing; it is never reported as `available`. */
  readonly state: PlatformFitState;
  /** The declaration, or null when the manifest has none. */
  readonly platforms: readonly string[] | null;
  readonly superappKind: SuperappKind;
  readonly superappName: string;
  /** Required capabilities this superapp does not serve. Empty when every one is covered. */
  readonly missingCapabilities: readonly MiniappCapability[];
  /** A sentence for the catalogue; null only when the state is `available`. */
  readonly reason: string | null;
}

function superappCanRunKind(superapp: SuperappDeclaration, declared: readonly string[]): boolean {
  return declared.includes(superapp.kind);
}

function quotedCapabilities(capabilities: readonly MiniappCapability[]): string {
  return capabilities.map((capability) => `\`${capability}\``).join(", ");
}

function quotedPlatforms(platforms: readonly string[]): string {
  return platforms.map((platform) => `\`${platform}\``).join(", ");
}

/**
 * Compare a miniapp's declaration with one superapp.
 *
 * Three outcomes, and the third is the one that must not become "supported":
 *
 * - `available`: the superapp's kind is declared and every required capability is served.
 * - `unavailable`: the kind is not declared, or a required capability is missing. The
 *   reason names whichever facts apply, so a refusal is actionable (S4.8).
 * - `unknown`: the manifest has no `platforms`. An older miniapp is not universal; the
 *   catalogue says so instead of guessing.
 *
 * A missing capability is checked even when `platforms` is absent: the index may
 * carry capabilities without a platform declaration, and a capability this superapp
 * cannot serve is a definite refusal.
 */
export function platformFit(
  claim: MiniappPlatformClaim,
  superapp: SuperappDeclaration,
): PlatformFit {
  const declared =
    claim.platforms === undefined || claim.platforms.length === 0 ? null : claim.platforms;
  const missingCapabilities = claim.capabilities.filter(
    (capability) => !superapp.capabilities.includes(capability),
  );
  const wrongKind = declared !== null && !superappCanRunKind(superapp, declared);

  if (missingCapabilities.length > 0 || wrongKind) {
    const facts: string[] = [];
    if (wrongKind && declared !== null) facts.push(`built for ${quotedPlatforms(declared)}`);
    if (missingCapabilities.length > 0) {
      facts.push(`needs ${quotedCapabilities(missingCapabilities)}`);
    }
    return {
      state: "unavailable",
      platforms: declared,
      superappKind: superapp.kind,
      superappName: superapp.name,
      missingCapabilities,
      reason: `not available on ${superapp.name} — ${facts.join(" and ")}`,
    };
  }

  if (declared === null) {
    return {
      state: "unknown",
      platforms: null,
      superappKind: superapp.kind,
      superappName: superapp.name,
      missingCapabilities,
      reason: `platform unknown — this miniapp declares no platforms; it may not run on ${superapp.name}`,
    };
  }

  return {
    state: "available",
    platforms: declared,
    superappKind: superapp.kind,
    superappName: superapp.name,
    missingCapabilities,
    reason: null,
  };
}

/** The shape an IPC boundary carries. The superapp-only analysis stays in `PlatformFit`. */
export interface PlatformFitView {
  readonly state: PlatformFitState;
  /** A sentence for the chrome; null when the state is `available`. */
  readonly reason: string | null;
}

export function platformFitView(fit: PlatformFit): PlatformFitView {
  return { state: fit.state, reason: fit.reason };
}
