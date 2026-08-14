import { create } from "zustand";

import { api, ApiError, type User } from "@/api/client";

interface SessionState {
  user: User | null;
  /** "loading" only while the cookie is being checked on first paint. */
  status: "loading" | "ready";
  busy: boolean;
  error: string | null;
  bootstrap: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (email: string, password: string, displayName: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

export const useSession = create<SessionState>((set) => ({
  user: null,
  status: "loading",
  busy: false,
  error: null,

  bootstrap: async () => {
    try {
      set({ user: await api.me(), status: "ready" });
    } catch {
      // A 401 here is the normal signed-out case, not an error worth showing.
      set({ user: null, status: "ready" });
    }
  },

  signIn: async (email, password) => {
    set({ busy: true, error: null });
    try {
      set({ user: await api.login(email, password), busy: false });
      return true;
    } catch (error) {
      set({
        busy: false,
        error: error instanceof ApiError ? error.message : "Could not sign in",
      });
      return false;
    }
  },

  signUp: async (email, password, displayName) => {
    set({ busy: true, error: null });
    try {
      set({ user: await api.signup(email, password, displayName), busy: false });
      return true;
    } catch (error) {
      set({
        busy: false,
        error: error instanceof ApiError ? error.message : "Could not sign up",
      });
      return false;
    }
  },

  signOut: async () => {
    try {
      await api.logout();
    } finally {
      set({ user: null, error: null });
    }
  },

  clearError: () => set({ error: null }),
}));
