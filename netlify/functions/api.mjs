// The Kumba API. One function, routed by path:
//   GET  /api/session              -> { configured, signedIn }
//   POST /api/login  {passcode}    -> sets the session cookie
//   POST /api/logout
//   GET  /api/data[?rev=..]        -> { rev, house, expenses, goals } or { unchanged, rev }
//   PUT|DELETE /api/house
//   PUT|DELETE /api/expenses/:id
//   PUT|DELETE /api/goals/:id
//   POST /api/import {house, expenses, goals}   only into an empty house
//   POST /api/reset  {confirm: "reset"}         deletes everything
import {
  json, error, HttpError, readJsonBody, dataStore, readAll, readRev, bumpRev,
  passcodeConfigured, passcodeMatches, sessionCookie, clearCookie, signedIn, requireSession,
  rateLimit, resetRateLimit, clientIp,
} from "../lib/core.mjs";
import { Invalid, cleanHouse, cleanExpense, cleanGoal, isId } from "../lib/schema.mjs";

const MAX_EXPENSES = 5000;

async function route(req, context) {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const [what, id] = parts;
  const m = req.method;

  if (what === "session" && m === "GET") {
    return json({ configured: passcodeConfigured(), signedIn: signedIn(req) });
  }

  if (what === "login" && m === "POST") {
    if (!passcodeConfigured()) throw new HttpError(503, "The house passcode hasn't been set yet. Add HOUSE_PASSCODE in Netlify, then redeploy.");
    const ip = clientIp(req, context);
    await rateLimit("login", ip, 8, 15 * 60);
    const { passcode } = await readJsonBody(req, 4096);
    if (!passcodeMatches(passcode)) {
      await new Promise((r) => setTimeout(r, 400));
      throw new HttpError(401, "That passcode didn't work.");
    }
    await resetRateLimit("login", ip);
    return json({ signedIn: true }, 200, { "Set-Cookie": sessionCookie(req) });
  }

  if (what === "logout" && m === "POST") {
    return json({ signedIn: false }, 200, { "Set-Cookie": clearCookie(req) });
  }

  requireSession(req);
  const store = dataStore();

  if (what === "data" && m === "GET" && parts.length === 1) {
    const since = url.searchParams.get("rev");
    if (since) {
      const rev = await readRev(store);
      if (rev && rev === since) return json({ unchanged: true, rev });
    }
    return json(await readAll(store));
  }

  if (what === "house" && parts.length === 1) {
    if (m === "PUT") {
      await store.setJSON("house", cleanHouse(await readJsonBody(req)));
      return json({ ok: true, rev: await bumpRev(store) });
    }
    if (m === "DELETE") {
      await store.delete("house");
      return json({ ok: true, rev: await bumpRev(store) });
    }
  }

  if ((what === "expenses" || what === "goals") && parts.length === 2) {
    if (!isId(id)) throw new HttpError(400, "That id isn't valid.");
    const key = `${what}/${id}`;
    if (m === "PUT") {
      const body = await readJsonBody(req, 16 * 1024);
      if (what === "expenses") {
        const exists = await store.get(key);
        if (!exists) {
          const { blobs } = await store.list({ prefix: "expenses/" });
          if (blobs.length >= MAX_EXPENSES) throw new HttpError(507, "Storage is full. Delete some old expenses first.");
        }
      }
      await store.setJSON(key, what === "expenses" ? cleanExpense(body) : cleanGoal(body));
      return json({ ok: true, rev: await bumpRev(store) });
    }
    if (m === "DELETE") {
      await store.delete(key);
      return json({ ok: true, rev: await bumpRev(store) });
    }
  }

  if (what === "import" && m === "POST" && parts.length === 1) {
    if (await store.get("house")) throw new HttpError(409, "This house is already set up.");
    const body = await readJsonBody(req);
    const house = cleanHouse(body.house);
    const items = (list, max, clean, label) => {
      if (!Array.isArray(list ?? [])) throw new HttpError(400, `${label} must be a list.`);
      if ((list ?? []).length > max) throw new HttpError(413, `Too many ${label}.`);
      return (list ?? []).map((x) => {
        if (!isId(x?.id)) throw new HttpError(400, `One of the ${label} has no valid id.`);
        const { id: itemId, ...rest } = x;
        return [itemId, clean(rest)];
      });
    };
    const expenses = items(body.expenses, MAX_EXPENSES, cleanExpense, "expenses");
    const goals = items(body.goals, 100, cleanGoal, "goals");
    // Children first, house last: until the house exists the app shows set-up.
    for (const [k, v] of expenses) await store.setJSON(`expenses/${k}`, v);
    for (const [k, v] of goals) await store.setJSON(`goals/${k}`, v);
    await store.setJSON("house", house);
    return json({ ok: true, rev: await bumpRev(store) });
  }

  if (what === "reset" && m === "POST" && parts.length === 1) {
    const { confirm } = await readJsonBody(req, 1024);
    if (confirm !== "reset") throw new HttpError(400, "Reset needs confirming.");
    // House first, so a half-finished reset already shows set-up.
    await store.delete("house");
    for (const prefix of ["expenses/", "goals/"]) {
      const { blobs } = await store.list({ prefix });
      for (const { key } of blobs) await store.delete(key);
    }
    return json({ ok: true, rev: await bumpRev(store) });
  }

  throw new HttpError(404, "Not found.");
}

export default async (req, context) => {
  try {
    return await route(req, context);
  } catch (err) {
    if (err instanceof Invalid) return error(400, err.message);
    if (err instanceof HttpError) return error(err.status, err.message, err.extra);
    console.error(err);
    return error(500, "Something went wrong on our side.");
  }
};

export const config = { path: "/api/*" };
