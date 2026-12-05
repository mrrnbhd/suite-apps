import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import type { SuperappServices } from "@suite/miniapp-runtime";
import { ChatAtomsProvider } from "./atoms.js";
import { ChatApp } from "./ChatApp.js";
import { createRuntimeChatPort, createUnavailableChatPort } from "./port.js";
import { createChatSyncControl } from "../sync/control.js";
import "./styles.css";

const suite = (globalThis as { suite?: SuperappServices }).suite;
const control =
  suite?.files === undefined
    ? null
    : createChatSyncControl({ files: suite.files, relay: suite.relay });
const port =
  suite?.documents === undefined
    ? createUnavailableChatPort(
        "This superapp does not provide documents, so Chat cannot open a conversation here.",
      )
    : createRuntimeChatPort({
        documents: suite.documents,
        files: suite.files,
        control,
      });

const container = document.getElementById("root");
if (container !== null) {
  createRoot(container).render(
    <StrictMode>
      <ChatAtomsProvider port={port}>
        <ChatApp />
      </ChatAtomsProvider>
    </StrictMode>,
  );
}
