# Kumba

A household budget app for phones. The house logs expenses, watches category limits, keeps track of bills and savings goals, and gets a spending analysis with practical ways to save.

Live version (a Claude artifact): https://claude.ai/artifact/Rth4G5eaAcJW5pbStZyyKW

## What's here

```
app/index.html              the whole app: one HTML file, no build step
netlify/functions/api.mjs   the API (sign-in, read, write, import, reset)
netlify/lib/core.mjs        storage, sessions, rate limiting
netlify/lib/schema.mjs      validation for every stored field
design/*.dc.html            the original screen designs (Main, Spending, Goals, Mobile)
docs/HANDOFF.md             the original build brief
tests/                      API tests, a two-phone end-to-end test, screenshots
```

The design files load a `support.js` from the design tool that isn't in this repo. Open them for layout, copy and styles, not as working pages.

## Where it runs

The same `app/index.html` works in three places and picks its storage itself:

- **Netlify** (shared storage). The page talks to `/api`, which keeps the house in Netlify Blobs. Everyone signs in with one house passcode and phones stay signed in for 60 days. Other phones' changes show up within about 15 seconds, or straight away when the app comes back to the screen.
- **Claude artifact.** Uses the artifact's own database. Anyone the page is shared with as a Contributor can add expenses.
- **Opened as a file.** No storage, so it shows a preview with a sample household. Changes vanish when you leave.

## Setting up on Netlify

1. Connect the repo in Netlify. `netlify.toml` already says what to publish and where the functions are. Leave the build command and publish directory empty in the Netlify UI.
2. In Site configuration → Environment variables, add `HOUSE_PASSCODE` with a passcode for the house (a few words is easier to type on a phone than random characters).
3. Redeploy. Open the site, enter the passcode, then set up your house or try the sample month.

Changing `HOUSE_PASSCODE` signs every phone out. Optionally set `SESSION_SECRET` (16+ characters) to keep sessions independent of the passcode.

Passcode guesses are limited to 8 per 15 minutes per IP. Anyone with the address and the passcode can see and change everything, so treat the passcode like a shared house key. Per-person logins would be the next step if that's not enough.

## Tests

```bash
npm install
npm test               # API and validation
npm run test:e2e       # two phones against the real API (needs Playwright)
npm run test:screens   # every screen, light and dark, preview mode
```

Screenshots go to `tests/screens/` (git-ignored).

## Screens

- **Home** (`#home`): budget left, daily allowance, ways-to-save teaser, category tiles, upcoming bills, latest expenses, who's spending, next goal
- **Spending** (`#spending`): month switcher, category filters, expenses by day, "Where it went"
- **Save** (`#save`): the spending analysis (below)
- **Goals** (`#goals`): goal cards with rings, add money, new goal
- **Bills** (`#bills`): regular bills, "Mark paid" logs them as expenses
- The centre + opens the add-expense sheet. The gear opens House settings (budget, limits, people, invite).

## Spending analysis

All rules, no AI, so every number can be traced. It lives in `analyse()` and `RULES` in `app/index.html`.

- **Month-end forecast per category.** Spending so far + unpaid bills + what last month spent after today's date. Items bought 3+ times last month are assumed to keep coming. One-offs already bought this month aren't counted again.
- **Heads up.** A category forecast to go over its limit by 5% (and at least $10), or up 25% (and at least $25 or 15% of the limit) on the same date last month.
- **Ideas.** Repeat costs spotted by keyword over the last two months: groceries, fuel, fares, airtime and data, takeaways, subscriptions. Each shows its saving estimate and how it was worked out. "Not for us" hides one for the month (kept in the browser only).
- **Set aside.** A category forecast to finish at least $30 and 25% under its limit gets a button to move the spare into a goal.
- **Pace chart** and a category-by-category comparison with last month at the same date.

## Data

The same shape in both backends. On Netlify the keys live in the Blobs store `kumba` (`house`, `expenses/<id>`, `goals/<id>`, plus `meta/rev`, which changes on every write so phones can poll cheaply). In the Claude artifact they're database paths:

| Path | What |
|---|---|
| `house/main` | name, currency sign, budget, members, categories (limit, colour, icon, `fixed`), bills |
| `expenses/<id>` | date (`YYYY-MM-DD`), what, amount, cat, who, optional `bill` id, ts |
| `goals/<id>` | name, target, saved, by (`YYYY-MM`), colour |

## Decisions made for the open questions in the brief

- Savings top-ups sit outside the monthly budget.
- No cost-splitting between members yet. It records who paid.
- One currency, set as a symbol in House settings (default `$`).

## Design tokens

Plus Jakarta Sans 400–800. Ground `#F2EFFC`, card `#FFFFFF`, ink `#16141F`, muted `#5C5870`, hairline `#EEEBF7`, hero lavender `#B9A5FF`, primary action sun `#FFC56E` with ink text. Categories: Groceries `#FFC56E`, Rent & home `#AFCDFF`, Utilities `#F7B6EE`, Transport `#A6E6C9`, School & kids `#D6CCFF`, Fun & eating out `#FFC2B3`. Dark mode keeps the pastels with ink text on a `#14121C` ground.
