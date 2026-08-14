import type { Member } from "@/api/client";

import { Amount } from "@/components/Amount";
import { Avatar } from "@/components/Avatar";
import { formatSpentAt } from "@/lib/date";
import type { Draft } from "@/store/workspace";

interface DraftRowProps {
  draft: Draft;
  members: Member[];
  meId: number | null;
  onRetry: (tempId: number) => void;
  onDiscard: (tempId: number) => void;
}

/**
 * An expense that is still in flight, or one that failed.
 *
 * A failure does not make the row vanish: it stays, marked unsaved, with a
 * retry. That is the visible rollback.
 */
export function DraftRow({ draft, members, meId, onRetry, onDiscard }: DraftRowProps) {
  const payer = members.find((member) => member.id === draft.payerId);
  const failed = draft.status === "failed";

  return (
    <li
      className="animate-enter card flex items-center gap-3 p-3"
      style={
        failed
          ? {
              borderColor: "rgba(248, 81, 73, 0.4)",
              backgroundColor: "rgba(248, 81, 73, 0.06)",
            }
          : { opacity: 0.6 }
      }
      aria-live="polite"
    >
      {payer && <Avatar member={payer} size={32} />}

      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-text">{draft.title}</span>
        <span className="block truncate text-[13px]">
          {failed ? (
            <span className="text-owe">{draft.error ?? "not saved"}</span>
          ) : (
            <span className="text-text-tertiary">
              saving{" \u00b7 "}
              {draft.payerId === meId ? "you paid" : `${payer?.display_name ?? "someone"} paid`}
              {" \u00b7 "}
              {formatSpentAt(draft.spentAt)}
            </span>
          )}
        </span>
      </span>

      <Amount paise={draft.amountPaise} className="font-medium text-text" />

      {failed && (
        <span className="flex items-center gap-1">
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 32, padding: "0 10px" }}
            onClick={() => onRetry(draft.tempId)}
          >
            Retry
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 32, padding: "0 10px" }}
            onClick={() => onDiscard(draft.tempId)}
            aria-label="Discard this unsaved expense"
          >
            Discard
          </button>
        </span>
      )}
    </li>
  );
}
