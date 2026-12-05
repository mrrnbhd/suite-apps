import type { LibraryEntry } from "../../core/index.js";
import { Button } from "@suite/ui";
import { useEffect, useState } from "react";
import { EmptyState } from "../components/EmptyState";
import { getBridge } from "../platform/bridge";

/**
 * The first screen on a host that mounts a miniapp with no budget open.
 *
 * Suite Go has no file picker or shell window to hand Budget a file, so a fresh
 * install lists no documents. The old launcher was removed when the host was
 * expected to route; this is the smallest surface that makes an empty library a
 * place a person can act from rather than a blank frame. Creating and importing
 * both stay in the app's existing dialogs.
 */
export function BudgetLauncher({
  onOpen,
  onCreate,
  onImport,
  busy,
}: {
  readonly onOpen: (id: string) => void;
  readonly onCreate: () => void;
  readonly onImport: () => void;
  readonly busy: boolean;
}) {
  const [entries, setEntries] = useState<readonly LibraryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void getBridge()
      .listBudgets()
      .then((library) => {
        if (live) setEntries(library);
      })
      .catch((cause: unknown) => {
        if (live) {
          setError(cause instanceof Error ? cause.message : "The budget library could not be read.");
          setEntries([]);
        }
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-y-auto bg-canvas text-ink"
      data-testid="budget-launcher"
    >
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-5 py-8 md:px-8 md:py-12">
        <header>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-faint">Suite Budget</p>
          <h1 className="mt-1 text-[22px] font-semibold tracking-tight">Your budgets</h1>
          <p className="mt-1 text-[12px] leading-5 text-muted">
            One file, one currency, one person. Everything stays on this device.
          </p>
        </header>

        {error === null ? null : (
          <p role="alert" className="rounded-lg border border-line bg-raised px-3 py-2 text-[12px]">
            {error}
          </p>
        )}

        {entries === null ? (
          <p className="py-8 text-center text-[12px] text-muted" role="status">
            Opening the library…
          </p>
        ) : entries.length === 0 ? (
          <div data-testid="budget-empty">
            <EmptyState
              title="No budgets yet"
              body="A budget is one file. Create the first one and add accounts, categories and transactions as you go."
              action={
                <>
                  <Button variant="primary" onClick={onCreate} disabled={busy}>
                    New budget
                  </Button>
                  <Button onClick={onImport} disabled={busy}>
                    Import budget…
                  </Button>
                </>
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
            {entries.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  data-testid={`budget-open-${entry.id}`}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised"
                  onClick={() => onOpen(entry.id)}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[13px] font-medium">{entry.name}</span>
                    <span className="text-[11px] text-faint">
                      {entry.currency} · last opened {new Date(entry.lastOpenedAt).toLocaleDateString()}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-faint">
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {entries !== null && entries.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={onCreate} disabled={busy}>
              New budget
            </Button>
            <Button onClick={onImport} disabled={busy}>
              Import budget…
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
