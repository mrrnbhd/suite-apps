import { useEffect, useRef, useState } from "react";
import type { CaptureIntent, ModuleHost, SuiteGoModule } from "../contract/index.js";
import { mountModule } from "./mount.js";

/**
 * A module, mounted, inside the host's one bar.
 *
 * The container owns the tab strip, the search trigger and the menu bar; the module
 * supplies everything inside its frame. There is no second header here: the shared
 * `HostMenuBar` already names the pack and holds every host action, so drawing one more
 * would be two bars for one surface.
 *
 * Mounting goes through `mountModule`, which registers, installs the app's bridge and
 * hands back one idempotent cleanup — so leaving by any route, and StrictMode's double
 * mount in development, both settle to one teardown.
 */
export function MountedModule({
  module,
  host,
  intent,
  onCleanupReady,
  onFlushReady,
}: {
  readonly module: SuiteGoModule;
  readonly host: ModuleHost;
  readonly intent?: CaptureIntent;
  /** Lets the container await this module's teardown before mounting the next one. */
  readonly onCleanupReady?: (cleanup: () => Promise<void>) => void;
  /** Lets the container flush this module when the app leaves the foreground. */
  readonly onFlushReady?: (flush: () => Promise<void>) => void;
}) {
  const [outcome] = useState(() => mountModule(module, host));
  const [ready, setReady] = useState(false);
  const cleanup = useRef(outcome.ok ? outcome.cleanup : null);
  const disposed = useRef(false);

  useEffect(() => {
    if (cleanup.current) onCleanupReady?.(cleanup.current);
    if (outcome.ok) {
      const registration = outcome.registration;
      onFlushReady?.(async () => {
        await registration.flush?.();
      });
    }
    setReady(true);
    return () => {
      if (disposed.current) return;
      disposed.current = true;
      void cleanup.current?.();
    };
  }, [onCleanupReady, onFlushReady, outcome]);

  useEffect(() => {
    if (!ready || !outcome.ok || !intent) return;
    void outcome.registration.capture?.(intent);
  }, [outcome, intent, ready]);

  if (!outcome.ok) {
    return (
      <div className="module">
        <div className="module-body">
          <div className="scratch">
            <p className="empty-headline">{module.name} could not start.</p>
            <p className="empty-detail">
              {outcome.stage === "install" ? "Its bridge refused to load. " : ""}
              {outcome.message}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const View = outcome.registration.view;

  return (
    <div className="module">
      <div className="module-body">
        <View host={host} />
      </div>
    </div>
  );
}
