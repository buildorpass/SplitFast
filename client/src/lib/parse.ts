/**
 * The command bar parser.
 *
 * Runs on every keystroke, so it lives on the client and stays a pure function.
 * The client POSTs the structured result and the server recomputes everything
 * from scratch; nothing here is trusted.
 */

export interface ParserMember {
  id: number;
  display_name: string;
}

export interface AmbiguousName {
  token: string;
  candidateIds: number[];
}

export interface ParsedExpense {
  /** Original casing, keywords removed, first letter capitalised. */
  title: string;
  /** Integer paise, or null when the input has no amount yet. */
  amountPaise: number | null;
  /** The logged-in user unless "paid by X" said otherwise. */
  payerId: number | null;
  /** Everyone sharing the expense. All members unless "with ..." narrowed it. */
  participantIds: number[];
  /** YYYY-MM-DD. */
  spentAt: string;
  /** False until there is enough to submit. */
  canSubmit: boolean;
  /** Inline nudge shown under the input when canSubmit is false. */
  hint: string | null;
  /** Names that look like people but match nobody in the group. */
  unknownNames: string[];
  /** Names that match more than one member, so the parse will not guess. */
  ambiguousNames: AmbiguousName[];
  /** True when the field came from the text rather than from a default. */
  payerExplicit: boolean;
  participantsExplicit: boolean;
  dateExplicit: boolean;
}

export interface ParseContext {
  /** The logged-in user; the default payer. */
  meId?: number;
  /** Injected so tests are not tied to the calendar. */
  today?: Date;
}

// Full names only. Three-letter forms would swallow ordinary title words:
// "Sun cream 400" and "Sat night 900" must keep their first word.
const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const MONTHS: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

/** Words that introduce structure and must never reach the saved title. */
const STRUCTURAL_WORDS = new Set(["with", "paid", "by", "for", "x", "on", "and"]);

