import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Button, Field, Modal } from "@suite/ui";
import { useEffect, useState } from "react";

import { useChatAtoms } from "../atoms.js";
import { connectionView } from "../model.js";

const LOCAL_RELAY = "ws://127.0.0.1:8787/sync";

/**
 * Relay configuration, where a person sets the one address Chat uses.
 *
 * "Local only" is not a failure state. Chat reads, writes and exports with no
 * relay at all; the relay only carries sealed frames to another device.
 */
export function RelayDialog() {
  const atoms = useChatAtoms();
  const state = useAtomValue(atoms.state);
  const closeDialog = useAtomSet(atoms.closeDialog);
  const refreshRelay = useAtomSet(atoms.refreshRelay);
  const connectRelay = useAtomSet(atoms.connectRelay);
  const disconnectRelay = useAtomSet(atoms.disconnectRelay);
  const relay = state.relay;
  const open = state.dialog === "relay";
  const view = connectionView(state.connection, state.gap);
  const connected = relay.configured && state.connection !== "offline";

  const [address, setAddress] = useState(relay.address);
  const [pin, setPin] = useState(relay.pin);

  useEffect(() => {
    if (!open) return;
    setAddress(relay.address);
    setPin(relay.pin);
    refreshRelay(undefined);
  }, [open, relay.address, relay.pin, refreshRelay]);

  return (
    <Modal open={open} onClose={() => closeDialog(undefined)} label="Relay" size="md">
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="text-[length:var(--text-title,15px)] font-semibold tracking-tight">Relay</h2>
          <p className="mt-1 text-[length:var(--text-label,12px)] leading-relaxed text-[var(--ink-muted)]">
            The relay stores sealed frames until the other device asks for them. It never reads a
            message, a title or the conversation id.
          </p>
        </div>

        <div
          className="rounded-lg border border-[var(--hairline)] bg-[var(--surface-sunk)] px-3 py-2"
          role="status"
        >
          <p className="text-[length:var(--text-label,12px)] font-medium text-[var(--ink)]">{view.label}</p>
          <p className="mt-0.5 text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
            {view.detail}
          </p>
        </div>

        {connected ? (
          <div className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3">
            <p className="text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
              This device syncs through{" "}
              <span className="break-all font-mono text-[length:var(--text-caption,11px)] text-[var(--ink)]">
                {relay.address === "" ? "the configured relay" : relay.address}
              </span>
              .
            </p>
            <div className="mt-3 flex justify-end">
              <Button size="sm" variant="secondary" onClick={() => disconnectRelay(undefined)}>
                Disconnect
              </Button>
            </div>
          </div>
        ) : relay.configured ? (
          <p className="rounded-lg border border-dashed border-[var(--hairline)] px-3 py-3 text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
            A relay is saved but Chat is not connected. It keeps working on this device; connect
            again when the relay is running.
          </p>
        ) : (
          <p className="rounded-lg border border-dashed border-[var(--hairline)] px-3 py-3 text-[length:var(--text-caption,11px)] leading-relaxed text-[var(--ink-muted)]">
            Local only. Chat opens, sends, exports and imports on this device without a relay. Pair
            a second device when you have one to connect to.
          </p>
        )}

        <div className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3">
          <Field
            label="Relay address"
            value={address}
            placeholder={LOCAL_RELAY}
            hint="The machine running the Suite relay. A relay on this machine may use ws://; anything else needs wss:// and its certificate pin."
            onChange={(event) => setAddress(event.target.value)}
          />
          <div className="mt-3">
            <Field
              label="Relay certificate fingerprint"
              value={pin}
              hint="Copy the SHA-256 line the relay prints at startup. Required for wss://; leave blank for a relay on this machine."
              onChange={(event) => setPin(event.target.value)}
            />
          </div>
          <div className="mt-3 flex justify-end">
            <Button
              size="sm"
              variant="primary"
              onClick={() => connectRelay({ address, pin })}
            >
              {connected ? "Reconnect" : "Connect"}
            </Button>
          </div>
        </div>

        {relay.error === null ? null : (
          <p role="alert" className="text-[length:var(--text-label,12px)] leading-relaxed text-[var(--danger)]">
            {relay.error}
          </p>
        )}
        {relay.message === null || relay.error !== null ? null : (
          <p role="status" className="text-[length:var(--text-label,12px)] leading-relaxed text-[var(--ink-muted)]">
            {relay.message}
          </p>
        )}
      </div>
    </Modal>
  );
}
