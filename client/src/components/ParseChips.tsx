import type { Member } from "@/api/client";

import { formatSpentAt } from "@/lib/date";
import { formatPaise } from "@/lib/money";
import type { ParsedExpense } from "@/lib/parse";

interface ParseChipsProps {
  parsed: ParsedExpense;
  members: Member[];
  meId: number | null;
}

type Tone = "neutral" | "accent" | "warn";

function Chip({ children, tone = "neutral" }: { children: React.ReactNode; tone?: Tone }) {
  const palette: Record<Tone, { background: string; color: string; border: string }> = {
    neutral: {
      background: "var(--color-elevated-2)",
      color: "var(--color-text-secondary)",
      border: "var(--color-border)",
    },
    accent: {
      background: "rgba(79, 140, 255, 0.12)",
      color: "#9dc0ff",
      border: "rgba(79, 140, 255, 0.28)",
    },
    warn: {
      background: "rgba(248, 81, 73, 0.10)",
      color: "#ff9d97",
      border: "rgba(248, 81, 73, 0.28)",
    },
  };
  const { background, color, border } = palette[tone];

  return (
    <span
      className="animate-fade inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] whitespace-nowrap"
      style={{ backgroundColor: background, color, border: `1px solid ${border}` }}
    >
      {children}
    </span>
  );
}

/** The live read-out of what the command bar understood. */
export function ParseChips({ parsed, members, meId }: ParseChipsProps) {
  const nameOf = (id: number): string => {
    if (id === meId) return "you";
    return members.find((member) => member.id === id)?.display_name.split(/\s+/)[0] ?? "someone";
  };

  const chips: React.ReactNode[] = [];

  if (parsed.amountPaise !== null) {
    chips.push(
      <Chip key="amount" tone="accent">
        <span className="tnum">{formatPaise(parsed.amountPaise)}</span>
      </Chip>,
    );
  }

  if (parsed.title !== "") {
    chips.push(<Chip key="title">{parsed.title}</Chip>);
  }

  if (parsed.payerId !== null) {
    chips.push(<Chip key="payer">paid by {nameOf(parsed.payerId)}</Chip>);
  }

  if (parsed.participantIds.length > 0) {
    const everyone = parsed.participantIds.length === members.length;
    chips.push(
      <Chip key="split">
        {everyone
          ? `split all ${members.length}`
          : `split ${parsed.participantIds.map(nameOf).join(", ")}`}
      </Chip>,
    );
  }

  if (parsed.dateExplicit) {
    chips.push(<Chip key="date">{formatSpentAt(parsed.spentAt)}</Chip>);
  }

  for (const name of parsed.unknownNames) {
    chips.push(
      <Chip key={`unknown-${name}`} tone="warn">
        {name} &mdash; not in group, invite?
      </Chip>,
    );
  }

  for (const ambiguous of parsed.ambiguousNames) {
    const candidates = ambiguous.candidateIds
      .map((id) => members.find((member) => member.id === id)?.display_name ?? "")
      .filter(Boolean)
      .join(" or ");
    chips.push(
      <Chip key={`ambiguous-${ambiguous.token}`} tone="warn">
        which {ambiguous.token}? {candidates}
      </Chip>,
    );
  }

  if (chips.length === 0) return null;

  return <div className="flex flex-wrap items-center gap-2">{chips}</div>;
}
