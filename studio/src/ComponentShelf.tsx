import {
  Button,
  Checkbox,
  EmptyState,
  Field,
  IconButton,
  ListView,
  type ListViewItem,
} from "@suite/ui";
import { type ReactNode, useState } from "react";

import { PlusIcon, SearchIcon } from "./icons";

function Specimen({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--hairline)] bg-[var(--surface)] p-5">
      <h3 className="text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)]">
        {title}
      </h3>
      <p className="mt-1 text-[length:var(--text-caption)] leading-[var(--leading-caption)] text-[var(--ink-muted)]">
        {note}
      </p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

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

const BOARDS: readonly ListViewItem[] = [
  { id: "brand-reset", content: <BoardRow title="Brand reset" detail="Edited 2 hours ago" /> },
  { id: "quiet-home", content: <BoardRow title="Quiet home" detail="Edited yesterday" /> },
  { id: "sync-notes", content: <BoardRow title="Sync notes" detail="Edited last week" /> },
];

const TYPE_SPECIMENS = [
  {
    role: "display",
    className:
      "text-[length:var(--text-display)] font-semibold leading-[var(--leading-display)] tracking-[-0.03em]",
    note: "One per surface",
  },
  {
    role: "title",
    className: "text-[length:var(--text-title)] font-semibold leading-[var(--leading-title)]",
    note: "A section or a document name",
  },
  {
    role: "body",
    className: "text-[length:var(--text-body)] leading-[var(--leading-body)]",
    note: "Reading copy and control values",
  },
  {
    role: "label",
    className: "text-[length:var(--text-label)] font-medium leading-[var(--leading-label)]",
    note: "Control labels and table headers",
  },
  {
    role: "caption",
    className: "text-[length:var(--text-caption)] leading-[var(--leading-caption)]",
    note: "Metadata, footers, chart labels",
  },
] as const;

/**
 * Real `@suite/ui` primitives under the active token layer.
 *
 * Every specimen is the shipped component, not a picture of one: a variant accepted here is a
 * change to `packages/ui/src`, which is why the shelf is the part of Studio worth picking in.
 */
export function ComponentShelf() {
  const [follow, setFollow] = useState(true);
  const [selected, setSelected] = useState<string | null>("brand-reset");

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Specimen title="Actions" note="One background per variant, ink from the theme's pair.">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={<PlusIcon />}>
            New board
          </Button>
          <Button variant="secondary">Duplicate</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="danger">Delete</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <IconButton label="Search boards" variant="plain">
            <SearchIcon />
          </IconButton>
          <IconButton label="Add a board">
            <PlusIcon />
          </IconButton>
          <Button size="sm" variant="secondary">
            Small
          </Button>
          <Button size="sm" variant="ghost">
            Quiet
          </Button>
        </div>
      </Specimen>

      <Specimen title="Form" note="Field wires the label, hint and error; no call site repeats it.">
        <div className="grid gap-4">
          <Field
            label="Workspace name"
            hint="Shown on the canvas and in exports."
            defaultValue="Studio"
          />
          <Field label="Invite code" error="That code has expired." defaultValue="SUITE-8K2" />
          <div className="flex items-center gap-3">
            <Checkbox
              checked={follow}
              onCheckedChange={setFollow}
              label="Follow the system theme"
            />
            <span className="text-[length:var(--text-body)] leading-[var(--leading-body)]">
              Follow the system theme
            </span>
          </div>
        </div>
      </Specimen>

      <Specimen title="Structure" note="An empty state is a place where something will go.">
        <EmptyState
          title="No boards yet"
          action={
            <Button variant="primary" size="sm">
              Create a board
            </Button>
          }
        >
          A board keeps a decision and the sketches that led to it.
        </EmptyState>
      </Specimen>

      <Specimen title="Rows" note="One listbox: arrows move, Home and End jump, Enter opens.">
        <ListView label="Boards" items={BOARDS} selectedId={selected} onSelect={setSelected} />
      </Specimen>

      <Specimen title="Type" note="Five steps. Density changes room, never type.">
        <div className="divide-y divide-[var(--hairline)]">
          {TYPE_SPECIMENS.map(({ role, className, note }) => (
            <div
              key={role}
              className="flex flex-wrap items-baseline justify-between gap-2 py-2 first:pt-0 last:pb-0"
            >
              <span className={className}>{role}</span>
              <span className="text-[length:var(--text-caption)] text-[var(--ink-muted)]">
                {note}
              </span>
            </div>
          ))}
        </div>
      </Specimen>
    </div>
  );
}
