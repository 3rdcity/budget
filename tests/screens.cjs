// Smoke test: opens the app at iPhone size (preview mode, sample data),
// screenshots every screen in light and dark, adds an expense, and fails
// on script errors or a page wider than the phone.
// Run: node tests/screens.cjs   (needs Playwright with Chromium)
const path = require('path');
const fs = require('fs');
const { chromium, devices } = require('playwright');

const page = 'file://' + path.resolve(__dirname, '../app/index.html');
const out = path.resolve(__dirname, 'screens');
fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, colorScheme: scheme });
    const p = await ctx.newPage();
    p.on('pageerror', e => problems.push(`${scheme}: ${e.message}`));
    // Fonts are blocked so the test runs offline; the app falls back to system fonts.
    await p.route('**/fonts.googleapis.com/**', r => r.abort());
    await p.goto(page);
    await p.waitForTimeout(500);
    for (const v of ['home', 'spending', 'save', 'goals', 'bills']) {
      await p.evaluate(v => (location.hash = v), v);
      await p.waitForTimeout(300);
      await p.screenshot({ path: `${out}/${scheme}-${v}.png`, fullPage: true });
      const w = await p.evaluate(() => document.documentElement.scrollWidth);
      if (w > 390) problems.push(`${scheme} ${v}: page is ${w}px wide`);
    }
    if (scheme === 'light') {
      await p.evaluate(() => (location.hash = 'spending'));
      await p.waitForTimeout(200);
      await p.click('nav .add');
      await p.fill('[name=amount]', '12.50');
      await p.fill('[name=what]', 'Test bread');
      await p.click('dialog button.btn');
      await p.waitForTimeout(300);
      const first = await p.textContent('#app .card .row .t b');
      if (first !== 'Test bread') problems.push(`new expense not listed first (got "${first}")`);
    }
    await ctx.close();
  }
  await browser.close();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log('OK. Screenshots in tests/screens/');
})();
