import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MasterDetail } from "./MasterDetail.js";

const master = <p>Account list</p>;
const detail = <p>Account record</p>;

describe("MasterDetail", () => {
  it("shows list and detail together in split layout", () => {
    const { container } = render(
      <MasterDetail master={master} detail={detail} onBack={() => {}} layout="split" />,
    );
    expect(screen.getByText("Account list")).toBeInTheDocument();
    expect(screen.getByText("Account record")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(container.firstElementChild).toHaveAttribute("data-layout", "split");
  });

  it("shows the placeholder in split layout with nothing open", () => {
    render(
      <MasterDetail
        master={master}
        placeholder={<p>Choose an account</p>}
        onBack={() => {}}
        layout="split"
      />,
    );
    expect(screen.getByText("Choose an account")).toBeInTheDocument();
  });

  it("swaps the list for the record on a phone, with a Back control", () => {
    const onBack = vi.fn();
    render(
      <MasterDetail master={master} detail={detail} onBack={onBack} layout="single" />,
    );
    expect(screen.queryByText("Account list")).toBeNull();
    expect(screen.getByText("Account record")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("keeps the list when nothing is open on a phone", () => {
    const { container } = render(
      <MasterDetail master={master} onBack={() => {}} layout="single" />,
    );
    expect(screen.getByText("Account list")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(container.firstElementChild).toHaveAttribute("data-layout", "single");
  });

  it("lets a caller name the back control", () => {
    render(
      <MasterDetail
        master={master}
        detail={detail}
        onBack={() => {}}
        backLabel="Back to accounts"
        layout="single"
      />,
    );
    expect(screen.getByRole("button", { name: "Back to accounts" })).toBeInTheDocument();
  });

  it("follows the viewport in auto layout, and jsdom without matchMedia is a desktop", () => {
    const { container } = render(
      <MasterDetail master={master} detail={detail} onBack={() => {}} />,
    );
    expect(container.firstElementChild).toHaveAttribute("data-layout", "split");
  });
});
