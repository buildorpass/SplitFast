import type { ReactNode } from "react";

interface EmptyStateProps {
  icon: string;
  title: string;
  body: string;
  /** Every empty state offers exactly one clear next action. */
  action?: ReactNode;
}

export function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="animate-fade flex flex-col items-center px-6 py-12 text-center">
      <div
        className="mb-4 flex items-center justify-center rounded-full text-2xl select-none"
        style={{
          width: 56,
          height: 56,
          backgroundColor: "var(--color-elevated)",
          border: "1px solid var(--color-border)",
        }}
        aria-hidden="true"
      >
        {icon}
      </div>
      <p className="mb-2 text-[17px] font-semibold text-text">{title}</p>
      <p className="mb-6 max-w-[42ch] text-text-secondary">{body}</p>
      {action}
    </div>
  );
}
