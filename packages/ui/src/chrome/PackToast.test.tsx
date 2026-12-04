import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PackToast } from "./PackToast.js";
import type { PackInstallNotice } from "./types.js";

const install = (
  overrides: Partial<PackInstallNotice> = {},
): PackInstallNotice => ({
  kind: "install",
  id: "canvas",
  name: "Canvas",
  version: "0.2.1",
  opened: true,
  kept: false,
  at: 1,
  ...overrides,
});

describe("the install toast", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("says one plain sentence and never the technical record", () => {
    render(
      <PackToast
        notices={[install()]}
        onDetails={() => {}}
        onDismiss={() => {}}
      />,
    );
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Canvas 0.2.1 installed.");
    expect(status).not.toHaveTextContent("fingerprint");
    expect(status).not.toHaveTextContent("capabilities");
    expect(screen.getByRole("button", { name: "Details for Canvas" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeEnabled();
  });

  it("names an update, a reinstall and a batch", () => {
    const { rerender } = render(
      <PackToast
        notices={[install({ kind: "update", version: "0.3.0" })]}
        onDetails={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Canvas updated to 0.3.0.",
    );

    rerender(
      <PackToast
        notices={[install({ kind: "reinstall", kept: true })]}
        onDetails={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Canvas 0.2.1 reinstalled. Your documents are kept.",
    );

    rerender(
      <PackToast
        notices={[
          install(),
          install({ id: "budget", name: "Budget", version: "1.0.0", at: 2 }),
        ]}
        onDetails={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("2 apps installed.");
  });

  it("hands Details the latest app for a batch", () => {
    const onDetails = vi.fn();
    const latest = install({ id: "budget", name: "Budget", at: 2 });
    render(
      <PackToast
        notices={[install(), latest]}
        onDetails={onDetails}
        onDismiss={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Details for Budget" }));
    expect(onDetails).toHaveBeenCalledWith(latest);
  });

  it("dismisses after six seconds", () => {
    const onDismiss = vi.fn();
    render(
      <PackToast
        notices={[install()]}
        onDetails={() => {}}
        onDismiss={onDismiss}
      />,
    );
    act(() => vi.advanceTimersByTime(5_999));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("pauses while the pointer is over it and resumes with the time left", () => {
    const onDismiss = vi.fn();
    render(
      <PackToast
        notices={[install()]}
        onDetails={() => {}}
        onDismiss={onDismiss}
      />,
    );
    const toast = screen.getByRole("status");
    act(() => vi.advanceTimersByTime(2_000));
    fireEvent.mouseEnter(toast);
    act(() => vi.advanceTimersByTime(60_000));
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.mouseLeave(toast);
    act(() => vi.advanceTimersByTime(3_999));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("stays while hovered or focused, then dismisses after the pointer leaves and focus blurs", () => {
    const onDismiss = vi.fn();
    function ToastHost() {
      const [notices, setNotices] = useState<readonly PackInstallNotice[]>([
        install(),
      ]);
      return (
        <PackToast
          notices={notices}
          onDetails={() => {}}
          onDismiss={() => {
            onDismiss();
            setNotices([]);
          }}
        />
      );
    }
    render(<ToastHost />);
    const toast = screen.getByRole("status");
    const details = screen.getByRole("button", { name: "Details for Canvas" });

    fireEvent.mouseEnter(toast);
    fireEvent.focus(details);
    fireEvent.mouseLeave(toast);
    act(() => vi.advanceTimersByTime(6_000));
    expect(onDismiss).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toBeInTheDocument();

    fireEvent.blur(details);
    act(() => vi.advanceTimersByTime(6_000));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("does not steal focus", () => {
    render(
      <>
        <button type="button">Elsewhere</button>
        <PackToast
          notices={[install()]}
          onDetails={() => {}}
          onDismiss={() => {}}
        />
      </>,
    );
    const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
    elsewhere.focus();
    expect(elsewhere).toHaveFocus();
  });
});
