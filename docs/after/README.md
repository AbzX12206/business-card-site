# After the redesign

Recorded on 2026-12-02 in the same container as `docs/baseline/` (Node 22, Chromium 1243), demo content, no photos yet.

| Check | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `npm test` (unit) | 37 / 37 pass |
| `npm run test:e2e` (Chromium) | 32 / 32 pass (28 main + 4 analytics) |
| Lighthouse, mobile, `/en/` | Performance 100 · Accessibility 100 · Best practices 100 · SEO 100 · LCP 1.7 s · CLS 0 |
| Lighthouse, mobile, `/ru/` | Performance 99 · Accessibility 100 · Best practices 100 · SEO 100 · LCP 1.8 s · CLS 0.005 |
| `lhci autorun` (lighthouserc.json, 3 runs each) | all assertions pass |

Screenshots (`en-*`, `ru-*`) at 360 and 1280 px, first screen and full page, taken with reduced motion so that every section is visible.
Firefox and WebKit were not run here (browser download blocked in the container); CI runs them.
