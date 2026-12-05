import type { ReactNode } from "react";
import { Button } from "../Button.js";
import { hasPackMark, PackMark } from "./PackMark.js";
import type { PackRow } from "./types.js";

/**
 * The launcher shelf.
 *
 * Home's first tile is host content: the installed apps, one official mark each, and
 * the way to the catalogue. It is not a second library. The catalogue, the preview and
 * the install record stay in Settings → Packs and the Command Surface; the shelf only
 * opens an app and offers Add apps.
 *
 * Every action is a callback into the host. This component never reads a store, a
 * document or a pack. A known app always draws its official mark; an app this build has
 * no artwork for falls back to its initial, which is the one letter tile that is honest.
 */
export interface AppShelfProps {
  /** Installed apps, in the host's order. */
  readonly packs: readonly PackRow[];
  /** Open an installed app. */
  readonly onOpen: (id: string) => void;
  /** Open the existing catalogue in Settings → Packs. */
  readonly onAddApps: () => void;
  /** Choose a `.suiteminiapp` the device already holds, when the host offers it. */
  readonly onAddPack?: () => Promise<unknown> | unknown;
  readonly onError?: (error: unknown) => void;
  readonly "data-testid"?: string;
}

function initial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

function AppTile({ pack, onOpen }: { readonly pack: PackRow; readonly onOpen: (id: string) => void }) {
  return (
    <button
      className="app-shelf-tile"
      type="button"
      aria-label={`Open ${pack.name}`}
      onClick={() => onOpen(pack.id)}
      data-pack-id={pack.id}
    >
      {hasPackMark(pack.id) ? (
        <PackMark id={pack.id} size="xl" />
      ) : (
        <span
          className="app-shelf-mark app-shelf-fallback"
          data-initial={initial(pack.name)}
          aria-hidden="true"
        />
      )}
      <span className="app-shelf-name">{pack.name}</span>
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
  packs,
  onOpen,
  onAddApps,
  onAddPack,
  onError,
  "data-testid": testId = "app-shelf",
}: AppShelfProps): ReactNode {
  const addFromFile = (): void => {
    if (onAddPack === undefined) return;
    void Promise.resolve(onAddPack()).catch((error: unknown) => onError?.(error));
  };

  return (
    <div className="app-shelf" data-testid={testId}
      role="group"
      aria-label={`Apps shelf, ${packs.length} ${packs.length === 1 ? "app" : "apps"}`}>
      <div className="app-shelf-bar">
        <span className="app-shelf-count">{packs.length === 0 ? "No apps" : `${packs.length} installed`}</span>
        {packs.length === 0 ? null : (
          <Button variant="ghost" onClick={onAddApps}>
            Add apps
          </Button>
        )}
      </div>
      {packs.length === 0 ? (
        <div className="app-shelf-empty">
          <p>
            <strong>No apps yet</strong>
            <span>Add one to put it on this shelf.</span>
          </p>
          <div className="app-shelf-empty-actions">
            <Button variant="secondary" onClick={onAddApps}>
              Add apps
            </Button>
            {onAddPack === undefined ? null : (
              <Button variant="ghost" onClick={addFromFile}>
                Install from a file…
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="app-shelf-grid">
          {packs.map((pack) => (
            <AppTile key={pack.id} pack={pack} onOpen={onOpen} />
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
