import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { friendCodeLabel, parseContactInput } from "@suite/sync";
import { Button, Field, Modal } from "@suite/ui";
import { useEffect, useState } from "react";

import { useChatAtoms } from "../atoms.js";
import { FriendQr } from "./FriendQr.js";

/**
 * Pairing, where a person does it: this device's code, the people it knows, an
 * invitation to send and one to open.
 *
 * The state comes from the sync control through the atom graph. This component
 * holds only what is being typed and which copy just succeeded; nothing here
 * reads a key or opens a socket.
 */
export function PairingDialog() {
  const atoms = useChatAtoms();
  const state = useAtomValue(atoms.state);
  const closeDialog = useAtomSet(atoms.closeDialog);
  const refreshPairing = useAtomSet(atoms.refreshPairing);
  const addContact = useAtomSet(atoms.addContact);
  const createInvite = useAtomSet(atoms.createInvite);
  const joinInvite = useAtomSet(atoms.joinInvite);
  const cancelJoin = useAtomSet(atoms.cancelJoin);
  const pairing = state.pairing;
  const open = state.dialog === "pairing";

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [join, setJoin] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);

  useEffect(() => {
    if (!open) return;
    setProblem(null);
    setCopied(null);
    refreshPairing(undefined);
  }, [open, refreshPairing]);

  function copy(what: "code" | "link", value: string): void {
    const clipboard = navigator.clipboard;
    if (clipboard === undefined) {
      setProblem("That could not be copied. Select it and copy it by hand.");
      return;
    }
    void clipboard.writeText(value).then(
      () => {
        setCopied(what);
        setProblem(null);
      },
      () => setProblem("That could not be copied. Select it and copy it by hand."),
    );
  }

  function submitContact(): void {
    const contact = parseContactInput(code);
    if (!contact.ok) {
      setProblem(contact.reason);
      return;
    }
    if (name.trim() === "") {
      setProblem("Give this person a name you will recognise.");
      return;
    }
    setProblem(null);
    addContact({
      code: contact.value.code,
      name: name.trim(),
      ...(contact.value.publicKey === null ? {} : { publicKey: contact.value.publicKey }),
    });
  }

  function invite(): void {
    setProblem(null);
    createInvite(undefined);
  }

  function accept(): void {
    if (join.trim() === "") {
      setProblem("Paste the invitation first.");
      return;
    }
    setProblem(null);
    joinInvite(join.trim());
  }

  const displayed = friendCodeLabel(pairing.friendCode);
  const error = problem ?? pairing.error;

  return (
    <Modal open={open} onClose={() => closeDialog(undefined)} label="Pair another device" size="lg">
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="text-[length:var(--text-title,15px)] font-semibold tracking-tight">Pair another device</h2>
          <p className="mt-1 text-[length:var(--text-label,12px)] leading-relaxed text-[var(--ink-muted)]">
            Pairing is explicit. Show your code or send a link, and add the other person first so
            their signed invitation is recognised. There is no account and no directory.
          </p>
        </div>

        <section
          aria-labelledby="pairing-you"
          className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3"
        >
          <h3 id="pairing-you" className="text-[length:var(--text-label,12px)] font-medium">
            This device
          </h3>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
                A friend code names this installation. It is not a password.
              </p>
              <code
                data-testid="friend-code"
                className="mt-2 block rounded-md border border-[var(--hairline)] bg-[var(--surface)] px-2 py-1 font-mono text-[length:var(--text-label,12px)] text-[var(--ink)]"
              >
                <span className="sr-only">Your friend code: </span>
                {displayed === "" ? "…" : displayed}
              </code>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pairing.friendCode === ""}
                  onClick={() => copy("code", displayed)}
                >
                  {copied === "code" ? "Code copied" : "Copy code"}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pairing.friendLink === ""}
                  onClick={() => copy("link", pairing.friendLink)}
                >
                  {copied === "link" ? "Link copied" : "Copy link"}
                </Button>
              </div>
              {pairing.friendLink === "" ? null : (
                <p className="mt-2 break-all font-mono text-[length:var(--text-caption,11px)] text-[var(--ink-muted)]">
                  {pairing.friendLink}
                </p>
              )}
            </div>
            <FriendQr payload={pairing.friendLink} />
          </div>
        </section>

        <section
          aria-labelledby="pairing-contacts"
          className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3"
        >
          <h3 id="pairing-contacts" className="text-[length:var(--text-label,12px)] font-medium">
            People you know
          </h3>
          {pairing.contacts.length === 0 ? (
            <p className="mt-1 text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
              Nobody yet. Add a friend's code and their invitation will be recognised.
            </p>
          ) : (
            <ul aria-label="Contacts" className="mt-2 flex flex-col gap-1.5">
              {pairing.contacts.map((contact) => (
                <li
                  key={contact.code}
                  className="flex items-center justify-between gap-3 rounded-md border border-[var(--hairline)] px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[length:var(--text-label,12px)] text-[var(--ink)]">
                      {contact.name}
                    </span>
                    <span className="block truncate font-mono text-[length:var(--text-caption,11px)] text-[var(--ink-muted)]">
                      {friendCodeLabel(contact.code)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field
              label="Friend code or link"
              value={code}
              hint="Sixteen symbols, or a suite://friend link."
              onChange={(event) => setCode(event.target.value)}
            />
            <Field
              label="Name"
              value={name}
              hint="What you will call them here."
              onChange={(event) => setName(event.target.value)}
            />
            <Button size="sm" variant="secondary" onClick={submitContact}>
              Add
            </Button>
          </div>
        </section>

        <section
          aria-labelledby="pairing-invite"
          className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3"
        >
          <h3 id="pairing-invite" className="text-[length:var(--text-label,12px)] font-medium">
            Invite someone to this conversation
          </h3>
          <p className="mt-1 text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
            An invitation is one use and expires after a day. It needs the relay to answer; set
            the relay first if you have not.
          </p>
          {pairing.invitation === null ? (
            <div className="mt-2 flex justify-end">
              <Button size="sm" variant="secondary" onClick={invite}>
                Make an invitation
              </Button>
            </div>
          ) : (
            <div className="mt-2 flex items-end gap-2">
              <Field label="Invitation" readOnly value={pairing.invitation} />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => copy("link", pairing.invitation ?? "")}
              >
                Copy
              </Button>
            </div>
          )}
          {pairing.invitationPending ? (
            <p role="status" className="mt-2 text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
              Waiting for the other device to join. This surface changes when it does.
            </p>
          ) : null}
        </section>

        <section
          aria-labelledby="pairing-join"
          className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3"
        >
          <h3 id="pairing-join" className="text-[length:var(--text-label,12px)] font-medium">
            Join with an invitation
          </h3>
          <p className="mt-1 text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
            Open a link somebody sent you. The conversation arrives here when the relay and the
            other device answer.
          </p>
          <div className="mt-2 flex items-end gap-2">
            <Field
              label="Invitation link"
              value={join}
              hint="A suite://join link."
              onChange={(event) => setJoin(event.target.value)}
            />
            <Button size="sm" variant="secondary" onClick={accept}>
              Join
            </Button>
          </div>
          {pairing.joinPending ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
                Invitation accepted. Waiting for the conversation to arrive.
              </p>
              <Button size="sm" variant="ghost" onClick={() => cancelJoin(undefined)}>
                Cancel
              </Button>
            </div>
          ) : null}
        </section>

        {error === null ? null : (
          <p role="alert" className="text-[length:var(--text-label,12px)] leading-relaxed text-[var(--danger)]">
            {error}
          </p>
        )}
        {pairing.message === null || error !== null ? null : (
          <p role="status" className="text-[length:var(--text-label,12px)] leading-relaxed text-[var(--ink-muted)]">
            {pairing.message}
          </p>
        )}
      </div>
    </Modal>
  );
}
