import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import type { ReactNode } from "react";
import { cx } from "./cx.js";
import { FOCUS_RING, MOTION } from "./tokens.js";

/**
 * A checkbox on Radix Checkbox, painted from theme roles.
 *
 * The behaviour is Radix's: a real `checkbox` role, `aria-checked` including the
 * indeterminate state, Space and Enter, and a focus ring the platform can see. This
 * wrapper owns only the token shell and the touch target, so the box is the same in
 * every miniapp and a preset can resize it without a per-app copy.
 *
 * The root is the hit target: it keeps a 44px box on a coarse pointer and the shipped
 * 18px box on a fine one, while the visible square stays the same size. A checked box
 * fills with `--accent` and draws its mark in `--on-accent`, which is the pair the
 * contrast gate already checks.
 */
export interface CheckboxProps {
  /** Controlled state. The wrapper never keeps a second copy. */
  readonly checked: boolean;
  readonly onCheckedChange?: (checked: boolean) => void;
  /** The accessible name. A checkbox without one is not usable with a screen reader. */
  readonly label: string;
  readonly disabled?: boolean;
  readonly name?: string;
  readonly value?: string;
  readonly className?: string;
  readonly children?: ReactNode;
}

const BOX =
  "flex h-[var(--checkbox-size,1.125rem)] w-[var(--checkbox-size,1.125rem)] items-center justify-center rounded-[var(--radius-checkbox,6px)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--on-accent)] group-data-[state=checked]:border-[var(--accent)] group-data-[state=checked]:bg-[var(--accent)] group-data-[state=indeterminate]:border-[var(--accent)] group-data-[state=indeterminate]:bg-[var(--accent)]";

const TARGET =
  "group inline-flex h-[var(--touch-target,2.75rem)] w-[var(--touch-target,2.75rem)] shrink-0 items-center justify-center rounded-lg p-0 text-[var(--on-accent)] sm:h-[var(--checkbox-size,1.125rem)] sm:w-[var(--checkbox-size,1.125rem)]";

export function Checkbox({
  checked,
  onCheckedChange,
  label,
  disabled = false,
  name,
  value,
  className,
  children,
}: CheckboxProps) {
  return (
    <CheckboxPrimitive.Root
      checked={checked}
      onCheckedChange={(next) => onCheckedChange?.(next === true)}
      aria-label={label}
      disabled={disabled}
      name={name}
      value={value}
      className={cx(TARGET, FOCUS_RING, MOTION, "disabled:opacity-50", className)}
    >
      <span aria-hidden="true" className={BOX}>
        <CheckboxPrimitive.Indicator className="flex items-center justify-center">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path
              d="M2.5 6.2 4.8 8.5 9.5 3.8"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </CheckboxPrimitive.Indicator>
      </span>
      {children}
    </CheckboxPrimitive.Root>
  );
}
