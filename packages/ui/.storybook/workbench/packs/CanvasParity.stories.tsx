import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import {
  buildWorkspaceFile,
  readWorkspaceFile,
  type WorkspaceFileManifest,
  WorkspaceDocument,
} from "@suite/graph";
import { createMemoryPackHost, memoryDocuments } from "@suite/pack-runtime/testing";
import { BoardMiniature } from "../../../../../packs/canvas/src/canvas/BoardMiniature";
import {
  boardMiniature,
  type BoardMiniatureModel,
} from "../../../../../packs/canvas/src/canvas/portalMiniature";
import "../../../../../packs/canvas/src/styles/global.css";
import "./canvasHostChrome.css";
import type { HostFrameParameters } from "../../hostFrame.js";
import { PackDocument } from "./packDocument.js";

/**
 * A real Canvas board, opened through the in-memory pack bridge.
 *
 * The fixture is written by Canvas's own document layer, stored as the `.canvas`
 * envelope the host would store, and read back by Canvas's own file reader. The
 * miniature is the same SVG the portal card draws, so this story proves the
 * document, the bridge and the surface together rather than a hand-built model.
 * The Desk and Go frames arrive from the `host` global; this file knows neither.
 */
const WORKSPACE_ID = "a1b2c3d4-0000-4000-8000-00000000ca11";
const DOCUMENT_ID = "q3-board";
const EXPORTED_AT = "2026-11-26T09:00:00.000Z";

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
  const board = workspace.createBoard({ name: "Q3 board" });
  workspace.createSection({
    boardId: board.id,
    title: "Now",
    x: 0,
    y: 0,
    width: 420,
    height: 300,
    color: "blue",
  });
  workspace.createSection({
    boardId: board.id,
    title: "Next",
    x: 470,
    y: 0,
    width: 360,
    height: 300,
    color: "green",
  });
  const cards = [
    { title: "Q3 goals", x: 28, y: 28 },
    { title: "Ship the workbench", x: 300, y: 60 },
    { title: "Review the host frames", x: 520, y: 120 },
  ];
  for (const card of cards) {
    const created = workspace.createCard({
      boardId: board.id,
      position: { x: card.x, y: card.y },
    });
    workspace.setTitleText(created.id, card.title);
  }
  const file = buildWorkspaceFile({
    workspaceId: WORKSPACE_ID,
    snapshot: new Uint8Array(workspace.exportSnapshot()),
    manifest: manifestOf(workspace),
    exportedAt: EXPORTED_AT,
  });
  return new TextEncoder().encode(JSON.stringify(file));
}

interface CanvasFixture {
  readonly boardName: string;
  readonly cardTitles: readonly string[];
  readonly model: BoardMiniatureModel;
}

/** Read the stored envelope with Canvas's own reader, then draw the board it holds. */
function decodeCanvas(bytes: Uint8Array): CanvasFixture {
  const parsed = readWorkspaceFile(new TextDecoder().decode(bytes));
  const workspace = parsed.workspace;
  const board = workspace.listBoards()[0];
  if (board === undefined) throw new Error("The Canvas fixture has no board.");
  const placements = workspace.listPlacements().filter((row) => row.boardId === board.id);
  const cards = workspace.listCards();
  return {
    boardName: board.name,
    cardTitles: cards.map((card) => workspace.cardTitle(card.id)),
    model: boardMiniature(workspace.listSections(board.id), placements, { cards }),
  };
}

const host = createMemoryPackHost({
  packId: "canvas",
  documents: memoryDocuments({ [DOCUMENT_ID]: fixtureBytes() }),
});

function CanvasParity() {
  return (
    <PackDocument host={host} documentId={DOCUMENT_ID} decode={decodeCanvas}>
      {(fixture) => (
        <section aria-label="Canvas board" className="mx-auto w-full max-w-[640px]">
          <h2 className="text-[length:var(--text-title,15px)] font-semibold text-[var(--ink)]">
            {fixture.boardName}
          </h2>
          <p className="mt-1 text-[length:var(--text-label,12px)] text-[var(--ink-muted)]">
            {fixture.cardTitles.length} cards · {fixture.cardTitles.join(" · ")}
          </p>
          <BoardMiniature
            model={fixture.model}
            label={`${fixture.boardName} · ${String(fixture.cardTitles.length)} cards`}
            className="mt-3 w-full"
          />
        </section>
      )}
    </PackDocument>
  );
}

const hostFrame: HostFrameParameters = { app: "canvas", document: "Q3 board" };

const meta = {
  title: "Packs/Canvas/Host parity",
  component: CanvasParity,
  tags: ["pack:canvas", "layer:surface", "status:experimental"],
  parameters: { layout: "fullscreen", hostFrame },
} satisfies Meta<typeof CanvasParity>;

export default meta;
type Story = StoryObj<typeof meta>;

const play: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(
    await canvas.findByRole("img", { name: "Q3 board · 3 cards" }),
  ).toBeInTheDocument();
  await expect(canvas.getByText(/Ship the workbench/u)).toBeInTheDocument();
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
