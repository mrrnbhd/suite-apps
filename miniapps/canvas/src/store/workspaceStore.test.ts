import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceDocument } from "../graph/index.js";
import { useCanvasStore } from "./useCanvasStore";
import { useWorkspaceName } from "./workspaceStore";

/**
 * The name is document truth in the `meta` map, not a snapshot section, so `useWorkspaceName` owns
 * its subscription. A rename has to reach the render without anybody calling a setter.
 */
describe("useWorkspaceName", () => {
  const original = useCanvasStore.getState().workspace;

  afterEach(() => {
    useCanvasStore.setState({ workspace: original });
    cleanup();
  });

  it("should follow a rename through the document's meta subscription", () => {
    const workspace = new WorkspaceDocument();
    useCanvasStore.setState({ workspace });

    const { result } = renderHook(() => useWorkspaceName());

    expect(result.current).toBe(workspace.workspaceName());

    act(() => workspace.renameWorkspace("Renamed workspace"));

    expect(result.current).toBe("Renamed workspace");
  });
});
