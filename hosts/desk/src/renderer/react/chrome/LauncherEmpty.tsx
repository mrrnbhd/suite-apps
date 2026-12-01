import { createRoot } from "react-dom/client";

export interface LauncherEmptyProps {
  readonly visible: boolean;
  /** The Suite mark's own way back to Home: focus the pack search once it paints. */
  readonly onHome: () => void;
}

/**
 * The empty state below the tab strip when no tab is active.
 *
 * It is host chrome and offers one way back to Home, never a second copy of the pack
 * grid. A pack tab hides it; the first run replaces the whole chrome with the wizard.
 */
export function LauncherEmpty({ visible, onHome }: LauncherEmptyProps) {
  return (
    <section id="empty" className="empty-state" hidden={!visible}>
      <p className="eyebrow">One window, many apps</p>
      <h1>Nothing is open</h1>
      <p className="lede">
        Home shows the packs on this device and the widgets they declare. Each pack runs in its own
        sandbox and keeps its own documents; the shell never reads them.
      </p>
      <button id="open-home" className="install" type="button" onClick={onHome}>
        Open Home
      </button>
    </section>
  );
}

export interface LauncherEmptyHandle {
  update(props: LauncherEmptyProps): void;
  unmount(): void;
}

/** Mount the empty state once; the shell hands it the surface on every paint. */
export function mountLauncherEmpty(
  container: HTMLElement,
  initial: LauncherEmptyProps,
): LauncherEmptyHandle {
  const root = createRoot(container);
  let props = initial;
  const render = (): void => {
    root.render(<LauncherEmpty {...props} />);
  };
  render();
  return {
    update(next) {
      props = next;
      render();
    },
    unmount() {
      root.unmount();
    },
  };
}
