import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ReactRouterProvider } from "fumadocs-core/framework/react-router";
import { StrictMode } from "react";
import { HashRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "@/App";
import { baseData, responses } from "./test/fixtures";

/**
 * The explorer's navigator across widths.
 *
 * A phone keeps Help's own drawer, because a stacked rail would spend the top half of the
 * screen on navigation. Tablet and desktop hand `navigation` to the shared `AppShell`, which
 * now owns the presentation: a focus-trapped drawer at 768–1199 and the permanent rail at
 * 1200+. These tests prove each arrangement and that Help never draws a second navigator.
 */
function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as Response;
}

function stubViewport(width: number): void {
  vi.stubGlobal("matchMedia", (query: string) => {
    const minimum = Number(query.match(/min-width:\s*(\d+)px/u)?.[1] ?? 0);
    return {
      matches: width >= minimum,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    };
  });
}

function renderExplorer(): void {
  window.history.replaceState(null, "", "#/explore");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
      const body =
        responses.get(url) ?? responses.get(new URL(url, "https://pack.invalid").pathname);
      return body === undefined
        ? ({ ok: false, status: 404, json: async () => null } as Response)
        : jsonResponse(body);
    }),
  );
  render(
    <StrictMode>
      <HashRouter>
        <ReactRouterProvider>
          <App />
        </ReactRouterProvider>
      </HashRouter>
    </StrictMode>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Help's navigator across widths", () => {
  it("draws the shared app frame and opens the navigator as a drawer", async () => {
    stubViewport(390);
    renderExplorer();

    expect(await screen.findByText(baseData.tours[0]?.intro ?? "")).toBeTruthy();
    // The shared `AppShell` owns the page's one h1 and its header landmark.
    expect(screen.getByRole("heading", { level: 1, name: "Suite Help" })).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Code navigator" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Toggle navigator" }));

    expect(screen.getByRole("complementary", { name: "Code navigator" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Search files, symbols and tours…")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close navigator" }));

    expect(screen.queryByRole("complementary", { name: "Code navigator" })).toBeNull();
  });

  it("uses the shell's drawer at tablet width, with no second Help toggle", async () => {
    stubViewport(834);
    renderExplorer();

    expect(await screen.findByText(baseData.tours[0]?.intro ?? "")).toBeTruthy();
    // The shell's auto mode is a drawer here, so the navigation is not a permanent landmark.
    expect(screen.queryByRole("navigation", { name: "Code navigator" })).toBeNull();
    // Help hands its navigation to the shell; it must not also draw its own phone toggle.
    expect(screen.queryByRole("button", { name: "Toggle navigator" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Open code navigator" }));

    expect(screen.getByRole("navigation", { name: "Code navigator" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Toggle navigator" })).toBeNull();
    expect(screen.getByRole("button", { name: "Close code navigator" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Modules" }));

    expect(await screen.findByRole("listbox", { name: "Modules" })).toBeTruthy();
  });

  it("closes the shell's tablet drawer when a page is chosen", async () => {
    stubViewport(834);
    renderExplorer();

    expect(await screen.findByText(baseData.tours[0]?.intro ?? "")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open code navigator" }));

    const drawer = screen.getByRole("dialog", { name: "Code navigator" });
    fireEvent.click(within(drawer).getByRole("button", { name: "Modules" }));
    fireEvent.click(await within(drawer).findByRole("option", { name: /miniapps\/help/u }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Code navigator" })).toBeNull(),
    );
    // The chosen page's detail is the content left on screen, not the navigation.
    expect(screen.getByText("The documentation reader.")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Code navigator" })).toBeNull();
  });

  it("keeps the permanent rail at desktop width", async () => {
    stubViewport(1440);
    renderExplorer();

    expect(await screen.findByText(baseData.tours[0]?.intro ?? "")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Code navigator" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Toggle navigator" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open code navigator" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Modules" }));

    expect(await screen.findByRole("listbox", { name: "Modules" })).toBeTruthy();
  });
});
