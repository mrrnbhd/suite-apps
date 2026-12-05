import type { MiniappCapability, ThemeTokens } from "../contract/index.js";

/**
 * What the bootstrap needs before the miniapp's own script runs.
 *
 * The shell owns these facts; the miniapp cannot read them from its own URL, and a
 * request would arrive after the miniapp's first line has already run. The wrapper
 * carries them in a data attribute on the bootstrap tag, so a miniapp that reads
 * `location.hash` or `location.search` for its own routing is not disturbed.
 *
 * This is display and capability metadata only: no document, path, key or
 * token. The frame server still checks the manifest and consent for every
 * request, so a tampered attribute buys a miniapp nothing.
 */
export interface MiniappBootstrapContext {
  readonly miniappId: string;
  readonly miniappName: string;
  readonly containerId: string;
  readonly platform: string;
  /** What this superapp serves. `createSuperappServices` intersects it with the manifest. */
  readonly capabilities: readonly MiniappCapability[];
  /** What the installed manifest declares. The miniapp may not use more than this. */
  readonly declaredCapabilities: readonly MiniappCapability[];
  readonly theme: ThemeTokens;
}

const HASH_KEY = "suite=";

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
}

function fromBase64Url(value: string): string | null {
  try {
    const padded = value.replace(/-/gu, "+").replace(/_/gu, "/");
    const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** The token a wrapper's bootstrap tag carries. URL-safe and attribute-safe. */
export function encodeMiniappContext(context: MiniappBootstrapContext): string {
  return toBase64Url(JSON.stringify(context));
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isTheme(value: unknown): value is ThemeTokens {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    (candidate.scheme === "light" || candidate.scheme === "dark") &&
    typeof candidate.density === "string" &&
    typeof candidate.cssVariables === "object" &&
    candidate.cssVariables !== null
  );
}

/**
 * Read a context from the token on the bootstrap tag.
 *
 * A malformed token is `null`, never a throw: the bootstrap runs before the
 * miniapp and cannot show a dialog. A missing context leaves `window.suite`
 * uninstalled, which is the state a miniapp on a superapp with no transport sees. A
 * `#suite=` prefix is also accepted, so a wrapper written before the attribute
 * change still boots.
 */
export function decodeMiniappContext(value: string): MiniappBootstrapContext | null {
  const marker = value.indexOf(HASH_KEY);
  const raw = marker < 0 ? value : value.slice(marker + HASH_KEY.length).split("&")[0];
  const encoded = raw?.trim() ?? "";
  if (encoded.length === 0) return null;
  const text = fromBase64Url(encoded);
  if (text === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const candidate = parsed as Record<string, unknown>;
  if (
    typeof candidate.miniappId !== "string" ||
    typeof candidate.miniappName !== "string" ||
    typeof candidate.containerId !== "string" ||
    typeof candidate.platform !== "string" ||
    !isStringArray(candidate.capabilities) ||
    !isStringArray(candidate.declaredCapabilities) ||
    !isTheme(candidate.theme)
  ) {
    return null;
  }
  return {
    miniappId: candidate.miniappId,
    miniappName: candidate.miniappName,
    containerId: candidate.containerId,
    platform: candidate.platform,
    capabilities: candidate.capabilities as readonly MiniappCapability[],
    declaredCapabilities: candidate.declaredCapabilities as readonly MiniappCapability[],
    theme: candidate.theme,
  };
}
