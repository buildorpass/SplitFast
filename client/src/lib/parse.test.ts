import { describe, expect, it } from "vitest";

import { parseAmountToken, parseExpense, type ParserMember } from "./parse";

// Alice is the signed-in user throughout.
const ALICE = 1;
const RAHUL = 2;
const PRIYA = 3;

const MEMBERS: ParserMember[] = [
  { id: ALICE, display_name: "Alice Kapoor" },
  { id: RAHUL, display_name: "Rahul Mehta" },
  { id: PRIYA, display_name: "Priya Nair" },
];

// A Monday, so weekday maths is easy to read.
const TODAY = new Date(2026, 7, 3);

function parse(input: string, members: ParserMember[] = MEMBERS) {
  return parseExpense(input, members, { meId: ALICE, today: TODAY });
}

describe("the cases from the spec", () => {
  it('"Dinner 1200" -> title Dinner, 1200, payer me, split all', () => {
    const result = parse("Dinner 1200");
    expect(result.title).toBe("Dinner");
    expect(result.amountPaise).toBe(120_000);
    expect(result.payerId).toBe(ALICE);
    expect(result.participantIds).toEqual([ALICE, RAHUL, PRIYA]);
    expect(result.canSubmit).toBe(true);
  });

  it('"1200 dinner" -> the same, because the amount may lead', () => {
    const leading = parse("1200 dinner");
    const trailing = parse("Dinner 1200");
    expect(leading.title).toBe("Dinner");
    expect(leading.amountPaise).toBe(trailing.amountPaise);
    expect(leading.payerId).toBe(trailing.payerId);
    expect(leading.participantIds).toEqual(trailing.participantIds);
  });

  it('"₹1,200 dinner" -> strips the symbol and the comma', () => {
    const result = parse("\u20b91,200 dinner");
    expect(result.amountPaise).toBe(120_000);
    expect(result.title).toBe("Dinner");
  });

  it('"dinner 1.2k" -> k multiplies by a thousand', () => {
    const result = parse("dinner 1.2k");
    expect(result.amountPaise).toBe(120_000);
    expect(result.title).toBe("Dinner");
  });

  it('"Dinner 1200.50" -> 120050 paise', () => {
    const result = parse("Dinner 1200.50");
    expect(result.amountPaise).toBe(120_050);
    expect(result.title).toBe("Dinner");
  });

  it('"Cab 400 with Rahul, Priya" -> matched members plus me', () => {
    const result = parse("Cab 400 with Rahul, Priya");
    expect(result.title).toBe("Cab");
    expect(result.amountPaise).toBe(40_000);
    expect(result.participantIds).toEqual([ALICE, RAHUL, PRIYA]);
    expect(result.participantsExplicit).toBe(true);
  });

  it('"Cab 400 with Rahul" -> only Rahul and me', () => {
    const result = parse("Cab 400 with Rahul");
    expect(result.participantIds).toEqual([ALICE, RAHUL]);
    expect(result.title).toBe("Cab");
  });

  it('"Dinner 1200 paid by Rahul" -> payer Rahul, still split across all', () => {
    const result = parse("Dinner 1200 paid by Rahul");
    expect(result.title).toBe("Dinner");
    expect(result.payerId).toBe(RAHUL);
    expect(result.payerExplicit).toBe(true);
    expect(result.participantIds).toEqual([ALICE, RAHUL, PRIYA]);
  });

  it('"Cab 400 yesterday" -> spent_at is today minus one', () => {
    const result = parse("Cab 400 yesterday");
    expect(result.spentAt).toBe("2026-08-02");
    expect(result.title).toBe("Cab");
    expect(result.amountPaise).toBe(40_000);
    expect(result.dateExplicit).toBe(true);
  });

  it('"Dinner 1200 for 4" -> "for N" is not the amount', () => {
    const result = parse("Dinner 1200 for 4");
    expect(result.amountPaise).toBe(120_000);
    expect(result.title).toBe("Dinner");
  });

  it('"Dinner" -> no amount, do not submit, inline hint', () => {
    const result = parse("Dinner");
    expect(result.amountPaise).toBeNull();
    expect(result.canSubmit).toBe(false);
    expect(result.hint).toBe("add an amount");
    expect(result.title).toBe("Dinner");
  });

  it('"Dinner 1200 with Bob" -> Bob stays in the title and is flagged', () => {
    const result = parse("Dinner 1200 with Bob");
    expect(result.unknownNames).toEqual(["Bob"]);
    // The token is kept so the text is not silently lost.
    expect(result.title).toBe("Dinner Bob");
    expect(result.amountPaise).toBe(120_000);
    // "with" matched nobody, so it is just me.
    expect(result.participantIds).toEqual([ALICE]);
  });
});

