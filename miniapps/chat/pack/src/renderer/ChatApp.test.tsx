import { RegistryProvider } from "@effect/atom-react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ChatAtomsProvider } from "./atoms.js";
import { ChatApp } from "./ChatApp.js";
import type { ChatConversation } from "./model.js";
import { createMemoryChatPort } from "./port.js";

const conversation: ChatConversation = {
  id: "c1",
  title: "Ada and Grace",
  members: ["Ada", "Grace"],
  createdAt: "2026-12-05T08:00:00.000Z",
  lastReadMessageId: "m1",
  messages: [
    {
      id: "m1",
      author: "Ada",
      body: "The relay is running again.",
      sentAt: "2026-12-05T09:00:00.000Z",
    },
  ],
};

function renderApp(seed: Partial<Parameters<typeof createMemoryChatPort>[0]> = {}) {
  const port = createMemoryChatPort({
    conversations: [conversation],
    selectedId: "c1",
    connection: "synced",
    ...seed,
  });
  return render(
    <RegistryProvider>
      <ChatAtomsProvider port={port}>
        <ChatApp />
      </ChatAtomsProvider>
    </RegistryProvider>,
  );
}

describe("the Chat surface", () => {
  it("renders the selected conversation and sends a message", async () => {
    const user = userEvent.setup();
    renderApp();
    expect(screen.getByRole("heading", { name: "Chat" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ada and Grace" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Message" }), "Hello from the test");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(screen.getAllByText("Hello from the test").length).toBeGreaterThan(0),
    );
  });

  it("keeps a failed send in the thread with a retry", async () => {
    const user = userEvent.setup();
    renderApp({ failSend: "The relay is not answering." });
    await user.type(screen.getByRole("textbox", { name: "Message" }), "Lose this one");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The relay is not answering.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.getByText("Lose this one")).toBeInTheDocument();
  });

  it("selects another conversation from the list", async () => {
    const user = userEvent.setup();
    renderApp({
      conversations: [
        conversation,
        {
          ...conversation,
          id: "c2",
          title: "Planning",
          messages: [{ ...conversation.messages[0]!, id: "p1", body: "Thursday works." }],
        },
      ],
    });
    await user.click(screen.getByRole("option", { name: /Planning/ }));
    expect(await screen.findByRole("heading", { name: "Planning" })).toBeInTheDocument();
  });

  it("shows a real empty state and an offline notice", () => {
    renderApp({ conversations: [], selectedId: null, connection: "offline" });
    expect(screen.getByText("No conversations yet")).toBeInTheDocument();
    expect(screen.getAllByText(/You can read and write/).length).toBeGreaterThan(0);
  });

  it("names a sync gap instead of showing the conversation as current", () => {
    renderApp({ connection: "gap", gap: { missingFrom: 4, oldestIndex: 9 } });
    expect(screen.getByRole("alert")).toHaveTextContent("Frames from position 4 are missing");
  });
});
