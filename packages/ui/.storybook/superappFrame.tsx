import type { Decorator } from "@storybook/react-vite";
import type { MenuSlotAction } from "@suite/miniapp/contracts";
import { type ReactNode, useState } from "react";
import { AppMark } from "../src/AppMark.js";
import { AppShell } from "../src/AppShell.js";
import {
  SuperappMenuBar,
  type SuperappMenuBarActions,
  type SuperappMenuBarSync,
} from "../src/chrome/SuperappMenuBar.js";
import { type SuperappTab, SuperappTabBar } from "../src/chrome/SuperappTabBar.js";
import { IconButton } from "../src/IconButton.js";

/**
 * The superapp frames: one story surface, drawn the way Desk and Go draw it.
 *
 * A miniapp story must not import superapp code, so the frame lives here and is selected
 * by the `superapp` global. Desk mounts the shared `SuperappMenuBar` — the composition
 * Desk itself mounts, and the bar that contains `SuperappTabBar`. Go mounts the
 * shared `SuperappTabBar` and the shared `AppShell` title header as its module
 * header: Go's own `ModuleHeader` is superapp code, and copying its markup into a
 * story would prove a mock instead of the shared component a Go rewrite would
 * mount.
 *
 * The frames are presentation only. Story data arrives in `parameters.superappFrame`
 * as plain strings, so the MCP server can read and set it; the frames own only
 * the tab strip's selected id.
 */

export const SUPERAPPS = ["bare", "desk", "go"] as const;
export type SuperappName = (typeof SUPERAPPS)[number];
export type FramedSuperapp = Exclude<SuperappName, "bare">;

export const SUPERAPP_LABELS: Record<SuperappName, string> = {
  bare: "Bare (no superapp)",
  desk: "Desk",
  go: "Go",
};

export function isFramedSuperapp(value: unknown): value is FramedSuperapp {
  return value === "desk" || value === "go";
}

/** The apps a frame can name. A string, so the parameter survives the MCP round trip. */
export const HOST_APPS = ["suite", "canvas", "planner", "budget", "help"] as const;
export type SuperappApp = (typeof HOST_APPS)[number];

export interface SuperappFrameParameters {
  /** Which app's tab the frame shows. */
  readonly app: SuperappApp;
  /** The open document's name; the tab and Go's module header take it. */
  readonly document?: string;
}

const APP_MARKS: Record<SuperappApp, { readonly name: string; readonly paths: readonly string[] }> =
  {
    suite: { name: "Suite", paths: ["M12 2 22 12 12 22 2 12z"] },
    canvas: { name: "Canvas", paths: ["M4 4h7v7H4zM13 13h7v7h-7z"] },
    planner: { name: "Planner", paths: ["M5 4h14v3H5zM5 10h9v2H5zM5 15h11v2H5z"] },
    budget: { name: "Budget", paths: ["M4 6h16v12H4zM7 10h4v4H7z"] },
    help: { name: "Help", paths: ["M6 3h12v18l-6-4-6 4z"] },
  };

/** The frame's data, with the story's parameter taking precedence over the default. */
export function superappFrameOf(parameters: Record<string, unknown>): SuperappFrameParameters {
  const raw = parameters.superappFrame;
  if (typeof raw !== "object" || raw === null) return { app: "suite" };
  const record = raw as { readonly app?: unknown; readonly document?: unknown };
  const app = HOST_APPS.includes(record.app as SuperappApp) ? (record.app as SuperappApp) : "suite";
  return typeof record.document === "string" ? { app, document: record.document } : { app };
}

function markFor(app: SuperappApp, label?: string): ReactNode {
  const mark = APP_MARKS[app];
  return (
    <AppMark
      viewBox="0 0 24 24"
      paths={[...mark.paths]}
      {...(label === undefined ? {} : { label })}
    />
  );
}

function tabsFor(frame: SuperappFrameParameters): readonly SuperappTab[] {
  const app = APP_MARKS[frame.app];
  const title = frame.document ?? app.name;
  return [
    {
      id: frame.app,
      title,
      kind: frame.app === "suite" ? "home" : "miniapp",
      icon: markFor(frame.app),
    },
    { id: "home", title: "Home", kind: "screen" },
  ];
}

const DESK_SYNC: SuperappMenuBarSync = {
  situation: "local",
  label: "Local only",
  tooltip: "The relay is off in the workbench; the mock superapp owns no socket.",
  open: false,
};

