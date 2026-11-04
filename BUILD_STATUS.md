# BUILD_STATUS — Sour Buy

_Last updated: 2026-11-03 · Iteration 2 (pricing v2, accounts, admin, hidden store, telemetry)_

Legend: ✅ Implemented and tested · 🟡 Implemented but not tested · 🔑 Blocked by credentials · 🔎 Blocked by missing research · ⬜ Not implemented

"Tested" means an automated test or a verified database check, not "it looks right."

## Verified so far

- **46/46 unit tests pass** (`npm test`). They cover the pricing engine (v1 cost-plus and v2 market-percent), $X9 retail rounding, CSV parsing, the admin pricing form, the spreadsheet import preview, model search, open-redirect protection, telemetry redaction/consent, catalog integrity and territories.
- **Database (Supabase `sourbuy`)**: migrations 0001–0003 applied.
  - Catalog: 34 models and 475 SKUs.
  - Rule set v2 is published (mail-in −20%, drop-off −33%, courier −38% of market) and v1 is retired.
  - Market values: Brandon approved the spot-check on 2026-11-03, so 94 market values are live (31 models). 7 are held back for manual pricing: 11 Pro 256/512GB, 13 Pro 1TB, 14 Plus 512GB (cheaper than a smaller tier on Swappa) and 18 Pro, 18 Pro Max, Duo (model-wide average only). 94 retail list prices are seeded (Swappa rounded to the nearest $X9). SQL `round_to_x9` matches the TypeScript version.
- **CI is green on PR #2**: unit tests, seed generation, `next build` and a whole-repo typecheck all pass.

## Iteration 2 — what changed
| Requirement | Status | Notes |
|---|---|---|
| Buyback offers derived from Swappa, not copied | ✅ | Each method sits a fixed % below market value. Repairs, battery and carrier-lock deductions still come off. There's also a $25 minimum margin and a $5 minimum offer. |
| Spot-check, then publish all prices | 🟡 | `/admin/pricing/spot-check` shows 8 sample prices, then either "All good — publish" or "review all". Anomalous tiers and model-wide guesses never bulk-publish. |
| Unpriced items hidden from customers | 🟡 | The wizard and search list only models/storage sizes with an approved market value. The store lists only phones with a price. |
| Admin edits offer %s, condition, battery, lock, repair costs without code | 🟡 | Draft → preview (live vs draft) → publish. Published versions stay immutable. |
| Retail store at Swappa ×$X9 | 🟡 | List prices can be refreshed from the market. Hand-set prices are protected unless "include hand-set prices" is ticked. |
| Retail store hidden | 🟡 | Reachable only via the secret `RETAIL_PATH`. A direct `/store-internal` hit gets a 404. Responses send `X-Robots-Tag: noindex` plus meta robots. The store isn't in robots.txt or the sitemap, and no link points to it. |
| Cart + checkout, payments off | 🟡 | Every order is a `TEST_NO_PAYMENT` order: no charge, and the phones stay available. The DB forbids marking a test order paid. |
| Change prices one by one or in bulk via spreadsheet | 🟡 | Download the current sheet, edit it, upload, preview every change, then apply. Covers store list prices, per-phone overrides and buyback market values. Every change is recorded in history. |
| Inventory tracking | 🟡 | One row per phone: status flow, cost, repair cost, margin, location, and IMEI stored as a keyed hash plus the last 4 digits. |
| Order search & updates | 🟡 | Buyback orders (created from a quote) and store orders. "Paid" can't be set by hand. |
| Customer accounts (email magic link) | 🟡 | `/login`, `/account` (my quotes, my orders), "save this quote". |
| Admin-mode toggle, Brandon only | 🟡 | Requires an allow-listed UID in `app.admin_users` plus a TOTP code each session. Non-admins get 404 on `/admin`. |
| Live visitors, visit history, pages visited | 🟡 | Consent banner (Accept / Reject / Customize) and a 15 s heartbeat. Paths are stored with secret tokens redacted. No fingerprinting, keystrokes or replays. |
| Admin-initiated chat bubble | 🟡 | Only to live visitors who opted in. Floats gently, pauses on hover, honours reduced motion. Dismissing it pops the bubble, and the visitor can reply. Not draggable yet. |
| Red pulsing alerts for challenges / replies | 🟡 | In the header and admin nav, polled every 20 s (not websockets). Respects reduced motion. |
| Customer tracking page for buyback orders | 🟡 | `/track/<secret>`. "Paid" is shown only after the payout provider confirms. |
| Predictive model search ("iPhone 16 p") | ✅ / 🟡 | Matching is unit-tested. Storage chips jump straight to the color step, and the ZIP is asked at the end. |
| Settings editor, catalog toggles, research queue, audit log | 🟡 | All in admin. |

## Still open (unchanged from iteration 1 unless noted)
| Requirement | Status |
|---|---|
| Interactive phone diagram, defect illustrations, guided photo upload | ⬜ |
| Courier scheduling + inspection app | ⬜ (tables ready) |
| Customer self-serve "accept offer" (today: admin creates the order from the quote) | ⬜ |
| Email notifications (challenge replies, magic links at volume) | 🔑 needs SMTP / Resend |
| 12 remaining SEO landing pages | ⬜ |
| Supabase Realtime for alerts/chat (polling today) | ⬜ |
| E2E tests on mobile viewports | ⬜ |
| Repair costs validated against real repairs | 🔎 all 20 rules are estimates |
| iPhone 11–17 facts confirmed against Apple | 🔎 research queue in admin |

## Deployment blockers
1. 🔑 `DATABASE_URL` (Supabase DB password) on Render.
2. 🔑 Supabase Auth → URL configuration: Site URL = the Render URL; add `<site>/auth/callback` to Redirect URLs.
3. 🔑 After Brandon's first sign-in, his auth UID goes into `app.admin_users` (one SQL insert).
4. 🔑 `RETAIL_PATH` set in Render (kept out of git). `IMEI_HASH_SECRET` is auto-generated by the blueprint.
5. 🔑 SMTP provider for magic-link email beyond Supabase's built-in low rate limit.
6. 🔑 Payment provider + sales-tax handling before `PAYMENTS_ENABLED=true`.
7. 🔎 Set market values for the 7 held-back storage sizes (admin → Spot-check) if you want them quotable.
