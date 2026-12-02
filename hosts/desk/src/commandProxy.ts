import type { CommandOutcome } from "@suite/contracts";
import type { CommandListing, ScopeView, SearchView } from "./commandBroker.js";
import { commandClearsQuery, commandInvocationArgs, isOverlayCommand } from "./shared.js";

/**
 * The overlay's Command Surface proxy.
 *
 * The surface is live, so the overlay page has to ask for discovery, search, scope
 * rows, invocation, capture and recents. It never has the broker, a pack or a
 * document; it forwards one validated request and main calls the same helpers the
 * chrome channels use. A malformed request answers `undefined` before any service
 * call, which is the whole security boundary on this channel.
 */
export interface CommandProxyOperations {
  listing(query: string): CommandListing;
  search(query: string, scope: string): Promise<SearchView>;
  items(packId: string, scopeId: string, limit: number | undefined): Promise<ScopeView>;
  invoke(commandId: string, scope: string, args: unknown): Promise<CommandOutcome>;
  capture(packId: string, scopeId: string, values: unknown): Promise<CommandOutcome>;
  openItem(packId: string, scopeId: string, itemId: string): Promise<CommandOutcome>;
  openLink(link: string): Promise<void>;
  clearRecents(): CommandListing;
}

/** What one overlay invocation answers: the outcome and whether to clear the line. */
export interface CommandProxyInvokeResult {
  readonly outcome: CommandOutcome;
  readonly clearQuery: boolean;
}

/**
 * Validate one request, then call the host operation it names.
 *
 * `invoke` carries text rather than arguments: main applies the one quick-capture rule
 * (`commandInvocationArgs`) and answers whether the surface should clear its input
 * (`commandClearsQuery`), so the overlay never has to name an app.
 */
export function routeOverlayCommand(request: unknown, operations: CommandProxyOperations): unknown {
  if (!isOverlayCommand(request)) return undefined;

  switch (request.method) {
    case "list":
      return operations.listing(request.query);
    case "search":
      return operations.search(request.query, request.scope);
    case "items":
      return operations.items(request.packId, request.scopeId, request.limit);
    case "invoke":
      return operations
        .invoke(
          request.commandId,
          request.scope,
          commandInvocationArgs(request.commandId, request.text),
        )
        .then(
          (outcome): CommandProxyInvokeResult => ({
            outcome,
            clearQuery: commandClearsQuery(request.commandId, outcome),
          }),
        );
    case "capture":
      return operations.capture(request.packId, request.scopeId, { title: request.text });
    case "open-item":
      return operations.openItem(request.packId, request.scopeId, request.itemId);
    case "open-hit":
      return operations.openLink(request.link);
    case "clear-recents":
      return operations.clearRecents();
  }
}