/** The actions a frame answers. A press moves the fixture's selection and nothing else. */
function deskActions(
  frame: SuperappFrameParameters,
  setActive: (id: string) => void,
  close: (id: string) => void,
): SuperappMenuBarActions {
  const app = APP_MARKS[frame.app];
  return {
    activate: setActive,
    close,
    tabMenu: () => {},
    newTab: () => {},
    home: () => setActive("home"),
    settings: () => {},
    openCommands: () => {},
    toggleSync: () => {},
    miniappMenuAction: (_action: MenuSlotAction) => {},
    picker: {
      load: async () => ({
        miniapps: [
          {
            id: frame.app,
            name: app.name,
            description: null,
            noun: null,
            documents:
              frame.document === undefined
                ? null
                : [{ id: "open", name: frame.document, openedAt: null }],
            unavailable: false,
          },
        ],
        screens: [{ id: "home", name: "Home" }],
        openDocuments: [],
      }),
      openMiniapp: () => {},
      openDocument: () => {},
      newDocument: () => {},
      openScreen: () => {},
      newScreen: () => {},
    },
  };
}

/** A Desk-shaped window: the one shared menu bar over the story. */
function DeskFrame({
  frame,
  children,
}: {
  readonly frame: SuperappFrameParameters;
  readonly children: ReactNode;
}) {
  const [tabs, setTabs] = useState<readonly SuperappTab[]>(() => tabsFor(frame));
  const [active, setActive] = useState<string>(frame.app);
  const close = (id: string) => {
    setTabs((current) => current.filter((tab) => tab.id !== id));
    if (id === active) setActive("home");
  };
  // A miniapp stylesheet may smooth its own body; the superapp chrome is not that document, and the
  // superapp renders it with the platform default. Inherited smoothing makes the bar's 10px caption
  // antialias below the contrast floor axe measures.
  return (
    <div
      className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[var(--canvas)] text-[var(--ink)]"
      style={{ WebkitFontSmoothing: "auto" }}
    >
      <SuperappMenuBar
        tabs={tabs}
        activeTabId={active}
        sync={DESK_SYNC}
        commandOpen={false}
        mark={markFor("suite", "Suite")}
        homeLabel="Suite Home"
        actions={deskActions(frame, setActive, close)}
      />
      <main aria-label="Story surface" className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[72rem] px-4 py-5 sm:px-6">{children}</div>
      </main>
    </div>
  );
}

/**
 * A Go-shaped window: the shared tab strip over Go's module-header equivalent.
 *
 * `AppShell`'s title header is the shared component that carries the three
 * things Go's header carries — the back control to the launcher, the open
 * module's name, and the trailing superapp controls. Its leading control and its
 * two trailing controls are shared `IconButton`s; no markup from
 * `superapps/go/src/shell/ModuleHeader.tsx` is copied here.
 */
function GoFrame({
  frame,
  children,
}: {
  readonly frame: SuperappFrameParameters;
  readonly children: ReactNode;
}) {
  const app = APP_MARKS[frame.app];
  const title = frame.document ?? app.name;
  const [active, setActive] = useState<string>(frame.app);
  // The frame owns the platform's text rendering, not the miniapp's body rule (see DeskFrame).
  return (
    <div
      className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[var(--canvas)] text-[var(--ink)]"
      style={{ WebkitFontSmoothing: "auto" }}
    >
      {/* A section, not a bare block: the tab strip's own <header> is the window's tab bar,
          while the module header below is this document's one banner landmark. */}
      <section aria-label="Superapp tabs" className="shrink-0">
        <SuperappTabBar
          tabs={tabsFor(frame)}
          activeTabId={active}
          onActivate={setActive}
          onClose={() => {}}
          onNewTab={() => {}}
          mark={markFor("suite", "Suite Go")}
          onHome={() => setActive("home")}
          homeLabel="Suite Go"
        />
      </section>
      <AppShell
        title={title}
        leading={
          <IconButton label="Back to Suite Go" size="md" onClick={() => setActive("home")}>
            {"\u2039"}
          </IconButton>
        }
        actions={
          <>
            <IconButton label={`Options for ${app.name}`} size="md">
              {"\u22ef"}
            </IconButton>
            <IconButton label={`Close ${app.name}`} size="md">
              {"\u2715"}
            </IconButton>
          </>
        }
        className="min-h-0 flex-1"
      >
        <div className="px-4 py-5">{children}</div>
      </AppShell>
    </div>
  );
}

/**
 * Select a superapp frame for the story, from the `superapp` global.
 *
 * `bare` (and an unset global) leaves the story as it was, so every existing
 * primitive story keeps its own surface. A story opts in by setting the global
 * and, for its app and document names, `parameters.superappFrame`.
 */
export const withSuperappFrame: Decorator = (Story, context) => {
  const superapp = context.globals.superapp;
  if (!isFramedSuperapp(superapp)) return <Story />;
  const frame = superappFrameOf(context.parameters);
  return superapp === "desk" ? (
    <DeskFrame frame={frame}>
      <Story />
    </DeskFrame>
  ) : (
    <GoFrame frame={frame}>
      <Story />
    </GoFrame>
  );
};
