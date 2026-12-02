# Baseline before the redesign (stage 1)

Recorded on 2026-12-02 from commit `407a09b` (the template as uploaded), in a cloud container with Node 22 and Chromium 1243.

| Check | Result |
|---|---|
| `npm test` (unit) | 26 / 26 pass |
| `npm run build` | builds (the README said it had never been run) |
| `npm run test:e2e` | 24 / 24 pass (20 main + 4 analytics), Chromium only |
| Lighthouse, mobile, `/` | Performance 100 · Accessibility 100 · Best practices 100 · SEO 92 |
| LCP / CLS / TBT | 1.4 s / 0 / 60 ms |

SEO lost points only on `robots.txt` (no file; the preview server answered with the page).
The CI workflow that the README mentions (`.github/workflows/ci.yml`) did not exist.

Screenshots: `root-360-first.png`, `root-360-full.png`, `root-1280-first.png`, `root-1280-full.png`.
