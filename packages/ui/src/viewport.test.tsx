import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BREAKPOINTS,
  readViewport,
  useViewport,
  VIEWPORT_QUERIES,
  viewportFor,
} from "./viewport.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

interface FakeViewport {
  setWidth(width: number): void;
}

/**
 * A `matchMedia` that follows a width, so the hook is tested against the browser contract rather
 * than a one-shot boolean. jsdom ships no implementation at all, which is exactly why the hook
 * has to fall back cleanly and a test has to supply the query object.
 */
function mockViewport(initialWidth: number): FakeViewport {
  let width = initialWidth;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  const factory = (query: string): MediaQueryList => {
    const minimum = Number(query.match(/min-width:\s*(\d+)px/u)?.[1] ?? 0);
    return {
      get matches() {
        return width >= minimum;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener);
      },
      addListener: (listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener);
      },
      removeListener: (listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener);
      },
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  };

  vi.stubGlobal("matchMedia", factory);

  return {
    setWidth(next) {
      width = next;
      for (const listener of listeners) {
        listener({ matches: false } as MediaQueryListEvent);
      }
    },
  };
}

function Probe() {
  const size = useViewport();
  return <output data-testid="size">{size}</output>;
}

describe("viewportFor", () => {
  it("names the three widths at their boundaries", () => {
    expect(viewportFor(0)).toBe("phone");
    expect(viewportFor(BREAKPOINTS.tablet - 1)).toBe("phone");
    expect(viewportFor(BREAKPOINTS.tablet)).toBe("tablet");
    expect(viewportFor(BREAKPOINTS.desktop - 1)).toBe("tablet");
    expect(viewportFor(BREAKPOINTS.desktop)).toBe("desktop");
    expect(viewportFor(2560)).toBe("desktop");
  });

  it("publishes the breakpoints in the media queries", () => {
    expect(VIEWPORT_QUERIES.tablet).toBe(`(min-width: ${BREAKPOINTS.tablet}px)`);
    expect(VIEWPORT_QUERIES.desktop).toBe(`(min-width: ${BREAKPOINTS.desktop}px)`);
  });
});

describe("useViewport", () => {
  it("reads a phone below the tablet breakpoint", () => {
    mockViewport(420);
    render(<Probe />);
    expect(screen.getByTestId("size")).toHaveTextContent("phone");
  });

  it("reads a tablet between the two breakpoints", () => {
    mockViewport(1024);
    render(<Probe />);
    expect(screen.getByTestId("size")).toHaveTextContent("tablet");
  });

  it("reads a desktop at and above the second breakpoint", () => {
    mockViewport(BREAKPOINTS.desktop);
    render(<Probe />);
    expect(screen.getByTestId("size")).toHaveTextContent("desktop");
  });

  it("follows a resize without remounting", () => {
    const viewport = mockViewport(390);
    render(<Probe />);
    expect(screen.getByTestId("size")).toHaveTextContent("phone");

    act(() => viewport.setWidth(1024));
    expect(screen.getByTestId("size")).toHaveTextContent("tablet");

    act(() => viewport.setWidth(1440));
    expect(screen.getByTestId("size")).toHaveTextContent("desktop");

    act(() => viewport.setWidth(640));
    expect(screen.getByTestId("size")).toHaveTextContent("phone");
  });

  it("falls back to desktop when the document has no matchMedia", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(readViewport()).toBe("desktop");
    render(<Probe />);
    expect(screen.getByTestId("size")).toHaveTextContent("desktop");
  });
});
