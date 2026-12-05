import {
  type Category,
  type CategoryMonthState,
  formatMoney,
  type MonthKey,
} from "../../core/index.js";
import { DropdownMenu, DropdownMenuItem, DropdownMenuSeparator } from "@suite/ui";
import { MoreHorizontal, Target } from "lucide-react";

import { AmountInput } from "../components/AmountInput";
import { IconButton } from "../components/IconButton";
import { Progress } from "../components/Progress";
import { useReplica } from "../store/snapshotStore";
import { useUiStore } from "../state/atoms";

export function CategoryRow({
  entry,
  index,
  month,
  currency,
  scale,
  onEditTarget,
  onMoveMoney,
  onRename,
  onHide,
  onDelete,
}: {
  entry: CategoryMonthState;
  index: number;
  month: MonthKey;
  currency: string;
  scale: number;
  onEditTarget: (categoryId: string) => void;
  onMoveMoney: () => void;
  onRename: (category: Category) => void;
  onHide: (category: Category) => void;
  onDelete: (category: Category) => void;
}) {
  const replica = useReplica();
  const setNotice = useUiStore((state) => state.setNotice);
  const money = (value: number) => formatMoney(value, currency, undefined, scale);
  const available = entry.availableMinor;
  const target = entry.target;

  const focusRow = (direction: number): void => {
    const next = document.querySelector<HTMLInputElement>(
      `[data-assign-row="${index + direction}"] input`,
    );
    next?.focus();
    next?.select();
  };

  return (
    <div
      data-assign-row={index}
      className={`group grid grid-cols-2 items-center gap-x-3 border-t border-line/60 px-4 text-[13px] md:grid-cols-[minmax(180px,1fr)_120px_120px_140px] md:gap-0 md:px-6 ${
        entry.category.hidden ? "opacity-50" : ""
      }`}
    >
      <div className="col-span-2 flex min-w-0 items-center gap-2 py-1.5 md:col-span-1 md:py-1">
        <span className="truncate text-ink">{entry.category.name}</span>
        <DropdownMenu
          trigger={
            <button
              type="button"
              aria-label={`Actions for ${entry.category.name}`}
              className="rounded p-0.5 text-faint opacity-100 transition-opacity hover:text-ink md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100"
            >
              <MoreHorizontal size={14} />
            </button>
          }
          sideOffset={4}
        >
          <DropdownMenuItem
            label={target ? "Edit target" : "Set a target"}
            onSelect={() => onEditTarget(entry.category.id)}
          />
          <DropdownMenuItem label="Move money" onSelect={onMoveMoney} />
          <DropdownMenuItem label="Rename" onSelect={() => onRename(entry.category)} />
          <DropdownMenuItem
            label={entry.category.hidden ? "Show" : "Hide"}
            onSelect={() => onHide(entry.category)}
          />
          <DropdownMenuSeparator />
          <DropdownMenuItem
            label="Delete"
            danger
            onSelect={() => onDelete(entry.category)}
          />
        </DropdownMenu>
      </div>

      <div className="px-0 py-0.5 md:px-2 md:py-0">
        <p className="text-[10px] uppercase tracking-wider text-faint md:hidden">Assigned</p>
        <AmountInput
          ariaLabel={`Assigned to ${entry.category.name}`}
          valueMinor={entry.assignedMinor}
          currency={currency}
          scale={scale}
          onCommit={(value) => {
            try {
              replica.document.setAssigned(month, entry.category.id, value);
            } catch (error) {
              setNotice(error instanceof Error ? error.message : "Could not assign", "error");
            }
          }}
          onError={(message) => setNotice(message, "error")}
          onNavigate={(direction) => focusRow(direction === "next" ? 1 : -1)}
        />
      </div>

      <div
        className={`tnum py-0.5 text-muted md:px-2 md:py-0 md:text-right ${
          entry.activityMinor === 0 ? "text-faint" : "text-muted"
        }`}
      >
        <span className="block text-[10px] uppercase tracking-wider text-faint md:hidden">
          Activity
        </span>
        {money(entry.activityMinor)}
      </div>

      <div className="col-span-2 flex items-center justify-between gap-2 py-1.5 md:col-span-1 md:justify-end md:py-1">
        <div className="min-w-0 text-left md:text-right">
          <p className="text-[10px] uppercase tracking-wider text-faint md:hidden">Available</p>
          <p className={`tnum ${available < 0 ? "font-medium text-negative" : "text-ink"}`}>
            {money(available)}
          </p>
          <p className="text-[10px] text-faint">
            {available < 0
              ? "Overspent"
              : target?.funded
                ? "Funded"
                : target
                  ? `Need ${money(target.suggestionMinor)}`
                  : available > 0
                    ? "Left"
                    : ""}
          </p>
        </div>
        {target ? (
          <button
            type="button"
            onClick={() => onEditTarget(entry.category.id)}
            aria-label={`Target for ${entry.category.name}`}
            title={targetLabel(target)}
            className="w-10 shrink-0"
          >
            <Progress
              value={target.progress}
              tone={target.funded ? "accent" : target.suggestionMinor > 0 ? "warn" : "accent"}
              label={`${entry.category.name} target progress`}
            />
          </button>
        ) : (
          <IconButton
            label={`Set a target for ${entry.category.name}`}
            icon={<Target size={14} />}
            className="opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => onEditTarget(entry.category.id)}
          />
        )}
      </div>
    </div>
  );
}

function targetLabel(target: NonNullable<CategoryMonthState["target"]>): string {
  if (target.target.kind === "debt_payoff") {
    return `Debt payoff by ${target.target.dueMonth ?? "soon"}`;
  }
  if (target.target.kind === "monthly") return "Every month";
  return `Due ${target.target.dueMonth ?? ""}`;
}

