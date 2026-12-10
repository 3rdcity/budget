# Kumba

Phone-first household budget app. See README.md for screens, data and the analysis rules.

- The app is one file, `app/index.html`: vanilla JS, no build step. It's also published as a Claude artifact (slug `c992f214-6ff5-4118-b543-63654ea291f1`). After changing the file, republish it there so the live version matches.
- Storage: inside Claude it's the artifact's `db` capability. On Netlify, `netlifyAdapter()` in the page gives the same `doc()/collection()/onSnapshot()` shape over `/api` (netlify/functions/api.mjs, Blobs store `kumba`). Opened as a file it runs a preview on the sample household. Don't save starter data on load.
- New or changed fields: update `netlify/lib/schema.mjs` (the server drops anything it doesn't know), the `clean*` functions in the page, and the forms.
- Sign-in on Netlify is one shared `HOUSE_PASSCODE`. Writes need the `X-Kumba: 1` header (CSRF guard).
- Values from the database are untrusted: escape them with `esc()` or set via `textContent`. Colours go through `col()`.
- Match the design in `design/` and the tokens in README.md. Touch targets 44px+, inputs 16px, light and dark must both read well.
- Copy is warm and plain. No shame or fear about money. Savings estimates must show how they were worked out.
- Before committing: `npm test`, `npm run test:e2e`, `npm run test:screens`.
