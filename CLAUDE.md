# Kumba

Phone-first household budget app. See README.md for screens, data and the analysis rules.

- The app is one file, `app/index.html`: vanilla JS, no build step. It's also published as a Claude artifact (slug `c992f214-6ff5-4118-b543-63654ea291f1`). After changing the file, republish it there so the live version matches.
- Storage is the artifact's `db` capability (`house/main`, `expenses/<id>`, `goals/<id>`). With no `db` (opened as a file, or signed out) it runs a preview on the sample household. Don't save starter data on load.
- Values from the database are untrusted: escape them with `esc()` or set via `textContent`. Colours go through `col()`.
- Match the design in `design/` and the tokens in README.md. Touch targets 44px+, inputs 16px, light and dark must both read well.
- Copy is warm and plain. No shame or fear about money. Savings estimates must show how they were worked out.
- Run `node tests/screens.js` before committing.
