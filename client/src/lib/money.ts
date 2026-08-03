/**
 * Money formatting. Paise are integers everywhere; rupees exist only here, at
 * the moment of rendering.
 */

const RUPEE = "\u20b9";

const grouping = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** "12050" -> "₹120.50", "120000" -> "₹1,200" */
export function formatPaise(paise: number, options: { alwaysPaise?: boolean } = {}): string {
  const negative = paise < 0;
  const absolute = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(absolute / 100);
  const remainder = absolute % 100;

  // Whole rupees render without a decimal so the timeline stays scannable.
  const fraction =
    remainder === 0 && !options.alwaysPaise ? "" : `.${String(remainder).padStart(2, "0")}`;

  return `${negative ? "-" : ""}${RUPEE}${grouping.format(rupees)}${fraction}`;
}

/** Balance labels read "you are owed" or "you owe", never a minus sign. */
export function formatBalance(paise: number): { text: string; tone: "owed" | "owes" | "settled" } {
  if (paise === 0) return { text: "settled up", tone: "settled" };
  if (paise > 0) return { text: `owed ${formatPaise(paise)}`, tone: "owed" };
  return { text: `owe ${formatPaise(-paise)}`, tone: "owes" };
}

/** Rupees typed by a human to integer paise. Rounds to the nearest paisa. */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/** What an amount input should show when editing an existing expense. */
export function paiseToInputValue(paise: number): string {
  const absolute = Math.abs(paise);
  return absolute % 100 === 0
    ? String(absolute / 100)
    : (absolute / 100).toFixed(2);
}
