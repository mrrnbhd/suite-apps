import { DropdownMenu, DropdownMenuItem } from "@suite/ui";
import { todayKey } from "../../core/index.js";
import { ChevronDown } from "lucide-react";

import { useUiStore } from "../store/uiStore";
import { resolveView, views } from "./views";

/**
 * The bar's navigation takeover.
 *
 * It reads the same registry the rail does, so a new surface appears in both without a second
 * list. The rail stays: this is the compact switcher, and the rail is the full navigation.
 */
export function ViewMenu() {
  const view = useUiStore((state) => state.view);
  const setView = useUiStore((state) => state.setView);
  const setSelectedDate = useUiStore((state) => state.setSelectedDate);
  const active = resolveView(views, view);
  const ActiveIcon = active.icon;

  function go(id: (typeof views)[keyof typeof views]["id"]): void {
    setView(id);
    if (id === "today") setSelectedDate(todayKey());
  }

  return (
    <DropdownMenu
      trigger={
        <button
          type="button"
          aria-label={`Switch view (${active.label})`}
          className="flex h-7 min-w-0 max-w-40 items-center gap-1.5 rounded-md border border-line bg-panel px-2 text-[12px] text-ink transition-colors touch hover:bg-raised"
        >
          <ActiveIcon size={14} />
          <span className="min-w-0 flex-1 truncate text-left">{active.label}</span>
          <ChevronDown size={13} aria-hidden="true" />
        </button>
      }
      sideOffset={6}
      className="min-w-44"
    >
      {Object.values(views).map((destination) => {
        const Icon = destination.icon;
        const current = destination.id === view;
        return (
          <DropdownMenuItem
            key={destination.id}
            label={destination.label}
            icon={<Icon size={14} />}
            current={current}
            onSelect={() => go(destination.id)}
          />
        );
      })}
    </DropdownMenu>
  );
}
