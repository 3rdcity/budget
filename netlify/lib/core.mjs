// Shared helpers for the Kumba API: storage, sign-in, responses.
import { getStore } from "@netlify/blobs";
import { createHmac, createHash, timingSafeEqual, randomBytes } from "node:crypto";

// ---------- storage ----------
// Keys in the "kumba" store: house, expenses/<id>, goals/<id>, meta/rev.
// Tests swap in an in-memory store with setStoreFactory().
let factory = (name) => getStore({ name, consistency: "strong" });
export const setStoreFactory = (f) => { factory = f; };
export const dataStore = () => factory("kumba");
export const limitStore = () => factory("kumba-limits");

// Every write changes the revision, so phones can poll cheaply and only
// reload everything when something changed.
export async function bumpRev(store = dataStore()) {
  const rev = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  await store.set("meta/rev", rev);
  return rev;
}

export async function readRev(store = dataStore()) {
  return (await store.get("meta/rev")) || "";
}

async function readPrefix(store, prefix) {
  const { blobs } = await store.list({ prefix });
  const items = await Promise.all(
    blobs.map(async ({ key }) => {
      const data = await store.get(key, { type: "json" });
      return data ? { id: key.slice(prefix.length), ...data } : null;
    }),
  );
  return items.filter(Boolean);
}

export async function readAll(store = dataStore()) {
  const [rev, house, expenses, goals] = await Promise.all([
    readRev(store),
    store.get("house", { type: "json" }),
    readPrefix(store, "expenses/"),
    readPrefix(store, "goals/"),
  ]);
  return { rev, house: house || null, expenses, goals };
}

// ---------- responses ----------
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

export const error = (status, message, extra = {}) => json({ error: message, ...extra }, status);

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "That's too much data in one go.");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON body.");
  }
}

// ---------- sign-in ----------
// One shared passcode for the house, set as HOUSE_PASSCODE in Netlify.
const COOKIE = "kumba_session";
const SESSION_DAYS = 60;

export const passcodeConfigured = () => Boolean(process.env.HOUSE_PASSCODE);

function secret() {
  const explicit = process.env.SESSION_SECRET;
  if (explicit && explicit.length >= 16) return explicit;
  const pc = process.env.HOUSE_PASSCODE;
  if (!pc) return null;
  // Derived from the passcode, so changing it signs every phone out.
  return createHash("sha256").update("kumba-session:" + pc).digest("hex");
}

const sign = (payload, key) => createHmac("sha256", key).update(payload).digest("base64url");

export function passcodeMatches(candidate) {
  const pc = process.env.HOUSE_PASSCODE;
  if (!pc || typeof candidate !== "string") return false;
  const a = createHash("sha256").update(candidate.trim()).digest();
  const b = createHash("sha256").update(pc.trim()).digest();
  return timingSafeEqual(a, b);
}

function cookie(req, value, maxAge) {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function sessionCookie(req) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ iat: now, exp: now + SESSION_DAYS * 86400, n: randomBytes(6).toString("base64url") })).toString("base64url");
  return cookie(req, `${payload}.${sign(payload, secret())}`, SESSION_DAYS * 86400);
}

export const clearCookie = (req) => cookie(req, "", 0);

export function signedIn(req) {
  const key = secret();
  if (!key) return false;
  const raw = (req.headers.get("cookie") || "").split(";").map((s) => s.trim()).find((s) => s.startsWith(COOKIE + "="));
  const token = raw ? raw.slice(COOKIE.length + 1) : "";
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(payload, key));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof data.exp === "number" && data.exp > Date.now() / 1000;
  } catch {
    return false;
  }
}

// Reads need a session. Writes also need a custom header, which a browser
// won't send cross-site without a CORS preflight (CSRF guard).
export function requireSession(req) {
  if (!signedIn(req)) throw new HttpError(401, "Please sign in again.");
  if (req.method !== "GET" && req.headers.get("x-kumba") !== "1") throw new HttpError(403, "Missing request header.");
}

// ---------- rate limiting ----------
export function clientIp(req, context) {
  return context?.ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

const limitKey = (bucket, key) => `${bucket}/${createHash("sha256").update(key).digest("hex").slice(0, 32)}`;

// Fixed window counter. Enough to slow down passcode guessing.
export async function rateLimit(bucket, key, limit, windowSeconds) {
  const store = limitStore();
  const id = limitKey(bucket, key);
  const now = Date.now();
  const entry = (await store.get(id, { type: "json" })) || { count: 0, start: now };
  if (now - entry.start > windowSeconds * 1000) {
    entry.count = 0;
    entry.start = now;
  }
  entry.count += 1;
  await store.setJSON(id, entry);
  if (entry.count > limit) throw new HttpError(429, "Too many tries. Wait a few minutes and try again.");
}

export const resetRateLimit = (bucket, key) => limitStore().delete(limitKey(bucket, key));
