import type { Meta, StoryObj } from "@storybook/react-vite";
import type { PackInstallProgress as PackInstallProgressValue } from "@suite/miniapp/contracts";
import { PackInstallProgress } from "./PackInstallProgress.js";

/**
 * One install's stage, on the card that started it.
 *
 * A determinate bar appears only once the total is real; every other stage names itself
 * in text. The failed state keeps the card retryable and says which stage stopped.
 */
const meta = {
  title: "Chrome/PackInstallProgress",
  component: PackInstallProgress,
  tags: ["pack:suite", "layer:host", "status:ready"],
  args: {
    progress: {
      stage: "download",
      receivedBytes: 1_572_864,
      totalBytes: 4_194_304,
    },
  },
  parameters: { layout: "centered" },
} satisfies Meta<typeof PackInstallProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (progress: PackInstallProgressValue) => (
  <div className="w-[320px] rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3">
    <PackInstallProgress progress={progress} />
  </div>
);

/** A slow download with the index size as the total. */
export const Downloading: Story = {
  globals: { viewport: { value: "desktop" } },
  render: () => frame({ stage: "download", receivedBytes: 1_572_864, totalBytes: 4_194_304 }),
};

/** The total is unknown, so the bar does not invent a percentage. */
export const Indeterminate: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
  render: () => frame({ stage: "extract" }),
};

/** The digest is being checked. */
export const Verifying: Story = {
  globals: { viewport: { value: "tablet" }, legibility: "tablet" },
  render: () => frame({ stage: "verify" }),
};

/** A failed download keeps the retryable card and names the stage. */
export const Failed: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
  render: () =>
    frame({
      stage: "failed",
      failedStage: "download",
      detail: "The archive could not be fetched: the server answered 503.",
    }),
};

/** Extraction failed after the bytes verified. */
export const ExtractFailed: Story = {
  globals: { viewport: { value: "desktop" } },
  render: () =>
    frame({
      stage: "failed",
      failedStage: "extract",
      detail: "The pack could not be written to its install root.",
    }),
};

/** The install reached the end; the host replaces the card with its installed row. */
export const Done: Story = {
  globals: { viewport: { value: "desktop" } },
  render: () => frame({ stage: "done" }),
};
