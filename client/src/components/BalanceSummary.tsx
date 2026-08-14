import { Link } from "react-router-dom";

import type { GroupBalances, Member } from "@/api/client";

import { Amount, SignedAmount } from "@/components/Amount";
import { Avatar } from "@/components/Avatar";
import { useCountUp } from "@/lib/useCountUp";

interface BalanceSummaryProps {
  balances: GroupBalances | null;
  members: Member[];
  meId: number | null;
  groupId: number;
}

export function BalanceSummary({ balances, members, meId, groupId }: BalanceSummaryProps) {
  const mine = balances?.net.find((entry) => entry.user_id === meId)?.net_paise ?? 0;
  const animatedMine = useCountUp(mine);
  const settled = animatedMine === 0;

  const others = (balances?.net ?? [])
    .filter((entry) => entry.user_id !== meId && entry.net_paise !== 0)
    .map((entry) => ({
      entry,
      member: members.find((member) => member.id === entry.user_id),
    }))
    .filter((row) => row.member !== undefined);

  return (
    <section className="flex flex-col gap-3">
      <div className="card flex items-center justify-between p-4">
        <div className="flex flex-col gap-1">
          <span className="section-label">
            {settled ? "All settled" : animatedMine > 0 ? "You are owed" : "You owe"}
          </span>
          <SignedAmount paise={mine} className="text-[28px] font-semibold tracking-[-0.02em]" />
        </div>

        {!settled && (
          <Link to={`/groups/${groupId}/settle`} className="btn btn-primary">
            Settle up
          </Link>
        )}
      </div>

      {others.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {others.map(({ entry, member }) => (
            <li
              key={entry.user_id}
              className="card flex items-center gap-2 px-3 py-2"
              style={{ boxShadow: "none" }}
            >
              <Avatar member={member!} size={22} />
              <span className="text-[13px] text-text-secondary">
                {member!.display_name.split(/\s+/)[0]}
              </span>
              <span className="text-[13px]">
                {entry.net_paise > 0 ? (
                  <span className="tnum text-owed">
                    is owed <Amount paise={entry.net_paise} />
                  </span>
                ) : (
                  <span className="tnum text-owe">
                    owes <Amount paise={-entry.net_paise} />
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
