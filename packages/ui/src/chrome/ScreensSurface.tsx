import type { SuiteWidgetSize } from "@suite/miniapp/contracts";
import {
  type CSSProperties,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "../Button.js";
import { Drawer } from "../Drawer.js";
import { Sheet } from "../Sheet.js";
import { hasMiniappMark, MiniappMark } from "./MiniappMark.js";
import { NoticeBar } from "./NoticeBar.js";
import { SuiteMark } from "./SuiteMark.js";
import type {
  ChromeSurface,
  ChromeTab,
  ScreenChoice,
  ScreenDetail,
  ScreenEntry,
  ScreenMiniapp,
  ScreenRow,
  ScreenSummary,
  ScreenWidget,
} from "./types.js";

const SIZES = ["1x1", "1x2", "2x1", "2x2", "full"] as const;

function sizeLabel(size: string): string {
  if (size === "full") return "Full row";
  if (size === "2x1") return "2 × 1";
  if (size === "1x2") return "1 × 2";
  if (size === "2x2") return "2 × 2";
  return "1 × 1";
}

function sizeCells(size: string): { readonly w: number; readonly h: number } {
  if (size === "full") return { w: 4, h: 1 };
  if (size === "2x2") return { w: 2, h: 2 };
  if (size === "2x1") return { w: 2, h: 1 };
  if (size === "1x2") return { w: 1, h: 2 };
  return { w: 1, h: 1 };
}

function sizeForCells(w: number, h: number): string {
  if (w >= 4) return "full";
  if (w >= 2 && h >= 2) return "2x2";
  if (w >= 2) return "2x1";
  if (h >= 2) return "1x2";
  return "1x1";
}

/** The spoken size, distinct from the glyph's multiplication sign. */
function sizeName(size: string): string {
  if (size === "full") return "full row";
  if (size === "2x1") return "2 by 1";
  if (size === "1x2") return "1 by 2";
  if (size === "2x2") return "2 by 2";
  return "1 by 1";
}

function nextSize(size: string, dw: number, dh: number): string {
  const cells = sizeCells(size);
  return sizeForCells(
    Math.max(1, Math.min(4, cells.w + dw)),
    Math.max(1, Math.min(2, cells.h + dh)),
  );
}

/** Every registry id one placement draws, including the children of a row. */
function entryRegistryIds(entry: ScreenEntry): readonly string[] {
  if (entry.kind !== "row") return [entry.registryId];
  return entry.items.map((item) => item.widget.registryId);
}

/** The widget browser has its own query; it never reads the catalogue's search. */
function matchesWidgetQuery(
  choice: { readonly title: string; readonly appId: string; readonly appName: string },
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return true;
  return `${choice.title} ${choice.appId} ${choice.appName}`.toLowerCase().includes(needle);
}

/**
 * Place one tile on the four-cell grid.
 *
 * On a phone the layout is one column: x/y would stack every tile in row 1, so the
 * renderer lets the grid flow. The size class stays on the element, so a 1×2 tile is
 * still two rows tall there.
 */
function tileStyle(
  entry: { readonly x?: number; readonly y?: number; readonly w?: number; readonly h?: number },
  narrow: boolean,
): CSSProperties | undefined {
  if (narrow || entry.x === undefined || entry.y === undefined) return undefined;
  return {
    gridColumn: `${entry.x + 1} / span ${entry.w ?? 1}`,
    gridRow: `${entry.y + 1} / span ${entry.h ?? 1}`,
  };
}

function firstFreeCell(
  entries: readonly ScreenEntry[],
  reserved: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  } | null,
): { readonly x: number; readonly y: number } {
  const taken = new Set<string>();
  let deepest = 0;
  const placements = [
    ...entries.map((entry) => ({
      x: entry.x ?? 0,
      y: entry.y ?? 0,
      w: entry.w ?? 1,
      h: entry.h ?? 1,
    })),
    ...(reserved === null ? [] : [reserved]),
  ];
  for (const entry of placements) {
    deepest = Math.max(deepest, entry.y + entry.h);
    for (let dy = 0; dy < entry.h; dy += 1) {
      for (let dx = 0; dx < entry.w; dx += 1) {
        taken.add(`${entry.y + dy}:${entry.x + dx}`);
      }
    }
  }
  for (let y = 0; y <= deepest; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      if (!taken.has(`${y}:${x}`)) return { x, y };
    }
  }
  return { x: 0, y: deepest };
}

/** What a Screen surface may ask its superapp to do. */
export interface ScreensActions {
  openScreen(id: string): void;
  setHomeScreen(id: string): void;
  duplicateScreen(id: string): void;
  deleteScreen(id: string, replacementId: string | null): void;
  exportScreen(id: string): void;
  importScreen(): void;
  renameScreen(id: string, name: string): void;
  createScreen(name: string): void;
  addWidget(registryId: string): Promise<boolean>;
  removeWidget(registryId: string): Promise<boolean>;
  moveWidget(registryId: string, direction: "earlier" | "later"): Promise<boolean>;
  resizeWidget(registryId: string, size: string): Promise<boolean>;
  placeWidget(registryId: string, x: number, y: number): Promise<boolean>;
  /** The one-column order on a phone; null puts the tile at the end. */
  reorderWidget(registryId: string, beforeRegistryId: string | null): Promise<boolean>;
  /** Undo the last Screen placement change, within the superapp's six-second window. */
  undoScreen(): Promise<boolean>;
  /** Open the existing catalogue (Settings → Miniapps). */
  openCatalogue(): void;
  newTab(): void;
  installMiniapp(): void;
  openMiniapp(id: string): void;
  newDocument(miniappId: string): void;
}

function ActionButton({
  label,
  onClick,
  className,
  disabled,
  ariaLabel,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly className?: string;
  readonly disabled?: boolean;
  readonly ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      className={className === undefined ? "action" : `action ${className}`}
      disabled={disabled}
      aria-label={ariaLabel}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {label}
    </button>
  );
}

