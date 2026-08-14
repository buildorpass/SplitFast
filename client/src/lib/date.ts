/** Date helpers for display. The API exchanges YYYY-MM-DD strings. */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Parsed as local time; `new Date("2026-08-03")` would be UTC midnight. */
export function fromISODate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

export function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

/** "Today", "Yesterday", "3 Aug", or "3 Aug 2025" for another year. */
export function formatSpentAt(iso: string, now: Date = new Date()): string {
  const date = startOfDay(fromISODate(iso));
  const today = startOfDay(now);
  const dayMillis = 86_400_000;
  const delta = Math.round((today.getTime() - date.getTime()) / dayMillis);

  if (delta === 0) return "Today";
  if (delta === 1) return "Yesterday";
  if (delta === -1) return "Tomorrow";

  const month = MONTHS[date.getMonth()] ?? "";
  if (date.getFullYear() === today.getFullYear()) {
    return `${date.getDate()} ${month}`;
  }
  return `${date.getDate()} ${month} ${date.getFullYear()}`;
}
