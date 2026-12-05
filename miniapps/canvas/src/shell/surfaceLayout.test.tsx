import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  surfaceShapeFor,
  useSurfaceLayout,
  useViewportAttribute,
} from "./surfaceLayout";

/**
 * The tablet band, as Canvas reads it.
 *
 * The pack had three private widths and no tablet answer. These prove the two things that make the
 * shared vocabulary real: the pure mapping (a value a test can ask without a DOM) and the attribute
 * `styles/tablet.css` keys off, which is the only bridge between the hook and the stylesheet.
 */
function stubViewport(width: number): void {
  vi.stubGlobal("matchMedia", (query: string) => {
    const minimum = query.match(/min-width:\s*(\d+)px/u);
    return {
      matches: minimum === null ? false : width >= Number(minimum[1]),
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

function ShapeProbe() {
  const { viewport, shape } = useSurfaceLayout();
  return (
    <span data-testid="probe" data-viewport={viewport} data-surface={shape}>
      {shape}
    </span>
  );
}

function AttributeProbe() {
  useViewportAttribute();
  return null;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.viewport;
});

describe("Canvas's surface layout", () => {
  it("maps the shared names without inventing a width of its own", () => {
    expect(surfaceShapeFor("phone")).toBe("overlay");
    expect(surfaceShapeFor("tablet")).toBe("side");
    expect(surfaceShapeFor("desktop")).toBe("overlay");
  });

  it("reads the viewport the hook reports", () => {
    stubViewport(834);
    render(<ShapeProbe />);
    expect(screen.getByTestId("probe")).toHaveAttribute("data-viewport", "tablet");
    expect(screen.getByTestId("probe")).toHaveAttribute("data-surface", "side");
  });

  it("publishes the name on the document root for the tablet stylesheet", () => {
    stubViewport(834);
    render(<AttributeProbe />);
    expect(document.documentElement.dataset.viewport).toBe("tablet");
  });
});
