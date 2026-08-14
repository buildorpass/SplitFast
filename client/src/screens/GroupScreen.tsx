import { useEffect, useRef } from "react";
import { Link, useParams } from "react-router-dom";

import { BalanceSummary } from "@/components/BalanceSummary";
import { CommandBar } from "@/components/CommandBar";
import { DraftRow } from "@/components/DraftRow";
import { EmptyState } from "@/components/EmptyState";
import { ExpenseRow } from "@/components/ExpenseRow";
import { useGroups } from "@/store/groups";
import { useSession } from "@/store/session";
import { syncGroupCardBalance, useWorkspace } from "@/store/workspace";

/** Where 90% of the time goes: command bar, balances, timeline. */
export function GroupScreen() {
  const { groupId: groupIdParam } = useParams<{ groupId: string }>();
  const groupId = Number(groupIdParam);

  const me = useSession((state) => state.user);
  const meId = me?.id ?? null;

  const {
    group,
    expenses,
    balances,
    drafts,
    loading,
    error,
    load,
    submit,
    retryDraft,
    discardDraft,
    edit,
    remove,
    clearError,
  } = useWorkspace();

  const groupsLoaded = useGroups((state) => state.groups.length > 0);
  const loadGroups = useGroups((state) => state.load);

  const commandBarRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (Number.isFinite(groupId)) void load(groupId);
  }, [groupId, load]);

  // Cmd+K needs the group list even when the user landed here directly.
  useEffect(() => {
    if (!groupsLoaded) void loadGroups();
  }, [groupsLoaded, loadGroups]);

  // Autofocus on mount: typing is the primary action here.
  useEffect(() => {
    commandBarRef.current?.focus();
  }, [groupId]);

  // Keep the group card's headline number in step with this screen.
  useEffect(() => {
    syncGroupCardBalance(meId);
  }, [balances, meId]);

  const members = group?.members ?? [];

  if (loading && group === null) {
    return (
      <main className="mx-auto w-full max-w-[720px] px-4 py-8 sm:px-6">
        <p className="text-text-tertiary">Loading…</p>
      </main>
    );
  }

  if (group === null) {
    return (
      <main className="mx-auto w-full max-w-[720px] px-4 py-8 sm:px-6">
        <EmptyState
          icon={"\u{1F50D}"}
          title="This group is not here"
          body={error ?? "It may have been deleted, or you may not be a member."}
          action={
            <Link to="/groups" className="btn btn-primary">
              Back to groups
            </Link>
          }
        />
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[720px] px-4 pt-6 pb-32 sm:px-6 sm:pb-8">
      <header className="mb-4 flex items-center gap-3">
        <Link to="/groups" className="btn btn-ghost" style={{ padding: "0 10px" }}>
          &larr;
        </Link>
        <span className="text-[22px] leading-none select-none" aria-hidden="true">
          {group.emoji}
        </span>
        <h1 className="page-title min-w-0 flex-1 truncate">{group.name}</h1>
        <span
          className="tnum hidden text-[13px] text-text-tertiary sm:inline"
          title="Share this code so someone can join"
        >
          {group.invite_code}
        </span>
      </header>

      {/* One instance only, so the focus ref and the "/" shortcut always find
          it. Pinned to the top on desktop, above the keyboard on mobile. */}
      <div className="command-bar-shell">
        <CommandBar ref={commandBarRef} members={members} meId={meId} onSubmit={submit} />
      </div>

      <div className="mb-6">
        <BalanceSummary
          balances={balances}
          members={members}
          meId={meId}
          groupId={group.id}
        />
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

      <section>
        <h2 className="section-label mb-3">Expenses</h2>

        {drafts.length === 0 && expenses.length === 0 ? (
          <EmptyState
            icon={"\u26A1"}
            title="Nothing here yet"
            body={
              members.length === 1
                ? `Share the code ${group.invite_code} to get people in, then type "Dinner 1200" and press Enter.`
                : 'Type something like "Dinner 1200 with Rahul" and press Enter.'
            }
            action={
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => commandBarRef.current?.focus()}
              >
                Add the first expense
              </button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {drafts.map((draft) => (
              <DraftRow
                key={draft.tempId}
                draft={draft}
                members={members}
                meId={meId}
                onRetry={retryDraft}
                onDiscard={discardDraft}
              />
            ))}
            {expenses.map((expense) => (
              <ExpenseRow
                key={expense.id}
                expense={expense}
                members={members}
                meId={meId}
                onSave={edit}
                onDelete={remove}
              />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
