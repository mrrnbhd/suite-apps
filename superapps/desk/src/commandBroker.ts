import {
  type CommandOutcome,
  type CommandProviderRequest,
  type CommandProviderResponse,
  type CommandScope,
  type CommandScopeItem,
  type CommandSearchResult,
  isScopeId,
  parseCommandProviderResponse,
} from "@suite/miniapp/contracts/commands";
import {
  type CommandApp,
  type CommandEntry,
  CommandRecency,
  type CommandSurfaceListing,
  closedScopePlaceholder,
  commandApps,
  commandRefusal,
  declaredScopes,
  discoverCommands,
  providerForCommand,
  providerForScope,
  rankCommands,
  ScopeRowsCache,
  type SuperappCommand,
  scopeProviders,
  searchProvider,
  superappCommandEntry,
  unknownScopePlaceholder,
} from "./commandSurface.js";
import type { MiniappInfo } from "./miniapps.js";

/** The sender the scoped command channel is scoped to. It never names a miniapp from the renderer. */
export interface CommandProviderSender {
  readonly miniappId: string;
  readonly webContentsId: number;
}

/** The superapp side of the scoped channel. Tests inject a fake. */
export interface CommandChannel {
  invoke(
    sender: CommandProviderSender,
    entry: string,
    request: CommandProviderRequest,
  ): Promise<unknown>;
}

export interface CommandBrokerOptions {
  miniapps(): readonly MiniappInfo[];
  superappCommands: readonly SuperappCommand[];
  /** The live renderer for a miniapp, or null when no tab has it open. */
  findSender(miniappId: string): CommandProviderSender | null;
  /** Ask for the `commands` capability at its install tier. False is a refusal. */
  ensureConsent(miniapp: MiniappInfo): Promise<boolean>;
  /** Send one request over the separate command channel. */
  channel: CommandChannel;
  recency?: CommandRecency;
  cache?: ScopeRowsCache;
  now?: () => number;
}

/** One command the surface may show. */
export interface CommandMatch {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly scope: string;
  readonly source: "superapp" | "miniapp";
  readonly miniappId: string | null;
  readonly miniappName: string;
  readonly keywords: readonly string[];
}

export interface CommandListing extends CommandSurfaceListing {
  readonly commands: readonly CommandMatch[];
}

export interface ScopeView {
  readonly ok: boolean;
  readonly scopes: readonly CommandScope[];
  readonly items: readonly CommandScopeItem[];
  /** Age of the cached rows in milliseconds, or null when they are live. */
  readonly ageMs: number | null;
  readonly stale: boolean;
  readonly placeholder: boolean;
  readonly message: string | null;
}

export interface SearchHit {
  readonly miniappId: string;
  readonly miniappName: string;
  readonly id: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly open: string;
}

export interface SearchView {
  readonly ok: boolean;
  readonly hits: readonly SearchHit[];
  readonly message: string | null;
}

function plainArguments(value: unknown): Readonly<Record<string, string>> | null {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const entries = Object.entries(record);
  if (entries.length > 64) return null;
  const clean: Record<string, string> = {};
  for (const [key, item] of entries) {
    if (typeof item !== "string" || key.length === 0 || key.length > 64 || item.length > 2_000) {
      return null;
    }
    clean[key] = item;
  }
  return clean;
}

/** Only a `suite://` link may be handed back to the superapp to route. */
export function suiteOpenLink(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 2_048) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "suite:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function outcomeFrom(response: CommandProviderResponse, fallback: string): CommandOutcome {
  const message =
    response.message !== undefined && response.message.length > 0 ? response.message : fallback;
  const open = suiteOpenLink(response.open);
  return {
    ok: response.ok,
    message,
    ...(open === null ? {} : { open }),
  };
}

