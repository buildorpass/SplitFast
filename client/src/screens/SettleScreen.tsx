import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Amount } from "@/components/Amount";
import { Avatar } from "@/components/Avatar";
import { EmptyState } from "@/components/EmptyState";
import { useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";

export function SettleScreen() {
  const { groupId: groupIdParam } = useParams<{ groupId: string }>();
  const groupId = Number(groupIdParam);

  const meId = useSession((state) => state.user?.id ?? null);
  const { group, balances, loading, error, load, settle, clearError } = useWorkspace();

  // Simplified is the default; raw pairwise sits behind this toggle.
  const [showRaw, setShowRaw] = useState(false);
  const [settling, setSettling] = useState<string | null>(null);

  useEffect(() => {
    if (Number.isFinite(groupId)) void load(groupId);
  }, [groupId, load]);

  const members = group?.members ?? [];
  const transfers = (showRaw ? balances?.pairwise : balances?.simplified) ?? [];
  const nameOf = (id: number) =>
    members.find((member) => member.id === id)?.display_name ?? "someone";

  const record = async (fromUser: number, toUser: number, amountPaise: number) => {
    const key = `${fromUser}-${toUser}-${amountPaise}`;
    setSettling(key);
    await settle(fromUser, toUser, amountPaise);
    setSettling(null);
  };

  if (loading && balances === null) {
    return (
      <main className="mx-auto w-full max-w-[720px] px-4 py-8 sm:px-6">
        <p className="text-text-tertiary">Loading…</p>
      </main>
    );
  }

  const savedTransfers = (balances?.pairwise.length ?? 0) - (balances?.simplified.length ?? 0);

  return (
    <main className="mx-auto w-full max-w-[720px] px-4 py-6 sm:px-6">
      <header className="mb-6 flex items-center gap-3">
        <Link
          to={`/groups/${groupId}`}
          className="btn btn-ghost"
          style={{ padding: "0 10px" }}
          aria-label="Back to the group"
        >
          &larr;
        </Link>
        <h1 className="page-title min-w-0 flex-1 truncate">Settle up</h1>
      </header>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-text-secondary">
          {showRaw
            ? "Every debt exactly as it was incurred."
            : savedTransfers > 0
              ? `The fewest payments that clear the group — ${savedTransfers} fewer than paying everyone back directly.`
              : "The fewest payments that clear the group."}
        </p>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setShowRaw((current) => !current)}
          aria-pressed={showRaw}
        >
          {showRaw ? "Show simplified" : "Show raw pairwise"}
        </button>
      </div>

      {error && (
        <div
          className="animate-fade card mb-4 flex items-center gap-3 p-3"
          role="alert"
          style={{ borderColor: "rgba(248, 81, 73, 0.4)" }}
        >
          <span className="flex-1 text-[13px] text-owe">{error}</span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 32, padding: "0 10px" }}
            onClick={clearError}
          >
            Dismiss
          </button>
        </div>
      )}

      {transfers.length === 0 ? (
        <EmptyState
          icon={"\u2713"}
          title="Everyone is square"
          body="No money needs to move. Add an expense and this list fills itself in."
          action={
            <Link to={`/groups/${groupId}`} className="btn btn-primary">
              Back to the group
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {transfers.map((transfer) => {
            const key = `${transfer.from_user}-${transfer.to_user}-${transfer.amount_paise}`;
            const from = members.find((member) => member.id === transfer.from_user);
            const to = members.find((member) => member.id === transfer.to_user);
            const mine = transfer.from_user === meId || transfer.to_user === meId;

            return (
              <li key={key} className="animate-enter">
                <div className="card flex items-center gap-3 p-3">
                  {from && <Avatar member={from} size={30} />}
                  <span className="text-text-tertiary" aria-hidden="true">
                    &rarr;
                  </span>
                  {to && <Avatar member={to} size={30} />}

                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      <span className={mine ? "font-medium text-text" : "text-text-secondary"}>
                        {transfer.from_user === meId ? "You" : nameOf(transfer.from_user)}
                      </span>
                      <span className="text-text-tertiary"> pay </span>
                      <span className={mine ? "font-medium text-text" : "text-text-secondary"}>
                        {transfer.to_user === meId ? "you" : nameOf(transfer.to_user)}
                      </span>
                    </span>
                  </span>

                  <Amount paise={transfer.amount_paise} className="font-medium" />

                  <button
                    type="button"
                    className={mine ? "btn btn-primary" : "btn"}
                    style={{ minHeight: 36 }}
                    disabled={settling !== null}
                    onClick={() =>
                      void record(
                        transfer.from_user,
                        transfer.to_user,
                        transfer.amount_paise,
                      )
                    }
                  >
                    {settling === key ? "Recording" : "Settled"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
