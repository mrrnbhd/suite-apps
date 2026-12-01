import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Sheet } from "./Sheet.js";

describe("Sheet", () => {
  it("renders nothing while closed", () => {
    render(
      <Sheet open={false} onClose={() => {}} label="Filters">
        <p>body</p>
      </Sheet>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is a modal dialog with an accessible name", () => {
    render(
      <Sheet open onClose={() => {}} label="Filters">
        <p>body</p>
      </Sheet>,
    );
    expect(screen.getByRole("dialog", { name: "Filters" })).toHaveAttribute(
      "aria-modal",
      "true",
    );
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <Sheet open onClose={onClose} label="Filters">
        <p>body</p>
      </Sheet>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("gives focus to the first control inside the sheet", () => {
    render(
      <Sheet open onClose={() => {}} label="Filters">
        <button type="button">Status</button>
      </Sheet>,
    );
    expect(screen.getByRole("button", { name: "Status" })).toHaveFocus();
  });

  it("renders the caller's header and footer", () => {
    render(
      <Sheet
        open
        onClose={() => {}}
        label="Filters"
        header={<h2>Filters</h2>}
        footer={<button type="button">Apply</button>}
      >
        <button type="button">Status</button>
      </Sheet>,
    );
    expect(screen.getByRole("heading", { name: "Filters" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeInTheDocument();
  });

  it("returns focus to whatever had it, on close", async () => {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const { rerender } = render(
      <Sheet open onClose={() => {}} label="Filters">
        <button type="button">Status</button>
      </Sheet>,
    );

    rerender(
      <Sheet open={false} onClose={() => {}} label="Filters">
        <button type="button">Status</button>
      </Sheet>,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(trigger).toHaveFocus();
    trigger.remove();
  });
});
