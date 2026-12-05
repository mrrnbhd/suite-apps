import type { Meta, StoryObj } from "@storybook/react-vite";
import { createMemorySuperappServices, memoryDocuments } from "@suite/miniapp-runtime/testing";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { PortalCard } from "../../../../../miniapps/canvas/src/canvas/PortalCard";
import { boardMiniature } from "../../../../../miniapps/canvas/src/canvas/portalMiniature";
import {
  buildWorkspaceFile,
  readWorkspaceFile,
  WorkspaceDocument,
  type WorkspaceFileManifest,
} from "../../../../../miniapps/canvas/src/graph/index.js";
import "../../../../../miniapps/canvas/src/styles/global.css";
import "./canvasSuperappChrome.css";
import type { SuperappFrameParameters } from "../../superappFrame.js";
import { MiniappDocument } from "./miniappDocument.js";

/**
 * Canvas's portal card component, opened through the in-memory miniapp bridge.
 *
 * The fixture is written by Canvas's own document layer, stored as the `.canvas`
 * envelope the superapp would store, and read back by Canvas's own file reader. The
 * card is the miniapp's real read-only `PortalCard`, drawn from the miniature Canvas
 * derives from the document. It is not mounted on the React Flow board, so this
 * story does not prove the board's node layer, its fold control or its focus
 * order; the fold is omitted until issue #579 restructures it.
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
      { title: "Review the superapp frames", x: 300, y: 60 },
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

const superapp = createMemorySuperappServices({
  miniappId: "canvas",
  documents: memoryDocuments({ [DOCUMENT_ID]: fixtureBytes() }),
});

function CanvasPortalCard({ board }: { board: CanvasBoard }) {
  const [opened, setOpened] = useState("No board opened yet.");

  return (
    <section
      aria-label="Canvas portal card"
      className="mx-auto flex h-[680px] w-full max-w-[420px] flex-col items-start gap-4 rounded-lg border border-[var(--hairline)] bg-[var(--canvas)] p-6"
    >
      <p role="status" className="text-[length:var(--text-label,12px)] text-[var(--ink-muted)]">
        {opened}
      </p>
      <PortalCard
        boardName={board.name}
        glyph="◎"
        model={board.model}
        onOpen={() => setOpened(`Opened ${board.name}.`)}
      />
    </section>
  );
}

function CanvasParity() {
  return (
    <MiniappDocument superapp={superapp} documentId={DOCUMENT_ID} decode={decodeCanvas}>
      {(boards) => {
        const board = boards[0];
        if (board === undefined) throw new Error("The Canvas fixture has no board.");
        return <CanvasPortalCard board={board} />;
      }}
    </MiniappDocument>
  );
}

const superappFrame: SuperappFrameParameters = { app: "canvas", document: "Q3 board" };

const meta = {
  title: "Miniapps/Canvas/Portal card",
  component: CanvasParity,
  tags: ["miniapp:canvas", "layer:surface", "status:experimental"],
  parameters: { layout: "fullscreen", superappFrame },
} satisfies Meta<typeof CanvasParity>;

export default meta;
type Story = StoryObj<typeof meta>;

const play: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(
    await canvas.findByRole("button", { name: /Portal to Q3 goals/u }),
  ).toBeInTheDocument();
  await expect(canvas.getByText("2 cards")).toBeInTheDocument();
  const card = canvas.getByRole("button", { name: /Portal to Q3 goals/u });
  card.focus();
  await userEvent.keyboard("{Enter}");
  await expect(canvas.getByRole("status")).toHaveTextContent("Opened Q3 goals.");
};

export const DeskPhone: Story = {
  globals: { superapp: "desk", viewport: { value: "phone" } },
  play,
};
export const DeskTablet: Story = {
  globals: { superapp: "desk", viewport: { value: "tablet" } },
  play,
};
export const DeskDesktop: Story = {
  globals: { superapp: "desk", viewport: { value: "desktop" } },
  play,
};
export const GoPhone: Story = {
  globals: { superapp: "go", viewport: { value: "phone" } },
  play,
};
export const GoTablet: Story = {
  globals: { superapp: "go", viewport: { value: "tablet" } },
  play,
};
export const GoDesktop: Story = {
  globals: { superapp: "go", viewport: { value: "desktop" } },
  play,
};
