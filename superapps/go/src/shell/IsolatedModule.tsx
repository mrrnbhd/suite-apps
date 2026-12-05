import type { RecentDocument } from "@suite/miniapp-runtime";
import { applyScale, scaleVariables } from "@suite/theme";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type MiniappCapability,
  type MiniappManifest,
  type ModuleSuperapp,
  requestFrameFlush,
} from "../contract/index.js";
import { openExternalUrl } from "../superapp/external.js";
import {
  createMiniappFiles,
  ensureMiniappFilesRoot,
  miniappFilesScopeOf,
  releaseMiniappFileLocks,
} from "../superapp/miniappFiles.js";
import { GO_SUPERAPP_CAPABILITIES } from "../superapp/miniapps.js";
import { currentLegibility, resolveTheme } from "../superapp/theme.js";
import { miniappBootstrapUrl } from "./bootstrapUrl.js";
import { serveFrame } from "./frameBridge.js";
import { encodeMiniappContext } from "./miniappContext.js";

/**
 * A miniapp that renders in its own document.
 *
 * The frame is same-origin on purpose. Miniapps are ours and audited, and a cross-origin frame
 * would buy a security boundary we do not need at the price of losing the `/_capacitor_file_/`
 * proxy that makes a miniapp's own assets resolve. What keeps a domain out of the shell is the
 * narrow message surface, not the browser.
 *
 * What this does buy: a separate document (so a miniapp's Tailwind preflight cannot restyle the
 * launcher), a separate JS realm (so two Reacts never meet), and a page life that ends when the
 * person leaves. What it does **not** buy is a separate process — an out-of-memory in the frame
 * still takes the shell down, which is why the measurement exists.
 */