function SourceMark({ widget }: { readonly widget: ScreenWidget }) {
  if (widget.source === "superapp") return <SuiteMark size="sm" />;
  if (widget.appId !== null && hasMiniappMark(widget.appId)) {
    return <MiniappMark id={widget.appId} size="sm" />;
  }
  if (widget.appName !== null) {
    return (
      <span className="widget-mark-fallback" aria-hidden="true">
        {widget.appName.trim().slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return <span className="widget-mark-fallback" aria-hidden="true" />;
}

function AppWidgetBody({ widget }: { readonly widget: ScreenWidget }) {
  return (
    <>
      {widget.fields.length === 0 ? (
        <p className="widget-muted">This widget declares no fields.</p>
      ) : (
        <div className="fields">
          {widget.fields.map((field) => (
            <div key={field.id} className="field">
              <span className="field-label">{field.label}</span>
              <span className="pill">{field.type}</span>
              {field.required ? <span className="pill pill-required">required</span> : null}
            </div>
          ))}
        </div>
      )}
      {widget.settings.length > 0 ? (
        <div className="widget-settings">
          {widget.settings.map((setting) => (
            <p key={setting.id} className="widget-muted">
              {`${setting.label}: ${setting.value || "not set"}`}
            </p>
          ))}
        </div>
      ) : null}
      {widget.unknownSettings.length > 0 ? (
        <p className="widget-muted">
          {`Saved settings this widget does not declare: ${widget.unknownSettings.join(", ")}.`}
        </p>
      ) : null}
      {widget.issues.length > 0 ? (
        <p className="card-warning">
          {`Check this widget's settings: ${widget.issues.join("; ")}.`}
        </p>
      ) : null}
      {widget.note !== null ? <p className="widget-note">{widget.note}</p> : null}
    </>
  );
}

function WidgetBody({
  widget,
  context,
}: {
  readonly widget: ScreenWidget;
  readonly context: WidgetContext;
}) {
  if (widget.source === "superapp") {
    const superappWidget = context.renderSuperappWidget(widget);
    if (superappWidget !== null && superappWidget !== undefined) return superappWidget;
    return widget.note === null ? null : <p className="widget-note">{widget.note}</p>;
  }
  if (widget.source === "app") return <AppWidgetBody widget={widget} />;
  return (
    <>
      {widget.note !== null ? <p className="widget-note">{widget.note}</p> : null}
      {widget.unknownSettings.length > 0 ? (
        <p className="widget-muted">
          {`Saved settings kept with it: ${widget.unknownSettings.join(", ")}.`}
        </p>
      ) : null}
    </>
  );
}

/** One placement the editor can select, move, resize and remove. A row is one target. */
interface EditTarget {
  readonly registryId: string;
  readonly size: SuiteWidgetSize;
  readonly title: string;
  readonly x?: number;
  readonly y?: number;
  readonly w?: number;
  readonly h?: number;
}

function rowTarget(row: ScreenRow): EditTarget {
  return {
    registryId: row.registryId,
    size: row.size,
    title: row.items.map((item) => item.widget.title).join(", ") || "Row",
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
  };
}

/** Delete, Escape and the arrow keys, shared by a flat tile and a row. */
function editKeyDown(
  event: React.KeyboardEvent<HTMLElement>,
  target: EditTarget,
  context: WidgetContext,
): void {
  if (event.target !== event.currentTarget) return;
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    context.requestRemove(target);
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    context.select(null);
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    context.undo();
    return;
  }
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    context.select(target.registryId);
    return;
  }
  const step = event.shiftKey;
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    if (step) context.resizeByStep(target, -1, 0);
    else context.moveByCell(target, -1, 0);
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    if (step) context.resizeByStep(target, 1, 0);
    else context.moveByCell(target, 1, 0);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    if (step) context.resizeByStep(target, 0, -1);
    else context.moveByCell(target, 0, -1);
  } else if (event.key === "ArrowDown") {
    event.preventDefault();
    if (step) context.resizeByStep(target, 0, 1);
    else context.moveByCell(target, 0, 1);
  }
}

export interface WidgetContext {
  readonly editing: boolean;
  readonly narrow: boolean;
  readonly selectedId: string | null;
  /** The superapp whose chrome this is, for a superapp-owned widget's source line. */
  readonly superappLabel: string;
  /** Draw one superapp-owned widget body; the superapp decides which registry ids it can render. */
  readonly renderSuperappWidget: (widget: ScreenWidget) => ReactNode;
  readonly actions: ScreensActions;
  /** A committed move or resize is still inside the six-second Undo window. */
  readonly canUndo: boolean;
  select(registryId: string | null): void;
  requestRemove(target: EditTarget): void;
  beginDrag(event: ReactPointerEvent<HTMLElement>, tile: HTMLElement, target: EditTarget): void;
  beginResize(event: ReactPointerEvent<HTMLElement>, tile: HTMLElement, target: EditTarget): void;
  moveByCell(target: EditTarget, dx: number, dy: number): void;
  resizeByStep(target: EditTarget, dw: number, dh: number): void;
  changeSize(target: EditTarget, size: string): void;
  openMoveSheet(target: EditTarget): void;
  undo(): void;
}

function FootprintBar({
  target,
  context,
}: {
  readonly target: EditTarget;
  readonly context: WidgetContext;
}) {
  return (
    <div
      className="widget-bar"
      role="toolbar"
      aria-label={`Size for ${target.title}`}
      data-widget-control="true"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {SIZES.map((size) => (
        <button
          key={size}
          className="widget-footprint"
          type="button"
          data-size={size}
          aria-pressed={target.size === size}
          aria-label={`Make ${target.title} ${sizeName(size)}`}
          title={sizeLabel(size)}
          onClick={() => context.changeSize(target, size)}
        >
          <span aria-hidden="true" />
        </button>
      ))}
      <span className="widget-bar-sep" aria-hidden="true" />
      <button
        className="widget-bar-action"
        type="button"
        aria-label={`Move ${target.title}`}
        onClick={() => context.openMoveSheet(target)}
      >
        Move
      </button>
      {context.canUndo ? (
        <button
          className="widget-bar-action"
          type="button"
          aria-label="Undo the last change"
          onClick={() => context.undo()}
        >
          Undo
        </button>
      ) : null}
      <button
        className="widget-bar-action widget-bar-remove"
        type="button"
        aria-label={`Remove ${target.title} from Home`}
        onClick={() => context.requestRemove(target)}
      >
        Remove
      </button>
    </div>
  );
}

function GripIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <g fill="currentColor">
        <circle cx="5" cy="4" r="1.15" />
        <circle cx="11" cy="4" r="1.15" />
        <circle cx="5" cy="8" r="1.15" />
        <circle cx="11" cy="8" r="1.15" />
        <circle cx="5" cy="12" r="1.15" />
        <circle cx="11" cy="12" r="1.15" />
      </g>
    </svg>
  );
}

