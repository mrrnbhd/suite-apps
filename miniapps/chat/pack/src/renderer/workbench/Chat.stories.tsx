import { RegistryProvider } from "@effect/atom-react";
import { deriveFriendCode, formatFriendLink, formatFriendCode } from "@suite/sync";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { ChatAtomsProvider } from "../atoms.js";
import { ChatApp } from "../ChatApp.js";
import { Composer as ComposerView } from "../components/Composer.js";
import { ConnectionState } from "../components/ConnectionState.js";
import { ConversationList as ConversationListView } from "../components/ConversationList.js";
import { Thread as ThreadView } from "../components/Thread.js";
import type { ChatConversation, ChatState } from "../model.js";
import { createMemoryChatPort } from "../port.js";
import "../styles.css";

const demoKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
const demoCode = deriveFriendCode(demoKey);
const demoLink = formatFriendLink({ code: demoCode, publicKey: demoKey });

const now = Date.now();
const hour = 3_600_000;

const conversation: ChatConversation = {
  id: "c1",
  title: "Ada and Grace",
  members: ["Ada", "Grace"],
  createdAt: new Date(now - 4 * hour).toISOString(),
  lastReadMessageId: "m2",
  messages: [
    {
      id: "m1",
      author: "Ada",
      body: "The relay is on the kitchen table machine now. Try sending while it is off.",
      sentAt: new Date(now - 26 * hour).toISOString(),
    },
    {
      id: "m2",
      author: "You",
      body: "Queued it. It still says offline, which is what I expected.",
      sentAt: new Date(now - 25 * hour).toISOString(),
    },
    {
      id: "m3",
      author: "Ada",
      body: "Reconnected and it caught up without dropping anything.",
      sentAt: new Date(now - 2 * hour).toISOString(),
    },
    {
      id: "m4",
      author: "You",
      body: "Good. Leave it running for the evening.",
      sentAt: new Date(now - 1 * hour).toISOString(),
    },
  ],
};

const second: ChatConversation = {
  id: "c2",
  title: "Planning",
  members: ["Ada", "Grace", "Sam"],
  createdAt: new Date(now - 9 * hour).toISOString(),
  messages: [
    {
      id: "p1",
      author: "Sam",
      body: "I can take the Thursday call.",
      sentAt: new Date(now - 60 * 60_000).toISOString(),
    },
  ],
};

type Seed = Parameters<typeof createMemoryChatPort>[0];

function surface(state: Partial<Seed> = {}) {
  const base: Seed = {
    conversations: [conversation, second],
    selectedId: "c1",
    connection: "synced",
    ...state,
  };
  return (
    <RegistryProvider>
      <ChatAtomsProvider port={createMemoryChatPort(base)}>
        <ChatApp />
      </ChatAtomsProvider>
    </RegistryProvider>
  );
}

const meta = {
  title: "Miniapps/Chat/Chat",
  component: ChatApp,
  tags: ["miniapp:chat", "layer:surface", "status:ready"],
  parameters: { layout: "fullscreen", ownFrame: true },
} satisfies Meta<typeof ChatApp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { render: () => surface() };

export const Offline: Story = { render: () => surface({ connection: "offline" }) };

export const Connecting: Story = { render: () => surface({ connection: "connecting" }) };

export const Gap: Story = {
  render: () => surface({ connection: "gap", gap: { missingFrom: 4, oldestIndex: 9 } }),
};

export const NoConversations: Story = {
  render: () => surface({ conversations: [], selectedId: null, connection: "offline" }),
};

export const Loading: Story = {
  render: () => {
    const port = createMemoryChatPort({ conversations: [], selectedId: null });
    const initial: ChatState = { ...port.initial(), phase: "loading" };
    return (
      <RegistryProvider>
        <ChatAtomsProvider port={{ ...port, initial: () => initial }}>
          <ChatApp />
        </ChatAtomsProvider>
      </RegistryProvider>
    );
  },
};

export const ErrorState: Story = {
  render: () => {
    const port = createMemoryChatPort({ conversations: [], selectedId: null });
    const initial: ChatState = {
      ...port.initial(),
      phase: "error",
      error: "The document service did not answer.",
    };
    return (
      <RegistryProvider>
        <ChatAtomsProvider port={{ ...port, initial: () => initial }}>
          <ChatApp />
        </ChatAtomsProvider>
      </RegistryProvider>
    );
  },
};

export const SendMessage: Story = {
  render: () => surface(),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "Message" });
    return userEvent
      .type(input, "A message typed in the workbench")
      .then(() => userEvent.click(canvas.getByRole("button", { name: "Send" })))
      .then(() => canvas.findAllByText("A message typed in the workbench"))
      .then((found) => expect(found.length).toBeGreaterThan(0));
  },
};

/** The failure path leaves the draft gone, the message marked and a Retry beside it. */
export const SendFailure: Story = {
  render: () => surface({ failSend: "The relay is not answering." }),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    return userEvent
      .type(canvas.getByRole("textbox", { name: "Message" }), "This one fails")
      .then(() => userEvent.click(canvas.getByRole("button", { name: "Send" })))
      .then(() => canvas.findByRole("alert"))
      .then((alert) => expect(alert).toHaveTextContent("The relay is not answering."))
      .then(() => expect(canvas.getByRole("button", { name: "Retry" })).toBeInTheDocument());
  },
};

