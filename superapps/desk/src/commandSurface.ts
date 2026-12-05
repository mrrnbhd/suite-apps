import {
  type CommandOutcome,
  type CommandScope,
  type CommandScopeItem,
  type MiniappCommandContribution,
  type MiniappProviderContribution,
  scopeCacheKey,
} from "@suite/miniapp/contracts/commands";
import type { MiniappInfo } from "./miniapps.js";

/**
 * Command Surface discovery, ranking and the small local caches (#224, #225).
 *
 * This module is the deterministic half: it reads declarations, matches text and
 * orders rows. It never invokes a miniapp and never touches a document. The broker
 * beside it owns the scoped channel and consent.
 */

/** A superapp-owned command. The superapp runs it itself; no miniapp is called. */
export interface SuperappCommand {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly keywords?: readonly string[];
  readonly scope?: string;
  run(): Promise<CommandOutcome>;
}

/** One command as the surface draws and matches it. */
export interface CommandEntry {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly keywords: readonly string[];
  readonly scope: string;
  readonly source: "superapp" | "miniapp";
  /** Null for a superapp command. */
  readonly miniappId: string | null;
  readonly miniappName: string;
  /** The declared provider entry the superapp calls. Null for a superapp command. */
  readonly provider: string | null;
  readonly icon: string | null;
}

export function superappCommandEntry(command: SuperappCommand): CommandEntry {
  return {
    id: command.id,
    title: command.title,
    subtitle: command.subtitle ?? "Suite Desk",
    keywords: command.keywords ?? [],
    scope: command.scope ?? "global",
    source: "superapp",
    miniappId: null,
    miniappName: "Suite Desk",
    provider: null,
    icon: null,
  };
}

/** The commands provider a miniapp declares, or null. */
export function commandsProvider(miniapp: MiniappInfo): MiniappProviderContribution | null {
  return miniapp.contributions?.providers?.find((provider) => provider.kind === "commands") ?? null;
}

/** The search provider a miniapp declares, or null. */
export function searchProvider(miniapp: MiniappInfo): MiniappProviderContribution | null {
  return miniapp.contributions?.providers?.find((provider) => provider.kind === "search") ?? null;
}

/** The scope providers a miniapp declares. */
export function scopeProviders(miniapp: MiniappInfo): readonly MiniappProviderContribution[] {
  return miniapp.contributions?.providers?.filter((provider) => provider.kind === "scopes") ?? [];
}

/** Every scope id a miniapp declares through its scope providers. */
export function declaredScopes(miniapp: MiniappInfo): readonly string[] {
  const scopes = new Set<string>();
  for (const provider of scopeProviders(miniapp)) {
    for (const scope of provider.scopes ?? []) scopes.add(scope);
  }
  return [...scopes].sort((left, right) => left.localeCompare(right));
}

/**
 * The provider entry one command resolves to.
 *
 * A command may name its provider explicitly. Otherwise it uses the miniapp's
 * single commands provider. A command whose provider is not declared resolves
 * to null and is refused, not called.
 */
export function providerForCommand(
  miniapp: MiniappInfo,
  command: MiniappCommandContribution,
): MiniappProviderContribution | null {
  const providers =
    miniapp.contributions?.providers?.filter((provider) => provider.kind === "commands") ?? [];
  const entry = command.provider;
  if (entry === undefined) return providers[0] ?? null;
  return providers.find((provider) => provider.entry === entry) ?? null;
}

/** The declared provider for a scope call, or null. */
export function providerForScope(
  miniapp: MiniappInfo,
  scopeId: string,
): MiniappProviderContribution | null {
  return (
    scopeProviders(miniapp).find(
      (provider) => provider.scopes === undefined || provider.scopes.includes(scopeId),
    ) ?? null
  );
}

/**
 * The commands a miniapp offers the surface.
 *
 * Only a miniapp that declares the `commands` capability and a commands provider
 * contributes entries. A command with no provider is left out rather than shown
 * and then refused; an undeclared provider is refused by the broker.
 */
export function miniappCommandEntries(miniapp: MiniappInfo): readonly CommandEntry[] {
  if (!miniapp.capabilities.includes("commands")) return [];
  const commands = miniapp.contributions?.commands ?? [];
  const entries: CommandEntry[] = [];
  for (const command of commands) {
    const provider = providerForCommand(miniapp, command);
    if (provider === null) continue;
    entries.push({
      id: command.id,
      title: command.title,
      subtitle: command.subtitle ?? miniapp.name,
      keywords: command.keywords ?? [],
      scope: command.scope ?? "global",
      source: "miniapp",
      miniappId: miniapp.id,
      miniappName: miniapp.name,
      provider: provider.entry,
      icon: command.icon ?? null,
    });
  }
  return entries;
}

/** Every command this superapp can offer: its own first, then installed miniapps. */
export function discoverCommands(
  miniapps: readonly MiniappInfo[],
  superappCommands: readonly SuperappCommand[],
): readonly CommandEntry[] {
  return [
    ...superappCommands.map(superappCommandEntry),
    ...miniapps.flatMap(miniappCommandEntries),
  ];
}

/** A miniapp the surface can switch to. A superapp command has no app. */
export interface CommandApp {
  readonly id: string | null;
  readonly name: string;
  readonly scopes: readonly string[];
}

/** What the surface needs for one listing, independent of the command rows. */
export interface CommandSurfaceListing {
  readonly apps: readonly CommandApp[];
  readonly recent: readonly string[];
  readonly notice: string | null;
}

