import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { SignedAmount } from "@/components/Amount";
import { AvatarStack } from "@/components/Avatar";
import { EmptyState } from "@/components/EmptyState";
import { useGroups } from "@/store/groups";
import { useSession } from "@/store/session";

const EMOJI_CHOICES = ["\u{1F9FE}", "\u{1F334}", "\u{1F3E0}", "\u{1F37D}", "\u{1F697}", "\u{2708}"];

export function GroupsScreen() {
  const { groups, loading, error, load, create, join, clearError } = useGroups();
  const signOut = useSession((state) => state.signOut);
  const user = useSession((state) => state.user);

  const [panel, setPanel] = useState<"none" | "create" | "join">("none");
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(EMOJI_CHOICES[0]!);
  const [code, setCode] = useState("");

  useEffect(() => {
    void load();
  }, [load]);

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim() === "") return;
    const created = await create(name.trim(), emoji);
    if (created) {
      setName("");
      setPanel("none");
    }
  };

  const submitJoin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (code.trim() === "") return;
    const joined = await join(code.trim());
    if (joined) {
      setCode("");
      setPanel("none");
    }
  };

  return (
    <main className="mx-auto w-full max-w-[720px] px-4 py-8 sm:px-6">
      <header className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Groups</h1>
          {user && <p className="text-text-tertiary">{user.display_name}</p>}
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>
          Sign out
        </button>
      </header>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={panel === "create" ? "btn" : "btn btn-primary"}
          onClick={() => {
            clearError();
            setPanel(panel === "create" ? "none" : "create");
          }}
        >
          New group
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            clearError();
            setPanel(panel === "join" ? "none" : "join");
          }}
        >
          Join with a code
        </button>
      </div>

      {panel === "create" && (
        <form onSubmit={submitCreate} className="card animate-enter mb-6 flex flex-col gap-3 p-4">
          <span className="section-label">Name this group</span>
          <div className="flex flex-wrap items-center gap-2">
            {EMOJI_CHOICES.map((choice) => (
              <button
                key={choice}
                type="button"
                onClick={() => setEmoji(choice)}
                aria-label={`Use ${choice}`}
                aria-pressed={emoji === choice}
                className="flex items-center justify-center rounded-[8px] text-[18px]"
                style={{
                  width: 40,
                  height: 40,
                  backgroundColor:
                    emoji === choice ? "var(--color-elevated-2)" : "transparent",
                  border: `1px solid ${
                    emoji === choice ? "var(--color-border-strong)" : "var(--color-border)"
                  }`,
                }}
              >
                {choice}
              </button>
            ))}
          </div>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="field"
            placeholder="Goa Trip"
            aria-label="Group name"
            autoFocus
          />
          <div className="flex items-center gap-2">
            <button type="submit" className="btn btn-primary" disabled={name.trim() === ""}>
              Create
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setPanel("none")}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {panel === "join" && (
        <form onSubmit={submitJoin} className="card animate-enter mb-6 flex flex-col gap-3 p-4">
          <span className="section-label">Invite code</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            className="field tnum"
            placeholder="ABC234"
            aria-label="Invite code"
            maxLength={16}
            autoFocus
            style={{ letterSpacing: "0.08em" }}
          />
          <div className="flex items-center gap-2">
            <button type="submit" className="btn btn-primary" disabled={code.trim() === ""}>
              Join
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setPanel("none")}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="animate-fade mb-4 text-[13px] text-owe" role="alert">
          {error}
        </p>
      )}

      {loading && groups.length === 0 && <p className="text-text-tertiary">Loading groups…</p>}

      {!loading && groups.length === 0 ? (
        <EmptyState
          icon={"\u{1F9FE}"}
          title="No groups yet"
          body="A group is where expenses live. Make one for the trip, the flat, or the people you keep splitting dinner with."
          action={
            <button type="button" className="btn btn-primary" onClick={() => setPanel("create")}>
              Create your first group
            </button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {groups.map((group) => (
            <li key={group.id} className="animate-enter">
              <Link
                to={`/groups/${group.id}`}
                className="card card-interactive flex items-center gap-4 p-4"
              >
                <span className="text-[26px] leading-none select-none" aria-hidden="true">
                  {group.emoji}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-semibold">{group.name}</span>
                  <span className="mt-2 flex items-center gap-2">
                    <AvatarStack members={group.members} />
                    <span className="text-[13px] text-text-tertiary">
                      {group.members.length === 1
                        ? "just you"
                        : `${group.members.length} people`}
                    </span>
                  </span>
                </span>

                <span className="flex flex-col items-end gap-1">
                  <span className="section-label">
                    {group.net_balance_paise === 0
                      ? "settled"
                      : group.net_balance_paise > 0
                        ? "owed to you"
                        : "you owe"}
                  </span>
                  <SignedAmount
                    paise={group.net_balance_paise}
                    className="text-[22px] font-semibold tracking-[-0.02em]"
                  />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
