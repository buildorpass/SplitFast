import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import { GroupSwitcher } from "@/components/GroupSwitcher";
import { AuthScreen } from "@/screens/AuthScreen";
import { GroupScreen } from "@/screens/GroupScreen";
import { GroupsScreen } from "@/screens/GroupsScreen";
import { SettleScreen } from "@/screens/SettleScreen";
import { useSession } from "@/store/session";

/** True when a keystroke belongs to whatever the user is typing in. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

function focusCommandBar(): boolean {
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Add an expense"]');
  if (!input) return false;
  input.focus();
  return true;
}

export function App() {
  const { user, status, bootstrap } = useSession();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    setSwitcherOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Cmd+K, or Ctrl+K away from a Mac.
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSwitcherOpen((open) => !open);
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;

      // "/" or "a" jumps to the command bar.
      if (event.key === "/" || event.key.toLowerCase() === "a") {
        if (focusCommandBar()) event.preventDefault();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (status === "loading") {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <span className="text-text-tertiary">Loading…</span>
      </div>
    );
  }

  if (!user) return <AuthScreen />;

  return (
    <>
      <Routes>
        <Route path="/groups" element={<GroupsScreen />} />
        <Route path="/groups/:groupId" element={<GroupScreen />} />
        <Route path="/groups/:groupId/settle" element={<SettleScreen />} />
        <Route path="*" element={<Navigate to="/groups" replace />} />
      </Routes>
      <GroupSwitcher open={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </>
  );
}
