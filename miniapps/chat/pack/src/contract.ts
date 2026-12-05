import { defineMiniapp, MINIAPP_CONTRACT_VERSION } from "@suite/miniapp";

/**
 * Chat's source declaration.
 *
 * `miniapp.json` is the file the build signs; this is the typed authoring form
 * and `contract.test.ts` keeps the two equal. The first UI renders a
 * conversation list, a thread and a composer, so the commands are the three
 * actions that surface needs; no widget is declared because no superapp surface
 * renders one yet.
 */
export const CHAT_COMMANDS = {
  newConversation: "chat.new-conversation",
  sendMessage: "chat.send-message",
  markRead: "chat.mark-read",
} as const;

export const chatMiniapp = defineMiniapp({
  id: "chat",
  name: "Suite Chat",
  description: "A local-first conversation on the miniapp contract.",
  version: "0.1.0",
  entry: "index.html",
  contractVersion: MINIAPP_CONTRACT_VERSION,
  ring: "preview",
  minSuperapp: 1,
  capabilities: ["documents", "files", "relay", "commands"],
  platforms: ["desktop"],
  documents: [
    {
      id: "conversation",
      format: "suite.chat.conversation",
      version: 1,
      name: { singular: "Conversation", plural: "Conversations" },
      mode: "multi",
    },
  ],
  sync: {
    documents: ["conversation"],
  },
  contributions: {
    commands: [
      { id: CHAT_COMMANDS.newConversation, title: "New conversation", scope: "documents" },
      { id: CHAT_COMMANDS.sendMessage, title: "Send message", scope: "documents" },
      { id: CHAT_COMMANDS.markRead, title: "Mark read", scope: "documents" },
    ],
  },
} as const);
