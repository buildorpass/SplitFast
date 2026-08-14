// End-to-end check against a running server: signs three people up, splits an
// expense, verifies balances reconcile, settles, and confirms the group returns
// to zero. Run with the server up: node scripts/smoke.mjs
const BASE = process.env.SMOKE_BASE ?? "http://127.0.0.1:8000/api";

let failures = 0;

function check(label, condition, detail = "") {
  const mark = condition ? "ok  " : "FAIL";
  if (!condition) failures += 1;
  console.log(`${mark} ${label}${detail ? ` ${detail}` : ""}`);
}

/** Keeps one user's session cookie for subsequent calls. */
function makeSession() {
  let cookie = "";
  return async function call(method, path, body) {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const setCookie = response.headers.getSetCookie?.() ?? [];
    for (const raw of setCookie) {
      const pair = raw.split(";")[0];
      if (pair?.startsWith("splitfast_session=")) cookie = pair;
    }

    const text = await response.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = text;
    }
    return { status: response.status, body: payload, rawCookies: setCookie };
  };
}

const stamp = Date.now();
const password = "correct-horse-1";

const alice = makeSession();
const rahul = makeSession();
const priya = makeSession();
const stranger = makeSession();

// --- auth ---------------------------------------------------------------
const signup = await alice("POST", "/auth/signup", {
  email: `alice+${stamp}@example.com`,
  password,
  display_name: "Alice Kapoor",
});
check("signup returns 201", signup.status === 201, `got ${signup.status}`);
check(
  "session cookie is HttpOnly and SameSite=Lax",
  signup.rawCookies.some(
    (raw) => /HttpOnly/i.test(raw) && /SameSite=lax/i.test(raw) && raw.includes("splitfast_session="),
  ),
  JSON.stringify(signup.rawCookies),
);

const aliceId = signup.body.id;
check("signup does not leak a password hash", !("password_hash" in signup.body));

const me = await alice("GET", "/auth/me");
check("me resolves from the cookie", me.status === 200 && me.body.id === aliceId);

const anonymous = makeSession();
const noCookie = await anonymous("GET", "/auth/me");
check("me without a cookie is 401", noCookie.status === 401, `got ${noCookie.status}`);

const duplicate = await makeSession()("POST", "/auth/signup", {
  email: `alice+${stamp}@example.com`,
  password,
  display_name: "Impostor",
});
check("duplicate email is 409", duplicate.status === 409, `got ${duplicate.status}`);

const wrongPassword = await makeSession()("POST", "/auth/login", {
  email: `alice+${stamp}@example.com`,
  password: "not-the-password",
});
check("wrong password is 401", wrongPassword.status === 401, `got ${wrongPassword.status}`);

const badEmail = await makeSession()("POST", "/auth/signup", {
  email: "not-an-email",
  password,
  display_name: "Nobody",
});
check("malformed email is 422", badEmail.status === 422, `got ${badEmail.status}`);

// --- group and membership ----------------------------------------------
const created = await alice("POST", "/groups", { name: "Goa Trip", emoji: "\u{1F334}" });
check("group create returns 201", created.status === 201, `got ${created.status}`);
const groupId = created.body.id;
const inviteCode = created.body.invite_code;
check("creator is the first member", created.body.members.length === 1);
check("currency defaults to INR", created.body.currency === "INR");

for (const [session, name] of [
  [rahul, "Rahul Mehta"],
  [priya, "Priya Nair"],
]) {
  const account = await session("POST", "/auth/signup", {
    email: `${name.split(" ")[0].toLowerCase()}+${stamp}@example.com`,
    password,
    display_name: name,
  });
  check(`${name} signed up`, account.status === 201);
  const joined = await session("POST", "/groups/join", { invite_code: inviteCode });
  check(`${name} joined by invite code`, joined.status === 200, `got ${joined.status}`);
}

const rahulId = (await rahul("GET", "/auth/me")).body.id;
const priyaId = (await priya("GET", "/auth/me")).body.id;

await stranger("POST", "/auth/signup", {
  email: `stranger+${stamp}@example.com`,
  password,
  display_name: "Stranger Danger",
});
const probe = await stranger("GET", `/groups/${groupId}`);
check("a non-member gets 404, not 403", probe.status === 404, `got ${probe.status}`);
const probeMissing = await stranger("GET", `/groups/99999`);
check(
  "a missing group is indistinguishable from a forbidden one",
  probe.status === probeMissing.status &&
    JSON.stringify(probe.body) === JSON.stringify(probeMissing.body),
);

