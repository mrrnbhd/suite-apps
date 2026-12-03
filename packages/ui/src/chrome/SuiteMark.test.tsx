import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SuiteMark } from "./SuiteMark.js";
import { SUITE_MARK_PATH } from "./suiteMarkData.js";

afterEach(cleanup);

describe("the suite mark", () => {
  it("draws the window icon's monogram on its own fixed tile", () => {
    const { container } = render(<SuiteMark />);
    const mark = container.firstElementChild;

    expect(container.querySelector("path")?.getAttribute("d")).toBe(SUITE_MARK_PATH);
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.className).toContain("bg-[var(--suite-mark-tile)]");
    expect(mark?.className).toContain("text-[var(--suite-mark-ink)]");
  });

  it("names itself when the wordmark is not beside it", () => {
    render(<SuiteMark label="Suite" />);
    expect(screen.getByRole("img", { name: "Suite" })).toBeTruthy();
  });

  it("follows the size steps the app marks use", () => {
    const { container } = render(<SuiteMark size="lg" />);
    expect(container.firstElementChild?.className).toContain("h-12");
  });
});
