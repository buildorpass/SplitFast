import type { Member } from "@/api/client";

function initials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

interface AvatarProps {
  member: Pick<Member, "display_name" | "avatar_color">;
  size?: number;
  excluded?: boolean;
  title?: string;
}

export function Avatar({ member, size = 28, excluded = false, title }: AvatarProps) {
  return (
    <span
      title={title ?? member.display_name}
      aria-hidden={title === undefined ? undefined : true}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-medium select-none ${
        excluded ? "avatar-excluded" : ""
      }`}
      style={{
        width: size,
        height: size,
        // The stored colour tints a translucent fill, so avatars sit on the
        // surface rather than shouting off it.
        backgroundColor: `${member.avatar_color}22`,
        color: member.avatar_color,
        border: `1px solid ${member.avatar_color}55`,
        fontSize: Math.max(10, Math.round(size * 0.38)),
        transition: "opacity 140ms var(--ease-out-soft), filter 140ms var(--ease-out-soft)",
      }}
    >
      {initials(member.display_name)}
    </span>
  );
}

interface AvatarStackProps {
  members: Member[];
  max?: number;
  size?: number;
}

/** Overlapping avatars for a group card. */
export function AvatarStack({ members, max = 5, size = 26 }: AvatarStackProps) {
  const shown = members.slice(0, max);
  const overflow = members.length - shown.length;

  return (
    <span className="flex items-center">
      {shown.map((member, index) => (
        <span key={member.id} style={{ marginLeft: index === 0 ? 0 : -8 }}>
          <Avatar member={member} size={size} />
        </span>
      ))}
      {overflow > 0 && (
        <span
          className="tnum inline-flex items-center justify-center rounded-full text-text-tertiary"
          style={{
            width: size,
            height: size,
            marginLeft: -8,
            fontSize: Math.max(10, Math.round(size * 0.36)),
            backgroundColor: "var(--color-elevated-2)",
            border: "1px solid var(--color-border)",
          }}
        >
          +{overflow}
        </span>
      )}
    </span>
  );
}
