import { forwardRef, useMemo, useState } from "react";

import type { Member } from "@/api/client";

import { ParseChips } from "@/components/ParseChips";
import { SplitSelector } from "@/components/SplitSelector";
import { parseExpense, type ParsedExpense } from "@/lib/parse";
import type { ExpenseDraftInput } from "@/store/workspace";

interface CommandBarProps {
  members: Member[];
  meId: number | null;
  onSubmit: (draft: ExpenseDraftInput) => void;
}

/**
 * The one input the app is built around.
 *
 * Parsing happens on every keystroke, on the client, and the result is shown as
 * chips underneath. Enter submits.
 */
export const CommandBar = forwardRef<HTMLInputElement, CommandBarProps>(function CommandBar(
  { members, meId, onSubmit },
  ref,
) {
  const [text, setText] = useState("");
  const [showHint, setShowHint] = useState(false);
  // Set only when the split row has been touched, so typing keeps control.
  const [overrideIds, setOverrideIds] = useState<number[] | null>(null);

  const parsed: ParsedExpense = useMemo(
    () => parseExpense(text, members, { meId: meId ?? undefined }),
    [text, members, meId],
  );

  const participantIds = overrideIds ?? parsed.participantIds;
  const canSubmit = parsed.canSubmit && participantIds.length > 0;

  const reset = () => {
    setText("");
    setShowHint(false);
    setOverrideIds(null);
  };

  const submit = () => {
    if (!canSubmit || parsed.amountPaise === null || parsed.payerId === null) {
      // Keep focus and say what is missing rather than silently doing nothing.
      setShowHint(true);
      return;
    }
    onSubmit({
      raw: text,
      title: parsed.title,
      amountPaise: parsed.amountPaise,
      payerId: parsed.payerId,
      participantIds,
      spentAt: parsed.spentAt,
    });
    reset();
  };

  const toggle = (memberId: number) => {
    const current = overrideIds ?? parsed.participantIds;
    setOverrideIds(
      current.includes(memberId)
        ? current.filter((id) => id !== memberId)
        : members.filter((member) => current.includes(member.id) || member.id === memberId).map(
            (member) => member.id,
          ),
    );
  };

  const hint = showHint ? (parsed.hint ?? "add someone to split with") : null;
  const splitTouched = overrideIds !== null || parsed.participantsExplicit;

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={ref}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setShowHint(false);
          if (event.target.value === "") setOverrideIds(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            reset();
          }
        }}
        className="field text-[16px]"
        style={{ minHeight: 48 }}
        placeholder="Dinner 1200 with Rahul, Priya"
        aria-label="Add an expense"
        aria-describedby={hint ? "command-bar-hint" : undefined}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
      />

      {hint && (
        <p id="command-bar-hint" className="animate-fade text-[13px] text-owe">
          {hint}
        </p>
      )}

      {text.trim() !== "" && (
        <>
          <ParseChips parsed={parsed} members={members} meId={meId} />
          {splitTouched && members.length > 1 && (
            <SplitSelector
              members={members}
              selectedIds={participantIds}
              onToggle={toggle}
              payerId={parsed.payerId}
            />
          )}
        </>
      )}
    </div>
  );
});