export function IsolatedModule({
  superapp,
  prepareEntry,
  title,
  manifest,
  consent,
  onListRecents,
  onTitleChange,
  onFrameReady,
}: {
  readonly superapp: ModuleSuperapp;
  /**
   * Writes the superapp wrapper beside the verified entry and returns its URL.
   *
   * The miniapp's own HTML stays exactly as signed; the wrapper only puts the
   * bootstrap ahead of the miniapp's first script.
   */
  readonly prepareEntry: (bootstrapUrl: string, context: string) => Promise<string>;
  readonly title: string;
  readonly manifest: MiniappManifest;
  /** Ask at the capability's tier before a request moves data (S4.2). */
  readonly consent?: (capability: MiniappCapability) => Promise<boolean>;
  /** This miniapp's rows of the shell's recent list, metadata only. */
  readonly onListRecents?: () => Promise<readonly RecentDocument[]>;
  /** The miniapp named the document it is showing; the superapp's tab follows it. */
  readonly onTitleChange?: (title: string) => void;
  /**
   * Hands the container a way to ask the frame to write its pending document.
   *
   * An isolated miniapp owns its document, so the container cannot save it. What it can do is ask at
   * the boundaries a phone gives us and await the answer before removing the frame — which is why
   * this is a function and not a flag.
   */
  readonly onFrameReady?: (flush: () => Promise<void>) => void;
}) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  /**
   * False until the frame has loaded its own document.
   *
   * A control posted before then reaches `about:blank`, where the miniapp's listener does not exist,
   * and the shell would wait out the timeout on a module the person closed immediately.
   */
  const loaded = useRef(false);
  /** The wrapper URL the shell wrote beside the verified entry. */
  const [source, setSource] = useState<string | null>(null);
  /** A wrapper that could not be written is shown, not swallowed. */
  const [entryFailure, setEntryFailure] = useState<string | null>(null);
  /** A miniapp may name itself; the shell still owns the back affordance. */
  const [liveTitle, setLiveTitle] = useState(title);

  useEffect(() => {
    setLiveTitle(title);
  }, [title]);

  /**
   * Build the wrapper for this miniapp and this superapp.
   *
   * The context carries only what the bootstrap needs before the miniapp's first
   * line: which miniapp, which capabilities this superapp serves and the manifest
   * declared, and the painted tokens. No document, path or token is in it.
   *
   * The shell re-renders as a tab and its frame mount, and the callback prop is
   * a new function on each parent render. The prepared key keeps those renders
   * from asking the store to prepare the same wrapper again; the store also
   * serialises a genuine second call, so a first open cannot race itself.
   */
  const prepare = useRef(prepareEntry);
  useEffect(() => {
    prepare.current = prepareEntry;
  }, [prepareEntry]);
  const preparedKey = useRef<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setEntryFailure(null);
    // A miniapp may name an optional capability it can use when the superapp has it;
    // both lists are declarations, and the intersection is still what it sees.
    const optional = manifest.optionalCapabilities ?? [];
    const context = encodeMiniappContext({
      miniappId: manifest.id,
      miniappName: manifest.name,
      containerId: "suite-go",
      platform: "android",
      capabilities: GO_SUPERAPP_CAPABILITIES,
      declaredCapabilities: [...manifest.capabilities, ...optional],
      theme: resolveTheme(),
    });
    const key = `${manifest.id}@${manifest.version}:${context}`;
    if (preparedKey.current === key) return;
    void prepare
      .current(miniappBootstrapUrl(), context)
      .then((url) => {
        // Recorded only after the wrapper exists, so a cancelled mount or a failed
        // write cannot make the next effect believe preparation is already done.
        preparedKey.current = key;
        if (cancelled) return;
        setSource(url);
      })
      .catch((error: unknown) => {
        preparedKey.current = null;
        if (cancelled) return;
        setEntryFailure(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [manifest]);

  /**
   * Copy the superapp's painted tokens into the miniapp document.
   *
   * The frame is same-origin on purpose, so this is the one place a miniapp gets the
   * preset, mode and density without asking. Miniapps still read the values as
   * ordinary custom properties; they never import the theme package.
   */
  const paintFrame = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    const sourceStyle = getComputedStyle(document.documentElement);
    const root = doc.documentElement;
    const tokens = resolveTheme();
    // Publish the same scale and `data-legibility` the shell root carries, so a miniapp's
    // own body text rises with the superapp's at tablet width instead of staying at the
    // desktop sizes the shared tokens shipped with.
    applyScale(tokens.density, root, currentLegibility());
    const names = [
      ...Object.keys(tokens.cssVariables),
      ...Object.keys(scaleVariables(tokens.density)),
    ];
    for (const name of names) {
      const value = sourceStyle.getPropertyValue(name);
      if (value.length > 0) root.style.setProperty(name, value);
    }
    root.dataset.themeMode = tokens.scheme === "dark" ? "dark" : "light";
    root.dataset.density = tokens.density;
    root.style.colorScheme = tokens.scheme;
    root.classList.toggle("dark", tokens.scheme === "dark");
  }, []);

  useEffect(() => {
    window.addEventListener("suite:theme", paintFrame);
    return () => window.removeEventListener("suite:theme", paintFrame);
  }, [paintFrame]);
  /**
   * The miniapp's file store, built from the manifest this frame was mounted with.
   *
   * Deliberately not `superapp.files`: the sender is this frame, and its identity is
   * the manifest the shell installed. A request never names a root, and a
   * message cannot talk the bridge into another miniapp's store.
   */
  const files = useMemo(() => createMiniappFiles(miniappFilesScopeOf(manifest)), [manifest]);

  /**
   * A freshly installed miniapp has no `miniapp-files/<id>` root yet. Open it while
   * the frame is being prepared, so the miniapp's first file call is not also the
   * first filesystem write on the device. This is superapp-owned state, created from
   * the manifest the superapp verified; the miniapp never names the root.
   */
  const declaresFiles =
    manifest.capabilities.includes("files") ||
    manifest.optionalCapabilities?.includes("files") === true;
  useEffect(() => {
    if (!declaresFiles) return;
    let cancelled = false;
    void ensureMiniappFilesRoot(miniappFilesScopeOf(manifest)).catch((error: unknown) => {
      if (cancelled) return;
      setEntryFailure(
        `Its file store could not be created: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [manifest, declaresFiles]);

  useEffect(() => {
    const stop = serveFrame({
      superapp,
      manifest: () => manifest,
      files,
      theme: () => {
        const tokens = resolveTheme();
        return { scheme: tokens.scheme, density: tokens.density, variables: tokens.cssVariables };
      },
      ...(consent === undefined ? {} : { consent }),
      launch: () => ({ kind: "launcher" }),
      ...(onListRecents === undefined ? {} : { recents: onListRecents }),
      setTitle: (next) => {
        setLiveTitle(next);
        onTitleChange?.(next);
      },
      openExternal: openExternalUrl,
      target: () => frame.current?.contentWindow ?? null,
    });

    const flush = async () => {
      if (!loaded.current) return;
      const target = frame.current?.contentWindow;
      if (!target) return;
      await requestFrameFlush(target);
    };
    onFrameReady?.(flush);

    return () => {
      stop();
      // The frame is gone; anything it still held is stale.
      void releaseMiniappFileLocks(miniappFilesScopeOf(manifest));
    };
  }, [superapp, manifest, files, onFrameReady, consent, onListRecents, onTitleChange]);

  return (
    <div className="module">
      <div className="module-body">
        {entryFailure !== null ? (
          <div className="scratch">
            <p className="empty-headline">{manifest.name} could not start.</p>
            <p className="empty-detail">{entryFailure}</p>
          </div>
        ) : source === null ? null : (
          /*
            No sandbox attribute: a sandboxed frame without `allow-same-origin` cannot fetch the
            miniapp's own wasm through the file proxy, and one with it is not a boundary anyway. The
            contract, not the browser, is what limits a miniapp.
          */
          <iframe
            ref={frame}
            src={source}
            title={liveTitle}
            className="h-full w-full border-0"
            data-suite-frame={superapp.moduleId}
            onLoad={() => {
              loaded.current = true;
              paintFrame();
            }}
          />
        )}
      </div>
    </div>
  );
}
