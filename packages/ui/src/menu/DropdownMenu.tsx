import * as MenuPrimitive from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { cx } from "../cx.js";
import { EDGE, FOCUS_RING, INK, MOTION, SURFACE } from "../tokens.js";

/**
 * A menu on Radix DropdownMenu, painted from theme roles.
 *
 * The behaviour is Radix's: arrow travel, typeahead, Escape, focus return and the
 * `menuitem`/`menuitemcheckbox` roles are not reimplemented here. This wrapper owns only the
 * token shell, the item layout and the small prop surface a miniapp needs. Menus are
 * non-modal by default so a menu opened from a dense row does not hide the page from a
 * screen reader.
 */
export interface DropdownMenuProps {
  /** The single control that opens the menu. Rendered with `asChild`. */
  readonly trigger: ReactNode;
  readonly children: ReactNode;
  readonly align?: "start" | "center" | "end";
  readonly side?: "top" | "right" | "bottom" | "left";
  readonly sideOffset?: number;
  readonly modal?: boolean;
  /** Extra classes on the menu surface. */
  readonly className?: string;
  /**
   * Runs when the menu closes, before Radix returns focus to the trigger.
   *
   * A row that opens a dialog from its menu needs this: returning focus to the row
   * after the dialog opened would pull it back out. The event is Radix's, so a caller
   * that wants the dialog to keep focus calls `preventDefault()`.
   */
  readonly onCloseAutoFocus?: (event: Event) => void;
}

const CONTENT = "z-50 min-w-44 rounded-lg border p-1 shadow-[var(--shadow-xl)] outline-none";

export function DropdownMenu({
  trigger,
  children,
  align = "start",
  side = "bottom",
  sideOffset = 4,
  modal = false,
  className,
  onCloseAutoFocus,
}: DropdownMenuProps) {
  return (
    <MenuPrimitive.Root modal={modal}>
      <MenuPrimitive.Trigger asChild>{trigger}</MenuPrimitive.Trigger>
      <MenuPrimitive.Portal>
        <MenuPrimitive.Content
          align={align}
          side={side}
          sideOffset={sideOffset}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cx(CONTENT, SURFACE.base, EDGE.hairline, INK.base, className)}
        >
          {children}
        </MenuPrimitive.Content>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

export interface DropdownMenuItemProps {
  readonly label: ReactNode;
  readonly onSelect?: () => void;
  readonly icon?: ReactNode;
  /** A second line under the label, for a choice whose label alone is ambiguous. */
  readonly description?: ReactNode;
  readonly shortcut?: string;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  /** Marks the current choice in a navigation menu. */
  readonly current?: boolean;
  readonly className?: string;
}

const ITEM =
  "flex cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-[length:var(--text-label,12px)] outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-[var(--surface-sunk)]";

function itemText(danger: boolean | undefined, current: boolean | undefined): string {
  if (danger === true) return INK.danger;
  if (current === true) return INK.accent;
  return INK.base;
}

export function DropdownMenuItem({
  label,
  onSelect,
  icon,
  description,
  shortcut,
  danger = false,
  disabled = false,
  current = false,
  className,
}: DropdownMenuItemProps) {
  return (
    <MenuPrimitive.Item
      disabled={disabled}
      onSelect={() => onSelect?.()}
      aria-current={current ? "page" : undefined}
      className={cx(ITEM, itemText(danger, current), FOCUS_RING, MOTION, className)}
    >
      {icon === undefined ? null : <span aria-hidden="true">{icon}</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{label}</span>
        {description === undefined ? null : (
          <span className={cx("mt-0.5 text-[length:var(--text-caption,11px)]", INK.faint)}>
            {description}
          </span>
        )}
      </span>
      {shortcut === undefined ? null : (
        <span className={cx("ml-auto text-[length:var(--text-caption,11px)]", INK.faint)}>
          {shortcut}
        </span>
      )}
    </MenuPrimitive.Item>
  );
}

export interface DropdownMenuCheckItemProps
  extends Omit<DropdownMenuItemProps, "current" | "onSelect"> {
  readonly checked: boolean;
  readonly onSelect?: () => void;
}

/** A menu item that carries a checked state, for a current view or a toggle. */
export function DropdownMenuCheckItem({
  label,
  checked,
  onSelect,
  icon,
  description,
  shortcut,
  danger = false,
  disabled = false,
  className,
}: DropdownMenuCheckItemProps) {
  return (
    <MenuPrimitive.CheckboxItem
      checked={checked}
      disabled={disabled}
      onCheckedChange={() => onSelect?.()}
      className={cx(ITEM, itemText(danger, false), FOCUS_RING, MOTION, className)}
    >
      {icon === undefined ? null : <span aria-hidden="true">{icon}</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{label}</span>
        {description === undefined ? null : (
          <span className={cx("mt-0.5 text-[length:var(--text-caption,11px)]", INK.faint)}>
            {description}
          </span>
        )}
      </span>
      {shortcut === undefined ? null : (
        <span className={cx("ml-auto text-[length:var(--text-caption,11px)]", INK.faint)}>
          {shortcut}
        </span>
      )}
      <MenuPrimitive.ItemIndicator>
        <span aria-hidden="true">✓</span>
      </MenuPrimitive.ItemIndicator>
    </MenuPrimitive.CheckboxItem>
  );
}

export function DropdownMenuSeparator({ className }: { readonly className?: string }) {
  return <MenuPrimitive.Separator className={cx("my-1 h-px bg-[var(--hairline)]", className)} />;
}

const SUB_TRIGGER =
  "flex cursor-default select-none items-center justify-between gap-3 rounded-md px-2 py-1.5 text-[length:var(--text-label,12px)] outline-none data-[highlighted]:bg-[var(--surface-sunk)] data-[state=open]:bg-[var(--surface-sunk)]";

/** A nested menu, for a row whose actions include a small choice. */
export function DropdownMenuSub({ children }: { readonly children: ReactNode }) {
  return <MenuPrimitive.Sub>{children}</MenuPrimitive.Sub>;
}

export interface DropdownMenuSubTriggerProps {
  readonly label: ReactNode;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
  readonly className?: string;
}

export function DropdownMenuSubTrigger({
  label,
  icon,
  disabled = false,
  className,
}: DropdownMenuSubTriggerProps) {
  return (
    <MenuPrimitive.SubTrigger
      disabled={disabled}
      className={cx(SUB_TRIGGER, INK.base, FOCUS_RING, MOTION, className)}
    >
      {icon === undefined ? null : <span aria-hidden="true">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span aria-hidden="true" className={INK.faint}>
        ›
      </span>
    </MenuPrimitive.SubTrigger>
  );
}

export function DropdownMenuSubContent({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.SubContent
        sideOffset={4}
        className={cx(CONTENT, SURFACE.base, EDGE.hairline, INK.base, className)}
      >
        {children}
      </MenuPrimitive.SubContent>
    </MenuPrimitive.Portal>
  );
}
