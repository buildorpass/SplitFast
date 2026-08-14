import { useEffect, useMemo, useRef, useState } from "react";

import type { Expense, ExpenseUpdate, Member } from "@/api/client";

import { Amount } from "@/components/Amount";
import { Avatar } from "@/components/Avatar";
import { SplitSelector } from "@/components/SplitSelector";
import { formatSpentAt } from "@/lib/date";
import { formatPaise, paiseToInputValue } from "@/lib/money";
import { parseExpense } from "@/lib/parse";

interface ExpenseRowProps {
  expense: Expense;
  members: Member[];
  meId: number | null;
  onSave: (expenseId: number, patch: ExpenseUpdate) => Promise<boolean>;
  onDelete: (expenseId: number) => void;
}

/** Shares within a paisa of each other could have come from an equal split. */
function looksEqual(expense: Expense): boolean {
  const shares = expense.splits.map((split) => split.share_paise);
  if (shares.length === 0) return false;
  return Math.max(...shares) - Math.min(...shares) <= 1;
}

export function ExpenseRow({ expense, members, meId, onSave, onDelete }: ExpenseRowProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [participantIds, setParticipantIds] = useState<number[]>([]);
  const [splitTouched, setSplitTouched] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const touchStartX = useRef<number | null>(null);

  const payer = members.find((member) => member.id === expense.paid_by);
  const myShare = expense.splits.find((split) => split.user_id === meId)?.share_paise ?? 0;
  const iPaid = expense.paid_by === meId;

  const parsed = useMemo(
    () => parseExpense(text, members, { meId: meId ?? undefined }),
    [text, members, meId],
  );

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const beginEdit = () => {
    setText(`${expense.title} ${paiseToInputValue(expense.amount_paise)}`);
    setParticipantIds(expense.splits.map((split) => split.user_id));
    setSplitTouched(false);
    setProblem(null);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setProblem(null);
  };

  const save = async () => {
    if (parsed.amountPaise === null) {
      setProblem("add an amount");
      return;
    }
    if (parsed.title === "") {
      setProblem("add a title");
      return;
    }

    const amountChanged = parsed.amountPaise !== expense.amount_paise;
    const patch: ExpenseUpdate = {
      title: parsed.title,
      amount_paise: parsed.amountPaise,
      ...(parsed.dateExplicit ? { spent_at: parsed.spentAt } : {}),
    };

    if (splitTouched) {
      if (participantIds.length === 0) {
        setProblem("keep at least one person in the split");
        return;
      }
      patch.split = { mode: "equal", participant_ids: participantIds };
    } else if (amountChanged) {
      if (!looksEqual(expense)) {
        // The server refuses to re-divide a hand-set split, and it is right to.
        setProblem("this expense has a custom split \u2014 tap the avatars to set it");
        return;
      }
      patch.split = {
        mode: "equal",
        participant_ids: expense.splits.map((split) => split.user_id),
      };
    }

    const saved = await onSave(expense.id, patch);
    if (saved) setEditing(false);
    else setProblem("could not save \u2014 the row was put back");
  };

  const toggle = (memberId: number) => {
    setSplitTouched(true);
    setParticipantIds((current) =>
      current.includes(memberId)
        ? current.filter((id) => id !== memberId)
        : members
            .filter((member) => current.includes(member.id) || member.id === memberId)
            .map((member) => member.id),
    );
  };

  if (editing) {
    return (
      <li className="card animate-fade flex flex-col gap-3 p-3">
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void save();
            } else if (event.key === "Escape") {
              event.preventDefault();
              cancelEdit();
            }
          }}
          className="field"
          aria-label="Edit expense"
          autoComplete="off"
          spellCheck={false}
        />
        <SplitSelector
          members={members}
          selectedIds={participantIds}
          onToggle={toggle}
          payerId={expense.paid_by}
        />
        {problem && <p className="text-[13px] text-owe">{problem}</p>}
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-primary" onClick={() => void save()}>
            Save
          </button>
          <button type="button" className="btn btn-ghost" onClick={cancelEdit}>
            Cancel
          </button>
          <span className="flex-1" />
          <button
            type="button"
            className="btn btn-ghost"
            style={{ color: "var(--color-owe)" }}
            onClick={() => {
              setEditing(false);
              onDelete(expense.id);
            }}
          >
            Delete
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="animate-enter relative overflow-hidden" style={{ borderRadius: 10 }}>
      {/* Revealed by a swipe on touch screens. */}
      <button
        type="button"
        onClick={() => onDelete(expense.id)}
        className="absolute inset-y-0 right-0 flex items-center px-4 text-[13px] font-medium"
        style={{
          backgroundColor: "rgba(248, 81, 73, 0.16)",
          color: "var(--color-owe)",
          opacity: swipeOffset < -8 ? 1 : 0,
          pointerEvents: swipeOffset < -8 ? "auto" : "none",
          transition: "opacity 140ms var(--ease-out-soft)",
        }}
        tabIndex={-1}
        aria-hidden={swipeOffset >= -8}
      >
        Delete
      </button>

      <div
        className="card card-interactive group flex w-full cursor-pointer items-center gap-3 p-3 text-left"
        role="button"
        tabIndex={0}
        onClick={beginEdit}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            beginEdit();
          }
        }}
        style={{
          transform: `translateX(${swipeOffset}px)`,
          transition: touchStartX.current === null ? "transform 140ms var(--ease-out-soft)" : "none",
        }}
        onTouchStart={(event) => {
          touchStartX.current = event.touches[0]?.clientX ?? null;
        }}
        onTouchMove={(event) => {
          if (touchStartX.current === null) return;
          const delta = (event.touches[0]?.clientX ?? 0) - touchStartX.current;
          setSwipeOffset(Math.max(-96, Math.min(0, delta)));
        }}
        onTouchEnd={() => {
          touchStartX.current = null;
          setSwipeOffset((offset) => (offset < -48 ? -88 : 0));
        }}
      >
        {payer && <Avatar member={payer} size={32} />}

        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-text">{expense.title}</span>
          <span className="block truncate text-[13px] text-text-tertiary">
            {iPaid ? "you paid" : `${payer?.display_name.split(/\s+/)[0] ?? "someone"} paid`}
            {" \u00b7 "}
            {formatSpentAt(expense.spent_at)}
            {" \u00b7 "}
            {expense.splits.length === 1 ? "1 person" : `${expense.splits.length} people`}
          </span>
        </span>

        <span className="flex flex-col items-end">
          <Amount paise={expense.amount_paise} className="font-medium text-text" />
          <span className="tnum text-[13px] text-text-tertiary">
            {iPaid
              ? `lent ${formatPaise(expense.amount_paise - myShare)}`
              : myShare > 0
                ? `your ${formatPaise(myShare)}`
                : "not you"}
          </span>
        </span>

        {/* Desktop: actions appear on hover. */}
        <span className="hidden opacity-0 transition-opacity duration-[140ms] group-hover:opacity-100 sm:inline-flex">
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 32, padding: "0 10px", color: "var(--color-owe)" }}
            onClick={(event) => {
              event.stopPropagation();
              onDelete(expense.id);
            }}
            aria-label={`Delete ${expense.title}`}
          >
            Delete
          </button>
        </span>
      </div>
    </li>
  );
}