// --- expenses ----------------------------------------------------------
const dinner = await alice("POST", `/groups/${groupId}/expenses`, {
  title: "Dinner",
  amount_paise: 120_001,
  paid_by: aliceId,
  spent_at: "2026-08-03",
  split: { mode: "equal", participant_ids: [aliceId, rahulId, priyaId] },
});
check("expense create returns 201", dinner.status === 201, `got ${dinner.status}`);
const shares = Object.fromEntries(dinner.body.splits.map((s) => [s.user_id, s.share_paise]));
check(
  "splits reconcile to the total",
  dinner.body.splits.reduce((sum, s) => sum + s.share_paise, 0) === 120_001,
);
check(
  "the odd paisa went to the payer",
  shares[aliceId] === 40_001 && shares[rahulId] === 40_000 && shares[priyaId] === 40_000,
  JSON.stringify(shares),
);

const badSplit = await alice("POST", `/groups/${groupId}/expenses`, {
  title: "Broken",
  amount_paise: 1_000,
  paid_by: aliceId,
  spent_at: "2026-08-03",
  split: { mode: "exact", participant_ids: [aliceId, rahulId], exact_paise: { [aliceId]: 500, [rahulId]: 400 } },
});
check("a split that does not reconcile is 422", badSplit.status === 422, `got ${badSplit.status}`);

const outsiderSplit = await alice("POST", `/groups/${groupId}/expenses`, {
  title: "Outsider",
  amount_paise: 1_000,
  paid_by: aliceId,
  spent_at: "2026-08-03",
  split: { mode: "equal", participant_ids: [aliceId, 99999] },
});
check("a participant outside the group is 422", outsiderSplit.status === 422, `got ${outsiderSplit.status}`);

const strangerWrite = await stranger("POST", `/groups/${groupId}/expenses`, {
  title: "Not mine",
  amount_paise: 100,
  paid_by: aliceId,
  spent_at: "2026-08-03",
  split: { mode: "equal", participant_ids: [aliceId] },
});
check("a non-member cannot write to the group", strangerWrite.status === 404, `got ${strangerWrite.status}`);

// --- balances ----------------------------------------------------------
const balances = await alice("GET", `/groups/${groupId}/balances`);
check("balances return 200", balances.status === 200);
const total = balances.body.net.reduce((sum, entry) => sum + entry.net_paise, 0);
check("balances sum to exactly zero", total === 0, `sum was ${total}`);
const aliceNet = balances.body.net.find((entry) => entry.user_id === aliceId).net_paise;
check("the payer is owed the others' shares", aliceNet === 80_000, `got ${aliceNet}`);
check("simplified needs 2 transfers here", balances.body.simplified.length === 2);
check("pairwise also shows 2 debts", balances.body.pairwise.length === 2);

// --- settling ----------------------------------------------------------
for (const transfer of balances.body.simplified) {
  const recorded = await alice("POST", `/groups/${groupId}/settlements`, {
    from_user: transfer.from_user,
    to_user: transfer.to_user,
    amount_paise: transfer.amount_paise,
  });
  check("settlement recorded", recorded.status === 201, `got ${recorded.status}`);
}

const afterSettling = await alice("GET", `/groups/${groupId}/balances`);
check(
  "recording the suggested transfers settles everyone",
  afterSettling.body.net.every((entry) => entry.net_paise === 0),
  JSON.stringify(afterSettling.body.net),
);
check("nothing is left to settle", afterSettling.body.simplified.length === 0);

const selfPay = await alice("POST", `/groups/${groupId}/settlements`, {
  from_user: aliceId,
  to_user: aliceId,
  amount_paise: 100,
});
check("paying yourself is 422", selfPay.status === 422, `got ${selfPay.status}`);

// --- editing and soft delete ------------------------------------------
const edited = await alice("PATCH", `/groups/${groupId}/expenses/${dinner.body.id}`, {
  title: "Late dinner",
  amount_paise: 300_000,
  split: { mode: "equal", participant_ids: [aliceId, rahulId, priyaId] },
});
check("edit returns 200", edited.status === 200, `got ${edited.status}`);
check("edit re-splits to the new amount", edited.body.splits.every((s) => s.share_paise === 100_000));

const deleted = await alice("DELETE", `/groups/${groupId}/expenses/${dinner.body.id}`);
check("delete returns 204", deleted.status === 204, `got ${deleted.status}`);

const timeline = await alice("GET", `/groups/${groupId}/expenses`);
check("a deleted expense leaves the timeline", timeline.body.length === 0, `got ${timeline.body.length}`);

const deleteAgain = await alice("DELETE", `/groups/${groupId}/expenses/${dinner.body.id}`);
check("delete is idempotent", deleteAgain.status === 204, `got ${deleteAgain.status}`);

const settledBalances = await alice("GET", `/groups/${groupId}/balances`);
const settledTotal = settledBalances.body.net.reduce((sum, e) => sum + e.net_paise, 0);
check("balances still sum to zero after a delete", settledTotal === 0, `got ${settledTotal}`);

// --- logout ------------------------------------------------------------
const loggedOut = await alice("POST", "/auth/logout");
check("logout returns 204", loggedOut.status === 204, `got ${loggedOut.status}`);

console.log(failures === 0 ? "\nall checks passed" : `\n${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