const CURRENCY_WORDS = new Set(["rs", "rs.", "inr", "\u20b9"]);

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  const copy = startOfDay(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Strip punctuation a human leaves behind, but keep decimal points. */
function trimToken(token: string): string {
  return token.replace(/^[(\[]+/, "").replace(/[),;:!?\]]+$/, "").replace(/\.+$/, "");
}

function normalise(value: string): string {
  return trimToken(value).toLowerCase().replace(/,$/, "");
}

/**
 * Read one token as an amount, in paise.
 *
 * Accepts ₹1,200 / rs1200 / inr1200 / 1200 / 1200.50 / 1.2k. Bare numbers are
 * rupees, so "1200" is 120000 paise. Returns null when the token is not a
 * number at all.
 */
export function parseAmountToken(raw: string): number | null {
  let token = trimToken(raw).replace(/,$/, "");

  const currency = token.match(/^(?:\u20b9|rs\.?|inr)/i);
  if (currency) token = token.slice(currency[0].length);
  if (token === "") return null;

  const match = token.match(/^(\d[\d,]*)(?:\.(\d+))?(k)?$/i);
  if (!match) return null;

  const whole = match[1]!.replace(/,/g, "");
  const decimals = match[2] ?? "";
  const thousands = match[3] !== undefined;

  const rupees = Number(`${whole}${decimals ? `.${decimals}` : ""}`);
  if (!Number.isFinite(rupees)) return null;

  // "1.2k" is 1200 rupees, not 1 rupee 20 paise.
  return Math.round((thousands ? rupees * 1000 : rupees) * 100);
}

function firstNameOf(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? "";
}

/**
 * Match a name fragment against the group.
 *
 * Case-insensitive on the first name and on the whole display name. A fragment
 * that matches two members is ambiguous and deliberately resolves to nothing.
 */
function matchMembers(fragment: string, members: ParserMember[]): number[] {
  const wanted = fragment.trim().toLowerCase();
  if (wanted === "") return [];
  return members
    .filter(
      (member) =>
        member.display_name.trim().toLowerCase() === wanted ||
        firstNameOf(member.display_name).toLowerCase() === wanted,
    )
    .map((member) => member.id);
}

interface Cursor {
  tokens: string[];
  consumed: boolean[];
}

function consume(cursor: Cursor, from: number, count: number): void {
  for (let index = from; index < from + count; index += 1) {
    cursor.consumed[index] = true;
  }
}

function isAvailable(cursor: Cursor, index: number): boolean {
  return index < cursor.tokens.length && !cursor.consumed[index];
}

/** Tokens that terminate a name list. */
function stopsNameList(token: string): boolean {
  const word = normalise(token);
  return (
    word === "" ||
    STRUCTURAL_WORDS.has(word) ||
    CURRENCY_WORDS.has(word) ||
    parseAmountToken(token) !== null
  );
}

interface DateResult {
  date: Date;
  startIndex: number;
  length: number;
}

function findDate(cursor: Cursor, today: Date): DateResult | null {
  const { tokens } = cursor;

  for (let index = 0; index < tokens.length; index += 1) {
    if (!isAvailable(cursor, index)) continue;
    const word = normalise(tokens[index]!);

    if (word === "today") return { date: startOfDay(today), startIndex: index, length: 1 };
    if (word === "yesterday") return { date: addDays(today, -1), startIndex: index, length: 1 };
    if (word === "tomorrow") return { date: addDays(today, 1), startIndex: index, length: 1 };

    if (word in WEEKDAYS) {
      // The most recent occurrence, counting today itself.
      const target = WEEKDAYS[word]!;
      const delta = (startOfDay(today).getDay() - target + 7) % 7;
      return { date: addDays(today, -delta), startIndex: index, length: 1 };
    }

    // "3 days ago"
    const count = Number(word);
    const next = normalise(tokens[index + 1] ?? "");
    const after = normalise(tokens[index + 2] ?? "");
    if (
      Number.isInteger(count) &&
      count > 0 &&
      (next === "day" || next === "days") &&
      after === "ago"
    ) {
      return { date: addDays(today, -count), startIndex: index, length: 3 };
    }
    if (Number.isInteger(count) && count > 0 && (next === "day" || next === "days") && after === "") {
      // "2 days" on its own is not a date; leave it in the title.
    }

    // "12 jan" and "jan 12"
    const dayFirst = Number.isInteger(count) && count >= 1 && count <= 31 ? count : null;
    if (dayFirst !== null && next in MONTHS) {
      return {
        date: resolveDayMonth(dayFirst, MONTHS[next]!, today),
        startIndex: index,
        length: 2,
      };
    }
    if (word in MONTHS) {
      const dayAfter = Number(next);
      if (Number.isInteger(dayAfter) && dayAfter >= 1 && dayAfter <= 31) {
        return {
          date: resolveDayMonth(dayAfter, MONTHS[word]!, today),
          startIndex: index,
          length: 2,
        };
      }
    }
  }
  return null;
}

/** A bare day and month means this year, unless that would be in the future. */
function resolveDayMonth(day: number, month: number, today: Date): Date {
  const anchor = startOfDay(today);
  const candidate = new Date(anchor.getFullYear(), month, day);
  if (candidate.getTime() > anchor.getTime()) {
    return new Date(anchor.getFullYear() - 1, month, day);
  }
  return candidate;
}

function capitaliseFirst(value: string): string {
  if (value === "") return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function buildTitle(cursor: Cursor): string {
  const kept: string[] = [];
  for (let index = 0; index < cursor.tokens.length; index += 1) {
    if (cursor.consumed[index]) continue;
    const token = cursor.tokens[index]!.replace(/,$/, "").trim();
    if (token === "") continue;
    kept.push(token);
  }
  return capitaliseFirst(kept.join(" ").replace(/\s{2,}/g, " ").trim());
}

export function parseExpense(
  input: string,
  members: ParserMember[],
  context: ParseContext = {},
): ParsedExpense {
  const today = context.today ?? new Date();
  const meId = context.meId ?? null;

  const tokens = input.split(/\s+/).filter((token) => token !== "");
  const cursor: Cursor = { tokens, consumed: tokens.map(() => false) };

  const unknownNames: string[] = [];
  const ambiguousNames: AmbiguousName[] = [];

  // 1. Date first: it can contain numbers that must not be read as the amount.
  let spentAt = startOfDay(today);
  let dateExplicit = false;
  const dateMatch = findDate(cursor, today);
  if (dateMatch) {
    spentAt = dateMatch.date;
    dateExplicit = true;
    consume(cursor, dateMatch.startIndex, dateMatch.length);
    // Drop a preceding "on" so "on friday" leaves nothing behind.
    const before = dateMatch.startIndex - 1;
    if (before >= 0 && normalise(tokens[before]!) === "on") consume(cursor, before, 1);
  }

  // 2. "paid by <name>"
  let payerId = meId;
  let payerExplicit = false;
  for (let index = 0; index < tokens.length - 1; index += 1) {
    if (!isAvailable(cursor, index)) continue;
    if (normalise(tokens[index]!) !== "paid" || normalise(tokens[index + 1]!) !== "by") continue;

    const nameTokens: string[] = [];
    let scan = index + 2;
    while (scan < tokens.length && nameTokens.length < 3 && isAvailable(cursor, scan)) {
      if (stopsNameList(tokens[scan]!)) break;
      nameTokens.push(tokens[scan]!.replace(/,$/, ""));
      if (tokens[scan]!.endsWith(",")) {
        scan += 1;
        break;
      }
      scan += 1;
    }

    // Longest fragment wins: "Rahul Mehta" before "Rahul".
    let matchedLength = 0;
    let matchedIds: number[] = [];
    for (let take = nameTokens.length; take >= 1; take -= 1) {
      const candidate = matchMembers(nameTokens.slice(0, take).join(" "), members);
      if (candidate.length >= 1) {
        matchedLength = take;
        matchedIds = candidate;
        break;
      }
    }

    if (matchedIds.length === 1) {
      payerId = matchedIds[0]!;
      payerExplicit = true;
      consume(cursor, index, 2 + matchedLength);
    } else if (matchedIds.length > 1) {
      ambiguousNames.push({
        token: nameTokens.slice(0, matchedLength).join(" "),
        candidateIds: matchedIds,
      });
      consume(cursor, index, 2);
    } else if (nameTokens.length > 0) {
      unknownNames.push(nameTokens[0]!);
      // "paid by" is structural and goes; the unmatched name stays in the title.
      consume(cursor, index, 2);
    }
    break;
  }

  // 3. "with A, B and C"
  const explicitParticipants: number[] = [];
  let participantsExplicit = false;
  for (let index = 0; index < tokens.length; index += 1) {
    if (!isAvailable(cursor, index)) continue;
    if (normalise(tokens[index]!) !== "with") continue;

    participantsExplicit = true;
    consume(cursor, index, 1);

    let scan = index + 1;
    let fragment: string[] = [];
    let fragmentStart = scan;

    const flush = (): void => {
      if (fragment.length === 0) return;
      const text = fragment.join(" ");
      const matched = matchMembers(text, members);
      if (matched.length === 1) {
        explicitParticipants.push(matched[0]!);
        consume(cursor, fragmentStart, fragment.length);
      } else if (matched.length > 1) {
        ambiguousNames.push({ token: text, candidateIds: matched });
        consume(cursor, fragmentStart, fragment.length);
      } else {
        // Matches nobody: the token stays in the title and the UI offers an
        // invite. Deliberately not consumed.
        unknownNames.push(text);
      }
      fragment = [];
    };

    while (scan < tokens.length) {
      const token = tokens[scan]!;
      if (!isAvailable(cursor, scan) || stopsNameList(token)) {
        if (normalise(token) === "and") {
          flush();
          consume(cursor, scan, 1);
          scan += 1;
          fragmentStart = scan;
          continue;
        }
        break;
      }
      if (fragment.length === 0) fragmentStart = scan;
      fragment.push(token.replace(/,$/, ""));
      if (token.endsWith(",")) {
        flush();
        scan += 1;
        fragmentStart = scan;
        continue;
      }
      scan += 1;
    }
    flush();
    break;
  }

  // 4. Retire "for N" and "x N" so the count cannot be mistaken for the amount.
  for (let index = 0; index < tokens.length - 1; index += 1) {
    if (!isAvailable(cursor, index)) continue;
    const word = normalise(tokens[index]!);
    if (word !== "for" && word !== "x") continue;
    if (!isAvailable(cursor, index + 1)) continue;
    if (parseAmountToken(tokens[index + 1]!) === null) continue;
    consume(cursor, index, 2);
  }

  // 5. The first surviving number is the amount.
  let amountPaise: number | null = null;
  for (let index = 0; index < tokens.length; index += 1) {
    if (!isAvailable(cursor, index)) continue;

    // A lone currency word in front of the number, as in "rs 1200".
    if (CURRENCY_WORDS.has(normalise(tokens[index]!))) {
      const next = tokens[index + 1];
      if (next !== undefined && isAvailable(cursor, index + 1)) {
        const following = parseAmountToken(next);
        if (following !== null) {
          amountPaise = following;
          consume(cursor, index, 2);
          break;
        }
      }
      continue;
    }

    const match = parseAmountToken(tokens[index]!);
    if (match === null) continue;
    amountPaise = match;
    consume(cursor, index, 1);
    break;
  }

  // 6. Whatever is left is the title.
  const title = buildTitle(cursor);

  const allMemberIds = members.map((member) => member.id);
  let participantIds: number[];
  if (participantsExplicit) {
    // Matched members plus me. Filtering through the member list keeps a
    // non-member out even if meId says otherwise, which the server would
    // reject anyway.
    const wanted = new Set(explicitParticipants);
    if (meId !== null) wanted.add(meId);
    participantIds = allMemberIds.filter((id) => wanted.has(id));
  } else {
    participantIds = allMemberIds;
  }

  const hint =
    amountPaise === null
      ? "add an amount"
      : participantIds.length === 0
        ? "add someone to split with"
        : title === ""
          ? "add a title"
          : null;

  return {
    title,
    amountPaise,
    payerId,
    participantIds,
    spentAt: toISODate(spentAt),
    canSubmit: hint === null,
    hint,
    unknownNames,
    ambiguousNames,
    payerExplicit,
    participantsExplicit,
    dateExplicit,
  };
}
