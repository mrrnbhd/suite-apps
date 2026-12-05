import type { ReactNode } from "react";
import { Button } from "../Button.js";
import { hasMiniappMark, MiniappMark } from "./MiniappMark.js";
import type { MiniappRow } from "./types.js";

/**
 * The launcher shelf.
 *
 * Home's first tile is superapp content: the installed apps, one official mark each, and
 * the way to the catalogue. It is not a second library. The catalogue, the preview and
 * the install record stay in Settings → Miniapps and the Command Surface; the shelf only
 * opens an app and offers Add apps.
 *
 * Every action is a callback into the superapp. This component never reads a store, a
 * document or a miniapp. A known app always draws its official mark; an app this build has
 * no artwork for falls back to its initial, which is the one letter tile that is honest.
 */
export interface AppShelfProps {
  /** Installed apps, in the superapp's order. */
  readonly miniapps: readonly MiniappRow[];
  /** Open an installed app. */
  readonly onOpen: (id: string) => void;
  /** Open the existing catalogue in Settings → Miniapps. */
  readonly onAddApps: () => void;
  /** Choose a `.suiteminiapp` the device already holds, when the superapp offers it. */
  readonly onAddMiniapp?: () => Promise<unknown> | unknown;
  readonly onError?: (error: unknown) => void;
  readonly "data-testid"?: string;
}

function initial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

function AppTile({
  miniapp,
  onOpen,
}: {
  readonly miniapp: MiniappRow;
  readonly onOpen: (id: string) => void;
}) {
  return (
    <button
      className="app-shelf-tile"
      type="button"
      aria-label={`Open ${miniapp.name}`}
      onClick={() => onOpen(miniapp.id)}
      data-miniapp-id={miniapp.id}
    >
      {hasMiniappMark(miniapp.id) ? (
        <MiniappMark id={miniapp.id} size="xl" />
      ) : (
        <span
          className="app-shelf-mark app-shelf-fallback"
          data-initial={initial(miniapp.name)}
          aria-hidden="true"
        />
      )}
      <span className="app-shelf-name">{miniapp.name}</span>
    </button>
  );
}

function PlusMark({ children }: { readonly children: ReactNode }) {
  return (
    <span className="app-shelf-mark app-shelf-plus" aria-hidden="true">
      {children}
    </span>
  );
}

export function AppShelf({
  miniapps,
  onOpen,
  onAddApps,
  onAddMiniapp,
  onError,
  "data-testid": testId = "app-shelf",
}: AppShelfProps): ReactNode {
  const addFromFile = (): void => {
    if (onAddMiniapp === undefined) return;
    void Promise.resolve(onAddMiniapp()).catch((error: unknown) => onError?.(error));
  };

  return (
    <div
      className="app-shelf"
      data-testid={testId}
      role="group"
      aria-label={`Apps shelf, ${miniapps.length} ${miniapps.length === 1 ? "app" : "apps"}`}
    >
      <div className="app-shelf-bar">
        <span className="app-shelf-count">
          {miniapps.length === 0 ? "No apps" : `${miniapps.length} installed`}
        </span>
        {miniapps.length === 0 ? null : (
          <Button variant="ghost" onClick={onAddApps}>
            Add apps
          </Button>
        )}
      </div>
      {miniapps.length === 0 ? (
        <div className="app-shelf-empty">
          <p>
            <strong>No apps yet</strong>
            <span>Add one to put it on this shelf.</span>
          </p>
          <div className="app-shelf-empty-actions">
            <Button variant="secondary" onClick={onAddApps}>
              Add apps
            </Button>
            {onAddMiniapp === undefined ? null : (
              <Button variant="ghost" onClick={addFromFile}>
                Install from a file…
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="app-shelf-grid">
          {miniapps.map((miniapp) => (
            <AppTile key={miniapp.id} miniapp={miniapp} onOpen={onOpen} />
          ))}
          <button
            className="app-shelf-tile app-shelf-add"
            type="button"
            aria-label="Add apps from the catalogue"
            onClick={onAddApps}
          >
            <PlusMark>
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path
                  d="M8 3v10M3 8h10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </PlusMark>
            <span className="app-shelf-name">Add apps</span>
          </button>
        </div>
      )}
    </div>
  );
}