describe("amounts", () => {
  it.each([
    ["1200", 120_000],
    ["1,200", 120_000],
    ["\u20b91200", 120_000],
    ["\u20b91,200", 120_000],
    ["rs1200", 120_000],
    ["rs.1200", 120_000],
    ["RS1200", 120_000],
    ["inr1200", 120_000],
    ["INR1200", 120_000],
    ["1.2k", 120_000],
    ["12k", 1_200_000],
    ["1200.50", 120_050],
    ["1200.5", 120_050],
    ["0.75", 75],
    ["1,20,000", 12_000_000],
  ])("reads %s as %i paise", (token, expected) => {
    expect(parseAmountToken(token)).toBe(expected);
  });

  it.each(["dinner", "", "rs", "abc123", "x2", "-400", "1200rs"])(
    "does not read %s as an amount",
    (token) => {
      expect(parseAmountToken(token)).toBeNull();
    },
  );

  it("accepts a currency word standing on its own", () => {
    expect(parse("Dinner rs 1200").amountPaise).toBe(120_000);
    expect(parse("Dinner rs 1200").title).toBe("Dinner");
  });

  it("takes the first standalone number when several are present", () => {
    expect(parse("Dinner 1200 900").amountPaise).toBe(120_000);
  });

  it("keeps the second number in the title", () => {
    expect(parse("Table 9 dinner 1200").amountPaise).toBe(900);
  });

  it("rounds a third decimal place to the nearest paisa", () => {
    expect(parseAmountToken("10.005")).toBe(1001);
  });

  it("ignores a number introduced by x", () => {
    const result = parse("Chai 40 x 3");
    expect(result.amountPaise).toBe(4_000);
    expect(result.title).toBe("Chai");
  });
});

describe("dates", () => {
  it("defaults to today", () => {
    const result = parse("Dinner 1200");
    expect(result.spentAt).toBe("2026-08-03");
    expect(result.dateExplicit).toBe(false);
  });

  it('reads "today"', () => {
    expect(parse("Dinner 1200 today").spentAt).toBe("2026-08-03");
  });

  it('reads "yesterday"', () => {
    expect(parse("Dinner 1200 yesterday").spentAt).toBe("2026-08-02");
  });

  it('reads "3 days ago"', () => {
    const result = parse("Cab 400 3 days ago");
    expect(result.spentAt).toBe("2026-07-31");
    expect(result.title).toBe("Cab");
  });

  it('reads "1 day ago"', () => {
    expect(parse("Cab 400 1 day ago").spentAt).toBe("2026-08-02");
  });

  it("reads a weekday as the most recent one", () => {
    // Today is Monday 3 Aug 2026, so Friday was the 31st of July.
    const result = parse("Cab 400 friday");
    expect(result.spentAt).toBe("2026-07-31");
    expect(result.title).toBe("Cab");
  });

  it("reads today's own weekday as today", () => {
    expect(parse("Cab 400 monday").spentAt).toBe("2026-08-03");
  });

  it('reads "12 jan" in the current year when that is in the past', () => {
    const result = parse("Flight 5000 12 jan");
    expect(result.spentAt).toBe("2026-01-12");
    expect(result.title).toBe("Flight");
  });

  it('reads "jan 12" the other way round too', () => {
    expect(parse("Flight 5000 jan 12").spentAt).toBe("2026-01-12");
  });

  it("rolls a future day and month back to last year", () => {
    // December has not happened yet in August 2026.
    expect(parse("Flight 5000 25 dec").spentAt).toBe("2025-12-25");
  });

  it('swallows a leading "on"', () => {
    const result = parse("Cab 400 on friday");
    expect(result.spentAt).toBe("2026-07-31");
    expect(result.title).toBe("Cab");
  });

  it("does not mistake a weekday abbreviation for a date", () => {
    // Three-letter forms are not date words, so this stays a title.
    const result = parse("Sun cream 400");
    expect(result.dateExplicit).toBe(false);
    expect(result.title).toBe("Sun cream");
    expect(result.amountPaise).toBe(40_000);
  });

  it("does not read the amount as a day of the month", () => {
    const result = parse("Dinner 12 1200");
    expect(result.dateExplicit).toBe(false);
    expect(result.amountPaise).toBe(1_200);
  });
});

