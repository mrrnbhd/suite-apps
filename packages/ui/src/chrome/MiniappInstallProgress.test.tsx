import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  installProgressFraction,
  installProgressText,
  MiniappInstallProgress,
} from "./MiniappInstallProgress.js";

afterEach(() => {
  cleanup();
});

describe("miniapp install progress", () => {
  it("draws a determinate bar while the total is known", () => {
    const { container } = render(
      <MiniappInstallProgress
        progress={{ stage: "download", receivedBytes: 1024, totalBytes: 4096 }}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Downloading 1.0 KB of 4.0 KB");
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    const track = container.querySelector(".install-progress-track");
    expect(track).toHaveAttribute("data-determinate", "true");
    expect(container.querySelector(".install-progress-fill")).toHaveStyle({ width: "25%" });
  });

  it("never invents a percentage before the total is known", () => {
    const { container } = render(<MiniappInstallProgress progress={{ stage: "extract" }} />);

    expect(screen.getByRole("status")).toHaveTextContent("Extracting the app");
    expect(container.querySelector(".install-progress-fill")).toBeNull();
    expect(container.querySelector(".install-progress-indeterminate")).not.toBeNull();
    expect(container.querySelector(".install-progress-track")).toHaveAttribute(
      "data-determinate",
      "false",
    );
  });

  it("names the stage that failed and keeps its reason", () => {
    render(
      <MiniappInstallProgress
        progress={{
          stage: "failed",
          failedStage: "verify",
          detail: "The archive does not match the digest the catalogue displayed.",
        }}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Verification failed. The archive does not match the digest the catalogue displayed.",
    );
    expect(screen.getByRole("alert")).toHaveAttribute("aria-live", "assertive");
  });

  it("keeps one track while a determinate download becomes an indeterminate stage", () => {
    const { container, rerender } = render(
      <MiniappInstallProgress
        progress={{ stage: "download", receivedBytes: 512, totalBytes: 4096 }}
      />,
    );
    const track = container.querySelector(".install-progress-track");
    expect(track).not.toBeNull();

    rerender(<MiniappInstallProgress progress={{ stage: "verify" }} />);

    expect(screen.getByRole("status")).toHaveTextContent("Verifying the signature");
    expect(container.querySelector(".install-progress-track")).toBe(track);
    expect(container.querySelector(".install-progress-fill")).toBeNull();
  });

  it("reports a download's fraction only while it has a real total", () => {
    expect(installProgressFraction({ stage: "download", receivedBytes: 10 })).toBeNull();
    expect(
      installProgressFraction({ stage: "download", receivedBytes: 10, totalBytes: 0 }),
    ).toBeNull();
    expect(
      installProgressFraction({ stage: "download", receivedBytes: 1024, totalBytes: 2048 }),
    ).toBe(0.5);
    expect(
      installProgressFraction({ stage: "download", receivedBytes: 4096, totalBytes: 2048 }),
    ).toBe(1);
    expect(installProgressFraction({ stage: "extract", totalBytes: 2048 })).toBeNull();
  });

  it("counts files when the extract stage knows them", () => {
    expect(installProgressText({ stage: "extract", files: 1 })).toBe("Extracting 1 file");
    expect(installProgressText({ stage: "extract", files: 3 })).toBe("Extracting 3 files");
  });
});