export function commandApps(
  miniapps: readonly MiniappInfo[],
  superappName = "Suite Desk",
): readonly CommandApp[] {
  const apps: CommandApp[] = [{ id: null, name: superappName, scopes: [] }];
  for (const miniapp of miniapps) {
    const scopes = declaredScopes(miniapp);
    const commands = miniappCommandEntries(miniapp);
    if (scopes.length === 0 && commands.length === 0) continue;
    apps.push({ id: miniapp.id, name: miniapp.name, scopes });
  }
  return apps;
}

function recentIndex(recentIds: readonly string[], id: string): number {
  const index = recentIds.indexOf(id);
  return index === -1 ? Number.POSITIVE_INFINITY : index;
}

/**
 * The deterministic match tier: exact title, then prefix, then keyword or
 * substring. `null` means the entry does not match.
 */
export function matchTier(entry: CommandEntry, query: string): number | null {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return 0;
  const title = entry.title.toLowerCase();
  if (title === needle) return 0;
  if (title.startsWith(needle)) return 1;
  if (entry.keywords.some((keyword) => keyword.toLowerCase().includes(needle))) return 2;
  if (title.includes(needle)) return 3;
  if ((entry.subtitle ?? "").toLowerCase().includes(needle)) return 4;
  if (entry.id.toLowerCase().includes(needle)) return 5;
  return null;
}

/**
 * Order commands for one query.
 *
 * The recorded order is exact title, prefix, keyword, local recency, title. This
 * implementation keeps the first three as a match tier and then uses recency and
 * title as tie-breakers, so an empty query is recency then title. There is no
 * popularity and no cross-app signal (S12.4).
 */
export function rankCommands(
  entries: readonly CommandEntry[],
  query: string,
  recentIds: readonly string[] = [],
): readonly CommandEntry[] {
  const matched: { readonly entry: CommandEntry; readonly tier: number }[] = [];
  for (const entry of entries) {
    const tier = matchTier(entry, query);
    if (tier !== null) matched.push({ entry, tier });
  }
  matched.sort((left, right) => {
    if (left.tier !== right.tier) return left.tier - right.tier;
    const leftRecent = recentIndex(recentIds, left.entry.id);
    const rightRecent = recentIndex(recentIds, right.entry.id);
    if (leftRecent !== rightRecent) {
      if (leftRecent === Number.POSITIVE_INFINITY) return 1;
      if (rightRecent === Number.POSITIVE_INFINITY) return -1;
      return leftRecent - rightRecent;
    }
    const title = left.entry.title.localeCompare(right.entry.title);
    if (title !== 0) return title;
    return left.entry.id.localeCompare(right.entry.id);
  });
  return matched.map((match) => match.entry);
}

/**
 * Local, clearable command recency.
 *
 * It is in the superapp session: it is not written to a profile, not keyed to an
 * app, never transmitted and gone when the superapp exits. Clearing it empties the
 * list the surface shows.
 */
export class CommandRecency {
  readonly #limit: number;
  #order: string[] = [];

  constructor(limit = 20) {
    this.#limit = limit;
  }

  touch(id: string): void {
    this.#order = [id, ...this.#order.filter((candidate) => candidate !== id)].slice(
      0,
      this.#limit,
    );
  }

  clear(): void {
    this.#order = [];
  }

  order(): readonly string[] {
    return [...this.#order];
  }
}

/** Display rows one scope last returned, with the instant they arrived. */
export interface CachedScopeRows {
  readonly items: readonly CommandScopeItem[];
  readonly fetchedAt: number;
}

/** In-memory display-row cache. It holds rows, never document bytes. */
export class ScopeRowsCache {
  readonly #rows = new Map<string, CachedScopeRows>();

  set(miniappId: string, scopeId: string, items: readonly CommandScopeItem[], now: number): void {
    this.#rows.set(scopeCacheKey(miniappId, scopeId), { items, fetchedAt: now });
  }

  get(miniappId: string, scopeId: string): CachedScopeRows | null {
    return this.#rows.get(scopeCacheKey(miniappId, scopeId)) ?? null;
  }

  forget(miniappId: string, scopeId: string): void {
    this.#rows.delete(scopeCacheKey(miniappId, scopeId));
  }

  clear(): void {
    this.#rows.clear();
  }

  size(): number {
    return this.#rows.size;
  }
}

/**
 * A named placeholder for an app or scope this build cannot resolve.
 *
 * Contract rule: unknown stays visible as a named placeholder, never hidden.
 */
export function unknownScopePlaceholder(miniappId: string, scopeId?: string): CommandScope {
  return {
    id: scopeId ?? miniappId,
    title: scopeId === undefined ? `${miniappId} (not installed)` : `${scopeId} (unknown scope)`,
    subtitle:
      scopeId === undefined
        ? "This app is not installed on this superapp."
        : `${miniappId} does not declare the ${scopeId} scope.`,
  };
}

/** The placeholder row a closed miniapp leaves in place of live rows. */
export function closedScopePlaceholder(miniappName: string, stale: boolean): CommandScopeItem {
  return {
    id: "placeholder",
    title: stale ? "Open app to refresh" : "Open the app to load this scope",
    subtitle: miniappName,
    detail: stale
      ? "The rows below were cached while the app was open."
      : "A closed miniapp cannot answer a scope call.",
  };
}

/** A refusal sentence a person can read. */
export function commandRefusal(miniappName: string, reason: string): CommandOutcome {
  return { ok: false, message: `${miniappName}: ${reason}` };
}