describe("people", () => {
  it("matches on a first name, case-insensitively", () => {
    expect(parse("Cab 400 with rahul").participantIds).toEqual([ALICE, RAHUL]);
    expect(parse("Cab 400 with RAHUL").participantIds).toEqual([ALICE, RAHUL]);
  });

  it("matches on a full display name", () => {
    const result = parse("Cab 400 with Rahul Mehta");
    expect(result.participantIds).toEqual([ALICE, RAHUL]);
    expect(result.title).toBe("Cab");
  });

  it('accepts "and" between names', () => {
    const result = parse("Cab 400 with Rahul and Priya");
    expect(result.participantIds).toEqual([ALICE, RAHUL, PRIYA]);
    expect(result.title).toBe("Cab");
  });

  it("does not match on a surname alone", () => {
    // The rule is first name or display name, so "Mehta" is not a match.
    const result = parse("Cab 400 with Mehta");
    expect(result.unknownNames).toEqual(["Mehta"]);
    expect(result.title).toBe("Cab Mehta");
  });

  it("refuses an ambiguous first name", () => {
    const twoRahuls: ParserMember[] = [
      { id: ALICE, display_name: "Alice Kapoor" },
      { id: RAHUL, display_name: "Rahul Mehta" },
      { id: 4, display_name: "Rahul Sharma" },
    ];
    const result = parse("Cab 400 with Rahul", twoRahuls);
    expect(result.ambiguousNames).toEqual([{ token: "Rahul", candidateIds: [RAHUL, 4] }]);
    // Neither Rahul is added; the UI has to ask which one.
    expect(result.participantIds).toEqual([ALICE]);
  });

  it("still resolves a full name when the first name is ambiguous", () => {
    const twoRahuls: ParserMember[] = [
      { id: ALICE, display_name: "Alice Kapoor" },
      { id: RAHUL, display_name: "Rahul Mehta" },
      { id: 4, display_name: "Rahul Sharma" },
    ];
    const result = parse("Cab 400 with Rahul Sharma", twoRahuls);
    expect(result.participantIds).toEqual([ALICE, 4]);
    expect(result.ambiguousNames).toEqual([]);
  });

  it("reads a payer given by full name", () => {
    const result = parse("Dinner 1200 paid by Rahul Mehta");
    expect(result.payerId).toBe(RAHUL);
    expect(result.title).toBe("Dinner");
  });

  it("flags an unknown payer and keeps the name in the title", () => {
    const result = parse("Dinner 1200 paid by Bob");
    expect(result.payerId).toBe(ALICE);
    expect(result.payerExplicit).toBe(false);
    expect(result.unknownNames).toEqual(["Bob"]);
    expect(result.title).toBe("Dinner Bob");
  });

  it("combines a payer and a participant list", () => {
    const result = parse("Cab 400 with Priya paid by Rahul");
    expect(result.payerId).toBe(RAHUL);
    expect(result.participantIds).toEqual([ALICE, PRIYA]);
    expect(result.title).toBe("Cab");
  });

  it("defaults to every member when nobody is named", () => {
    const result = parse("Dinner 1200");
    expect(result.participantsExplicit).toBe(false);
    expect(result.participantIds).toEqual([ALICE, RAHUL, PRIYA]);
  });
});

describe("titles", () => {
  it("capitalises the first letter and keeps the rest as typed", () => {
    expect(parse("dinner at BBQ Nation 1200").title).toBe("Dinner at BBQ Nation");
  });

  it("never keeps a structural keyword", () => {
    const result = parse("Dinner 1200 with Rahul paid by Priya yesterday for 4");
    expect(result.title).toBe("Dinner");
  });

  it("collapses extra whitespace", () => {
    expect(parse("  Dinner    1200  ").title).toBe("Dinner");
  });

  it("drops a trailing full stop", () => {
    expect(parse("Dinner 1200.").amountPaise).toBe(120_000);
  });

  it("asks for a title when only an amount was typed", () => {
    const result = parse("1200");
    expect(result.title).toBe("");
    expect(result.canSubmit).toBe(false);
    expect(result.hint).toBe("add a title");
  });
});

describe("submission gating", () => {
  it("is not submittable while empty", () => {
    const result = parse("");
    expect(result.canSubmit).toBe(false);
    expect(result.amountPaise).toBeNull();
  });

  it("is submittable once there is a title and an amount", () => {
    expect(parse("Dinner 1200").canSubmit).toBe(true);
  });

  it("is not submittable when nobody is left to split with", () => {
    const result = parse("Dinner 1200 with Bob", [{ id: RAHUL, display_name: "Rahul Mehta" }]);
    // No me in this group and Bob matches nobody.
    expect(result.participantIds).toEqual([]);
    expect(result.canSubmit).toBe(false);
  });

  it("stays pure: the same input gives the same result", () => {
    expect(parse("Cab 400 with Rahul yesterday")).toEqual(
      parse("Cab 400 with Rahul yesterday"),
    );
  });
});
