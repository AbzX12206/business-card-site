# After the redesign (v4, Kazakhstan)

Recorded on 2026-12-03 in the same container as `docs/baseline/` (Node 22, Chromium 1243), demo content for Aktau, no photos yet.

| Check | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `npm test` (unit) | 43 / 43 pass |
| `npm run test:e2e` (Chromium) | 39 / 39 pass (33 main + 4 analytics + 2 map with a MapGL stub) |
| Lighthouse, mobile 360 px, `/kk/` | Performance 99 · Accessibility 100 · Best practices 100 · SEO 100 · LCP 1.5 s · CLS 0 · TBT 100 ms |
| Lighthouse, mobile 360 px, `/ru/` | Performance 100 · Accessibility 100 · Best practices 100 · SEO 100 · LCP 1.5 s · CLS 0 · TBT 0 ms |

Screenshots (`kk-*`, `ru-*`) at 360 and 1280 px, first screen and full page, taken with reduced motion so that every section is visible.
Firefox and WebKit were not run here (browser download blocked in the container); CI runs them.
Not verified here: a live 2GIS map with a real key, the real entrance coordinates, a real KZ lead store and Telegram chat.
