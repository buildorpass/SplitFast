import { create } from "zustand";

import {
  api,
  ApiError,
  type Expense,
  type ExpenseUpdate,
  type Group,
  type GroupBalances,
  type SplitInput,
} from "@/api/client";
import { useGroups } from "@/store/groups";

/** An expense on its way to the server, shown before the response arrives. */
export interface Draft {
  tempId: number;
  raw: string;
  title: string;
  amountPaise: number;
  payerId: number;
  participantIds: number[];
  spentAt: string;
  status: "saving" | "failed";
  error: string | null;
}

export interface ExpenseDraftInput {
  raw: string;
  title: string;
  amountPaise: number;
  payerId: number;
  participantIds: number[];
  spentAt: string;
}

interface WorkspaceState {
  groupId: number | null;
  group: Group | null;
  expenses: Expense[];
  balances: GroupBalances | null;
  drafts: Draft[];
  loading: boolean;
  error: string | null;

  load: (groupId: number) => Promise<void>;
  refreshBalances: () => Promise<void>;
  submit: (input: ExpenseDraftInput) => Promise<void>;
  retryDraft: (tempId: number) => Promise<void>;
  discardDraft: (tempId: number) => void;
  edit: (expenseId: number, patch: ExpenseUpdate) => Promise<boolean>;
  remove: (expenseId: number) => Promise<void>;
  settle: (fromUser: number, toUser: number, amountPaise: number) => Promise<void>;
  clearError: () => void;
}

let nextTempId = 1;

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  groupId: null,
  group: null,
  expenses: [],
  balances: null,
  drafts: [],
  loading: false,
  error: null,

  load: async (groupId) => {
    // Drop another group's rows immediately so nothing stale flashes.
    const switching = get().groupId !== groupId;
    set({
      groupId,
      loading: true,
      error: null,
      ...(switching ? { group: null, expenses: [], balances: null, drafts: [] } : {}),
    });

    try {
      const [group, expenses, balances] = await Promise.all([
        api.getGroup(groupId),
        api.listExpenses(groupId),
        api.getBalances(groupId),
      ]);
      // A slower response for a group the user already navigated away from
      // must not overwrite the current one.
      if (get().groupId !== groupId) return;
      set({ group, expenses, balances, loading: false });
    } catch (error) {
      if (get().groupId !== groupId) return;
      set({ loading: false, error: messageOf(error, "Could not load this group") });
    }
  },

  refreshBalances: async () => {
    const { groupId } = get();
    if (groupId === null) return;
    try {
      const balances = await api.getBalances(groupId);
      if (get().groupId !== groupId) return;
      set({ balances });
    } catch {
      // Balances are a read; a failure here should not disturb the timeline.
    }
  },

  submit: async (input) => {
    const draft: Draft = {
      tempId: nextTempId++,
      ...input,
      status: "saving",
      error: null,
    };
    // Optimistic: the row is on screen before the request goes out.
    set({ drafts: [draft, ...get().drafts] });
    await postDraft(draft, set, get);
  },

  retryDraft: async (tempId) => {
    const draft = get().drafts.find((candidate) => candidate.tempId === tempId);
    if (!draft) return;
    set({
      drafts: get().drafts.map((candidate) =>
        candidate.tempId === tempId
          ? { ...candidate, status: "saving", error: null }
          : candidate,
      ),
    });
    await postDraft(draft, set, get);
  },

  discardDraft: (tempId) =>
    set({ drafts: get().drafts.filter((candidate) => candidate.tempId !== tempId) }),

  edit: async (expenseId, patch) => {
    const { groupId, expenses } = get();
    if (groupId === null) return false;

    const index = expenses.findIndex((expense) => expense.id === expenseId);
    if (index === -1) return false;
    const previous = expenses[index]!;

    // Optimistic: show the new values, then reconcile with the response.
    const optimistic = [...expenses];
    optimistic[index] = {
      ...previous,
      ...(patch.title !== undefined && patch.title !== null ? { title: patch.title } : {}),
      ...(patch.amount_paise !== undefined && patch.amount_paise !== null
        ? { amount_paise: patch.amount_paise }
        : {}),
      ...(patch.spent_at !== undefined && patch.spent_at !== null
        ? { spent_at: patch.spent_at }
        : {}),
      ...(patch.paid_by !== undefined && patch.paid_by !== null
        ? { paid_by: patch.paid_by }
        : {}),
    };
    set({ expenses: optimistic, error: null });

    try {
      const saved = await api.updateExpense(groupId, expenseId, patch);
      set({
        expenses: get().expenses.map((expense) =>
          expense.id === expenseId ? saved : expense,
        ),
      });
      await get().refreshBalances();
      return true;
    } catch (error) {
      // Roll the row back to exactly what the server still holds.
      set({
        expenses: get().expenses.map((expense) =>
          expense.id === expenseId ? previous : expense,
        ),
        error: messageOf(error, "Could not save that change"),
      });
      return false;
    }
  },

  remove: async (expenseId) => {
    const { groupId, expenses } = get();
    if (groupId === null) return;

    const index = expenses.findIndex((expense) => expense.id === expenseId);
    if (index === -1) return;
    const previous = expenses[index]!;

    set({ expenses: expenses.filter((expense) => expense.id !== expenseId), error: null });

    try {
      await api.deleteExpense(groupId, expenseId);
      await get().refreshBalances();
    } catch (error) {
      // Put it back where it was, so the list does not reorder on failure.
      const restored = [...get().expenses];
      restored.splice(index, 0, previous);
      set({ expenses: restored, error: messageOf(error, "Could not delete that expense") });
    }
  },

  settle: async (fromUser, toUser, amountPaise) => {
    const { groupId } = get();
    if (groupId === null) return;
    set({ error: null });
    try {
      await api.createSettlement(groupId, {
        from_user: fromUser,
        to_user: toUser,
        amount_paise: amountPaise,
      });
      await get().refreshBalances();
    } catch (error) {
      set({ error: messageOf(error, "Could not record that settlement") });
    }
  },

  clearError: () => set({ error: null }),
}));

type Setter = (partial: Partial<WorkspaceState>) => void;
type Getter = () => WorkspaceState;

async function postDraft(draft: Draft, set: Setter, get: Getter): Promise<void> {
  const groupId = get().groupId;
  if (groupId === null) return;

  const split: SplitInput = {
    mode: "equal",
    participant_ids: draft.participantIds,
  };

  try {
    const saved = await api.createExpense(groupId, {
      title: draft.title,
      amount_paise: draft.amountPaise,
      paid_by: draft.payerId,
      spent_at: draft.spentAt,
      split,
    });

    if (get().groupId !== groupId) return;
    set({
      expenses: [saved, ...get().expenses],
      drafts: get().drafts.filter((candidate) => candidate.tempId !== draft.tempId),
    });
    await get().refreshBalances();
  } catch (error) {
    if (get().groupId !== groupId) return;
    // Visible rollback: the row stays, marked as unsaved, with a retry.
    set({
      drafts: get().drafts.map((candidate) =>
        candidate.tempId === draft.tempId
          ? {
              ...candidate,
              status: "failed",
              error: messageOf(error, "Could not save that expense"),
            }
          : candidate,
      ),
    });
  }
}

/** Mirrors the viewer's net position onto the groups list. */
export function syncGroupCardBalance(userId: number | null): void {
  const { groupId, balances } = useWorkspace.getState();
  if (groupId === null || balances === null || userId === null) return;
  const mine = balances.net.find((entry) => entry.user_id === userId);
  useGroups.getState().setNetBalance(groupId, mine?.net_paise ?? 0);
}
