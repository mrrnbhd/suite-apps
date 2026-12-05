import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, within } from "storybook/test";
import { AppShell } from "./AppShell.js";
import { Button } from "./Button.js";
import { IconButton } from "./IconButton.js";

const meta = {
  title: "Components/AppShell",
  component: AppShell,
  tags: ["miniapp:suite", "layer:primitive", "status:ready"],
  args: {
    title: "Household",
    className:
      "min-h-[28rem] overflow-hidden rounded-xl border border-[var(--hairline)] shadow-[var(--shadow-xl)]",
    children: (
      <div className="p-5">
        <p className="max-w-[60ch] text-[length:var(--text-body,13px)]">
          The miniapp draws this region. The shell owns the frame above it and nothing else.
        </p>
      </div>
    ),
  },
} satisfies Meta<typeof AppShell>;

export default meta;
type Story = StoryObj<typeof meta>;

const NAVIGATION = (
  <div className="flex flex-col gap-1">
    <Button variant="ghost" size="sm" className="w-full">
      Accounts
    </Button>
    <Button variant="ghost" size="sm" className="w-full">
      Categories
    </Button>
    <Button variant="ghost" size="sm" className="w-full">
      Reports
    </Button>
  </div>
);

export const Default: Story = {};

export const WithLeadingAction: Story = {
  args: {
    leading: (
      <IconButton label="Back">
        <span aria-hidden="true">←</span>
      </IconButton>
    ),
  },
};

export const WithActions: Story = {
  args: {
    actions: (
      <>
        <Button size="sm">Import</Button>
        <Button variant="primary" size="sm">
          New account
        </Button>
      </>
    ),
  },
};

export const WithNavigation: Story = {
  args: { navigation: NAVIGATION, navigationMode: "rail" },
};

export const StackedNavigation: Story = {
  args: { navigation: NAVIGATION, navigationMode: "stacked" },
};

export const DrawerNavigation: Story = {
  args: { navigation: NAVIGATION, navigationMode: "drawer" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open navigation" }));
    const drawer = await screen.findByRole("dialog", { name: "Navigation" });
    await expect(within(drawer).getByRole("button", { name: "Accounts" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect(screen.queryByRole("dialog")).toBeNull();
  },
};

export const AutoNavigation: Story = {
  args: { navigation: NAVIGATION },
};

/** `auto` under the phone preset: the navigation is the full-width stacked region. */
export const PhoneViewport: Story = {
  args: { navigation: NAVIGATION },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector("[data-navigation-mode]");
    await expect(frame).toHaveAttribute("data-navigation-mode", "stacked");
    await expect(
      within(canvasElement).getByRole("navigation", { name: "Navigation" }),
    ).toBeInTheDocument();
    await expect(
      within(canvasElement).queryByRole("button", { name: "Open navigation" }),
    ).toBeNull();
  },
};

/** `auto` under the tablet preset: the rail becomes a focus-trapped drawer. */
export const TabletViewport: Story = {
  args: { navigation: NAVIGATION },
  globals: { viewport: { value: "tablet" } },
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector("[data-navigation-mode]");
    await expect(frame).toHaveAttribute("data-navigation-mode", "drawer");
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("navigation")).toBeNull();

    await userEvent.click(canvas.getByRole("button", { name: "Open navigation" }));
    const drawer = await screen.findByRole("dialog", { name: "Navigation" });
    await expect(within(drawer).getByRole("button", { name: "Accounts" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect(screen.queryByRole("dialog")).toBeNull();
  },
};

/** `auto` under the desktop preset: the side rail is permanent. */
export const DesktopViewport: Story = {
  args: { navigation: NAVIGATION },
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector("[data-navigation-mode]");
    await expect(frame).toHaveAttribute("data-navigation-mode", "rail");
    await expect(
      within(canvasElement).getByRole("navigation", { name: "Navigation" }),
    ).toBeInTheDocument();
    await expect(
      within(canvasElement).queryByRole("button", { name: "Open navigation" }),
    ).toBeNull();
  },
};

export const WithCallerBar: Story = {
  args: {
    // A miniapp whose cross-app `MenuBar` is its top bar passes it here instead of a title header.
    title: undefined,
    header: (
      <header className="flex h-11 shrink-0 items-center border-b border-[var(--hairline)] bg-[var(--surface)] px-4 text-[length:var(--text-body,13px)]">
        Suite Planner
      </header>
    ),
  },
};

export const Complete: Story = {
  args: {
    leading: (
      <IconButton label="Back">
        <span aria-hidden="true">←</span>
      </IconButton>
    ),
    actions: (
      <Button variant="primary" size="sm">
        New account
      </Button>
    ),
    navigation: NAVIGATION,
    navigationMode: "rail",
  },
};