export const ConversationList: StoryObj = {
  render: () => (
    <div className="h-[32rem] w-80 overflow-y-auto">
      <ConversationListView
        conversations={[conversation, second]}
        selectedId="c1"
        onSelect={() => {}}
        onActivate={() => {}}
      />
    </div>
  ),
};

export const Thread: StoryObj = {
  render: () => (
    <div className="mx-auto max-w-2xl p-4">
      <ThreadView conversation={conversation} />
    </div>
  ),
};

export const Composer: StoryObj = {
  render: () => (
    <div className="mx-auto max-w-2xl p-4">
      <ComposerView
        draft="A draft"
        sending={false}
        error={null}
        failedSend={null}
        onDraftChange={() => {}}
        onSend={() => {}}
        onRetry={() => {}}
      />
    </div>
  ),
};

export const Connection: StoryObj = {
  render: () => (
    <div className="flex flex-col gap-3 p-4">
      <ConnectionState connection="synced" gap={null} />
      <ConnectionState connection="connecting" gap={null} />
      <ConnectionState connection="offline" gap={null} />
      <ConnectionState connection="gap" gap={{ missingFrom: 4, oldestIndex: 9 }} />
    </div>
  ),
};


export const Pairing: Story = {
  render: () =>
    surface({
      pairing: {
        friendCode: demoCode,
        friendLink: demoLink,
        contacts: [{ code: demoCode, name: "Ada" }],
      },
    }),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    return userEvent.click(canvas.getByRole("button", { name: "Pair" })).then(() => {
      const page = within(canvasElement.ownerDocument.body);
      return page.findByRole("heading", { name: "Pair another device" }).then(() => {
        expect(page.getByTestId("friend-code")).toHaveTextContent(formatFriendCode(demoCode));
        expect(page.getByRole("img", { name: /Friend link QR code/ })).toBeInTheDocument();
        const contacts = page.getByRole("list", { name: "Contacts" });
        expect(within(contacts).getByText("Ada")).toBeInTheDocument();
      });
    });
  },
};

export const PairingInviteRefused: Story = {
  render: () =>
    surface({
      pairing: {
        friendCode: demoCode,
        friendLink: demoLink,
      },
      joinRefusal: "That invitation has expired. Ask for a fresh one.",
    }),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    return userEvent.click(canvas.getByRole("button", { name: "Pair" })).then(() => {
      const page = within(canvasElement.ownerDocument.body);
      return page
        .findByRole("heading", { name: "Pair another device" })
        .then(() =>
          userEvent.type(
            page.getByRole("textbox", { name: "Invitation link" }),
            "suite://join?h=ws%3A%2F%2F127.0.0.1%3A8787%2Fsync&w=demo&i=demo",
          ),
        )
        .then(() => userEvent.click(page.getByRole("button", { name: "Join" })))
        .then(() => page.findByRole("alert"))
        .then((alert) => expect(alert).toHaveTextContent("That invitation has expired"));
    });
  },
};

export const Relay: Story = {
  render: () => surface({ relay: { configured: false } }),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    return userEvent.click(canvas.getByRole("button", { name: "Relay" })).then(() => {
      const page = within(canvasElement.ownerDocument.body);
      return page
        .findByRole("heading", { name: "Relay" })
        .then(() => {
          expect(page.getByText(/Local only/)).toBeInTheDocument();
          return userEvent.type(
            page.getByRole("textbox", { name: "Relay address" }),
            "ws://127.0.0.1:8787/sync",
          );
        })
        .then(() => userEvent.click(page.getByRole("button", { name: "Connect" })))
        .then(() => page.findByText(/Connected\./))
        .then((found) => expect(found).toBeInTheDocument());
    });
  },
};

export const Files: Story = {
  render: () => surface(),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    return userEvent.click(canvas.getByRole("button", { name: "Files" })).then(() => {
      const page = within(canvasElement.ownerDocument.body);
      return page
        .findByRole("heading", { name: "Files" })
        .then(() => userEvent.click(page.getByRole("button", { name: /Export conversation/ })))
        .then(() => page.findByText(/Exported as plaintext/))
        .then((found) => expect(found).toBeInTheDocument())
        .then(() => userEvent.click(page.getByRole("button", { name: /Import conversation/ })))
        .then(() => page.findByText(/Imported as a new conversation/))
        .then((found) => expect(found).toBeInTheDocument());
    });
  },
};

export const FilesImportRefused: Story = {
  render: () => surface({ importRefusal: "That file is not a Chat conversation." }),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    return userEvent.click(canvas.getByRole("button", { name: "Files" })).then(() => {
      const page = within(canvasElement.ownerDocument.body);
      return page
        .findByRole("heading", { name: "Files" })
        .then(() => userEvent.click(page.getByRole("button", { name: /Import conversation/ })))
        .then(() => page.findByRole("alert"))
        .then((alert) => expect(alert).toHaveTextContent("That file is not a Chat conversation."));
    });
  },
};
