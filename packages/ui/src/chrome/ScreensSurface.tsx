import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { NoticeBar } from "./NoticeBar.js";
import type {
  ChromeSurface,
  ChromeTab,
  ScreenChoice,
  ScreenDetail,
  ScreenEntry,
  ScreenPack,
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

function nextSize(size: string): string {
  const index = SIZES.indexOf(size as (typeof SIZES)[number]);
  return SIZES[(index + 1) % SIZES.length] ?? "1x1";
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
 * On a phone the layout is one column and every entry reports x/y 0; positioning there
 * would stack them all in row 1, so the renderer lets the grid flow instead.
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

/**
 * What a Screen surface may ask its host to do.
 *
 * Every entry is a callback into the host, which owns the Screen set, the placements, the
 * registry and every document. The surface itself keeps only the edit toggles and the word
 * a person typed.
 */
export interface ScreensActions {
  openScreen(id: string): void;
  setHomeScreen(id: string): void;
  duplicateScreen(id: string): void;
  deleteScreen(id: string, replacementId: string | null): void;
  exportScreen(id: string): void;
  importScreen(): void;
  renameScreen(id: string, name: string): void;
  createScreen(name: string): void;
  addWidget(registryId: string): void;
  removeWidget(registryId: string): void;
  moveWidget(registryId: string, direction: "earlier" | "later"): void;
  resizeWidget(registryId: string, size: string): void;
  placeWidget(registryId: string, x: number, y: number): void;
  newTab(): void;
  installPack(): void;
  openPack(id: string): void;
  newDocument(packId: string): void;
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

function AppWidgetBody({ widget }: { readonly widget: ScreenWidget }) {
  return (
    <>
      <p className="widget-meta">{`From ${widget.appName}`}</p>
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

export interface WidgetContext {
  readonly editing: boolean;
  readonly narrow: boolean;
  readonly pendingRemove: string | null;
  /** The superapp whose chrome this is, for a host-owned widget's source pill. */
  readonly hostLabel: string;
  /** Draw one host-owned widget body; the host decides which registry ids it can render. */
  readonly renderHostWidget: (widget: ScreenWidget) => ReactNode;
  readonly actions: ScreensActions;
  requestRemove(registryId: string): void;
  beginDrag(
    event: ReactPointerEvent<HTMLElement>,
    tile: HTMLElement,
    widget: ScreenWidget,
  ): void;
  beginResize(
    event: ReactPointerEvent<HTMLElement>,
    tile: HTMLElement,
    widget: ScreenWidget,
  ): void;
}

function WidgetBody({
  widget,
  context,
}: {
  readonly widget: ScreenWidget;
  readonly context: WidgetContext;
}) {
  if (widget.source === "host") {
    const hostWidget = context.renderHostWidget(widget);
    if (hostWidget !== null && hostWidget !== undefined) {
      return <div className="widget-body apps-widget">{hostWidget}</div>;
    }
    return (
      <div className="widget-body">
        {widget.note !== null ? <p className="widget-note">{widget.note}</p> : null}
      </div>
    );
  }
  if (widget.source === "app") {
    return (
      <div className="widget-body">
        <AppWidgetBody widget={widget} />
      </div>
    );
  }
  return (
    <div className="widget-body">
      {widget.note !== null ? <p className="widget-note">{widget.note}</p> : null}
      {widget.unknownSettings.length > 0 ? (
        <p className="widget-muted">
          {`Saved settings kept with it: ${widget.unknownSettings.join(", ")}.`}
        </p>
      ) : null}
    </div>
  );
}

export function WidgetTile({
  widget,
  index,
  total,
  context,
  embedded = false,
  rowWeight,
}: {
  readonly widget: ScreenWidget;
  readonly index: number;
  readonly total: number;
  readonly context: WidgetContext;
  readonly embedded?: boolean;
  readonly rowWeight?: number;
}) {
  const tile = useRef<HTMLElement | null>(null);
  const { editing, narrow } = context;
  const pending = context.pendingRemove === widget.registryId;
  const label = embedded
    ? `${widget.title}, in a row`
    : `${widget.title}, ${sizeLabel(widget.size)}`;

  const style: CSSProperties | undefined = (() => {
    const placed = tileStyle(widget, embedded || narrow);
    return rowWeight === undefined
      ? placed
      : ({ ...placed, "--row-weight": String(rowWeight) } as CSSProperties);
  })();

  return (
    // biome-ignore lint/a11y/useSemanticElements: the tile is a Screen section, as the vanilla page drew it; a fieldset would restyle it.
    <section
      ref={tile}
      className={[
        "widget",
        `widget-${widget.size}`,
        `widget-${widget.source}`,
        embedded ? "widget-row-item" : null,
      ]
        .filter((name) => name !== null)
        .join(" ")}
      data-registry-id={widget.registryId}
      role="group"
      aria-label={label}
      tabIndex={editing ? 0 : undefined}
      style={style}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Delete") {
          event.preventDefault();
          context.requestRemove(widget.registryId);
          return;
        }
        if (embedded) return;
        if (event.key === "ArrowUp") {
          event.preventDefault();
          context.actions.moveWidget(widget.registryId, "earlier");
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          context.actions.moveWidget(widget.registryId, "later");
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          const current = SIZES.indexOf(widget.size as (typeof SIZES)[number]);
          const previous = SIZES[(current - 1 + SIZES.length) % SIZES.length] ?? "1x1";
          context.actions.resizeWidget(widget.registryId, previous);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          context.actions.resizeWidget(widget.registryId, nextSize(widget.size));
        }
      }}
    >
      <div className="widget-head">
        <h2 className="widget-title">{widget.title}</h2>
        {widget.source === "host" ? (
          <span className="pill pill-host">{context.hostLabel}</span>
        ) : null}
        {widget.source === "app" && widget.appName !== null ? (
          <span className="pill">{widget.appName}</span>
        ) : null}
        {widget.source === "unknown" ? <span className="pill pill-refused">unknown</span> : null}
        <span className="widget-size">{sizeLabel(widget.size)}</span>
      </div>

      <WidgetBody widget={widget} context={context} />

      {editing ? (
        <>
          <div className="widget-edit">
            {embedded ? null : (
              <>
                <button
                  type="button"
                  className="action widget-drag"
                  aria-label={`Move ${widget.title}`}
                  title="Drag to move"
                  onClick={(event) => event.stopPropagation()}
                  onPointerDown={(event) => {
                    const node = tile.current;
                    if (node !== null) context.beginDrag(event, node, widget);
                  }}
                >
                  {"\u28ff"}
                </button>
                <ActionButton
                  label="Move earlier"
                  disabled={index === 0}
                  onClick={() => context.actions.moveWidget(widget.registryId, "earlier")}
                />
                <ActionButton
                  label="Move later"
                  disabled={index === total - 1}
                  onClick={() => context.actions.moveWidget(widget.registryId, "later")}
                />
                <select
                  className="widget-size-select"
                  aria-label={`Size for ${widget.title}`}
                  value={widget.size}
                  onChange={(event) =>
                    context.actions.resizeWidget(widget.registryId, event.target.value)
                  }
                >
                  {SIZES.map((optionSize) => (
                    <option key={optionSize} value={optionSize}>
                      {sizeLabel(optionSize)}
                    </option>
                  ))}
                </select>
              </>
            )}
            <ActionButton
              label={pending ? "Remove?" : "Remove"}
              className={pending ? "action-danger action-confirm" : "action-danger"}
              onClick={() => context.requestRemove(widget.registryId)}
            />
          </div>
          {embedded ? null : (
            <div
              className="widget-resize"
              aria-hidden="true"
              title="Drag to resize"
              onPointerDown={(event) => {
                const node = tile.current;
                if (node !== null) context.beginResize(event, node, widget);
              }}
            />
          )}
        </>
      ) : null}
    </section>
  );
}

/**
 * Draw one row or carousel.
 *
 * The children are ordinary widget tiles in document order, so keyboard and screen
 * reader order are the visual order and no child traps focus.
 */
function RowTile({ row, context }: { readonly row: ScreenRow; readonly context: WidgetContext }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: the row is a Screen section, as the vanilla page drew it; a fieldset would restyle it.
    <section
      className={`widget-row widget-${row.size}`}
      data-layout={row.layout}
      data-mode={row.mode}
      role="group"
      aria-label={`Row of ${row.items.length} widgets`}
      style={tileStyle(row, context.narrow)}
    >
      <div
        className="widget-row-track"
        // A phone row scrolls horizontally. A keyboard needs the same way to reach it.
        {...(row.mode === "scroll" || context.narrow
          ? { role: "group", tabIndex: 0, "aria-label": "Scrollable row of widgets" }
          : {})}
      >
        {row.items.map((item) => (
          <WidgetTile
            key={item.widget.registryId}
            widget={item.widget}
            index={0}
            total={0}
            context={context}
            embedded
            rowWeight={item.weight}
          />
        ))}
      </div>
    </section>
  );
}

function HomeEmpty({
  packs,
  actions,
}: {
  readonly packs: readonly ScreenPack[];
  readonly actions: ScreensActions;
}) {
  const first = packs.find((pack) => pack.id === "canvas") ?? packs[0] ?? null;
  return (
    <section className="home-empty" aria-label="Empty Home">
      <p className="eyebrow">Home</p>
      <h2>A clean start.</h2>
      <p className="lede">
        {first === null
          ? "No apps are installed yet. Add one, then make a document or add a widget."
          : "Your apps are installed. Open one to make a document, or add a new widget."}
      </p>
      <div className="home-empty-actions">
        {first === null ? (
          <>
            <ActionButton
              label="Install from a file…"
              className="action-primary"
              onClick={() => actions.installPack()}
            />
            <ActionButton label="Choose an app" onClick={() => actions.newTab()} />
          </>
        ) : (
          <>
            <ActionButton
              label={`Open ${first.name}`}
              className="action-primary"
              onClick={() => actions.openPack(first.id)}
            />
            <ActionButton
              label="Create a document"
              onClick={() => actions.newDocument(first.id)}
            />
            <ActionButton label="Choose an app" onClick={() => actions.newTab()} />
          </>
        )}
      </div>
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

  // A host push rewrote the field before; keep that so a refused rename does not look applied.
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
            This is the last Screen. The host keeps it so there is always a surface to add another
            on.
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

/** What the host paints: the tab set, the Screens and the one shared notice. */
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
  readonly packs: readonly ScreenPack[];
  /** Increments when the picker's New screen asks for the Screens manager. */
  readonly compose: number;
}

export interface ScreensSurfaceProps {
  readonly view: ScreensSurfaceView;
  readonly actions: ScreensActions;
  /** The superapp whose chrome this is; a host-owned widget's source pill names it. */
  readonly hostLabel: string;
  /** Draw the widget bodies the host owns; return null/undefined for one it does not. */
  readonly renderHostWidget: (widget: ScreenWidget) => ReactNode;
}

/**
 * The Screen composition: the header, the Screens manager, the edit surface and the
 * widget grid.
 *
 * It draws the host's snapshot and calls a callback. Home is a role, not a file name; the
 * host owns the Screen set, the placements and every registry id. Nothing here reads a
 * document or keeps one.
 */
export function ScreensSurface({
  view,
  actions,
  hostLabel,
  renderHostWidget,
}: ScreensSurfaceProps) {
  const { tabs, activeTabId, surface, firstRun } = view;
  const active = tabs.find((tab) => tab.id === activeTabId);
  const screenTab = active !== undefined && active.kind === "screen" ? active : null;
  const screen: ScreenDetail | undefined =
    screenTab === null ? undefined : view.screens.find((candidate) => candidate.id === screenTab.screenId);
  const visible = surface === "screen" && screenTab !== null && firstRun !== true;
  const available = screen?.available === true;
  const canEdit = visible && available;

  const [editing, setEditing] = useState(false);
  const [managingScreens, setManagingScreens] = useState(false);
  const [widgetQuery, setWidgetQuery] = useState("");
  const [newScreenName, setNewScreenName] = useState("");
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [composeFocus, setComposeFocus] = useState(false);
  const removeTimer = useRef<number | null>(null);
  const grid = useRef<HTMLDivElement | null>(null);
  const newScreenInput = useRef<HTMLInputElement | null>(null);
  const choice = useRef<HTMLSelectElement | null>(null);
  const lastCompose = useRef(0);

  // Leaving the Screen (or an unavailable one) closes the edit surfaces, as before.
  useEffect(() => {
    if (canEdit) return;
    setEditing(false);
    setManagingScreens(false);
  }, [canEdit]);

  // The picker's New screen: show the manager with the name field ready.
  useEffect(() => {
    if (view.compose === 0 || view.compose === lastCompose.current) return;
    lastCompose.current = view.compose;
    setManagingScreens(true);
    setEditing(false);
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
    };
  }, []);

  /** Remove asks once: a second press within four seconds is the confirmation. */
  const requestRemove = (registryId: string): void => {
    if (removeTimer.current !== null) window.clearTimeout(removeTimer.current);
    if (pendingRemove === registryId) {
      setPendingRemove(null);
      actions.removeWidget(registryId);
      return;
    }
    setPendingRemove(registryId);
    removeTimer.current = window.setTimeout(() => setPendingRemove(null), 4000);
  };

  const beginDrag = (
    event: ReactPointerEvent<HTMLElement>,
    tile: HTMLElement,
    widget: ScreenWidget,
  ): void => {
    if (!editing || event.button !== 0) return;
    const surfaceElement = grid.current;
    if (surfaceElement === null || screen?.narrow === true) return;
    const rect = surfaceElement.getBoundingClientRect();
    if (rect.width === 0) return;
    const cellW = rect.width / 4;
    const cellH = tile.offsetHeight + 14;
    const w = widget.w ?? 1;
    const h = widget.h ?? 1;
    const marker = document.createElement("div");
    marker.className = "drop-marker";
    marker.setAttribute("aria-hidden", "true");
    surfaceElement.append(marker);
    tile.classList.add("dragging");
    let target = { x: widget.x ?? 0, y: widget.y ?? 0 };
    let done = false;

    const move = (moveEvent: PointerEvent): void => {
      const x = Math.max(0, Math.min(4 - w, Math.round((moveEvent.clientX - rect.left) / cellW)));
      const y = Math.max(0, Math.round((moveEvent.clientY - rect.top) / cellH));
      target = { x, y };
      marker.style.gridColumn = `${x + 1} / span ${w}`;
      marker.style.gridRow = `${y + 1} / span ${h}`;
    };
    const end = (): void => {
      if (done) return;
      done = true;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      marker.remove();
      tile.classList.remove("dragging");
      if (target.x !== (widget.x ?? 0) || target.y !== (widget.y ?? 0)) {
        actions.placeWidget(widget.registryId, target.x, target.y);
      }
    };

    move(event.nativeEvent);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    event.preventDefault();
  };

  const beginResize = (
    event: ReactPointerEvent<HTMLElement>,
    tile: HTMLElement,
    widget: ScreenWidget,
  ): void => {
    if (!editing || event.button !== 0) return;
    const surfaceElement = grid.current;
    if (surfaceElement === null || screen?.narrow === true) return;
    const rect = surfaceElement.getBoundingClientRect();
    if (rect.width === 0) return;
    const cellW = rect.width / 4;
    const cellH = tile.offsetHeight + 14;
    const x = widget.x ?? 0;
    const y = widget.y ?? 0;
    const marker = document.createElement("div");
    marker.className = "drop-marker";
    marker.setAttribute("aria-hidden", "true");
    surfaceElement.append(marker);
    tile.classList.add("dragging");
    let target = widget.size;
    let done = false;

    const move = (moveEvent: PointerEvent): void => {
      const w = Math.max(
        1,
        Math.min(4 - x, Math.round((moveEvent.clientX - rect.left) / cellW) - x),
      );
      const h = Math.max(1, Math.min(2, Math.round((moveEvent.clientY - rect.top) / cellH) - y));
      target = w >= 4 ? "full" : w >= 2 && h >= 2 ? "2x2" : w >= 2 ? "2x1" : h >= 2 ? "1x2" : "1x1";
      marker.style.gridColumn = `${x + 1} / span ${w}`;
      marker.style.gridRow = `${y + 1} / span ${h}`;
    };
    const end = (): void => {
      if (done) return;
      done = true;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      marker.remove();
      tile.classList.remove("dragging");
      if (target !== widget.size) {
        actions.resizeWidget(widget.registryId, target);
      }
    };

    move(event.nativeEvent);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    event.preventDefault();
  };

  const context: WidgetContext = {
    editing,
    narrow: screen?.narrow === true,
    pendingRemove,
    hostLabel,
    renderHostWidget,
    actions,
    requestRemove,
    beginDrag,
    beginResize,
  };

  const placed = new Set((screen?.widgets ?? []).flatMap(entryRegistryIds));
  const choices = (screen?.choices ?? []).filter(
    (candidate: ScreenChoice) =>
      !placed.has(candidate.registryId) && matchesWidgetQuery(candidate, widgetQuery),
  );

  const createScreen = (): void => {
    const name = newScreenName.trim();
    if (name.length === 0) return;
    actions.createScreen(name);
    setNewScreenName("");
  };

  return (
    <section id="screen" className="screen" aria-label="Screen" hidden={!visible}>
      <header className="screen-head">
        <div className="screen-title">
          <p className="eyebrow">{screen === undefined ? "Unavailable screen" : "Screen"}</p>
          <h1 id="screen-name">{screen ? screen.name : (screenTab?.title ?? "")}</h1>
        </div>
        <button
          id="screens-toggle"
          className="edit-toggle"
          type="button"
          aria-expanded={managingScreens}
          hidden={!available}
          onClick={() => {
            setManagingScreens(!managingScreens);
            setEditing(false);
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
            setEditing(!editing);
            setManagingScreens(false);
          }}
        >
          {editing ? "Done" : "Edit"}
        </button>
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

      <div id="edit-bar" className="edit-bar" hidden={!editing || !canEdit}>
        <div className="edit-add">
          <label htmlFor="widget-search">Add widget</label>
          <input
            id="widget-search"
            className="field"
            type="search"
            placeholder="Search widgets…"
            autoComplete="off"
            spellCheck={false}
            value={widgetQuery}
            onChange={(event) => setWidgetQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              setWidgetQuery("");
            }}
          />
          <select ref={choice} id="widget-choice" aria-label="Widgets to add">
            {choices.length === 0 ? (
              <option disabled value="">
                {widgetQuery.trim().length === 0
                  ? "Every available widget is already here"
                  : `No widget matches “${widgetQuery.trim()}”`}
              </option>
            ) : (
              choices.map((candidate) => (
                <option key={candidate.registryId} value={candidate.registryId}>
                  {`${candidate.title} — ${candidate.appName} · ${sizeLabel(candidate.size)}`}
                </option>
              ))
            )}
          </select>
          <button
            id="add-widget"
            className="action action-primary"
            type="button"
            disabled={choices.length === 0}
            onClick={() => {
              const registryId = choice.current?.value ?? "";
              if (registryId.length === 0) return;
              actions.addWidget(registryId);
            }}
          >
            Add
          </button>
        </div>
        <p className="hint">
          Drag a tile by its handle, or use the size picker. Delete asks once before it removes.
        </p>
      </div>

      <div
        id="widgets"
        className="widgets"
        data-narrow={screen?.narrow === true ? "true" : "false"}
        ref={grid}
      >
        {screen === undefined || !screen.available ? (
          <p className="empty">{`${screenTab?.title ?? "This tab"} is not a screen this build has. The tab is kept so you can close it.`}</p>
        ) : screen.widgets.length === 0 ? (
          screen.id === view.homeScreenId ? (
            <HomeEmpty packs={view.packs} actions={actions} />
          ) : (
            <p className="empty">This Screen has no widgets. Choose Edit to add one.</p>
          )
        ) : (
          screen.widgets.map((entry, index) =>
            entry.kind === "row" ? (
              <RowTile
                key={`row:${entry.x}:${entry.y}:${entry.items.map((item) => item.widget.registryId).join(",")}`}
                row={entry}
                context={context}
              />
            ) : (
              <WidgetTile
                key={entry.registryId}
                widget={entry}
                index={index}
                total={screen.widgets.length}
                context={context}
              />
            ),
          )
        )}
      </div>
    </section>
  );
}
