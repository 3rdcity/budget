// Validation for everything the API stores. No imports, so tests run without
// installing anything. Each clean* function returns a fresh, trimmed object or
// throws Invalid with a message that's safe to show people.

export class Invalid extends Error {}

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const HEX = /^#[0-9a-fA-F]{3,8}$/;
const DATE = /^\d{4}-\d\d-\d\d$/;
const MONTH = /^\d{4}-\d\d$/;
const ICONS = new Set(["cart", "home", "bolt", "car", "book", "star", "heart"]);

export const isId = (v) => typeof v === "string" && ID.test(v);

function text(v, max, field, required = true) {
  if (v === undefined || v === null || v === "") {
    if (required) throw new Invalid(`${field} is required.`);
    return "";
  }
  if (typeof v !== "string") throw new Invalid(`${field} must be text.`);
  const s = v.trim();
  if (required && !s) throw new Invalid(`${field} is required.`);
  if (s.length > max) throw new Invalid(`${field} is too long (${max} characters at most).`);
  return s;
}

function money(v, field, allowZero = false) {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1e9 || (!allowZero && n === 0)) {
    throw new Invalid(`${field} must be ${allowZero ? "zero or more" : "more than zero"}.`);
  }
  return Math.round(n * 100) / 100;
}

function id(v, field) {
  if (!isId(v)) throw new Invalid(`${field} isn't a valid id.`);
  return v;
}

const optId = (v, field) => (v === undefined || v === null || v === "" ? "" : id(v, field));
const color = (v) => (typeof v === "string" && HEX.test(v) ? v : "#E4E0F0");

function list(v, max, field) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new Invalid(`${field} must be a list.`);
  if (v.length > max) throw new Invalid(`Too many ${field} (${max} at most).`);
  return v;
}

function realDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 2000 && y <= 2100;
}

export function cleanHouse(h) {
  if (!h || typeof h !== "object" || Array.isArray(h)) throw new Invalid("House settings are missing.");
  const members = list(h.members, 20, "people").map((m) => ({
    id: id(m?.id, "Person"),
    name: text(m?.name, 24, "Name"),
    color: color(m?.color),
  }));
  if (!members.length) throw new Invalid("Add at least one person.");
  const cats = list(h.cats, 30, "categories").map((c) => {
    const out = {
      id: id(c?.id, "Category"),
      name: text(c?.name, 40, "Category name"),
      color: color(c?.color),
      icon: ICONS.has(c?.icon) ? c.icon : "star",
      limit: money(c?.limit ?? 0, "A category limit", true),
    };
    if (c?.fixed) out.fixed = true;
    return out;
  });
  if (!cats.length) throw new Invalid("Add at least one category.");
  const bills = list(h.bills, 100, "bills").map((b) => {
    const day = Number(b?.day);
    if (!Number.isInteger(day) || day < 1 || day > 31) throw new Invalid("A bill's due day must be from 1 to 31.");
    const out = {
      id: id(b?.id, "Bill"),
      name: text(b?.name, 40, "Bill name"),
      amount: money(b?.amount, "A bill amount"),
      day,
      cat: id(b?.cat, "Bill category"),
      payer: optId(b?.payer, "Bill payer"),
    };
    if (b?.auto) out.auto = true;
    return out;
  });
  return {
    name: text(h.name, 40, "House name"),
    cur: text(h.cur ?? "$", 4, "Currency sign"),
    budget: money(h.budget, "The monthly budget"),
    sample: Boolean(h.sample),
    members,
    cats,
    bills,
  };
}

export function cleanExpense(e) {
  if (!e || typeof e !== "object" || Array.isArray(e)) throw new Invalid("Expense is missing.");
  if (typeof e.date !== "string" || !DATE.test(e.date) || !realDate(e.date)) throw new Invalid("Pick a real date.");
  const out = {
    date: e.date,
    what: text(e.what, 60, "What it was"),
    amount: money(e.amount, "The amount"),
    cat: id(e.cat, "Category"),
    who: optId(e.who, "Who paid"),
    ts: Number.isFinite(Number(e.ts)) ? Number(e.ts) : Date.now(),
  };
  if (e.bill) out.bill = id(e.bill, "Bill");
  return out;
}

export function cleanGoal(g) {
  if (!g || typeof g !== "object" || Array.isArray(g)) throw new Invalid("Goal is missing.");
  if (typeof g.by !== "string" || !MONTH.test(g.by)) throw new Invalid("Pick a month for the goal.");
  return {
    name: text(g.name, 40, "Goal name"),
    target: money(g.target, "The target"),
    saved: money(g.saved ?? 0, "Saved so far", true),
    by: g.by,
    color: color(g.color),
  };
}
