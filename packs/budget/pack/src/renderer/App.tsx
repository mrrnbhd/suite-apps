import type { CreateBudgetInput, OpenBudgetInfo } from "@suite/budget-core";
import { Button } from "@suite/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Shell } from "./app/Shell";
import { Toast } from "./app/Toast";
import { Modal } from "./components/Modal";
import { BudgetLauncher } from "./launcher/BudgetLauncher";
import { NewBudgetDialog } from "./launcher/NewBudgetDialog";
import { getBridge } from "./platform/bridge";
import { bootDocument, type DocumentReplica, WorkspaceContext } from "./store/snapshotStore";
import { useUiStore } from "./store/uiStore";

export function App() {
  const [openInfo, setOpenInfo] = useState<OpenBudgetInfo | null>(null);
  const [replica, setReplica] = useState<DocumentReplica | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** False until the host has said whether it opened an existing budget. */
  const [launchReady, setLaunchReady] = useState(false);
  const newBudgetOpen = useUiStore((state) => state.newBudgetOpen);

  const replicaRef = useRef<DocumentReplica | null>(null);
  const openRef = useRef<OpenBudgetInfo | null>(null);

  const openBudget = useCallback(async (id: string) => {
    setBusy(true);
    try {
      setOpenInfo(await getBridge().openBudget(id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const launch = (
      globalThis as {
        __suiteBudgetLaunch?: Promise<{
          readonly kind: string;
          readonly documentId?: string;
        }>;
      }
    ).__suiteBudgetLaunch;
    if (launch === undefined) {
      // No launch context means no host is asking for a document; the library
      // is the only screen this page can offer.
      setLaunchReady(true);
      return;
    }
    let live = true;
    void launch
      .then(async (context) => {
        if (context.kind === "document" && typeof context.documentId === "string") {
          // Wait for the open before revealing anything: the library must not
          // flash (or read every budget) while a document is on its way.
          await openBudget(context.documentId);
        } else if (context.kind === "create") {
          useUiStore.getState().setNewBudgetOpen(true);
        }
        // A launcher launch leaves the library visible: a pack host with no
        // window to hand a file to has to offer the first budget itself.
        if (live) setLaunchReady(true);
      })
      .catch((cause: unknown) => {
        if (!live) return;
        setError(cause instanceof Error ? cause.message : String(cause));
        setLaunchReady(true);
      });
    return () => {
      live = false;
    };
  }, [openBudget]);

  useEffect(() => {
    openRef.current = openInfo;
  }, [openInfo]);

  useEffect(() => {
    replicaRef.current = replica;
  }, [replica]);

  useEffect(() => {
    if (!openInfo) {
      setReplica(null);
      return;
    }
    const next = bootDocument(openInfo.snapshot);
    setReplica(next);
    useUiStore.getState().resetForBudget();
    if (openInfo.warning) useUiStore.getState().setNotice(openInfo.warning, "error");
    return () => next.dispose();
  }, [openInfo]);

  useEffect(() => {
    if (!replica) return;
    // Main catches up on opening. This keeps checking while the app stays open so a
    // date that passes during the session still posts. Auto-entry is idempotent
    // because each posted occurrence advances nextDate inside the document.
    const run = (): void => {
      try {
        replica.document.autoEnterSchedules();
      } catch (cause) {
        console.error("Suite Budget: could not auto-enter schedules", cause);
      }
    };
    const timer = setInterval(run, 60_000);
    window.addEventListener("focus", run);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", run);
    };
  }, [replica]);

  const closeBudget = useCallback(async () => {
    try {
      await getBridge().closeBudget();
    } finally {
      setOpenInfo(null);
    }
  }, []);

  const createBudget = useCallback(
    async (input: CreateBudgetInput) => {
      setBusy(true);
      try {
        const info = await getBridge().createBudget(input);
        useUiStore.getState().setNewBudgetOpen(false);
        setOpenInfo(info);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const importBudget = useCallback(async () => {
    setBusy(true);
    try {
      const result = await getBridge().importBudget();
      if (result.opened) setOpenInfo(result.opened);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  const exportBudget = useCallback(async () => {
    if (!openRef.current) {
      useUiStore.getState().setNotice("Open a budget first");
      return;
    }
    const result = await getBridge().exportBudget();
    if (!result.canceled) {
      useUiStore.getState().setNotice(`Exported to ${result.path ?? "your chosen file"}`);
    }
  }, []);

  const exportRecords = useCallback(async (format: "json" | "csv" | "qif") => {
    if (!openRef.current) {
      useUiStore.getState().setNotice("Open a budget first");
      return;
    }
    const result = await getBridge().exportRecords(format);
    if (!result.canceled) {
      useUiStore
        .getState()
        .setNotice(`Exported ${format.toUpperCase()} to ${result.path ?? "file"}`);
    }
  }, []);

  useEffect(() => {
    const bridge = getBridge();
    const offOpened = bridge.onBudgetOpened((info) => {
      setOpenInfo(info);
    });
    const offCommand = bridge.onCommand((command) => {
      const ui = useUiStore.getState();
      if (command === "new-budget") ui.setNewBudgetOpen(true);
      else if (command === "open-file") void importBudget();
      else if (command === "show-budgets") void closeBudget();
      else if (command === "export-budget" || command === "save-copy") void exportBudget();
      else if (command === "export-json") void exportRecords("json");
      else if (command === "export-csv") void exportRecords("csv");
      else if (command === "export-qif") void exportRecords("qif");
      else if (command === "close-budget") void closeBudget();
      else if (command === "undo") replicaRef.current?.undo();
      else if (command === "redo") replicaRef.current?.redo();
      else if (command === "view-plan") ui.setView("plan");
      else if (command === "view-accounts") ui.setView("accounts");
      else if (command === "view-reports") ui.setView("reports");
      else if (command === "new-transaction") {
        ui.setView("accounts");
        ui.setNewTransactionOpen(true);
      } else if (command === "command-palette") ui.setPaletteOpen(true);
    });
    return () => {
      offOpened();
      offCommand();
    };
  }, [closeBudget, exportBudget, exportRecords, importBudget]);

  // The document launch owns this frame until it has opened; the launcher is
  // only for a host that has no budget to hand over.
  if (!launchReady) return null;

  return (
    <>
      {openInfo === null ? (
        <BudgetLauncher
          onOpen={(id) => void openBudget(id)}
          onCreate={() => useUiStore.getState().setNewBudgetOpen(true)}
          onImport={() => void importBudget()}
          busy={busy}
        />
      ) : replica === null ? null : (
        <WorkspaceContext.Provider value={replica}>
          <Shell
            onCloseBudget={() => void closeBudget()}
            onExportBudget={() => void exportBudget()}
            onExportRecords={(format) => void exportRecords(format)}
          />
        </WorkspaceContext.Provider>
      )}

      <NewBudgetDialog
        open={newBudgetOpen}
        busy={busy}
        onOpenChange={(open) => useUiStore.getState().setNewBudgetOpen(open)}
        onCreate={(input) => void createBudget(input)}
      />
      <Toast />
      <Modal
        open={error !== null}
        onOpenChange={(open) => {
          if (!open) setError(null);
        }}
        title="Something went wrong"
        footer={
          <Button variant="primary" onClick={() => setError(null)}>
            Close
          </Button>
        }
      >
        <p className="text-[13px] leading-relaxed text-muted">{error}</p>
      </Modal>
    </>
  );
}
