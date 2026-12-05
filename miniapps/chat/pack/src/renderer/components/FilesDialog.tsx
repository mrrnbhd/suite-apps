import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Button, Modal } from "@suite/ui";

import { useChatAtoms } from "../atoms.js";
import { selectedConversation } from "../model.js";

/**
 * The person's own copy: export the open conversation, or import one back.
 *
 * Export is plaintext `suite.chat.conversation` JSON. Import reads and checks the
 * whole file before it creates anything, so a refused import leaves the open
 * conversation exactly as it was.
 */
export function FilesDialog() {
  const atoms = useChatAtoms();
  const state = useAtomValue(atoms.state);
  const closeDialog = useAtomSet(atoms.closeDialog);
  const exportConversation = useAtomSet(atoms.exportConversation);
  const importConversation = useAtomSet(atoms.importConversation);
  const open = state.dialog === "files";
  const conversation = selectedConversation(state);
  const files = state.files;

  return (
    <Modal open={open} onClose={() => closeDialog(undefined)} label="Files" size="md">
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="text-[length:var(--text-title,15px)] font-semibold tracking-tight">Files</h2>
          <p className="mt-1 text-[length:var(--text-label,12px)] leading-relaxed text-[var(--ink-muted)]">
            Export writes a plaintext copy of this conversation as{" "}
            <span className="font-mono text-[length:var(--text-caption,11px)]">suite.chat.conversation</span> JSON. This build
            does not encrypt the conversation at rest, so keep the file where you would keep any readable copy.
          </p>
        </div>

        <div className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3">
          <h3 className="text-[length:var(--text-label,12px)] font-medium">Export</h3>
          <p className="mt-1 text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
            {conversation === null
              ? "Choose a conversation first. Export writes the one that is open."
              : `Write “${conversation.title}” to a file you choose.`}
          </p>
          <div className="mt-3 flex justify-end">
            <Button
              size="sm"
              variant="secondary"
              disabled={conversation === null}
              onClick={() => {
                if (conversation !== null) exportConversation(conversation.id);
              }}
            >
              Export conversation…
            </Button>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3">
          <h3 className="text-[length:var(--text-label,12px)] font-medium">Import</h3>
          <p className="mt-1 text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
            Open a conversation file as a new conversation. The open conversation stays untouched,
            even when the file is refused.
          </p>
          <div className="mt-3 flex justify-end">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => importConversation(undefined)}
            >
              Import conversation…
            </Button>
          </div>
        </div>

        {files.error === null ? null : (
          <p role="alert" className="text-[length:var(--text-label,12px)] leading-relaxed text-[var(--danger)]">
            {files.error}
          </p>
        )}
        {files.message === null || files.error !== null ? null : (
          <p role="status" className="text-[length:var(--text-label,12px)] leading-relaxed text-[var(--ink-muted)]">
            {files.message}
          </p>
        )}
      </div>
    </Modal>
  );
}
