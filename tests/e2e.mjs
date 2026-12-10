// End to end: serves app/ and the real API function (with in-memory Blobs),
// then drives two phones with Playwright: sign in, load the sample, add an
// expense on one phone and see it on the other, clear the sample, set up a house.
// Run: npm run test:e2e   (needs Playwright with Chromium)
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { memoryStores } from "./helpers.mjs";
import handler from "../netlify/functions/api.mjs";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../app");

process.env.HOUSE_PASSCODE = "mango tree";
memoryStores();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = await handler(new Request(url, { method: req.method, headers: req.headers, body: req.method === "GET" ? undefined : body }), { ip: "127.0.0.1" });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  if (url.pathname === "/" || url.pathname === "/index.html") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(await readFile(path.join(root, "index.html")));
  }
  res.writeHead(404).end();
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;

const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); };
const browser = await chromium.launch();

async function phone(name) {
  const ctx = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  await p.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await p.goto(base);
  return p;
}
const text = (p) => p.textContent("#app");
const login = async (p, code) => {
  await p.waitForSelector("#login");
  await p.fill("#login [name=passcode]", code);
  await p.click("#login button");
};

try {
  const a = await phone("A");
  await login(a, "wrong");
  await a.waitForSelector("#login [role=alert]");
  check((await text(a)).includes("didn't work"), "wrong passcode message missing");

  await login(a, "mango tree");
  await a.waitForSelector("[data-act=try]");
  await a.click("[data-act=try]");
  await a.waitForFunction(() => document.querySelector("#app h1")?.textContent.includes("Moyo house"));
  check((await text(a)).includes("$964"), "sample budget not showing $964 left");

  const b = await phone("B");
  await login(b, "mango tree");
  await b.waitForFunction(() => document.querySelector("#app h1")?.textContent.includes("Moyo house"));

  await a.click("nav .add");
  await a.fill("[name=amount]", "10");
  await a.fill("[name=what]", "Test bread");
  await a.click("dialog button.btn");
  await a.waitForFunction(() => document.querySelector("#app").textContent.includes("$954"));

  // Phone B picks it up on its next poll (forced here instead of waiting 15s).
  await b.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await b.waitForFunction(() => document.querySelector("#app").textContent.includes("$954"), null, { timeout: 5000 }).catch(() => {});
  check((await text(b)).includes("$954") && (await text(b)).includes("Test bread"), "phone B didn't see phone A's expense");

  await b.reload();
  await b.waitForFunction(() => document.querySelector("#app h1")?.textContent.includes("Moyo house"));
  check(true, "");

  await a.click("[data-act=house]");
  await a.click("[data-clear]");
  await a.waitForSelector("#setup");
  await a.fill("#setup [name=name]", "Banda house");
  await a.fill("#setup [name=budget]", "1500");
  await a.fill("#setup [name=people]", "Chipo, Farai");
  await a.click("#setup button");
  await a.waitForFunction(() => document.querySelector("#app h1")?.textContent.includes("Banda house"));
  check((await text(a)).includes("$1,500"), "new house budget missing");

  await b.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await b.waitForFunction(() => document.querySelector("#app h1")?.textContent.includes("Banda house"), null, { timeout: 5000 }).catch(() => {});
  check((await b.textContent("#app h1")).includes("Banda house"), "phone B didn't see the new house");
  await a.screenshot({ path: path.resolve(root, "../tests/screens/e2e-new-house.png") }).catch(() => {});
} catch (e) {
  problems.push(e.message);
} finally {
  await browser.close();
  server.close();
}

const real = problems.filter(Boolean);
if (real.length) { console.error("FAILED\n" + real.join("\n")); process.exit(1); }
console.log("OK: sign-in, sample, sync between phones, reset and set-up all work.");
