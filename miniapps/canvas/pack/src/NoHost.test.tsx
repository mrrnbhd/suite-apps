import "fake-indexeddb/auto";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { configureSession, standaloneSession } from "../../src/session/session";

/**
 * A page with no host bridge has nothing to open. It used to render the boot
 * skeleton forever, which looks like a load rather than a missing host.
 */
afterEach(() => {
  cleanup();
  configureSession(standaloneSession({}));
  delete (globalThis as { suiteDesktop?: unknown }).suiteDesktop;
});

describe("Canvas without a host bridge", () => {
  it("names the missing host instead of spinning", async () => {
    configureSession(standaloneSession({}));

    const { default: App } = await import("../../src/App");
    render(<App />);

    expect(screen.getByTestId("no-host")).toBeInTheDocument();
    expect(screen.queryByTestId("boot-skeleton")).toBeNull();
  });
});
