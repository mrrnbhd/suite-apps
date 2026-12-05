import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MiniappCard } from "./MiniappCard.js";

afterEach(() => {
  cleanup();
});

describe("MiniappCard", () => {
  it("shows the mark, name, sentence and state, not the technical record", () => {
    render(
      <MiniappCard
        name="Canvas"
        description="Boards, cards and the book reader"
        icon="data:image/svg+xml,%3Csvg/%3E"
        status="installed"
        version="0.4.3"
        onSelect={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: /Canvas/u })).toBeInTheDocument();
    expect(screen.getByText("Boards, cards and the book reader")).toBeInTheDocument();
    expect(screen.getByText("Installed")).toBeInTheDocument();
    expect(screen.getByText("0.4.3")).toBeInTheDocument();
  });

  it("chooses the miniapp when pressed", () => {
    const onSelect = vi.fn();
    render(<MiniappCard name="Planner" onSelect={onSelect} />);

    fireEvent.click(screen.getByRole("button", { name: /Planner/u }));

    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: /Planner/u })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("marks the card whose details are showing", () => {
    render(<MiniappCard name="Budget" selected onSelect={() => {}} />);

    expect(screen.getByRole("button", { name: /Budget/u })).toHaveAttribute("aria-pressed", "true");
  });

  it("draws the initial when a miniapp has no artwork", () => {
    render(<MiniappCard name="notes" onSelect={() => {}} />);

    expect(screen.getByText("N")).toBeInTheDocument();
  });

  it("keeps a visible action and Details out of the card button", () => {
    const onSelect = vi.fn();
    const onUpdate = vi.fn();
    const onDetails = vi.fn();
    render(
      <MiniappCard
        name="Canvas"
        status="update"
        onSelect={onSelect}
        action={
          <button type="button" onClick={onUpdate}>
            Update
          </button>
        }
        details={
          <button type="button" onClick={onDetails}>
            Details
          </button>
        }
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(onUpdate).toHaveBeenCalledOnce();
    expect(onDetails).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("uses the row density with the same content", () => {
    const { container } = render(<MiniappCard name="Canvas" layout="row" onSelect={() => {}} />);
    expect(container.firstElementChild?.className).toContain("flex-row");
    expect(screen.getByRole("button", { name: /Canvas/u })).toBeInTheDocument();
  });

  it("keeps a denial on the card", () => {
    render(<MiniappCard name="Planner" note="Notifications are off." onSelect={() => {}} />);
    expect(screen.getByText("Notifications are off.")).toBeInTheDocument();
  });

  it("fills its cell and keeps the state line on the bottom edge", () => {
    const { container } = render(
      <MiniappCard name="Budget" status="installed" onSelect={() => {}} />,
    );

    const card = container.firstElementChild;
    const state = screen.getByText("Installed");

    expect(card?.className).toContain("h-full");
    expect(state.className).toContain("mt-auto");
  });
});
