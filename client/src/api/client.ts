/**
 * Typed fetch over the generated OpenAPI types.
 *
 * Every type below is an alias into ./types.ts, which is generated from the
 * FastAPI schema. Nothing here restates the shape of a Pydantic model, so a
 * backend change that is not reflected in `npm run types` fails the typecheck.
 */
import type { components } from "./types";

export type User = components["schemas"]["UserOut"];
export type Member = components["schemas"]["MemberOut"];
export type Group = components["schemas"]["GroupOut"];
export type Expense = components["schemas"]["ExpenseOut"];
export type ExpenseCreate = components["schemas"]["ExpenseCreate"];
export type ExpenseUpdate = components["schemas"]["ExpenseUpdate"];
export type Settlement = components["schemas"]["SettlementOut"];
export type SettlementCreate = components["schemas"]["SettlementCreate"];
export type GroupBalances = components["schemas"]["GroupBalancesOut"];
export type Transfer = components["schemas"]["TransferOut"];
export type Balance = components["schemas"]["BalanceOut"];
export type SplitInput = components["schemas"]["SplitInput"];
export type SplitMode = components["schemas"]["SplitMode"];

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }

  get isUnauthenticated(): boolean {
    return this.status === 401;
  }
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";

async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      // The session is an httpOnly cookie, so it must ride along.
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server");
  }

  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(response.status, detailOf(payload) ?? `Request failed (${response.status})`);
  }
  return payload as T;
}

/** FastAPI reports both a plain string detail and a list of field errors. */
function detailOf(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const detail = (payload as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) =>
        item && typeof item === "object" && typeof (item as { msg?: unknown }).msg === "string"
          ? (item as { msg: string }).msg
          : null,
      )
      .filter((message): message is string => message !== null);
    if (messages.length > 0) return messages.join("; ");
  }
  return null;
}

export const api = {
  signup: (email: string, password: string, displayName: string) =>
    request<User>("POST", "/auth/signup", {
      email,
      password,
      display_name: displayName,
    }),

  login: (email: string, password: string) =>
    request<User>("POST", "/auth/login", { email, password }),

  logout: () => request<void>("POST", "/auth/logout"),

  me: () => request<User>("GET", "/auth/me"),

  listGroups: () => request<Group[]>("GET", "/groups"),

  createGroup: (name: string, emoji: string) =>
    request<Group>("POST", "/groups", { name, emoji }),

  joinGroup: (inviteCode: string) =>
    request<Group>("POST", "/groups/join", { invite_code: inviteCode }),

  getGroup: (groupId: number) => request<Group>("GET", `/groups/${groupId}`),

  getBalances: (groupId: number) =>
    request<GroupBalances>("GET", `/groups/${groupId}/balances`),

  listExpenses: (groupId: number) =>
    request<Expense[]>("GET", `/groups/${groupId}/expenses`),

  createExpense: (groupId: number, payload: ExpenseCreate) =>
    request<Expense>("POST", `/groups/${groupId}/expenses`, payload),

  updateExpense: (groupId: number, expenseId: number, payload: ExpenseUpdate) =>
    request<Expense>("PATCH", `/groups/${groupId}/expenses/${expenseId}`, payload),

  deleteExpense: (groupId: number, expenseId: number) =>
    request<void>("DELETE", `/groups/${groupId}/expenses/${expenseId}`),

  listSettlements: (groupId: number) =>
    request<Settlement[]>("GET", `/groups/${groupId}/settlements`),

  createSettlement: (groupId: number, payload: SettlementCreate) =>
    request<Settlement>("POST", `/groups/${groupId}/settlements`, payload),
};
