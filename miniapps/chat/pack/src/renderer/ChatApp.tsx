import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { AppShell, Button, DetailView, EmptyState, MasterDetail } from "@suite/ui";
import { useEffect } from "react";

import { useChatAtoms } from "./atoms.js";
import { Composer } from "./components/Composer.js";
import { ConnectionNotice, ConnectionState } from "./components/ConnectionState.js";
import { ConversationList } from "./components/ConversationList.js";
import { FilesDialog } from "./components/FilesDialog.js";
import { PairingDialog } from "./components/PairingDialog.js";
import { RelayDialog } from "./components/RelayDialog.js";
import { Thread } from "./components/Thread.js";
import { selectedConversation } from "./model.js";

function Loading() {
  return (
    <div className="p-6" role="status">
      <EmptyState title="Opening conversations…">Reading the documents on this device.</EmptyState>
    </div>
  );
}

/** The miniapp surface: list, thread, composer and the connection state around them. */
export function ChatApp() {
  const atoms = useChatAtoms();
  const state = useAtomValue(atoms.state);
  const load = useAtomSet(atoms.load);
  const select = useAtomSet(atoms.select);
  const close = useAtomSet(atoms.close);
  const setDraft = useAtomSet(atoms.setDraft);
  const send = useAtomSet(atoms.send);
  const retry = useAtomSet(atoms.retry);
  const openDialog = useAtomSet(atoms.openDialog);
  const applyPatch = useAtomSet(atoms.applyPatch);
  const conversation = selectedConversation(state);

  useEffect(() => {
    if (state.phase === "loading") load(undefined);
  }, [load, state.phase]);

  useEffect(
    () =>
      atoms.port.watch((patch) => {
        applyPatch(patch);
        if (patch.reload === true) load(undefined);
      }),
    [applyPatch, atoms.port, load],
  );

  const master = (
    <ConversationList
      conversations={state.conversations}
      selectedId={state.selectedId}
      onSelect={select}
      onActivate={select}
    />
  );

  const detail =
    conversation === null ? (
      <div className="p-6">
        <EmptyState title="Choose a conversation">
          The thread opens here. On a phone, the conversation replaces the list until you go back.
        </EmptyState>
      </div>
    ) : (
      <DetailView
        title={conversation.title}
        subtitle={`${conversation.members.length} ${conversation.members.length === 1 ? "member" : "members"}`}
        footer={
          <Composer
            draft={state.draft}
            sending={state.sending}
            error={state.error}
            failedSend={state.failedSend}
            onDraftChange={setDraft}
            onSend={() => send(state.draft)}
            onRetry={() => retry(undefined)}
          />
        }
      >
        <Thread conversation={conversation} />
      </DetailView>
    );

  return (
    <AppShell
      title="Chat"
      actions={
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => openDialog("pairing")}>
            Pair
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openDialog("relay")}>
            Relay
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openDialog("files")}>
            Files
          </Button>
          <ConnectionState connection={state.connection} gap={state.gap} />
        </div>
      }
    >
      {state.phase === "loading" ? (
        <Loading />
      ) : state.phase === "error" ? (
        <div className="p-6">
          <EmptyState
            title="Chat could not open"
            action={<Button onClick={() => load(undefined)}>Try again</Button>}
          >
            {state.error ?? "The document service did not answer."}
          </EmptyState>
        </div>
      ) : (
        <>
          <ConnectionNotice connection={state.connection} gap={state.gap} />
          <MasterDetail
            master={master}
            detail={conversation === null ? undefined : detail}
            placeholder={detail}
            onBack={() => close()}
            backLabel="Back to conversations"
          />
        </>
      )}
      <PairingDialog />
      <RelayDialog />
      <FilesDialog />
    </AppShell>
  );
}
