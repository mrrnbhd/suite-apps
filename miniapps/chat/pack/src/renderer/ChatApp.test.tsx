import { RegistryProvider } from "@effect/atom-react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ChatAtomsProvider } from "./atoms.js";
import { ChatApp } from "./ChatApp.js";
import type { ChatConversation } from "./model.js";
import { createMemoryChatPort } from "./port.js";
import { deriveFriendCode, formatFriendCode } from "@suite/sync";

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
  it("shows the friend code and QR and adds a contact from a code", async () => {
    const user = userEvent.setup();
    const key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
    const code = deriveFriendCode(key);
    renderApp({ pairing: { friendCode: code, friendLink: "suite://friend?c=demo" } });
    await user.click(screen.getByRole("button", { name: "Pair" }));
    expect(
      await screen.findByRole("heading", { name: "Pair another device" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("friend-code")).toHaveTextContent(formatFriendCode(code));
    await user.type(screen.getByRole("textbox", { name: "Friend code or link" }), code);
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Ada");
    await user.click(screen.getByRole("button", { name: "Add" }));
    const contacts = await screen.findByRole("list", { name: "Contacts" });
    expect(within(contacts).getByText("Ada")).toBeInTheDocument();
  });

  it("names a refused invitation and keeps the next action on screen", async () => {
    const user = userEvent.setup();
    renderApp({ joinRefusal: "That invitation has expired. Ask for a fresh one." });
    await user.click(screen.getByRole("button", { name: "Pair" }));
    await user.type(
      screen.getByRole("textbox", { name: "Invitation link" }),
      "suite://join?h=ws%3A%2F%2F127.0.0.1%3A8787%2Fsync&w=demo&i=demo",
    );
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That invitation has expired");
    expect(screen.getByRole("button", { name: "Make an invitation" })).toBeInTheDocument();
  });

  it("says Chat is local only until a relay is connected", async () => {
    const user = userEvent.setup();
    renderApp({ relay: { configured: false } });
    await user.click(screen.getByRole("button", { name: "Relay" }));
    expect(await screen.findByText(/Local only/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect" })).toBeInTheDocument();
  });

  it("exports and imports through the file controls", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Files" }));
    await user.click(screen.getByRole("button", { name: /Export conversation/ }));
    expect(await screen.findByText(/Exported as plaintext/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Import conversation/ }));
    expect(await screen.findByText(/Imported as a new conversation/)).toBeInTheDocument();
  });

});
