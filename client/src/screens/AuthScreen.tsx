import { useState } from "react";

import { useSession } from "@/store/session";

/** One screen that toggles between signing in and signing up. */
export function AuthScreen() {
  const { signIn, signUp, busy, error, clearError } = useSession();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");

  const signingUp = mode === "up";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (signingUp) await signUp(email, password, displayName);
    else await signIn(email, password);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center px-6 py-12">
      <div className="mb-8">
        <h1 className="page-title mb-2">SplitFast</h1>
        <p className="text-text-secondary">
          {signingUp
            ? "Make an account and start a group."
            : "Type an expense, press Enter, done."}
        </p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3">
        {signingUp && (
          <label className="flex flex-col gap-2">
            <span className="section-label">Name</span>
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className="field"
              placeholder="Alice Kapoor"
              autoComplete="name"
              required
            />
          </label>
        )}

        <label className="flex flex-col gap-2">
          <span className="section-label">Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="field"
            placeholder="you@example.com"
            autoComplete="email"
            required
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="section-label">Password</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="field"
            placeholder={signingUp ? "at least 8 characters" : ""}
            autoComplete={signingUp ? "new-password" : "current-password"}
            minLength={8}
            required
          />
        </label>

        {error && (
          <p className="animate-fade text-[13px] text-owe" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="btn btn-primary mt-1" disabled={busy}>
          {busy ? "One moment" : signingUp ? "Create account" : "Sign in"}
        </button>
      </form>

      <p className="mt-6 text-[13px] text-text-tertiary">
        {signingUp ? "Already have an account?" : "New here?"}{" "}
        <button
          type="button"
          className="underline"
          style={{ color: "var(--color-text-secondary)" }}
          onClick={() => {
            setMode(signingUp ? "in" : "up");
            clearError();
          }}
        >
          {signingUp ? "Sign in" : "Create an account"}
        </button>
      </p>
    </main>
  );
}
