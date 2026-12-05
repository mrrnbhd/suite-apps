import type { RecentDocument } from "@suite/miniapp-runtime";
import { applyScale, scaleVariables } from "@suite/theme";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type ModuleHost,
  type PackCapability,
  type PackManifest,
  requestFrameFlush,
} from "../contract/index.js";
import { openExternalUrl } from "../host/external.js";
import {
  createPackFiles,
  ensurePackFilesRoot,
  packFilesScopeOf,
  releasePackFileLocks,
} from "../host/packFiles.js";
import { GO_HOST_CAPABILITIES } from "../host/packs.js";
import { currentLegibility, resolveTheme } from "../host/theme.js";
import { packBootstrapUrl } from "./bootstrapUrl.js";
import { serveFrame } from "./frameBridge.js";
import { encodePackContext } from "./packContext.js";

/**
 * A pack that renders in its own document.
 *
 * The frame is same-origin on purpose. Packs are ours and audited, and a cross-origin frame
 * would buy a security boundary we do not need at the price of losing the `/_capacitor_file_/`
 * proxy that makes a pack's own assets resolve. What keeps a domain out of the shell is the
 * narrow message surface, not the browser.
 *
 * What this does buy: a separate document (so a pack's Tailwind preflight cannot restyle the
 * launcher), a separate JS realm (so two Reacts never meet), and a page life that ends when the
 * person leaves. What it does **not** buy is a separate process — an out-of-memory in the frame
 * still takes the shell down, which is why the measurement exists.
 */
export function IsolatedModule({
  host,
  prepareEntry,
  title,
  manifest,
  consent,
  onListRecents,
  onTitleChange,
  onFrameReady,
}: {
  readonly host: ModuleHost;
  /**
   * Writes the host wrapper beside the verified entry and returns its URL.
   *
   * The pack's own HTML stays exactly as signed; the wrapper only puts the
   * bootstrap ahead of the pack's first script.
   */
  readonly prepareEntry: (bootstrapUrl: string, context: string) => Promise<string>;
  readonly title: string;
  readonly manifest: PackManifest;
  /** Ask at the capability's tier before a request moves data (S4.2). */
  readonly consent?: (capability: PackCapability) => Promise<boolean>;
  /** This pack's rows of the shell's recent list, metadata only. */
  readonly onListRecents?: () => Promise<readonly RecentDocument[]>;
  /** The pack named the document it is showing; the host's tab follows it. */
  readonly onTitleChange?: (title: string) => void;
  /**
   * Hands the container a way to ask the frame to write its pending document.
   *
   * An isolated pack owns its document, so the container cannot save it. What it can do is ask at
   * the boundaries a phone gives us and await the answer before removing the frame — which is why
   * this is a function and not a flag.
   */
  readonly onFrameReady?: (flush: () => Promise<void>) => void;
}) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  /**
   * False until the frame has loaded its own document.
   *
   * A control posted before then reaches `about:blank`, where the pack's listener does not exist,
   * and the shell would wait out the timeout on a module the person closed immediately.
   */
  const loaded = useRef(false);
  /** The wrapper URL the shell wrote beside the verified entry. */
  const [source, setSource] = useState<string | null>(null);
  /** A wrapper that could not be written is shown, not swallowed. */
  const [entryFailure, setEntryFailure] = useState<string | null>(null);
  /** A pack may name itself; the shell still owns the back affordance. */
  const [liveTitle, setLiveTitle] = useState(title);

  useEffect(() => {
    setLiveTitle(title);
  }, [title]);

  /**
   * Build the wrapper for this pack and this host.
   *
   * The context carries only what the bootstrap needs before the pack's first
   * line: which pack, which capabilities this host serves and the manifest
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
    // A pack may name an optional capability it can use when the host has it;
    // both lists are declarations, and the intersection is still what it sees.
    const optional = manifest.optionalCapabilities ?? [];
    const context = encodePackContext({
      packId: manifest.id,
      packName: manifest.name,
      containerId: "suite-go",
      platform: "android",
      capabilities: GO_HOST_CAPABILITIES,
      declaredCapabilities: [...manifest.capabilities, ...optional],
      theme: resolveTheme(),
    });
    const key = `${manifest.id}@${manifest.version}:${context}`;
    if (preparedKey.current === key) return;
    void prepare
      .current(packBootstrapUrl(), context)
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
   * Copy the host's painted tokens into the pack document.
   *
   * The frame is same-origin on purpose, so this is the one place a pack gets the
   * preset, mode and density without asking. Packs still read the values as
   * ordinary custom properties; they never import the theme package.
   */
  const paintFrame = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    const sourceStyle = getComputedStyle(document.documentElement);
    const root = doc.documentElement;
    const tokens = resolveTheme();
    // Publish the same scale and `data-legibility` the shell root carries, so a pack's
    // own body text rises with the host's at tablet width instead of staying at the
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
   * The pack's file store, built from the manifest this frame was mounted with.
   *
   * Deliberately not `host.files`: the sender is this frame, and its identity is
   * the manifest the shell installed. A request never names a root, and a
   * message cannot talk the bridge into another pack's store.
   */
  const files = useMemo(() => createPackFiles(packFilesScopeOf(manifest)), [manifest]);

  /**
   * A freshly installed pack has no `pack-files/<id>` root yet. Open it while
   * the frame is being prepared, so the pack's first file call is not also the
   * first filesystem write on the device. This is host-owned state, created from
   * the manifest the host verified; the pack never names the root.
   */
  const declaresFiles =
    manifest.capabilities.includes("files") ||
    manifest.optionalCapabilities?.includes("files") === true;
  useEffect(() => {
    if (!declaresFiles) return;
    let cancelled = false;
    void ensurePackFilesRoot(packFilesScopeOf(manifest)).catch((error: unknown) => {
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
      host,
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
      void releasePackFileLocks(packFilesScopeOf(manifest));
    };
  }, [host, manifest, files, onFrameReady, consent, onListRecents, onTitleChange]);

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
            pack's own wasm through the file proxy, and one with it is not a boundary anyway. The
            contract, not the browser, is what limits a pack.
          */
          <iframe
            ref={frame}
            src={source}
            title={liveTitle}
            className="h-full w-full border-0"
            data-suite-frame={host.moduleId}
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
