import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { SignedAmount } from "@/components/Amount";
import { useGroups } from "@/store/groups";

interface GroupSwitcherProps {
  open: boolean;
  onClose: () => void;
}

/** Cmd+K. Type to filter, arrows to move, Enter to switch. */
export function GroupSwitcher({ open, onClose }: GroupSwitcherProps) {
  const groups = useGroups((state) => state.groups);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = groups.filter((group) =>
    group.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    if (open) {
      setQuery("");
      setCursor(0);
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  if (!open) return null;

  const choose = (index: number) => {
    const group = matches[index];
    if (!group) return;
    onClose();
    navigate(`/groups/${group.id}`);
  };

  return (
    <div
      className="animate-fade fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
      style={{ backgroundColor: "rgba(3, 6, 10, 0.72)" }}
      onClick={onClose}
      role="presentation"
    >
      <div
        className="card w-full max-w-[480px] overflow-hidden p-0"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Switch group"
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setCursor((index) => Math.min(index + 1, matches.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setCursor((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter") {
              event.preventDefault();
              choose(cursor);
            } else if (event.key === "Escape") {
              event.preventDefault();
              onClose();
            }
          }}
          placeholder="Switch group"
          aria-label="Switch group"
          className="w-full border-0 bg-transparent px-4 py-3 outline-none"
          style={{ borderBottom: "1px solid var(--color-border)" }}
          autoComplete="off"
        />

        {matches.length === 0 ? (
          <p className="px-4 py-6 text-center text-text-tertiary">No group matches that.</p>
        ) : (
          <ul className="max-h-[46vh] overflow-y-auto py-1">
            {matches.map((group, index) => (
              <li key={group.id}>
                <button
                  type="button"
                  onMouseEnter={() => setCursor(index)}
                  onClick={() => choose(index)}
                  className="flex w-full items-center gap-3 px-4 py-2 text-left"
                  style={{
                    backgroundColor:
                      index === cursor ? "var(--color-elevated-2)" : "transparent",
                  }}
                >
                  <span aria-hidden="true">{group.emoji}</span>
                  <span className="min-w-0 flex-1 truncate">{group.name}</span>
                  <SignedAmount paise={group.net_balance_paise} animate={false} className="text-[13px]" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