export function WidgetTile({
  widget,
  context,
  embedded = false,
  rowWeight,
}: {
  readonly widget: ScreenWidget;
  readonly context: WidgetContext;
  readonly embedded?: boolean;
  readonly rowWeight?: number;
}) {
  const tile = useRef<HTMLElement | null>(null);
  const { editing, narrow } = context;
  const selected = editing && !embedded && context.selectedId === widget.registryId;
  const appOpen = !editing && !embedded && widget.source === "app" && widget.appId !== null;
  const interactive = editing && !embedded;
  const sizeText = sizeName(widget.size);
  const sourceName =
    widget.source === "superapp"
      ? context.superappLabel
      : (widget.appName ?? (widget.source === "app" ? "App" : null));
  const label = embedded
    ? `${widget.title}, in a row`
    : editing
      ? `${widget.title}, ${sizeText}${selected ? ", selected" : ""}. Actions follow this tile.`
      : `${widget.title}, ${sourceName ?? "unknown"} widget, ${sizeText}.`;

  const style: CSSProperties | undefined = (() => {
    const placed = tileStyle(widget, embedded || narrow);
    return rowWeight === undefined
      ? placed
      : ({ ...placed, "--row-weight": String(rowWeight) } as CSSProperties);
  })();

  return (
    // biome-ignore lint/a11y/useSemanticElements: the tile is a Screen section; an app tile is one press target and a fieldset would restyle it.
    <section
      ref={tile}
      className={[
        "widget",
        `widget-${widget.size}`,
        `widget-${widget.source}`,
        embedded ? "widget-row-item" : null,
        editing ? "is-editing" : null,
        selected ? "is-selected" : null,
        appOpen ? "is-openable" : null,
      ]
        .filter((name): name is string => name !== null)
        .join(" ")}
      data-registry-id={widget.registryId}
      data-selected={selected ? "true" : undefined}
      role="group"
      aria-label={label}
      tabIndex={interactive ? 0 : undefined}
      style={style}
      onClick={
        editing && !embedded
          ? (event) => {
              if (
                event.target instanceof Element &&
                event.target.closest("[data-widget-control='true']") !== null
              ) {
                return;
              }
              context.select(widget.registryId);
            }
          : undefined
      }
      onFocus={
        editing && !embedded
          ? () => {
              context.select(widget.registryId);
            }
          : undefined
      }
      onKeyDown={interactive ? (event) => editKeyDown(event, widget, context) : undefined}
      onPointerDown={
        editing && !embedded
          ? (event) => {
              if (
                event.target instanceof Element &&
                event.target.closest(
                  "[data-widget-control='true'], button, input, select, textarea, a",
                ) !== null
              ) {
                return;
              }
              const node = tile.current;
              if (node !== null) context.beginDrag(event, node, widget);
            }
          : undefined
      }
    >
      <div className="widget-head">
        {editing && !embedded ? (
          <span className="widget-grip" aria-hidden="true">
            <GripIcon />
          </span>
        ) : null}
        <SourceMark widget={widget} />
        <h2 className="widget-title">{widget.title}</h2>
        {sourceName === null ? null : <span className="widget-source">{sourceName}</span>}
        {widget.source === "unknown" ? <span className="pill pill-refused">unknown</span> : null}
      </div>

      <div
        className={widget.source === "superapp" ? "widget-body apps-widget" : "widget-body"}
        inert={editing}
      >
        <WidgetBody widget={widget} context={context} />
      </div>

      {appOpen && widget.appId !== null ? (
        <button
          className="widget-open"
          type="button"
          aria-label={`Open ${widget.title}${sourceName === null ? "" : ` in ${sourceName}`}`}
          onClick={() => {
            if (widget.appId !== null) context.actions.openMiniapp(widget.appId);
          }}
        />
      ) : null}

      {selected ? (
        <>
          <button
            className="widget-remove"
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            title={`Remove ${widget.title} from Home`}
            data-widget-control="true"
            onClick={(event) => {
              event.stopPropagation();
              context.requestRemove(widget);
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path
                d="M4 8h8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
          <span
            className="widget-resize"
            aria-hidden="true"
            data-widget-control="true"
            title="Drag to resize"
            onPointerDown={(event) => {
              event.stopPropagation();
              const node = tile.current;
              if (node !== null) context.beginResize(event, node, widget);
            }}
          />
          <FootprintBar target={widget} context={context} />
        </>
      ) : null}
      {editing && !selected && !embedded ? (
        <span
          className="widget-resize"
          aria-hidden="true"
          data-widget-control="true"
          title="Drag to resize"
          onPointerDown={(event) => {
            event.stopPropagation();
            const node = tile.current;
            if (node !== null) context.beginResize(event, node, widget);
          }}
        />
      ) : null}
    </section>
  );
}

/** One row or carousel. The row is one placement and one edit target. */
export function RowTile({
  row,
  context,
}: {
  readonly row: ScreenRow;
  readonly context: WidgetContext;
}) {
  const node = useRef<HTMLElement | null>(null);
  const { editing, narrow } = context;
  const target = rowTarget(row);
  const selected = editing && context.selectedId === row.registryId;

  return (
    // biome-ignore lint/a11y/useSemanticElements: the row is a Screen section, as the vanilla page drew it; a fieldset would restyle it.
    <section
      ref={node}
      className={[
        "widget-row",
        `widget-${row.size}`,
        editing ? "is-editing" : null,
        selected ? "is-selected" : null,
      ]
        .filter((name): name is string => name !== null)
        .join(" ")}
      data-registry-id={row.registryId}
      data-layout={row.layout}
      data-mode={row.mode}
      data-selected={selected ? "true" : undefined}
      role="group"
      aria-label={`${target.title}, ${sizeName(row.size)}`}
      style={tileStyle(row, narrow)}
      onClick={
        editing
          ? (event) => {
              if (
                event.target instanceof Element &&
                event.target.closest("[data-widget-control='true']") !== null
              ) {
                return;
              }
              context.select(row.registryId);
            }
          : undefined
      }
      onPointerDown={
        editing
          ? (event) => {
              if (
                event.target instanceof Element &&
                event.target.closest(
                  "[data-widget-control='true'], button, input, select, textarea, a",
                ) !== null
              ) {
                return;
              }
              const current = node.current;
              if (current !== null) context.beginDrag(event, current, target);
            }
          : undefined
      }
    >
      <div
        className="widget-row-track"
        role="group"
        tabIndex={editing || row.mode === "scroll" || narrow ? 0 : undefined}
        aria-label={
          editing ? `${target.title}, ${sizeName(row.size)}` : "Scrollable row of widgets"
        }
        onFocus={editing ? () => context.select(row.registryId) : undefined}
        onKeyDown={editing ? (event) => editKeyDown(event, target, context) : undefined}
      >
        {row.items.map((item) => (
          <WidgetTile
            key={item.widget.registryId}
            widget={item.widget}
            context={context}
            embedded
            rowWeight={item.weight}
          />
        ))}
      </div>
      {selected ? (
        <>
          <span
            className="widget-resize"
            aria-hidden="true"
            data-widget-control="true"
            title="Drag to resize"
            onPointerDown={(event) => {
              event.stopPropagation();
              const current = node.current;
              if (current !== null) context.beginResize(event, current, target);
            }}
          />
          <FootprintBar target={target} context={context} />
        </>
      ) : editing ? (
        <span
          className="widget-resize"
          aria-hidden="true"
          data-widget-control="true"
          title="Drag to resize"
          onPointerDown={(event) => {
            event.stopPropagation();
            const current = node.current;
            if (current !== null) context.beginResize(event, current, target);
          }}
        />
      ) : null}
    </section>
  );
}

function AddChoices({
  choices,
  query,
  onQuery,
  onAdd,
  full,
  limit,
}: {
  readonly choices: readonly ScreenChoice[];
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly onAdd: (choice: ScreenChoice) => void;
  readonly full: boolean;
  readonly limit: number;
}) {
  const visible = choices.filter((choice) => matchesWidgetQuery(choice, query));
  const groups: { appName: string; items: ScreenChoice[] }[] = [];
  for (const choice of visible) {
    const group = groups.find((candidate) => candidate.appName === choice.appName);
    if (group === undefined) groups.push({ appName: choice.appName, items: [choice] });
    else group.items.push(choice);
  }

  return (
    <>
      <label className="add-search">
        <span className="visually-hidden">Search widgets</span>
        <input
          className="field"
          type="search"
          placeholder="Search widgets…"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            onQuery("");
          }}
        />
      </label>
      {full ? (
        <p className="add-note" role="status">
          {`Home has ${limit} widgets, the most a Screen holds. Remove one to add another.`}
        </p>
      ) : visible.length === 0 ? (
        <p className="add-note">
          {query.trim().length === 0
            ? "Every available widget is already here."
            : `No widget matches “${query.trim()}”.`}
        </p>
      ) : (
        <div className="add-groups">
          {groups.map((group) => (
            <section key={group.appName} className="add-group" aria-label={group.appName}>
              <h3>{group.appName}</h3>
              {group.items.map((choice) => (
                <button
                  key={choice.registryId}
                  className="add-row"
                  type="button"
                  aria-label={`Add ${choice.title} ${choice.appName} ${sizeName(choice.size)}`}
                  onClick={() => onAdd(choice)}
                >
                  <span className="visually-hidden">Add </span>
                  {choice.appId !== null && hasMiniappMark(choice.appId) ? (
                    <MiniappMark id={choice.appId} size="sm" />
                  ) : (
                    <span className="widget-mark-fallback" aria-hidden="true">
                      {choice.appName.trim().slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="add-row-text">
                    <span className="add-row-title">{choice.title}</span>{" "}
                    <span className="add-row-app">{choice.appName}</span>
                  </span>{" "}
                  <span className="add-row-size">{sizeName(choice.size)}</span>
                </button>
              ))}
            </section>
          ))}
        </div>
      )}
      <p className="add-note add-source-note">
        Widgets come from the apps on this device. Adding one does not move the app or its document.
      </p>
    </>
  );
}

function HomeEmpty({
  miniapps,
  suggestions,
  onAddWidget,
  onBrowseApps,
  onInstallMiniapp,
  onAddSuggestion,
  disabled,
}: {
  readonly miniapps: readonly ScreenMiniapp[];
  readonly suggestions: readonly ScreenChoice[];
  readonly onAddWidget: () => void;
  readonly onBrowseApps: () => void;
  readonly onInstallMiniapp: () => void;
  readonly onAddSuggestion: (choice: ScreenChoice) => void;
  readonly disabled: boolean;
}) {
  const noApps = miniapps.length === 0;
  return (
    <section className="home-empty" aria-label="Empty Home">
      <span className="home-empty-mark" aria-hidden="true">
        <svg viewBox="0 0 16 16" focusable="false">
          <path
            d="M8 3v10M3 8h10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <h2>{noApps ? "No apps are installed yet" : "There is room here"}</h2>
      <p>
        {noApps
          ? "Add an app from the catalogue, or install a signed file. Home stays quiet until you do."
          : "Add a widget for what you check often, or open an app from the shelf above."}
      </p>
      <div className="home-empty-actions">
        {noApps ? (
          <>
            <Button variant="primary" onClick={onBrowseApps}>
              Add apps
            </Button>
            <Button variant="secondary" onClick={onInstallMiniapp}>
              Install from a file…
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" disabled={disabled} onClick={onAddWidget}>
              Add a widget
            </Button>
            <Button variant="ghost" onClick={onBrowseApps}>
              Browse apps
            </Button>
          </>
        )}
      </div>
      {noApps || suggestions.length === 0 ? null : (
        <div className="home-suggestions" aria-label="Suggested widgets">
          {suggestions.map((choice) => (
            <button
              key={choice.registryId}
              className="home-suggestion"
              type="button"
              aria-label={`Add ${choice.title} ${choice.appName} ${sizeName(choice.size)}`}
              onClick={() => onAddSuggestion(choice)}
            >
              <span className="visually-hidden">Add </span>
              {choice.appId !== null && hasMiniappMark(choice.appId) ? (
                <MiniappMark id={choice.appId} size="sm" />
              ) : (
                <span className="widget-mark-fallback" aria-hidden="true">
                  {choice.appName.trim().slice(0, 1).toUpperCase()}
                </span>
              )}
              <span>
                <span className="home-suggestion-title">{choice.title}</span>{" "}
                <span className="home-suggestion-app">{`${choice.appName} ${sizeName(choice.size)}`}</span>
              </span>
              <span className="home-suggestion-add" aria-hidden="true">
                <svg viewBox="0 0 16 16" focusable="false">
                  <path
                    d="M8 3v10M3 8h10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function ScreenRow({
  screen,
  screens,
  last,
  actions,
}: {
  readonly screen: ScreenSummary;
  readonly screens: readonly ScreenSummary[];
  readonly last: boolean;
  readonly actions: ScreensActions;
}) {
  const [name, setName] = useState(screen.name);
  const replacement = useRef<HTMLSelectElement | null>(null);

  useEffect(() => {
    setName(screen.name);
  }, [screen.name]);

  return (
    <li className="screen-row" data-screen-id={screen.id}>
      <div className="screen-row-heading">
        <span className="screen-row-name">{screen.name}</span>
        <span className="screen-badges">
          {screen.home ? <span className="screen-badge">Home</span> : null}
          {screen.open ? <span className="screen-badge">Open</span> : null}
        </span>
      </div>

      <div className="screen-row-tools">
        <ActionButton
          label="Open"
          ariaLabel={`Open ${screen.name}`}
          disabled={screen.open}
          onClick={() => actions.openScreen(screen.id)}
        />
        <ActionButton
          label="Set Home"
          ariaLabel={`Set Home: ${screen.name}`}
          disabled={screen.home}
          onClick={() => actions.setHomeScreen(screen.id)}
        />
        <ActionButton
          label="Duplicate"
          ariaLabel={`Duplicate ${screen.name}`}
          onClick={() => actions.duplicateScreen(screen.id)}
        />
        <ActionButton
          label="Export"
          ariaLabel={`Export ${screen.name} as a .screen file`}
          onClick={() => actions.exportScreen(screen.id)}
        />
        <ActionButton
          label="Delete"
          className="action-danger"
          disabled={last}
          ariaLabel={
            last
              ? `Delete ${screen.name} (the last Screen cannot be deleted)`
              : `Delete ${screen.name}`
          }
          onClick={() => actions.deleteScreen(screen.id, null)}
        />
      </div>

      <div className="screen-rename">
        <input
          className="field screen-rename-input"
          value={name}
          maxLength={120}
          aria-label={`New name for ${screen.name}`}
          onChange={(event) => setName(event.target.value)}
        />
        <ActionButton
          label="Rename"
          ariaLabel={`Rename ${screen.name}`}
          onClick={() => actions.renameScreen(screen.id, name)}
        />
      </div>

      {screen.home && !last ? (
        <div className="screen-replacement">
          <p className="screens-note">
            Choose which Screen becomes Home before this one is deleted.
          </p>
          <select
            ref={replacement}
            className="screen-replacement-select"
            aria-label={`New Home in place of ${screen.name}`}
          >
            {screens
              .filter((choice) => choice.id !== screen.id)
              .map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.name}
                </option>
              ))}
          </select>
          <ActionButton
            label="Delete Home and use the chosen Screen"
            className="action-danger"
            onClick={() => actions.deleteScreen(screen.id, replacement.current?.value ?? null)}
          />
        </div>
      ) : null}
    </li>
  );
}

export function ScreensPanel({
  screens,
  screenManagerNote,
  managing,
  newName,
  setName,
  newNameInput,
  actions,
  create,
}: {
  readonly screens: readonly ScreenSummary[];
  readonly screenManagerNote: string | null;
  readonly managing: boolean;
  readonly newName: string;
  readonly setName: (name: string) => void;
  readonly newNameInput: { readonly current: HTMLInputElement | null };
  readonly actions: ScreensActions;
  readonly create: () => void;
}) {
  const last = screens.length <= 1;

  return (
    <section id="screens-panel" className="screens-panel" aria-label="Screens" hidden={!managing}>
      <p
        id="screens-note"
        className="screens-note"
        role="status"
        aria-live="polite"
        hidden={screenManagerNote === null}
      >
        {screenManagerNote ?? ""}
      </p>
      <ul id="screens-list" className="screens-list">
        {screens.map((screen) => (
          <ScreenRow
            key={screen.id}
            screen={screen}
            screens={screens}
            last={last}
            actions={actions}
          />
        ))}
        {last ? (
          <li className="screens-note">
            This is the last Screen. The superapp keeps it so there is always a surface to add
            another on.
          </li>
        ) : null}
      </ul>
      <div className="screen-create">
        <label htmlFor="screen-new-name">New Screen name</label>
        <input
          id="screen-new-name"
          className="field"
          type="text"
          maxLength={120}
          ref={newNameInput}
          value={newName}
          onChange={(event) => setName(event.target.value)}
        />
        <button id="create-screen" className="action action-primary" type="button" onClick={create}>
          Create Screen
        </button>
        <button
          id="import-screen"
          className="action"
          type="button"
          onClick={() => actions.importScreen()}
        >
          Import .screen…
        </button>
      </div>
    </section>
  );
}

/** What the superapp paints: the tab set, the Screens and the one shared notice. */
export interface ScreensSurfaceView {
  readonly tabs: readonly ChromeTab[];
  readonly activeTabId: string | null;
  readonly surface: ChromeSurface;
  /** The first-run wizard replaces the whole chrome; a Screen waits behind it. */
  readonly firstRun: boolean;
  readonly screens: readonly ScreenDetail[];
  /** Every Screen on this device, for the manager. */
  readonly screenList: readonly ScreenSummary[];
  readonly homeScreenId: string;
  /** A manager refusal or note, such as deleting the last Screen. */
  readonly screenManagerNote: string | null;
  readonly notice: string | null;
  readonly reminderStatus: string | null;
  readonly miniapps: readonly ScreenMiniapp[];
  /** Increments when the picker's New screen asks for the Screens manager. */
  readonly compose: number;
}

export interface ScreensSurfaceProps {
  readonly view: ScreensSurfaceView;
  readonly actions: ScreensActions;
  /** The superapp whose chrome this is; a superapp-owned widget's source names it. */
  readonly superappLabel: string;
  /** Draw the widget bodies the superapp owns; return null/undefined for one it does not. */
  readonly renderSuperappWidget: (widget: ScreenWidget) => ReactNode;
}

interface Removed {
  readonly target: EditTarget;
  readonly index: number;
  readonly placed: boolean;
}

/**
 * The Screen composition: the header, the Screens manager, the add surface and the mosaic.
 *
 * It draws the superapp's snapshot and calls a callback. Home is a role, not a file name; the
 * superapp owns the Screen set, the placements and every registry id. Nothing here reads a
 * document or keeps one.
 */
export function ScreensSurface({
  view,
  actions,
  superappLabel,
  renderSuperappWidget,
}: ScreensSurfaceProps) {
  const { tabs, activeTabId, surface, firstRun } = view;
  const active = tabs.find((tab) => tab.id === activeTabId);
  const screenTab = active !== undefined && active.kind === "screen" ? active : null;
  const screen: ScreenDetail | undefined =
    screenTab === null
      ? undefined
      : view.screens.find((candidate) => candidate.id === screenTab.screenId);
  const visible = surface === "screen" && screenTab !== null && firstRun !== true;
  const available = screen?.available === true;
  const canEdit = visible && available;

  const [editing, setEditing] = useState(false);
  const [managingScreens, setManagingScreens] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [moveSheetFor, setMoveSheetFor] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [newScreenName, setNewScreenName] = useState("");
  const [composeFocus, setComposeFocus] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [canUndo, setCanUndo] = useState(false);
  const removeTimer = useRef<number | null>(null);
  const undoTimer = useRef<number | null>(null);
  const grid = useRef<HTMLDivElement | null>(null);
  const newScreenInput = useRef<HTMLInputElement | null>(null);
  const lastCompose = useRef(0);

  const clearRemoved = (): void => {
    if (removeTimer.current !== null) {
      window.clearTimeout(removeTimer.current);
      removeTimer.current = null;
    }
    setRemoved(null);
  };

  const clearUndo = (): void => {
    if (undoTimer.current !== null) {
      window.clearTimeout(undoTimer.current);
      undoTimer.current = null;
    }
    setCanUndo(false);
  };

  const rememberUndo = (): void => {
    clearUndo();
    setCanUndo(true);
    undoTimer.current = window.setTimeout(() => {
      undoTimer.current = null;
      setCanUndo(false);
    }, 6000);
  };

  // Leaving the Screen (or an unavailable one) closes every transient surface.
  useEffect(() => {
    if (canEdit) return;
    setEditing(false);
    setManagingScreens(false);
    setAddOpen(false);
    setSelectedId(null);
    setMoveSheetFor(null);
    setRemoved(null);
  }, [canEdit]);

  // The picker's New screen: show the manager with the name field ready.
  useEffect(() => {
    if (view.compose === 0 || view.compose === lastCompose.current) return;
    lastCompose.current = view.compose;
    setManagingScreens(true);
    setEditing(false);
    setAddOpen(false);
    setComposeFocus(true);
  }, [view.compose]);

  useEffect(() => {
    if (!composeFocus || !managingScreens) return;
    setComposeFocus(false);
    newScreenInput.current?.focus();
  }, [composeFocus, managingScreens]);

  useEffect(() => {
    return () => {
      if (removeTimer.current !== null) window.clearTimeout(removeTimer.current);
      if (undoTimer.current !== null) window.clearTimeout(undoTimer.current);
    };
  }, []);

  // A superapp push can remove the selected placement; the bar must not point at nothing.
  useEffect(() => {
    if (selectedId === null || screen === undefined) return;
    const exists = screen.widgets.some((entry) => entry.registryId === selectedId);
    if (!exists) setSelectedId(null);
  }, [screen, selectedId]);

  useEffect(() => {
    if (addOpen) setAddQuery("");
  }, [addOpen]);

  const full = screen !== undefined && screen.placements >= screen.placementLimit;

  const announce = (message: string): void => {
    setAnnouncement("");
    window.setTimeout(() => setAnnouncement(message), 0);
  };

  const requestRemove = (target: EditTarget): void => {
    if (screen === undefined) return;
    void (async () => {
      const index = screen.widgets.findIndex((entry) => entry.registryId === target.registryId);
      const placed = index >= 0 && target.x !== undefined && target.y !== undefined;
      clearRemoved();
      clearUndo();
      const removedNow = await actions.removeWidget(target.registryId);
      if (!removedNow) {
        announce(`Could not remove ${target.title}.`);
        return;
      }
      setSelectedId(null);
      setMoveSheetFor(null);
      setRemoved({ target, index: placed ? index : -1, placed });
      announce(`Removed ${target.title}.`);
      if (placed) {
        removeTimer.current = window.setTimeout(() => {
          removeTimer.current = null;
          setRemoved(null);
        }, 6000);
      }
    })();
  };

  const undo = (): void => {
    void (async () => {
      const removedTarget = removed?.target;
      const changed = await actions.undoScreen();
      if (!changed) {
        clearRemoved();
        clearUndo();
        announce("There is nothing to undo.");
        return;
      }
      clearRemoved();
      clearUndo();
      announce(
        removedTarget === undefined ? "Undid the last change." : `Restored ${removedTarget.title}.`,
      );
      if (removedTarget !== undefined) setSelectedId(removedTarget.registryId);
    })();
  };

  const add = (choice: ScreenChoice): void => {
    void (async () => {
      clearRemoved();
      clearUndo();
      const added = await actions.addWidget(choice.registryId);
      if (!added) {
        announce(`Could not add ${choice.title}.`);
        return;
      }
      setAddOpen(false);
      setManagingScreens(false);
      setEditing(true);
      setSelectedId(choice.registryId);
      announce(`Added ${choice.title}.`);
    })();
  };

  const addFromSuggestion = (choice: ScreenChoice): void => {
    add(choice);
  };

  const openAdd = (): void => {
    if (full) {
      announce(
        `Home has ${screen?.placementLimit ?? 64} widgets, the most a Screen holds. Remove one to add another.`,
      );
      return;
    }
    setManagingScreens(false);
    setAddOpen(true);
  };

  const select = (registryId: string | null): void => {
    if (!editing) return;
    setSelectedId(registryId);
  };

  // The proposal's A shortcut: open Add unless focus is in a text field.
  useEffect(() => {
    if (!canEdit || addOpen || managingScreens) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() !== "a") return;
      const focused = event.target;
      if (
        focused instanceof HTMLElement &&
        (focused.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(focused.tagName))
      ) {
        return;
      }
      event.preventDefault();
      openAdd();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addOpen, canEdit, full, managingScreens, openAdd]);

  const placeAt = (target: EditTarget, x: number, y: number): void => {
    const cells = sizeCells(target.size);
    const nextX = Math.max(0, Math.min(4 - cells.w, x));
    const nextY = Math.max(0, y);
    if (nextX === target.x && nextY === target.y) return;
    void (async () => {
      const moved = await actions.placeWidget(target.registryId, nextX, nextY);
      if (!moved) {
        announce(`Could not move ${target.title}.`);
        return;
      }
      clearRemoved();
      rememberUndo();
      announce(
        screen?.narrow === true
          ? `Moved ${target.title} to position ${nextY + 1}.`
          : `Moved ${target.title} to row ${nextY + 1}, column ${nextX + 1}.`,
      );
    })();
  };

  const moveByCell = (target: EditTarget, dx: number, dy: number): void => {
    if (screen?.narrow === true) {
      if (dy === 0) return;
      void (async () => {
        const moved = await actions.moveWidget(target.registryId, dy < 0 ? "earlier" : "later");
        if (!moved) {
          announce(dy < 0 ? "This is the first tile." : "This is the last tile.");
          return;
        }
        clearRemoved();
        rememberUndo();
        announce(`Moved ${target.title} ${dy < 0 ? "earlier" : "later"}.`);
      })();
      return;
    }
    const cells = sizeCells(target.size);
    if (dx < 0 && (target.x ?? 0) <= 0) {
      announce("No room to the left.");
      return;
    }
    if (dx > 0 && (target.x ?? 0) + cells.w >= 4) {
      announce("No room to the right.");
      return;
    }
    if (dy < 0 && (target.y ?? 0) <= 0) {
      announce("No room above.");
      return;
    }
    placeAt(target, (target.x ?? 0) + dx, (target.y ?? 0) + dy);
  };

  const resizeByStep = (target: EditTarget, dw: number, dh: number): void => {
    if (dw === 0 && dh === 0) return;
    const size = nextSize(target.size, dw, dh);
    if (size === target.size) return;
    void (async () => {
      const resized = await actions.resizeWidget(target.registryId, size);
      if (!resized) {
        announce(`Could not resize ${target.title}.`);
        return;
      }
      clearRemoved();
      rememberUndo();
      announce(`Resized ${target.title} to ${sizeLabel(size)}.`);
    })();
  };

  const changeSize = (target: EditTarget, size: string): void => {
    if (size === target.size) return;
    void (async () => {
      const resized = await actions.resizeWidget(target.registryId, size);
      if (!resized) {
        announce(`Could not resize ${target.title}.`);
        return;
      }
      clearRemoved();
      rememberUndo();
      announce(`Resized ${target.title} to ${sizeLabel(size)}.`);
    })();
  };

  const beginDrag = (
    event: ReactPointerEvent<HTMLElement>,
    tile: HTMLElement,
    target: EditTarget,
  ): void => {
    if (!editing || event.button !== 0) return;
    const surfaceElement = grid.current;
    if (surfaceElement === null) return;
    const rect = surfaceElement.getBoundingClientRect();
    if (rect.width === 0) return;
    const narrow = screen?.narrow === true;
    const rowGap = Number.parseFloat(getComputedStyle(surfaceElement).rowGap) || 14;

    const start = (clientX: number, clientY: number): void => {
      const startX = clientX;
      const startY = clientY;
      let moved = false;
      const marker = document.createElement("div");
      marker.className = narrow ? "drop-marker drop-marker-narrow" : "drop-marker";
      marker.setAttribute("aria-hidden", "true");
      marker.textContent = "Drop here";
      surfaceElement.append(marker);
      tile.classList.add("dragging");
      let done = false;

      if (narrow) {
        let before: string | null = null;
        const move = (moveEvent: PointerEvent): void => {
          if (
            Math.abs(moveEvent.clientX - startX) > 4 ||
            Math.abs(moveEvent.clientY - startY) > 4
          ) {
            moved = true;
          }
          const tiles = [
            ...surfaceElement.querySelectorAll<HTMLElement>(
              ".widget:not(.widget-row-item), .widget-row",
            ),
          ].filter((candidate) => candidate !== tile);
          let insertion: HTMLElement | null = null;
          for (const candidate of tiles) {
            const box = candidate.getBoundingClientRect();
            if (moveEvent.clientY < box.top + box.height / 2) {
              insertion = candidate;
              break;
            }
          }
          before = insertion?.dataset.registryId ?? null;
          if (insertion === null) surfaceElement.append(marker);
          else surfaceElement.insertBefore(marker, insertion);
        };
        const end = (): void => {
          if (done) return;
          done = true;
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", end);
          window.removeEventListener("pointercancel", cancel);
          window.removeEventListener("keydown", onKey);
          marker.remove();
          tile.classList.remove("dragging");
          if (moved && before !== target.registryId) {
            void (async () => {
              const reordered = await actions.reorderWidget(target.registryId, before);
              if (!reordered) {
                announce(`Could not move ${target.title}.`);
                return;
              }
              clearRemoved();
              rememberUndo();
              announce(`Moved ${target.title}.`);
            })();
          }
        };
        const cancel = (): void => {
          if (done) return;
          done = true;
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", end);
          window.removeEventListener("pointercancel", cancel);
          window.removeEventListener("keydown", onKey);
          marker.remove();
          tile.classList.remove("dragging");
        };
        const onKey = (keyEvent: KeyboardEvent): void => {
          if (keyEvent.key !== "Escape") return;
          keyEvent.preventDefault();
          cancel();
        };
        move(new PointerEvent("pointermove", { clientX, clientY }));
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", cancel);
        window.addEventListener("keydown", onKey);
        return;
      }

      const cellW = rect.width / 4;
      const cellH = tile.offsetHeight + rowGap;
      const w = target.w ?? 1;
      const h = target.h ?? 1;
      let drop = { x: target.x ?? 0, y: target.y ?? 0 };
      const moveWide = (moveEvent: PointerEvent): void => {
        if (Math.abs(moveEvent.clientX - startX) > 4 || Math.abs(moveEvent.clientY - startY) > 4) {
          moved = true;
        }
        if (moved) {
          tile.style.transform = `translate(${moveEvent.clientX - startX}px, ${moveEvent.clientY - startY}px)`;
          tile.style.zIndex = "30";
        }
        const x = Math.max(0, Math.min(4 - w, Math.round((moveEvent.clientX - rect.left) / cellW)));
        const y = Math.max(0, Math.round((moveEvent.clientY - rect.top) / cellH));
        drop = { x, y };
        const overlaps =
          screen?.widgets.some((entry) => {
            if (entry.registryId === target.registryId) return false;
            const entryW = entry.w ?? sizeCells(entry.size).w;
            const entryH = entry.h ?? sizeCells(entry.size).h;
            return (
              (entry.x ?? 0) < x + w &&
              (entry.x ?? 0) + entryW > x &&
              (entry.y ?? 0) < y + h &&
              (entry.y ?? 0) + entryH > y
            );
          }) === true;
        marker.textContent = overlaps ? "Make room" : "Drop here";
        marker.style.gridColumn = `${x + 1} / span ${w}`;
        marker.style.gridRow = `${y + 1} / span ${h}`;
      };
      const onKeyWide = (keyEvent: KeyboardEvent): void => {
        if (keyEvent.key !== "Escape") return;
        keyEvent.preventDefault();
        cancelWide();
      };
      const endWide = (): void => {
        if (done) return;
        done = true;
        window.removeEventListener("pointermove", moveWide);
        window.removeEventListener("pointerup", endWide);
        window.removeEventListener("pointercancel", cancelWide);
        window.removeEventListener("keydown", onKeyWide);
        marker.remove();
        tile.classList.remove("dragging");
        tile.style.transform = "";
        tile.style.zIndex = "";
        if (moved && (drop.x !== (target.x ?? 0) || drop.y !== (target.y ?? 0))) {
          void (async () => {
            const placed = await actions.placeWidget(target.registryId, drop.x, drop.y);
            if (!placed) {
              announce(`Could not move ${target.title}.`);
              return;
            }
            clearRemoved();
            rememberUndo();
            announce(`Moved ${target.title} to row ${drop.y + 1}, column ${drop.x + 1}.`);
          })();
        }
      };
      const cancelWide = (): void => {
        if (done) return;
        done = true;
        window.removeEventListener("pointermove", moveWide);
        window.removeEventListener("pointerup", endWide);
        window.removeEventListener("pointercancel", cancelWide);
        window.removeEventListener("keydown", onKeyWide);
        marker.remove();
        tile.classList.remove("dragging");
        tile.style.transform = "";
        tile.style.zIndex = "";
      };
      moveWide(new PointerEvent("pointermove", { clientX, clientY }));
      window.addEventListener("pointermove", moveWide);
      window.addEventListener("pointerup", endWide);
      window.addEventListener("pointercancel", cancelWide);
      window.addEventListener("keydown", onKeyWide);
    };

    if (event.pointerType === "touch") {
      const timer = window.setTimeout(() => start(event.clientX, event.clientY), 380);
      const cancel = (): void => window.clearTimeout(timer);
      window.addEventListener("pointerup", cancel, { once: true });
      window.addEventListener("pointercancel", cancel, { once: true });
    } else {
      start(event.clientX, event.clientY);
    }
    event.preventDefault();
  };

  const beginResize = (
    event: ReactPointerEvent<HTMLElement>,
    tile: HTMLElement,
    target: EditTarget,
  ): void => {
    if (!editing || event.button !== 0) return;
    const surfaceElement = grid.current;
    if (surfaceElement === null) return;
    const rect = surfaceElement.getBoundingClientRect();
    if (rect.width === 0) return;
    const narrow = screen?.narrow === true;
    const rowGap = Number.parseFloat(getComputedStyle(surfaceElement).rowGap) || 14;
    const cellW = rect.width / (narrow ? 1 : 4);
    const cellH = tile.offsetHeight + rowGap;
    const x = narrow ? 0 : (target.x ?? 0);
    const y = target.y ?? 0;
    const marker = document.createElement("div");
    marker.className = "drop-marker";
    marker.setAttribute("aria-hidden", "true");
    surfaceElement.append(marker);
    tile.classList.add("dragging");
    let size: string = target.size;
    let done = false;

    const move = (moveEvent: PointerEvent): void => {
      const w = narrow
        ? 1
        : Math.max(1, Math.min(4 - x, Math.round((moveEvent.clientX - rect.left) / cellW) - x));
      const h = Math.max(1, Math.min(2, Math.round((moveEvent.clientY - rect.top) / cellH) - y));
      size = sizeForCells(w, h);
      const targetCells = sizeCells(size);
      const targetX = Math.min(x, 4 - targetCells.w);
      const grows =
        targetCells.w * targetCells.h >= sizeCells(target.size).w * sizeCells(target.size).h;
      marker.textContent = `${sizeLabel(size)} · release to ${grows ? "grow" : "shrink"}`;
      marker.style.gridColumn = `${targetX + 1} / span ${targetCells.w}`;
      marker.style.gridRow = `${y + 1} / span ${targetCells.h}`;
    };
    const end = (): void => {
      if (done) return;
      done = true;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey);
      marker.remove();
      tile.classList.remove("dragging");
      if (size !== target.size) {
        void (async () => {
          const resized = await actions.resizeWidget(target.registryId, size);
          if (!resized) {
            announce(`Could not resize ${target.title}.`);
            return;
          }
          clearRemoved();
          rememberUndo();
          announce(`Resized ${target.title} to ${sizeLabel(size)}.`);
        })();
      }
    };
    const cancel = (): void => {
      if (done) return;
      done = true;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey);
      marker.remove();
      tile.classList.remove("dragging");
    };
    const onKey = (keyEvent: KeyboardEvent): void => {
      if (keyEvent.key !== "Escape") return;
      keyEvent.preventDefault();
      cancel();
    };

    move(new PointerEvent("pointermove", { clientX: event.clientX, clientY: event.clientY }));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey);
    event.preventDefault();
  };

  const context: WidgetContext = {
    editing,
    narrow: screen?.narrow === true,
    selectedId,
    superappLabel,
    renderSuperappWidget,
    actions,
    canUndo,
    select,
    requestRemove,
    beginDrag,
    beginResize,
    moveByCell,
    resizeByStep,
    changeSize,
    openMoveSheet: (target) => setMoveSheetFor(target.registryId),
    undo,
  };

  const entries = screen?.widgets ?? [];
  const placed = new Set(entries.flatMap(entryRegistryIds));
  const choices = (screen?.choices ?? []).filter((candidate) => !placed.has(candidate.registryId));
  const suggestions = choices.filter((choice) => choice.source === "app").slice(0, 3);
  const apps = view.miniapps.length;
  const widgetCount = screen?.placements ?? 0;
  const homeEmpty =
    screen !== undefined &&
    screen.id === view.homeScreenId &&
    (entries.length === 0 ||
      entries.every((entry) => entry.kind === "widget" && entry.source === "superapp"));
  const addCell =
    screen !== undefined && screen.narrow !== true && !homeEmpty
      ? firstFreeCell(
          entries,
          removed !== null && removed.placed
            ? {
                x: removed.target.x ?? 0,
                y: removed.target.y ?? 0,
                w: sizeCells(removed.target.size).w,
                h: sizeCells(removed.target.size).h,
              }
            : null,
        )
      : null;
  const moveEntity =
    moveSheetFor === null ? undefined : entries.find((entry) => entry.registryId === moveSheetFor);
  const moveWidget =
    moveEntity === undefined
      ? undefined
      : moveEntity.kind === "row"
        ? rowTarget(moveEntity)
        : moveEntity;
  const moveIndex =
    moveWidget === undefined
      ? -1
      : entries.findIndex((entry) => entry.registryId === moveWidget.registryId);

  const createScreen = (): void => {
    const name = newScreenName.trim();
    if (name.length === 0) return;
    actions.createScreen(name);
    setNewScreenName("");
  };

  const closeAdd = (): void => setAddOpen(false);

  const addBody = (
    <div className="add-body">
      <AddChoices
        choices={choices}
        query={addQuery}
        onQuery={setAddQuery}
        onAdd={add}
        full={full}
        limit={screen?.placementLimit ?? 64}
      />
    </div>
  );
  const addHeader = (
    <div className="add-head">
      <h2>Add a widget</h2>
      <Button variant="ghost" size="sm" onClick={closeAdd}>
        Close
      </Button>
    </div>
  );

  return (
    <section id="screen" className="screen" aria-label="Screen" hidden={!visible}>
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>

      <header className="screen-head">
        <div className="screen-title">
          <h1 id="screen-name">{screen ? screen.name : (screenTab?.title ?? "")}</h1>
          <p className="screen-meta">
            {`${widgetCount} ${widgetCount === 1 ? "widget" : "widgets"} · ${apps} ${apps === 1 ? "app" : "apps"}`}
          </p>
          {editing ? (
            <p className="screen-hint">
              {screen?.narrow === true
                ? "Hold a widget to move it. Pull a corner to resize."
                : "Drag to move. Pull a corner to resize. Delete removes."}
            </p>
          ) : null}
        </div>
        <div className="screen-actions">
          <Button
            variant="secondary"
            disabled={!available || full}
            title={
              full
                ? `Home has ${screen?.placementLimit ?? 64} widgets, the most a Screen holds. Remove one to add another.`
                : undefined
            }
            onClick={openAdd}
          >
            Add widget
          </Button>
          <button
            id="screens-toggle"
            className="edit-toggle"
            type="button"
            aria-expanded={managingScreens}
            hidden={!available}
            onClick={() => {
              setManagingScreens(!managingScreens);
              setEditing(false);
              setAddOpen(false);
              setSelectedId(null);
              setMoveSheetFor(null);
            }}
          >
            {managingScreens ? "Done" : "Screens"}
          </button>
          <button
            id="edit-toggle"
            className="edit-toggle"
            type="button"
            aria-pressed={editing}
            hidden={!available}
            onClick={() => {
              const next = !editing;
              setEditing(next);
              setManagingScreens(false);
              setAddOpen(false);
              setSelectedId(null);
              setMoveSheetFor(null);
              if (!next) clearRemoved();
            }}
          >
            {editing ? "Done" : "Edit"}
          </button>
        </div>
      </header>

      <NoticeBar id="notice" message={view.notice} />

      <ScreensPanel
        screens={view.screenList}
        screenManagerNote={view.screenManagerNote}
        managing={managingScreens && canEdit}
        newName={newScreenName}
        setName={setNewScreenName}
        newNameInput={newScreenInput}
        actions={actions}
        create={createScreen}
      />

      <NoticeBar id="reminder-status" message={view.reminderStatus} />

      <div
        id="widgets"
        className="widgets"
        data-narrow={screen?.narrow === true ? "true" : "false"}
        data-editing={editing ? "true" : "false"}
        ref={grid}
      >
        {screen === undefined || !screen.available ? (
          <p className="empty">{`${screenTab?.title ?? "This tab"} is not a screen this build has. The tab is kept so you can close it.`}</p>
        ) : (
          <>
            {entries.map((entry, index) => {
              const gap =
                removed !== null && removed.placed && removed.index === index ? (
                  <div
                    key={`removed:${removed.target.registryId}`}
                    className={`widget widget-removed widget-${removed.target.size}`}
                    style={tileStyle(removed.target, screen.narrow)}
                    role="group"
                    aria-label={`${removed.target.title} removed`}
                  >
                    <p>{`${removed.target.title} removed`}</p>
                    <Button variant="ghost" size="sm" onClick={undo}>
                      Undo
                    </Button>
                  </div>
                ) : null;
              const key =
                entry.kind === "row"
                  ? `row:${entry.y}:${entry.x}:${entry.items.map((item) => item.widget.registryId).join(",")}`
                  : entry.registryId;
              return (
                <FragmentWithGap key={key}>
                  {gap}
                  {entry.kind === "row" ? (
                    <RowTile row={entry} context={context} />
                  ) : (
                    <WidgetTile widget={entry} context={context} />
                  )}
                </FragmentWithGap>
              );
            })}
            {removed !== null && removed.placed && removed.index >= entries.length ? (
              <div
                className={`widget widget-removed widget-${removed.target.size}`}
                style={tileStyle(removed.target, screen.narrow)}
                role="group"
                aria-label={`${removed.target.title} removed`}
              >
                <p>{`${removed.target.title} removed`}</p>
                <Button variant="ghost" size="sm" onClick={undo}>
                  Undo
                </Button>
              </div>
            ) : null}
            {removed !== null && !removed.placed ? (
              <div className="removed-bar" role="status">
                {`${removed.target.title} removed.`}
                <Button variant="ghost" size="sm" onClick={undo}>
                  Undo
                </Button>
              </div>
            ) : null}
            {homeEmpty ? (
              <HomeEmpty
                miniapps={view.miniapps}
                suggestions={suggestions}
                onAddWidget={openAdd}
                onBrowseApps={actions.openCatalogue}
                onInstallMiniapp={actions.installMiniapp}
                onAddSuggestion={addFromSuggestion}
                disabled={full}
              />
            ) : (
              <>
                {screen.widgets.length === 0 ? (
                  <p className="empty">This Screen has no widgets. Choose Edit to add one.</p>
                ) : null}
                <button
                  className="add-slot"
                  type="button"
                  disabled={full}
                  aria-label={full ? "Home is full. Remove one to add another." : "Add widget"}
                  style={
                    addCell === null
                      ? undefined
                      : { gridColumn: `${addCell.x + 1}`, gridRow: `${addCell.y + 1}` }
                  }
                  onClick={openAdd}
                >
                  <span className="add-slot-plus" aria-hidden="true">
                    <svg viewBox="0 0 16 16" focusable="false">
                      <path
                        d="M8 3v10M3 8h10"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  <span>{full ? "Home is full" : "Add widget"}</span>
                  {full ? <small>Remove one to add another.</small> : null}
                </button>
              </>
            )}
          </>
        )}
      </div>

      {screen?.narrow === true ? (
        <Sheet
          open={addOpen}
          onClose={closeAdd}
          label="Add a widget"
          header={addHeader}
          className="add-sheet superapp-chrome"
        >
          {addBody}
        </Sheet>
      ) : (
        <Drawer
          open={addOpen}
          onClose={closeAdd}
          label="Add a widget"
          side="right"
          size="lg"
          header={addHeader}
          className="add-drawer superapp-chrome"
        >
          {addBody}
        </Drawer>
      )}

      <Sheet
        open={moveWidget !== undefined}
        onClose={() => setMoveSheetFor(null)}
        label={moveWidget === undefined ? "Move widget" : `Move ${moveWidget.title}`}
        className="superapp-chrome"
        header={
          <div className="add-head">
            <h2>{moveWidget === undefined ? "Move widget" : `Move ${moveWidget.title}`}</h2>
            <Button variant="ghost" size="sm" onClick={() => setMoveSheetFor(null)}>
              Close
            </Button>
          </div>
        }
        footer={
          <Button variant="primary" onClick={() => setMoveSheetFor(null)}>
            Done
          </Button>
        }
      >
        {moveWidget === undefined ? null : (
          <div className="move-sheet-body">
            <p>
              {screen?.narrow === true
                ? `Position ${moveIndex + 1} of ${entries.length}.`
                : `Row ${(moveWidget.y ?? 0) + 1}, column ${(moveWidget.x ?? 0) + 1}.`}
            </p>
            <div className="move-grid" role="group" aria-label={`Move ${moveWidget.title}`}>
              <Button
                variant="secondary"
                disabled={screen?.narrow === true ? moveIndex <= 0 : (moveWidget.y ?? 0) <= 0}
                onClick={() => {
                  if (screen?.narrow === true) moveByCell(moveWidget, 0, -1);
                  else placeAt(moveWidget, moveWidget.x ?? 0, (moveWidget.y ?? 0) - 1);
                }}
              >
                Move up
              </Button>
              <Button
                variant="secondary"
                disabled={
                  screen?.narrow === true
                    ? moveIndex < 0 || moveIndex >= entries.length - 1
                    : (moveWidget.y ?? 0) >= 64
                }
                onClick={() => {
                  if (screen?.narrow === true) moveByCell(moveWidget, 0, 1);
                  else placeAt(moveWidget, moveWidget.x ?? 0, (moveWidget.y ?? 0) + 1);
                }}
              >
                Move down
              </Button>
              <Button
                variant="secondary"
                disabled={screen?.narrow === true || (moveWidget.x ?? 0) <= 0}
                onClick={() => placeAt(moveWidget, (moveWidget.x ?? 0) - 1, moveWidget.y ?? 0)}
              >
                Move left
              </Button>
              <Button
                variant="secondary"
                disabled={
                  screen?.narrow === true || (moveWidget.x ?? 0) + sizeCells(moveWidget.size).w >= 4
                }
                onClick={() => placeAt(moveWidget, (moveWidget.x ?? 0) + 1, moveWidget.y ?? 0)}
              >
                Move right
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </section>
  );
}

/** A keyed fragment wrapper so a removed gap can sit before its old position. */
function FragmentWithGap({ children }: { readonly children: ReactNode }) {
  return <>{children}</>;
}
