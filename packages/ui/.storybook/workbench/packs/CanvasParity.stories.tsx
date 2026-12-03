import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import {
  buildWorkspaceFile,
  readWorkspaceFile,
  type WorkspaceFileManifest,
  WorkspaceDocument,
} from "@suite/graph";
import { createMemoryPackHost, memoryDocuments } from "@suite/pack-runtime/testing";
import { useState } from "react";
import { PortalCard } from "../../../../../packs/canvas/src/canvas/PortalCard";
import { boardMiniature } from "../../../../../packs/canvas/src/canvas/portalMiniature";
import "../../../../../packs/canvas/src/styles/global.css";
import "./canvasHostChrome.css";
import type { HostFrameParameters } from "../../hostFrame.js";
import { PackDocument } from "./packDocument.js";

/**
 * A real Canvas board of portal cards, opened through the in-memory pack bridge.
 *
 * The fixture is written by Canvas's own document layer, stored as the `.canvas`
 * envelope the host would store, and read back by Canvas's own file reader. Each
 * card is the pack's real `PortalCard`, drawn from the miniature Canvas derives
 * from the document. Folding a card and opening one are the same gestures a
 * person uses on the board, so the axe run covers card structure, names and
 * focus order rather than a static picture.
 */
const WORKSPACE_ID = "a1b2c3d4-0000-4000-8000-00000000ca11";
const DOCUMENT_ID = "q3-board";
const EXPORTED_AT = "2026-11-26T09:00:00.000Z";

const BOARDS = [
  {
    name: "Q3 goals",
    sections: [
      { title: "Now", x: 0, y: 0, width: 420, height: 300, color: "blue" as const },
      { title: "Next", x: 470, y: 0, width: 360, height: 300, color: "green" as const },
    ],
    cards: [
      { title: "Ship the workbench", x: 28, y: 28 },
      { title: "Review the host frames", x: 300, y: 60 },
    ],
  },
  {
    name: "Reading list",
    sections: [{ title: "Queued", x: 0, y: 0, width: 500, height: 280, color: "violet" as const }],
    cards: [{ title: "The local-first handbook", x: 40, y: 40 }],
  },
] as const;

function manifestOf(workspace: WorkspaceDocument): WorkspaceFileManifest {
  return {
    boards: workspace.listBoards().length,
    cards: workspace.listCards().length,
    types: workspace.listTypes().length,
    tags: workspace.listTags().length,
  };
}

function fixtureBytes(): Uint8Array {
  const workspace = new WorkspaceDocument();
  for (const spec of BOARDS) {
    const board = workspace.createBoard({ name: spec.name });
    for (const section of spec.sections) {
      workspace.createSection({ boardId: board.id, ...section });
    }
    for (const card of spec.cards) {
      const created = workspace.createCard({
        boardId: board.id,
        position: { x: card.x, y: card.y },
      });
      workspace.setTitleText(created.id, card.title);
    }
  }
  const file = buildWorkspaceFile({
    workspaceId: WORKSPACE_ID,
    snapshot: new Uint8Array(workspace.exportSnapshot()),
    manifest: manifestOf(workspace),
    exportedAt: EXPORTED_AT,
  });
  return new TextEncoder().encode(JSON.stringify(file));
}

interface CanvasBoard {
  readonly name: string;
  readonly model: ReturnType<typeof boardMiniature>;
}

/** Read the stored envelope with Canvas's own reader, then draw each board it holds. */
function decodeCanvas(bytes: Uint8Array): readonly CanvasBoard[] {
  const parsed = readWorkspaceFile(new TextDecoder().decode(bytes));
  const workspace = parsed.workspace;
  const cards = workspace.listCards();
  return workspace.listBoards().map((board) => ({
    name: board.name,
    model: boardMiniature(
      workspace.listSections(board.id),
      workspace.listPlacements().filter((row) => row.boardId === board.id),
      { cards },
    ),
  }));
}

const host = createMemoryPackHost({
  packId: "canvas",
  documents: memoryDocuments({ [DOCUMENT_ID]: fixtureBytes() }),
});

function CanvasBoardSurface({ boards }: { boards: readonly CanvasBoard[] }) {
  const [opened, setOpened] = useState("No board opened yet.");

  return (
    <section
      aria-label="Canvas board"
      className="mx-auto h-[680px] w-full max-w-[860px] overflow-auto rounded-lg border border-[var(--line)] bg-[var(--canvas)] p-6"
    >
      <header className="mb-4 flex items-baseline justify-between gap-4">
        <h1 className="text-[length:var(--text-title,15px)] font-semibold text-[var(--ink)]">
          Workspace · boards
        </h1>
        <p role="status" className="text-[length:var(--text-label,12px)] text-[var(--ink-muted)]">
          {opened}
        </p>
      </header>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {boards.map((board) => (
          <PortalCard
            key={board.name}
            boardName={board.name}
            glyph="◎"
            model={board.model}
            onOpen={() => setOpened(`Opened ${board.name}.`)}
          />
        ))}
      </div>
    </section>
  );
}

function CanvasParity() {
  return (
    <PackDocument host={host} documentId={DOCUMENT_ID} decode={decodeCanvas}>
      {(boards) => <CanvasBoardSurface boards={boards} />}
    </PackDocument>
  );
}

const hostFrame: HostFrameParameters = { app: "canvas", document: "Q3 board" };

const meta = {
  title: "Packs/Canvas/Boards",
  component: CanvasParity,
  tags: ["pack:canvas", "layer:surface", "status:experimental"],
  parameters: { layout: "fullscreen", hostFrame },
} satisfies Meta<typeof CanvasParity>;

export default meta;
type Story = StoryObj<typeof meta>;

const play: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(
    await canvas.findByRole("button", { name: /Portal to Q3 goals/u }),
  ).toBeInTheDocument();
  await expect(canvas.getByText("2 cards")).toBeInTheDocument();
  const reading = canvas.getByRole("button", { name: /Portal to Reading list/u });
  reading.focus();
  await userEvent.keyboard("{Enter}");
  await expect(canvas.getByRole("status")).toHaveTextContent("Opened Reading list.");
};

export const DeskPhone: Story = {
  globals: { host: "desk", viewport: { value: "phone" } },
  play,
};
export const DeskTablet: Story = {
  globals: { host: "desk", viewport: { value: "tablet" } },
  play,
};
export const DeskDesktop: Story = {
  globals: { host: "desk", viewport: { value: "desktop" } },
  play,
};
export const GoPhone: Story = {
  globals: { host: "go", viewport: { value: "phone" } },
  play,
};
export const GoTablet: Story = {
  globals: { host: "go", viewport: { value: "tablet" } },
  play,
};
export const GoDesktop: Story = {
  globals: { host: "go", viewport: { value: "desktop" } },
  play,
};
