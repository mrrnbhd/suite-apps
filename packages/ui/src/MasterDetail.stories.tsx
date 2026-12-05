import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { Button } from "./Button.js";
import { DetailView } from "./DetailView.js";
import { EmptyState } from "./EmptyState.js";
import { ListView } from "./ListView.js";
import { MasterDetail, type MasterDetailLayout } from "./MasterDetail.js";

const ACCOUNTS = [
  { id: "checking", content: "Everyday checking" },
  { id: "savings", content: "Rainy-day savings" },
  { id: "card", content: "Travel card" },
];

const NAMES: Readonly<Record<string, string>> = {
  checking: "Everyday checking",
  savings: "Rainy-day savings",
  card: "Travel card",
};

function MasterDetailPanel({
  layout,
  startOpen,
}: {
  readonly layout: MasterDetailLayout;
  readonly startOpen: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(startOpen ? "checking" : null);

  return (
    <div className="h-[30rem] overflow-hidden rounded-xl border border-[var(--hairline)]">
      <MasterDetail
        layout={layout}
        master={
          <div className="p-2">
            <ListView
              label="Accounts"
              items={ACCOUNTS}
              selectedId={selected}
              onSelect={setSelected}
              onActivate={setSelected}
            />
          </div>
        }
        {...(selected === null
          ? {}
          : {
              detail: (
                <DetailView
                  title={NAMES[selected] ?? selected}
                  subtitle="Account"
                  actions={<Button size="sm">Edit</Button>}
                  footer={<Button variant="primary">Save</Button>}
                >
                  <p className="text-[length:var(--text-body,13px)]">
                    The record is the caller's node. The primitive only decides whether it sits
                    beside the list or replaces it with a Back control.
                  </p>
                </DetailView>
              ),
            })}
        placeholder={
          <div className="p-6">
            <EmptyState title="Choose an account">
              The record opens here on a tablet or a desktop.
            </EmptyState>
          </div>
        }
        onBack={() => setSelected(null)}
      />
    </div>
  );
}

const meta = {
  title: "Components/MasterDetail",
  component: MasterDetail,
  tags: ["miniapp:suite", "layer:primitive", "status:experimental"],
  args: {
    master: null,
    onBack: () => {},
  },
} satisfies Meta<typeof MasterDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At tablet and desktop the record sits beside the list. */
export const Split: Story = {
  render: () => <MasterDetailPanel layout="split" startOpen />,
};

/** With nothing open the detail region keeps the frame rather than collapsing. */
export const SplitPlaceholder: Story = {
  render: () => <MasterDetailPanel layout="split" startOpen={false} />,
};

/** A phone swaps the list for the record and shows a real Back control. */
export const PhoneDetail: Story = {
  render: () => <MasterDetailPanel layout="single" startOpen />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("listbox", { name: "Accounts" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Back" }));
    await expect(canvas.getByRole("listbox", { name: "Accounts" })).toBeInTheDocument();
  },
};

/** A phone with nothing open keeps the list; `auto` picks this at the phone breakpoint. */
export const PhoneList: Story = {
  render: () => <MasterDetailPanel layout="single" startOpen={false} />,
};

/** `auto` follows the viewport, so the story shows whatever width it is measured at. */
export const Auto: Story = {
  render: () => <MasterDetailPanel layout="auto" startOpen />,
};

/** `auto` at the phone preset: the list gives way to the record and a Back control. */
export const PhoneViewport: Story = {
  render: () => <MasterDetailPanel layout="auto" startOpen />,
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Back" })).toBeInTheDocument();
    await expect(canvas.queryByRole("listbox", { name: "Accounts" })).toBeNull();
  },
};

/** `auto` at the tablet preset keeps the list beside the record. */
export const TabletViewport: Story = {
  render: () => <MasterDetailPanel layout="auto" startOpen />,
  globals: { viewport: { value: "tablet" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("listbox", { name: "Accounts" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Back" })).toBeNull();
  },
};

/** `auto` at the desktop preset keeps the list beside the record. */
export const DesktopViewport: Story = {
  render: () => <MasterDetailPanel layout="auto" startOpen />,
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("listbox", { name: "Accounts" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Back" })).toBeNull();
  },
};
