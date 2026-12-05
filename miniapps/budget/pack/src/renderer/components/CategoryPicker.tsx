import type { Category, CategoryGroup } from "../../core/index.js";
import { ChevronDown } from "lucide-react";

export type CategoryPickerProps = {
  value: string | null;
  onChange: (value: string | null) => void;
  categories: Category[];
  groups: CategoryGroup[];
  includeReadyToAssign?: boolean;
  allowEmpty?: boolean;
  ariaLabel: string;
  disabled?: boolean;
  id?: string;
};

const NONE = "__none";
const RTA = "rta";

/**
 * A category chooser.
 *
 * This is the native select: a listbox of groups and options is exactly what the control
 * promises, and the platform already gives it keyboard travel and screen-reader labels.
 * `@suite/ui` has no Select primitive yet, so Budget keeps the native control rather than a
 * second copy of a custom popup.
 */
export function CategoryPicker({
  value,
  onChange,
  categories,
  groups,
  includeReadyToAssign = false,
  allowEmpty = true,
  ariaLabel,
  disabled = false,
  id,
}: CategoryPickerProps) {
  const selected = value ?? (allowEmpty ? NONE : RTA);

  return (
    <div className="relative">
      <select
        id={id}
        aria-label={ariaLabel}
        value={selected}
        disabled={disabled}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next === NONE ? null : next);
        }}
        className="h-8 w-full appearance-none rounded-md border border-line bg-raised px-2.5 pr-8 text-left text-[length:var(--text-body,13px)] text-ink disabled:opacity-50"
      >
        {allowEmpty ? <option value={NONE}>Uncategorized</option> : null}
        {includeReadyToAssign ? <option value={RTA}>Ready to Assign (income)</option> : null}
        {groups.map((group) => {
          const children = categories.filter((category) => category.groupId === group.id);
          if (children.length === 0) return null;
          return (
            <optgroup key={group.id} label={group.name}>
              {children.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
      <ChevronDown
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-faint"
      />
    </div>
  );
}
