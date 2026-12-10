// Test helpers: an in-memory stand-in for Netlify Blobs, and a way to call
// the API function the way Netlify does.
import { setStoreFactory } from "../netlify/lib/core.mjs";
import handler from "../netlify/functions/api.mjs";

export function memoryStores() {
  const stores = new Map();
  const make = () => {
    const m = new Map();
    return {
      _map: m,
      async get(key, opts) {
        if (!m.has(key)) return null;
        const v = m.get(key);
        return opts?.type === "json" ? JSON.parse(v) : v;
      },
      async set(key, value) { m.set(key, String(value)); },
      async setJSON(key, value) { m.set(key, JSON.stringify(value)); },
      async delete(key) { m.delete(key); },
      async list({ prefix = "" } = {}) {
        return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) };
      },
    };
  };
  setStoreFactory((name) => {
    if (!stores.has(name)) stores.set(name, make());
    return stores.get(name);
  });
  return stores;
}

export function client(base = "https://kumba.test") {
  let cookie = "";
  return async function call(method, path, body, { header = true } = {}) {
    const headers = { "Content-Type": "application/json" };
    if (header) headers["X-Kumba"] = "1";
    if (cookie) headers.cookie = cookie;
    const res = await handler(new Request(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), { ip: "1.2.3.4" });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0].endsWith("=") ? "" : set.split(";")[0];
    return { status: res.status, body: await res.json() };
  };
}
