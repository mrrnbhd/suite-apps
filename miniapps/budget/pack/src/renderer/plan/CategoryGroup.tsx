import {
  type Category,
  type CategoryGroup as CategoryGroupRecord,
  formatMoney,
  type GroupMonthState,
  type MonthKey,
} from "../../core/index.js";
import { DropdownMenu, DropdownMenuItem, DropdownMenuSeparator } from "@suite/ui";
import { ChevronDown, MoreHorizontal, Plus } from "lucide-react";

import { CategoryRow } from "./CategoryRow";

export function CategoryGroup({
  group,
  collapsed,
  startIndex,
  month,
  currency,
  scale,
  onToggle,
  onAddCategory,
  onEditTarget,
  onMoveMoney,
  onRenameCategory,
  onHideCategory,
  onDeleteCategory,
  onRenameGroup,
  onHideGroup,
  onDeleteGroup,
}: {
  group: GroupMonthState;
  collapsed: boolean;
  startIndex: number;
  month: MonthKey;
  currency: string;
  scale: number;
  onToggle: () => void;
  onAddCategory: (groupId: string) => void;
  onEditTarget: (categoryId: string) => void;
  onMoveMoney: () => void;
  onRenameCategory: (category: Category) => void;
  onHideCategory: (category: Category) => void;
  onDeleteCategory: (category: Category) => void;
  onRenameGroup: (group: CategoryGroupRecord) => void;
  onHideGroup: (group: CategoryGroupRecord) => void;
  onDeleteGroup: (group: CategoryGroupRecord) => void;
}) {
  const money = (value: number) => formatMoney(value, currency, undefined, scale);

  return (
    <div className={group.group.hidden ? "opacity-50" : ""}>
      <div className="group flex flex-wrap items-center gap-2 border-t border-line bg-panel/60 px-4 py-1.5 md:px-6">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <ChevronDown
            size={13}
            className={`shrink-0 text-faint transition-transform ${collapsed ? "-rotate-90" : ""}`}
          />
          <span className="truncate text-[12px] font-semibold text-muted">{group.group.name}</span>
        </button>
        <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 pl-5 text-[11px] text-faint md:hidden">
          <span>Assigned {money(group.assignedMinor)}</span>
          <span>Activity {money(group.activityMinor)}</span>
          <span className={group.availableMinor < 0 ? "text-negative" : undefined}>
            Available {money(group.availableMinor)}
          </span>
        </span>
        <span className="tnum hidden w-[120px] px-2 text-right text-[12px] text-faint md:inline">
          {money(group.assignedMinor)}
        </span>
        <span className="tnum hidden w-[120px] px-2 text-right text-[12px] text-faint md:inline">
          {money(group.activityMinor)}
        </span>
        <span
          className={`tnum hidden w-[140px] px-2 text-right text-[12px] md:inline ${
            group.availableMinor < 0 ? "text-negative" : "text-faint"
          }`}
        >
          {money(group.availableMinor)}
        </span>
        <DropdownMenu
          trigger={
            <button
              type="button"
              aria-label={`Actions for ${group.group.name}`}
              className="rounded p-0.5 text-faint opacity-0 hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
            >
              <MoreHorizontal size={14} />
            </button>
          }
          sideOffset={4}
        >
          <DropdownMenuItem
            label="Add category"
            onSelect={() => onAddCategory(group.group.id)}
          />
          <DropdownMenuItem
            label="Rename group"
            onSelect={() => onRenameGroup(group.group)}
          />
          <DropdownMenuItem
            label={group.group.hidden ? "Show group" : "Hide group"}
            onSelect={() => onHideGroup(group.group)}
          />
          <DropdownMenuSeparator />
          <DropdownMenuItem
            label="Delete group"
            danger
            onSelect={() => onDeleteGroup(group.group)}
          />
        </DropdownMenu>
      </div>

      {collapsed ? null : (
        <>
          {group.categories.map((entry, index) => (
            <CategoryRow
              key={entry.category.id}
              entry={entry}
              index={startIndex + index}
              month={month}
              currency={currency}
              scale={scale}
              onEditTarget={onEditTarget}
              onMoveMoney={onMoveMoney}
              onRename={onRenameCategory}
              onHide={onHideCategory}
              onDelete={onDeleteCategory}
            />
          ))}
          {group.categories.length === 0 ? (
            <p className="border-t border-line/60 px-10 py-2 text-[12px] text-faint">
              No categories in this group.
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => onAddCategory(group.group.id)}
            className="flex w-full items-center gap-1.5 border-t border-line/40 px-4 py-1.5 text-left text-[11px] text-faint hover:bg-raised/50 hover:text-muted md:px-9"
          >
            <Plus size={12} />
            Add category
          </button>
        </>
      )}
    </div>
  );
}

