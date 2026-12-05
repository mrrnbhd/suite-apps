import { DropdownMenu, DropdownMenuCheckItem } from "@suite/ui";
import { ChevronDown } from "lucide-react";

import { useUiStore } from "../state/atoms";
import { PRIMARY_VIEWS, VIEW_CHROME } from "./views";

/**
 * The bar's navigation takeover.
 *
 * It offers the same three views the rail leads with, from the one registry the rail reads.
 * Schedules, Payees and Rules stay in the rail's Tools section rather than making the bar a
 * second full index.
 */
export function ViewMenu() {
  const view = useUiStore((state) => state.view);
  const setView = useUiStore((state) => state.setView);
  const active = VIEW_CHROME[view];
  const ActiveIcon = active.icon;

  return (
    <DropdownMenu
      trigger={
        <button
          type="button"
          aria-label={`Switch view (${active.label})`}
          className="flex h-7 min-w-0 max-w-40 items-center gap-1.5 rounded-md border border-line bg-panel px-2 text-[12px] text-ink transition-colors hover:bg-raised"
        >
          <ActiveIcon size={14} />
          <span className="min-w-0 flex-1 truncate text-left">{active.label}</span>
          <ChevronDown size={13} aria-hidden="true" />
        </button>
      }
      align="start"
      sideOffset={6}
      className="min-w-40"
    >
      {PRIMARY_VIEWS.map((destination) => (
        <DropdownMenuCheckItem
          key={destination.id}
          checked={destination.id === view}
          icon={<destination.icon size={14} />}
          label={destination.label}
          onSelect={() => setView(destination.id)}
        />
      ))}
    </DropdownMenu>
  );
}
