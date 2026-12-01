import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Drawer } from "./Drawer.js";

describe("Drawer", () => {
  it("renders nothing while closed", () => {
    render(
      <Drawer open={false} onClose={() => {}} label="Navigation">
        <p>body</p>
      </Drawer>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is a modal dialog with an accessible name", () => {
    render(
      <Drawer open onClose={() => {}} label="Navigation">
        <p>body</p>
      </Drawer>,
    );
    const dialog = screen.getByRole("dialog", { name: "Navigation" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} label="Navigation">
        <p>body</p>
      </Drawer>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("gives focus to the first control inside the panel", () => {
    render(
      <Drawer open onClose={() => {}} label="Navigation">
        <button type="button">First destination</button>
        <button type="button">Second destination</button>
      </Drawer>,
    );
    expect(screen.getByRole("button", { name: "First destination" })).toHaveFocus();
  });

  it("keeps Tab inside the panel", () => {
    render(
      <Drawer open onClose={() => {}} label="Navigation">
        <button type="button">First destination</button>
        <button type="button">Second destination</button>
      </Drawer>,
    );
    const first = screen.getByRole("button", { name: "First destination" });
    const second = screen.getByRole("button", { name: "Second destination" });
    second.focus();
    fireEvent.keyDown(second, { key: "Tab" });
    expect(first).toHaveFocus();
  });

  it("renders a caller-composed header, description and footer", () => {
    render(
      <Drawer
        open
        onClose={() => {}}
        label="Filters"
        header={<h2>Filters</h2>}
        description="Narrow the list without leaving it."
        footer={<button type="button">Apply</button>}
      >
        <p>Status</p>
      </Drawer>,
    );
    const dialog = screen.getByRole("dialog", { name: "Filters" });
    expect(dialog).toHaveAccessibleDescription("Narrow the list without leaving it.");
    expect(screen.getByRole("heading", { name: "Filters" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeInTheDocument();
    expect(screen.getByText("Status")).toBeInTheDocument();
  });

  it("returns focus to whatever had it, on close", async () => {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const { rerender } = render(
      <Drawer open onClose={() => {}} label="Navigation">
        <button type="button">First destination</button>
      </Drawer>,
    );
    expect(screen.getByRole("button", { name: "First destination" })).toHaveFocus();

    rerender(
      <Drawer open={false} onClose={() => {}} label="Navigation">
        <button type="button">First destination</button>
      </Drawer>,
    );
    // Radix restores focus from a zero-delay task after the focus scope unmounts.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(trigger).toHaveFocus();
    trigger.remove();
  });
});
