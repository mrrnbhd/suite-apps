import { describe, expect, it } from "vitest";

import manifest from "../miniapp.json";
import { CHAT_COMMANDS, chatMiniapp } from "./contract.js";

describe("Chat's contract declaration", () => {
  it("matches the manifest the build signs", () => {
    expect(chatMiniapp).toEqual(manifest);
  });

  it("declares one conversation document and the sync scope it needs", () => {
    expect(chatMiniapp.documents).toHaveLength(1);
    expect(chatMiniapp.documents?.[0]).toMatchObject({
      id: "conversation",
      format: "suite.chat.conversation",
      version: 1,
      mode: "multi",
    });
    expect(chatMiniapp.sync?.documents).toEqual(["conversation"]);
  });

  it("declares the three commands the first surface needs", () => {
    expect(chatMiniapp.capabilities).toEqual(["documents", "files", "relay", "commands"]);
    expect(chatMiniapp.contributions?.commands?.map((command) => command.id)).toEqual([
      CHAT_COMMANDS.newConversation,
      CHAT_COMMANDS.sendMessage,
      CHAT_COMMANDS.markRead,
    ]);
  });

  it("declares no capability outside this slice", () => {
    expect(chatMiniapp.capabilities).not.toContain("notifications");
    expect(chatMiniapp.capabilities).not.toContain("network");
  });

  it("declares the scoped files its sync stores need", () => {
    expect(chatMiniapp.capabilities).toContain("files");
  });
});
