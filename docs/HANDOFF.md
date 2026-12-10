# Kumba: household budget web app (build brief)

Design source: the `.dc.html` files in `design/`. Each one is one screen. Open them to see the exact layout, copy and styles. Build the app to match them.

## Screens
- `Main.dc.html`: Dashboard. Greeting and week strip, budget hero (amount left, progress bar, daily allowance), "Who's spending" by member, six category tiles, upcoming bills, latest expenses, featured savings goal.
- `Spending.dc.html`: Month switcher, category filter chips, expenses table with a total, "Where it went" bars, Quick add form.
- `Goals.dc.html`: Savings total hero, goal cards with progress rings, "Start a new goal" tile.
- `Mobile.dc.html`: Phone home at 390×844 with a bottom pill nav and a centre Add button.

## Design tokens
- Font: Plus Jakarta Sans (400–800)
- Ground #F2EFFC · Card #FFFFFF · Ink #16141F · Muted text #5C5870 · Hairline #EEEBF7
- Category colors (each category keeps its color everywhere): Groceries #FFC56E · Rent & home #AFCDFF · Utilities #F7B6EE · Transport #A6E6C9 · School & kids #D6CCFF · Fun & eating out #FFC2B3
- Hero lavender #B9A5FF. Primary action: sun #FFC56E with ink text
- Radii: cards 30–36px, controls fully round. Touch targets ≥44px
- Progress fills are always ink on a translucent white track

## Data model (suggested)
- Household → members (name, colour)
- Category (name, colour, icon, monthly limit)
- Expense (date, description, amount, categoryId, memberId)
- Bill (name, amount, due date, categoryId, payer, autopay)
- Goal (name, target, saved, target date)

## Derived numbers
- left = budget − sum(expenses this month)
- daily allowance = left ÷ days remaining in the month
- per-category spent and remaining, plus tile status (Paid / Watch it / On track / Plenty left)
- a goal's monthly need = (target − saved) ÷ months to its target date

## Open decisions
- Are savings top-ups part of the monthly budget or outside it?
- How are costs split between members (equal shares, a fixed share, or each payer covers their own)?
- Which currency, or several (USD default in the mocks)?

## Suggested stack
Next.js + Tailwind + a simple DB (SQLite/Prisma or Supabase). Multi-user household with an invite link.
