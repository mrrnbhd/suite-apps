import { type Account, formatMoney } from "../../core/index.js";
import {
  Button,
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
  ListView,
  PrivacyLine,
} from "@suite/ui";
import { ChevronDown, Download, Plus } from "lucide-react";
import { useState } from "react";
import { IconButton } from "../components/IconButton";
import { useReplica, useWorkspaceSnapshot } from "../store/snapshotStore";
import { useUiStore, type View } from "../state/atoms";
import { BudgetMark } from "./BudgetMark";
import { PRIMARY_VIEWS, TOOL_VIEWS } from "./views";

/**
 * The rail's content.
 *
 * `AppShell` owns the desktop column and its landmark; this file owns what Budget puts in it: the
 * budget's name, the three everyday views, the accounts, the tools and the export footer. The view
 * lists are the shared `ListView`, so arrow keys, Home/End and Enter work the same way they do in
 * every other miniapp.
 */
export function Sidebar({
  onCloseBudget,
  onExportBudget,
  onExportRecords,
  onNavigate,
}: {
  onCloseBudget: () => void;
  onExportBudget: () => void;
  onExportRecords: (format: "json" | "csv" | "qif") => void;
  /** Called after a destination is chosen, so the shell's tablet drawer gets out of the way. */
  onNavigate?: () => void;
}) {
  const snapshot = useWorkspaceSnapshot();
  const replica = useReplica();
  const view = useUiStore((state) => state.view);
  const setView = useUiStore((state) => state.setView);
  const selectAccount = useUiStore((state) => state.selectAccount);
  const selectedAccountId = useUiStore((state) => state.selectedAccountId);
  const setAccountDialog = useUiStore((state) => state.setAccountDialog);
  const [showClosed, setShowClosed] = useState(false);

  const scale = snapshot.settings.currencyScale;
  const currency = snapshot.settings.currency;
  const open = snapshot.accounts.filter((account) => !account.closedAt);
  const closed = snapshot.accounts.filter((account) => account.closedAt);
  const onBudget = open.filter((account) => account.onBudget);
  const offBudget = open.filter((account) => !account.onBudget);

  const money = (account: Account): string =>
    formatMoney(replica.document.accountBalance(account.id), currency, undefined, scale);

  function goView(id: string): void {
    setView(id as View);
    onNavigate?.();
  }

  function goAccount(id: string): void {
    selectAccount(id);
    onNavigate?.();
  }

  const accountItems = (accounts: readonly Account[]) =>
    accounts.map((account) => ({
      id: account.id,
      content: (
        <span className="flex w-full items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[12px] text-ink">{account.name}</span>
          <span
            className={
              account.closedAt
                ? "tnum shrink-0 text-[11px] text-faint"
                : "tnum shrink-0 text-[11px] text-muted"
            }
          >
            {money(account)}
          </span>
        </span>
      ),
    }));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2.5 px-1 pb-4 pt-5">
        <BudgetMark size="sm" />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold tracking-tight text-ink">
            {snapshot.meta.name}
          </p>
          <p className="text-[10px] text-faint">Suite Budget</p>
        </div>
      </div>

      <ListView
        label="Views"
        items={PRIMARY_VIEWS.map((destination) => {
          const Icon = destination.icon;
          return {
            id: destination.id,
            content: (
              <span className="flex items-center gap-2.5">
                <Icon size={15} />
                {destination.label}
              </span>
            ),
          };
        })}
        selectedId={view}
        onSelect={goView}
      />

      <div className="mt-4 flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-faint">On budget</p>
          <IconButton
            label="Add account"
            icon={<Plus size={14} />}
            onClick={() => setAccountDialog(true)}
          />
        </div>
        <div className="scroll mt-1 min-h-0 overflow-y-auto">
          {onBudget.length > 0 ? (
            <ListView
              label="On budget accounts"
              items={accountItems(onBudget)}
              selectedId={selectedAccountId}
              onSelect={goAccount}
            />
          ) : null}
          {offBudget.length > 0 ? (
            <div className="mt-3">
              <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-faint">
                Off budget
              </p>
              <ListView
                label="Off budget accounts"
                items={accountItems(offBudget)}
                selectedId={selectedAccountId}
                onSelect={goAccount}
              />
            </div>
          ) : null}
          {closed.length > 0 ? (
            <div className="mt-3">
              <button
                type="button"
                aria-expanded={showClosed}
                onClick={() => setShowClosed((value) => !value)}
                className="flex w-full items-center gap-2 px-2 text-[10px] font-semibold uppercase tracking-wider text-faint hover:text-muted"
              >
                <ChevronDown size={12} className={showClosed ? "" : "-rotate-90"} />
                Closed ({closed.length})
              </button>
              {showClosed ? (
                <ListView
                  label="Closed accounts"
                  items={accountItems(closed)}
                  selectedId={selectedAccountId}
                  onSelect={goAccount}
                />
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="mt-4 border-t border-line pt-2">
          <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-faint">
            Tools
          </p>
          <ListView
            label="Tools"
            items={TOOL_VIEWS.map((destination) => {
              const Icon = destination.icon;
              return {
                id: destination.id,
                content: (
                  <span className="flex items-center gap-2.5">
                    <Icon size={15} />
                    {destination.label}
                  </span>
                ),
              };
            })}
            selectedId={view}
            onSelect={goView}
          />
        </div>
      </div>

      <div className="space-y-2 border-t border-line p-3">
        <DropdownMenu
          trigger={
            <Button size="sm" className="w-full">
              <Download size={13} />
              Export
            </Button>
          }
          side="top"
          align="start"
          sideOffset={6}
          className="min-w-48"
        >
          <DropdownMenuItem label="Budget file (.budget)" onSelect={onExportBudget} />
          <DropdownMenuSeparator />
          <DropdownMenuItem label="Records (JSON)" onSelect={() => onExportRecords("json")} />
          <DropdownMenuItem label="Transactions (CSV)" onSelect={() => onExportRecords("csv")} />
          <DropdownMenuItem label="Transactions (QIF)" onSelect={() => onExportRecords("qif")} />
        </DropdownMenu>
        <Button size="sm" className="w-full" onClick={onCloseBudget}>
          All budgets
        </Button>
        <PrivacyLine className="px-1" />
      </div>
    </div>
  );
}

