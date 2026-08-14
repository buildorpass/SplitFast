import { create } from "zustand";

import { api, ApiError, type Group } from "@/api/client";

interface GroupsState {
  groups: Group[];
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
  create: (name: string, emoji: string) => Promise<Group | null>;
  join: (inviteCode: string) => Promise<Group | null>;
  /** Keeps a group card's headline number in step with the group screen. */
  setNetBalance: (groupId: number, netPaise: number) => void;
  clearError: () => void;
}

export const useGroups = create<GroupsState>((set, get) => ({
  groups: [],
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null });
    try {
      set({ groups: await api.listGroups(), loading: false });
    } catch (error) {
      set({
        loading: false,
        error: error instanceof ApiError ? error.message : "Could not load groups",
      });
    }
  },

  create: async (name, emoji) => {
    set({ error: null });
    try {
      const group = await api.createGroup(name, emoji);
      set({ groups: [group, ...get().groups] });
      return group;
    } catch (error) {
      set({ error: error instanceof ApiError ? error.message : "Could not create the group" });
      return null;
    }
  },

  join: async (inviteCode) => {
    set({ error: null });
    try {
      const group = await api.joinGroup(inviteCode);
      const existing = get().groups.filter((candidate) => candidate.id !== group.id);
      set({ groups: [group, ...existing] });
      return group;
    } catch (error) {
      set({ error: error instanceof ApiError ? error.message : "Could not join that group" });
      return null;
    }
  },

  setNetBalance: (groupId, netPaise) =>
    set({
      groups: get().groups.map((group) =>
        group.id === groupId ? { ...group, net_balance_paise: netPaise } : group,
      ),
    }),

  clearError: () => set({ error: null }),
}));
