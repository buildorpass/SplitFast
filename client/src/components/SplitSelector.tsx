import type { Member } from "@/api/client";

import { Avatar } from "@/components/Avatar";

interface SplitSelectorProps {
  members: Member[];
  selectedIds: number[];
  onToggle: (memberId: number) => void;
  payerId?: number | null;
  label?: string;
}

/**
 * Tap an avatar to include or exclude someone. No checkboxes: an excluded
 * avatar drops to 40% opacity and desaturates, which is the whole affordance.
 */
export function SplitSelector({
  members,
  selectedIds,
  onToggle,
  payerId = null,
  label = "Split between",
}: SplitSelectorProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="section-label mr-1">{label}</span>
      {members.map((member) => {
        const included = selectedIds.includes(member.id);
        return (
          <button
            key={member.id}
            type="button"
            onClick={() => onToggle(member.id)}
            aria-pressed={included}
            aria-label={`${member.display_name}${included ? " included" : " excluded"}`}
            className="relative rounded-full"
            style={{ minWidth: 32, minHeight: 32, padding: 2 }}
          >
            <Avatar member={member} size={28} excluded={!included} title="" />
            {payerId === member.id && (
              // A quiet dot marks who paid, so the payer is visible without a
              // second control.
              <span
                aria-hidden="true"
                className="absolute rounded-full"
                style={{
                  width: 6,
                  height: 6,
                  right: 1,
                  bottom: 1,
                  backgroundColor: "var(--color-accent)",
                  border: "1px solid var(--color-bg)",
                }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