function scopeTitle(id: string): string {
  const words = id.replace(/[._-]+/gu, " ").trim();
  return words.length === 0 ? id : words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The Command Surface broker.
 *
 * It reads declarations, asks consent, invokes only a declared provider entry
 * over the separate command channel, and caches display rows by miniapp and scope.
 * It never reads or writes a miniapp document.
 */
export class CommandBroker {
  readonly #options: CommandBrokerOptions;
  readonly #recency: CommandRecency;
  readonly #cache: ScopeRowsCache;
  readonly #now: () => number;

  constructor(options: CommandBrokerOptions) {
    this.#options = options;
    this.#recency = options.recency ?? new CommandRecency();
    this.#cache = options.cache ?? new ScopeRowsCache();
    this.#now = options.now ?? (() => Date.now());
  }

  miniapps(): readonly MiniappInfo[] {
    return this.#options.miniapps();
  }

  apps(): readonly CommandApp[] {
    return commandApps(this.miniapps());
  }

  recent(): readonly string[] {
    return this.#recency.order();
  }

  clearRecents(): void {
    this.#recency.clear();
  }

  listing(query: string): CommandListing {
    const entries = discoverCommands(this.miniapps(), this.#options.superappCommands);
    const ordered = rankCommands(entries, query, this.#recency.order());
    return {
      commands: ordered.map((entry) => ({
        id: entry.id,
        title: entry.title,
        subtitle: entry.subtitle,
        scope: entry.scope,
        source: entry.source,
        miniappId: entry.miniappId,
        miniappName: entry.miniappName,
        keywords: entry.keywords,
      })),
      apps: commandApps(this.miniapps()),
      recent: this.#recency.order(),
      notice: null,
    };
  }

  /** Run one command. A superapp command runs locally; a miniapp command crosses the channel. */
  async invoke(
    commandId: string,
    scope = "global",
    rawArguments: unknown = {},
  ): Promise<CommandOutcome> {
    const command = this.#declaredCommands().find((entry) => entry.id === commandId);
    if (command === undefined) {
      return { ok: false, message: `No command named ${commandId} is installed.` };
    }
    if (!isScopeId(scope)) {
      return { ok: false, message: `${scope} is not a scope id.` };
    }

    if (command.source === "superapp") {
      const superapp = this.#options.superappCommands.find(
        (candidate) => candidate.id === commandId,
      );
      if (superapp === undefined) return { ok: false, message: `No command named ${commandId}.` };
      const outcome = await superapp.run();
      if (outcome.ok) this.#recency.touch(commandId);
      return outcome;
    }

    const miniappId = command.miniappId;
    if (miniappId === null) return { ok: false, message: `${command.title} has no miniapp.` };
    const miniapp = this.miniapps().find((candidate) => candidate.id === miniappId);
    if (miniapp === undefined) {
      return { ok: false, message: `${command.miniappName} is not installed.` };
    }
    if (!miniapp.capabilities.includes("commands")) {
      return commandRefusal(miniapp.name, "it did not declare the commands capability.");
    }

    const declaration = (miniapp.contributions?.commands ?? []).find(
      (candidate) => candidate.id === commandId,
    );
    if (declaration === undefined) {
      return commandRefusal(miniapp.name, `${commandId} is not declared in its manifest.`);
    }
    const provider = providerForCommand(miniapp, declaration);
    if (provider === null) {
      return commandRefusal(
        miniapp.name,
        `${commandId} names a provider the manifest does not declare.`,
      );
    }

    const argumentsValue = plainArguments(rawArguments);
    if (argumentsValue === null) {
      return commandRefusal(miniapp.name, "its arguments are not a record of strings.");
    }

    let allowed: boolean;
    try {
      allowed = await this.#options.ensureConsent(miniapp);
    } catch {
      allowed = false;
    }
    if (!allowed) {
      return commandRefusal(
        miniapp.name,
        "commands are off for this miniapp. Ask again on its card.",
      );
    }

    const sender = this.#options.findSender(miniapp.id);
    if (sender === null) {
      return { ok: false, message: `Open ${miniapp.name} to run ${command.title}.` };
    }

    const request: CommandProviderRequest = {
      kind: "commands",
      commandId,
      scope,
      arguments: argumentsValue,
    };
    const parsed = await this.#call(sender, provider.entry, request, miniapp.name);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    const outcome = outcomeFrom(parsed.value, `${command.title} ran.`);
    if (outcome.ok) this.#recency.touch(commandId);
    return outcome;
  }

  /** The scopes a miniapp serves, by declared ids until its renderer answers. */
  async scopes(miniappId: string): Promise<ScopeView> {
    const miniapp = this.miniapps().find((candidate) => candidate.id === miniappId);
    if (miniapp === undefined) {
      return {
        ok: false,
        scopes: [unknownScopePlaceholder(miniappId)],
        items: [],
        ageMs: null,
        stale: false,
        placeholder: true,
        message: `${miniappId} is not installed on this superapp.`,
      };
    }

    const declared = declaredScopes(miniapp);
    const provider = scopeProviders(miniapp)[0];
    if (provider === undefined) {
      return {
        ok: false,
        scopes: [unknownScopePlaceholder(miniapp.id)],
        items: [],
        ageMs: null,
        stale: false,
        placeholder: true,
        message: `${miniapp.name} declares no scope provider.`,
      };
    }

    const sender = this.#options.findSender(miniapp.id);
    if (sender === null) {
      return {
        ok: true,
        scopes: declared.map((id) => ({ id, title: scopeTitle(id), subtitle: miniapp.name })),
        items: [],
        ageMs: null,
        stale: false,
        placeholder: declared.length === 0,
        message: declared.length === 0 ? `${miniapp.name} declares no scopes.` : null,
      };
    }

    const parsed = await this.#call(
      sender,
      provider.entry,
      { kind: "scopes", call: "scopes" },
      miniapp.name,
    );
    if (!parsed.ok) {
      return {
        ok: false,
        scopes: declared.map((id) => ({ id, title: scopeTitle(id), subtitle: miniapp.name })),
        items: [],
        ageMs: null,
        stale: false,
        placeholder: declared.length === 0,
        message: parsed.message,
      };
    }
    return {
      ok: parsed.value.ok,
      scopes: parsed.value.scopes ?? [],
      items: [],
      ageMs: null,
      stale: false,
      placeholder: (parsed.value.scopes ?? []).length === 0,
      message: parsed.value.message ?? null,
    };
  }

  /** Rows for one scope. A closed miniapp leaves cached rows with an age. */
  async items(miniappId: string, scopeId: string, limit = 20): Promise<ScopeView> {
    const miniapp = this.miniapps().find((candidate) => candidate.id === miniappId);
    if (miniapp === undefined) {
      return this.#placeholderItems(
        miniappId,
        scopeId,
        `${miniappId} is not installed on this superapp.`,
      );
    }
    if (!isScopeId(scopeId)) {
      return this.#placeholderItems(miniappId, scopeId, `${scopeId} is not a scope id.`);
    }

    const provider = providerForScope(miniapp, scopeId);
    if (provider === null) {
      return this.#placeholderItems(
        miniappId,
        scopeId,
        `${miniapp.name} does not declare the ${scopeId} scope.`,
      );
    }

    const sender = this.#options.findSender(miniapp.id);
    if (sender === null) return this.#cachedOrPlaceholder(miniapp, scopeId);

    const parsed = await this.#call(
      sender,
      provider.entry,
      { kind: "scopes", call: "items", scopeId, limit },
      miniapp.name,
    );
    if (!parsed.ok) return this.#cachedOrPlaceholder(miniapp, scopeId, parsed.message);

    const items = parsed.value.items ?? [];
    this.#cache.set(miniapp.id, scopeId, items, this.#now());
    return {
      ok: parsed.value.ok,
      scopes: [],
      items,
      ageMs: 0,
      stale: false,
      placeholder: items.length === 0,
      message: parsed.value.message ?? (items.length === 0 ? "No rows in this scope." : null),
    };
  }

  /** Capture into one scope. The miniapp validates the values itself. */
  async capture(miniappId: string, scopeId: string, rawValues: unknown): Promise<CommandOutcome> {
    const miniapp = this.miniapps().find((candidate) => candidate.id === miniappId);
    if (miniapp === undefined) return { ok: false, message: `${miniappId} is not installed.` };
    if (!miniapp.capabilities.includes("commands")) {
      return commandRefusal(miniapp.name, "it did not declare the commands capability.");
    }
    const provider = providerForScope(miniapp, scopeId);
    if (provider === null) {
      return commandRefusal(miniapp.name, `it does not declare the ${scopeId} scope.`);
    }
    const values = plainArguments(rawValues);
    if (values === null) {
      return commandRefusal(miniapp.name, "its capture values are not a record of strings.");
    }

    let allowed: boolean;
    try {
      allowed = await this.#options.ensureConsent(miniapp);
    } catch {
      allowed = false;
    }
    if (!allowed) {
      return commandRefusal(
        miniapp.name,
        "commands are off for this miniapp. Ask again on its card.",
      );
    }

    const sender = this.#options.findSender(miniapp.id);
    if (sender === null) {
      return { ok: false, message: `Open ${miniapp.name} to capture into ${scopeId}.` };
    }

    const parsed = await this.#call(
      sender,
      provider.entry,
      { kind: "scopes", call: "capture", scopeId, values },
      miniapp.name,
    );
    if (!parsed.ok) return { ok: false, message: parsed.message };
    const outcome = outcomeFrom(parsed.value, `Captured into ${scopeId}.`);
    if (outcome.ok) this.#cache.forget(miniapp.id, scopeId);
    return outcome;
  }

  /** Open one row, or the whole scope when no item is named. */
  async open(miniappId: string, scopeId: string, itemId?: string): Promise<CommandOutcome> {
    const miniapp = this.miniapps().find((candidate) => candidate.id === miniappId);
    if (miniapp === undefined) return { ok: false, message: `${miniappId} is not installed.` };
    const provider = providerForScope(miniapp, scopeId);
    if (provider === null) {
      return commandRefusal(miniapp.name, `it does not declare the ${scopeId} scope.`);
    }
    const sender = this.#options.findSender(miniapp.id);
    if (sender === null) {
      return { ok: false, message: `Open ${miniapp.name} to open that row.` };
    }
    const parsed = await this.#call(
      sender,
      provider.entry,
      { kind: "scopes", call: "open", scopeId, ...(itemId === undefined ? {} : { itemId }) },
      miniapp.name,
    );
    if (!parsed.ok) return { ok: false, message: parsed.message };
    return outcomeFrom(parsed.value, `Opened ${scopeId}.`);
  }

  /**
   * Ask every open miniapp with a search provider. The superapp aggregates display
   * metadata and opens a hit through its deep link; it never indexes content.
   */
  async search(query: string, scope = "global", limit = 20): Promise<SearchView> {
    const trimmed = query.trim();
    if (trimmed.length === 0) return { ok: true, hits: [], message: null };

    const hits: SearchHit[] = [];
    const messages: string[] = [];
    for (const miniapp of this.miniapps()) {
      if (!miniapp.capabilities.includes("commands")) continue;
      const provider = searchProvider(miniapp);
      if (provider === null) continue;
      const sender = this.#options.findSender(miniapp.id);
      if (sender === null) {
        messages.push(`Open ${miniapp.name} to search it.`);
        continue;
      }
      const parsed = await this.#call(
        sender,
        provider.entry,
        { kind: "search", query: trimmed, scope, limit },
        miniapp.name,
      );
      if (!parsed.ok) {
        messages.push(parsed.message);
        continue;
      }
      for (const result of parsed.value.results ?? []) {
        const open = suiteOpenLink(result.open);
        if (open === null) continue;
        hits.push({
          miniappId: miniapp.id,
          miniappName: miniapp.name,
          id: result.id,
          title: result.title,
          subtitle: result.subtitle ?? miniapp.name,
          open,
        });
      }
    }
    hits.sort(
      (left, right) => left.title.localeCompare(right.title) || left.id.localeCompare(right.id),
    );
    return { ok: true, hits: hits.slice(0, limit), message: messages[0] ?? null };
  }

  /**
   * Every declared command, including a miniapp that lost the capability or names a
   * provider this build cannot resolve. Listing filters those out; invocation
   * still finds them so the refusal names the real reason instead of pretending
   * the command does not exist.
   */
  #declaredCommands(): readonly CommandEntry[] {
    const superapp = this.#options.superappCommands.map(superappCommandEntry);
    const miniapps = this.miniapps().flatMap((miniapp) =>
      (miniapp.contributions?.commands ?? []).map((command) => {
        const provider = providerForCommand(miniapp, command);
        return {
          id: command.id,
          title: command.title,
          subtitle: command.subtitle ?? miniapp.name,
          keywords: command.keywords ?? [],
          scope: command.scope ?? "global",
          source: "miniapp" as const,
          miniappId: miniapp.id,
          miniappName: miniapp.name,
          provider: provider?.entry ?? null,
          icon: command.icon ?? null,
        };
      }),
    );
    return [...superapp, ...miniapps];
  }

  async #call(
    sender: CommandProviderSender,
    entry: string,
    request: CommandProviderRequest,
    miniappName: string,
  ): Promise<
    | { readonly ok: true; readonly value: CommandProviderResponse }
    | { readonly ok: false; readonly message: string }
  > {
    let raw: unknown;
    try {
      raw = await this.#options.channel.invoke(sender, entry, request);
    } catch (error) {
      return {
        ok: false,
        message: `${miniappName} did not answer: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
    const parsed = parseCommandProviderResponse(raw);
    if (!parsed.ok)
      return { ok: false, message: `${miniappName} answered with ${parsed.message}.` };
    return { ok: true, value: parsed.value };
  }

  #placeholderItems(miniappId: string, _scopeId: string, message: string): ScopeView {
    return {
      ok: false,
      scopes: [],
      items: [closedScopePlaceholder(miniappId, false)],
      ageMs: null,
      stale: false,
      placeholder: true,
      message,
    };
  }

  #cachedOrPlaceholder(miniapp: MiniappInfo, scopeId: string, message?: string): ScopeView {
    const cached = this.#cache.get(miniapp.id, scopeId);
    if (cached === null) {
      return {
        ok: false,
        scopes: [],
        items: [closedScopePlaceholder(miniapp.name, false)],
        ageMs: null,
        stale: false,
        placeholder: true,
        message: message ?? `Open ${miniapp.name} to load ${scopeId}.`,
      };
    }
    return {
      ok: true,
      scopes: [],
      items: cached.items,
      ageMs: Math.max(0, this.#now() - cached.fetchedAt),
      stale: true,
      placeholder: cached.items.length === 0,
      message: message ?? `Open ${miniapp.name} to refresh.`,
    };
  }
}

export type { CommandEntry, CommandSearchResult, SuperappCommand };
