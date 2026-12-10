import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { memoryStores, client } from "./helpers.mjs";

const house = {
  name: "Test house", cur: "$", budget: 1000,
  members: [{ id: "a", name: "Ana", color: "#AFCDFF" }],
  cats: [{ id: "groc", name: "Groceries", color: "#FFC56E", icon: "cart", limit: 400 }, { id: "home", name: "Rent", limit: 600, fixed: true, icon: "home" }],
  bills: [{ id: "net", name: "Internet", amount: 45, day: 14, cat: "groc", payer: "a", auto: true }],
};
const expense = { date: "2026-12-10", what: "Bread", amount: 2.5, cat: "groc", who: "a", ts: 1 };

let stores, call;
beforeEach(() => {
  process.env.HOUSE_PASSCODE = "mango tree";
  delete process.env.SESSION_SECRET;
  stores = memoryStores();
  call = client();
});

const signIn = () => call("POST", "/api/login", { passcode: "mango tree" });

test("session reports set-up and sign-in state", async () => {
  assert.deepEqual((await call("GET", "/api/session")).body, { configured: true, signedIn: false });
  delete process.env.HOUSE_PASSCODE;
  assert.equal((await call("GET", "/api/session")).body.configured, false);
  assert.equal((await call("POST", "/api/login", { passcode: "x" })).status, 503);
});

test("data needs a session", async () => {
  assert.equal((await call("GET", "/api/data")).status, 401);
  assert.equal((await call("PUT", "/api/house", house)).status, 401);
});

test("wrong passcode is refused, right one signs in", async () => {
  const bad = await call("POST", "/api/login", { passcode: "nope" });
  assert.equal(bad.status, 401);
  assert.equal((await signIn()).status, 200);
  assert.equal((await call("GET", "/api/session")).body.signedIn, true);
  const data = await call("GET", "/api/data");
  assert.deepEqual({ ...data.body, rev: "" }, { rev: "", house: null, expenses: [], goals: [] });
});

test("passcode guessing is rate limited", async () => {
  for (let i = 0; i < 8; i++) await call("POST", "/api/login", { passcode: "guess" + i });
  assert.equal((await call("POST", "/api/login", { passcode: "mango tree" })).status, 429);
});

test("changing the passcode signs everyone out", async () => {
  await signIn();
  process.env.HOUSE_PASSCODE = "new one";
  assert.equal((await call("GET", "/api/data")).status, 401);
});

test("writes need the X-Kumba header", async () => {
  await signIn();
  assert.equal((await call("PUT", "/api/house", house, { header: false })).status, 403);
});

test("house, expenses and goals round-trip, with validation", async () => {
  await signIn();
  assert.equal((await call("PUT", "/api/house", house)).status, 200);
  assert.equal((await call("PUT", "/api/expenses/e1", expense)).status, 200);
  assert.equal((await call("PUT", "/api/goals/g1", { name: "Trip", target: 500, saved: 20, by: "2027-04", color: "#FFC56E" })).status, 200);
  const d = (await call("GET", "/api/data")).body;
  assert.equal(d.house.name, "Test house");
  assert.equal(d.house.bills[0].auto, true);
  assert.equal(d.house.cats[1].fixed, true);
  assert.deepEqual(d.expenses, [{ id: "e1", ...expense }]);
  assert.equal(d.goals[0].name, "Trip");

  const bad = await call("PUT", "/api/expenses/e2", { ...expense, amount: -4 });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /more than zero/);
  assert.equal((await call("PUT", "/api/expenses/e2", { ...expense, date: "2026-02-31" })).status, 400);
  assert.equal((await call("PUT", "/api/expenses/bad id!", expense)).status, 400);
  assert.equal((await call("PUT", "/api/house", { ...house, members: [] })).status, 400);
  assert.equal((await call("PUT", "/api/house", { ...house, name: "<b>" + "x".repeat(60) })).status, 400);

  assert.equal((await call("DELETE", "/api/expenses/e1")).status, 200);
  assert.equal((await call("GET", "/api/data")).body.expenses.length, 0);
});

test("unknown fields are dropped", async () => {
  await signIn();
  await call("PUT", "/api/expenses/e1", { ...expense, admin: true, what: "  Milk  " });
  const [e] = (await call("GET", "/api/data")).body.expenses;
  assert.equal(e.admin, undefined);
  assert.equal(e.what, "Milk");
});

test("polling with the current rev is cheap and changes after a write", async () => {
  await signIn();
  await call("PUT", "/api/house", house);
  const { rev } = (await call("GET", "/api/data")).body;
  assert.deepEqual((await call("GET", "/api/data?rev=" + rev)).body, { unchanged: true, rev });
  await call("PUT", "/api/expenses/e1", expense);
  const after = (await call("GET", "/api/data?rev=" + rev)).body;
  assert.equal(after.unchanged, undefined);
  assert.equal(after.expenses.length, 1);
});

test("import fills an empty house once; reset clears it", async () => {
  await signIn();
  const body = { house, expenses: [{ id: "e1", ...expense }, { id: "e2", ...expense, what: "Milk" }], goals: [{ id: "g1", name: "Trip", target: 500, saved: 0, by: "2027-04" }] };
  assert.equal((await call("POST", "/api/import", body)).status, 200);
  assert.equal((await call("POST", "/api/import", body)).status, 409);
  let d = (await call("GET", "/api/data")).body;
  assert.equal(d.expenses.length, 2);
  assert.equal(d.goals.length, 1);
  assert.equal((await call("POST", "/api/reset", {})).status, 400);
  assert.equal((await call("POST", "/api/reset", { confirm: "reset" })).status, 200);
  d = (await call("GET", "/api/data")).body;
  assert.deepEqual([d.house, d.expenses.length, d.goals.length], [null, 0, 0]);
});

test("a bad item in an import writes nothing", async () => {
  await signIn();
  const res = await call("POST", "/api/import", { house, expenses: [{ id: "e1", ...expense }, { id: "e2", ...expense, amount: "lots" }] });
  assert.equal(res.status, 400);
  assert.equal(stores.get("kumba")._map.size, 0);
});

test("logout clears the session", async () => {
  await signIn();
  await call("POST", "/api/logout");
  assert.equal((await call("GET", "/api/data")).status, 401);
});
