import { Button, ListView, type ListViewItem, PrivacyLine } from "@suite/ui";
import { useState } from "react";

import { ArrowIcon, PlusIcon } from "./icons";

function BoardRow({ title, detail }: { title: string; detail: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-[length:var(--text-body)] font-medium leading-[var(--leading-body)]">
        {title}
      </span>
      <span className="text-[length:var(--text-caption)] leading-[var(--leading-caption)] text-[var(--ink-muted)]">
        {detail}
      </span>
    </span>
  );
}

const PROJECTS: readonly ListViewItem[] = [
  {
    id: "atlas",
    content: <BoardRow title="Atlas" detail="12 boards · edited 10 minutes ago" />,
  },
  {
    id: "field-notes",
    content: <BoardRow title="Field notes" detail="4 boards · edited yesterday" />,
  },
  {
    id: "archive",
    content: <BoardRow title="Archive" detail="31 boards · last opened in March" />,
    label: "Archive, 31 boards",
  },
];

const ACTIVITY = [
  { id: "moved", sentence: "Moved “Type scale” into Foundations", when: "10 minutes ago" },
  { id: "added", sentence: "Added a dark-mode cell to Atlas", when: "Yesterday" },
  { id: "named", sentence: "Renamed “Untitled” to Quiet home", when: "2 days ago" },
];

/**
 * The canvas: a small miniapp surface built from Studio's own source.
 *
 * This is the area for composition-level iteration. A variant accepted on the toolbar or the
 * list lands in this file as React; a variant accepted on a primitive deeper in lands in
 * `packages/ui/src`. Both are real source, which is the point of the surface.
 */
export function CanvasArea() {
  const [selected, setSelected] = useState<string | null>("atlas");

  return (
    <div className="canvas-surface overflow-hidden rounded-[var(--radius-lg)] border border-[var(--hairline)] bg-[var(--surface)]">
      <div className="canvas-toolbar flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] px-5 py-4">
        <div>
          <h3 className="text-[length:var(--text-title)] font-semibold leading-[var(--leading-title)]">
            Projects
          </h3>
          <p className="mt-0.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-muted)]">
            Three workspaces on this device.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm">
            Import
          </Button>
          <Button variant="primary" size="sm" icon={<PlusIcon />}>
            New board
          </Button>
        </div>
      </div>

      <div className="canvas-body grid gap-6 p-5 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <ListView label="Projects" items={PROJECTS} selectedId={selected} onSelect={setSelected} />

        <div className="canvas-detail min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)]">
              Recent activity
            </h4>
            <a
              href="#tokens"
              className="inline-flex items-center gap-1 text-[length:var(--text-label)] text-[var(--ink-muted)] underline-offset-4 hover:text-[var(--ink)] hover:underline"
            >
              All changes
              <ArrowIcon />
            </a>
          </div>
          <ul className="mt-2 divide-y divide-[var(--hairline)]">
            {ACTIVITY.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-0.5 py-2.5">
                <span className="text-[length:var(--text-body)] leading-[var(--leading-body)]">
                  {entry.sentence}
                </span>
                <span className="text-[length:var(--text-caption)] text-[var(--ink-muted)]">
                  {entry.when}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="canvas-foot border-t border-[var(--hairline)] px-5 py-3">
        <PrivacyLine where="Atlas · boards.atlas.json" />
      </div>
    </div>
  );
}
