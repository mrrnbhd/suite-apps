export interface LauncherEmptyProps {
  readonly visible: boolean;
  /** The Suite mark's own way back to Home: focus the miniapp search once it paints. */
  readonly onHome: () => void;
}

/**
 * The empty state below the tab strip when no tab is active.
 *
 * It is superapp chrome and offers one way back to Home, never a second copy of the miniapp
 * grid. A miniapp tab hides it; the first run replaces the whole chrome with the wizard.
 */
export function LauncherEmpty({ visible, onHome }: LauncherEmptyProps) {
  return (
    <section id="empty" className="empty-state" hidden={!visible}>
      <p className="eyebrow">One window, many apps</p>
      <h1>Nothing is open</h1>
      <p className="lede">
        Home shows the miniapps on this device and the widgets they declare. Each miniapp runs in
        its own sandbox and keeps its own documents; the shell never reads them.
      </p>
      <button id="open-home" className="install" type="button" onClick={onHome}>
        Open Home
      </button>
    </section>
  );
}
