import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./Checkbox.js";

describe("Checkbox", () => {
  it("is a checkbox with an accessible name, not a decorated button", () => {
    render(<Checkbox checked={false} label="Write the plan" />);
    expect(screen.getByRole("checkbox", { name: "Write the plan" })).toBeInTheDocument();
  });

  it("reports its state through aria-checked", () => {
    const { rerender } = render(<Checkbox checked={false} label="Write the plan" />);
    const box = screen.getByRole("checkbox");
    expect(box).toHaveAttribute("aria-checked", "false");
    rerender(<Checkbox checked label="Write the plan" />);
    expect(box).toHaveAttribute("aria-checked", "true");
  });

  it("asks its owner for the new value once per press", () => {
    const onCheckedChange = vi.fn();
    render(<Checkbox checked={false} onCheckedChange={onCheckedChange} label="Write the plan" />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
  });

  it("cannot be pressed while disabled", () => {
    const onCheckedChange = vi.fn();
    render(
      <Checkbox
        checked={false}
        disabled
        onCheckedChange={onCheckedChange}
        label="Write the plan"
      />,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("keeps a caller's class alongside its own", () => {
    render(<Checkbox checked={false} label="Write the plan" className="mt-0.5" />);
    expect(screen.getByRole("checkbox").className).toContain("mt-0.5");
  });
});
