# BUILD_STATUS — Sour Buy

_Last updated: 2026-11-04 · Iteration 3 (self-serve accept, damage diagram + photos, SEO pages, email, realtime, auto-deploy, mobile E2E)_

Legend: ✅ Implemented and tested · 🟡 Implemented but not tested · 🔑 Blocked by credentials · 🔎 Blocked by missing research · ⬜ Not implemented

"Tested" means an automated test or a verified database check, not "it looks right."

## Verified so far

- **Unit tests**: iteration 2's 46 plus 13 new ones (damage mapping, accept rules, payout-handle guard, email escaping, photo byte-sniffing) — the 13 new ones pass locally; CI runs the full set.
- **Photo privacy pipeline**: checked locally with sharp — a 3000×2000 JPEG carrying GPS + camera EXIF and orientation 6 comes out as a 1333×2000 JPEG with **no EXIF** and the rotation baked in.
- **Auto-deploy script**: simulated end-to-end (deploy, no-op tick, failed build leaves the live release untouched, failed health check rolls back, a known-bad commit isn't retried, next good commit goes live).
- **Database (Supabase `sourbuy`)**: migrations 0001–0004 applied. **0005 is written but not yet applied** — it needs your approval (see blockers).
- **CI on PR #4**: ❌ the `verify` job failed late in the run (63 s; passing runs take 68–86 s), so most likely a type error in the build or whole-repo type check. My changed files pass a local strict type check with stand-in types, and the E2E specs pass against real Playwright types, but the session can't read Actions logs or install Next/React/Postgres types, so the exact error is still unknown. **Do not merge until it's green.**
- The new E2E job lives in `docs/ci.yml.txt` until it's copied into `.github/workflows/ci.yml` (the GitHub connector can't write workflow files).

## Iteration 3 — what changed
| Requirement | Status | Notes |
|---|---|---|
| Customer self-serve "accept offer" | 🟡 | Accept button on the quote → method, contact, IMEI (Luhn-checked, stored as keyed hash + last 4), PayPal/Venmo/Zelle handle, six required boxes (owner, not lost/stolen, paid off, Activation Lock off, erased, honest). Creates the order, emails the tracking link, alerts admin. DB enforces one open order per quote; idempotency key blocks double taps; an IMEI already in an open order is refused. Rules unit-tested; full journey covered by E2E once the job is on. |
| Lost/stolen, financing, Activation Lock, ownership checks before a transaction | 🟡 | Customer attestations recorded with a timestamp. No third-party IMEI blacklist lookup yet (paid APIs). |
| Interactive phone diagram with selectable regions | 🟡 | Original SVG: front, top of screen (Face ID), back, cameras, left, right, top, bottom, inside. Every region is also a labelled chip for keyboard and screen-reader users. Regions with a problem turn red. |
| Conditional follow-up questions, "I'm not sure" | ✅ / 🟡 | Cracked glass → display / touch / marks / Face ID / lifting; back glass → severity / camera area; won't turn on → signs / charging / water; no service → lock / No SIM / blocked IMEI. Mapping to engine codes is unit-tested; "Not sure" is priced conservatively, never refused. |
| Defect illustrations | 🟡 | One original glyph per defect type. |
| Guided photo upload | 🟡 | Six slots on the quote and tracking pages. Browser shrinks to JPEG; server checks the bytes (not the name), re-encodes (EXIF/GPS gone), stores in the private `device-photos` bucket. 12 per phone, 8 MB each. Needs `SUPABASE_SECRET_KEY`; hidden until then. |
| Admin photo reviews | 🟡 | New **Photos** tab + a photo grid on each quote. Images stream through an admin-only route; no public or signed URLs. Mark "looks right" or "flag". |
| Email notifications | 🔑 | Order accepted (with tracking link), status updates (checkbox to skip), price-challenge replies, admin alerts for new orders and challenges. Without `RESEND_API_KEY` everything still works and emails are logged as skipped. The log keeps a hash of the address, never the body. |
| Magic links at volume | 🔑 | Point Supabase Auth SMTP at Resend (settings in docs/OPERATIONS.md). |
| Realtime alerts and chat | 🟡 | "Doorbell" pattern: DB triggers call `realtime.send` with an empty payload on a random 128-bit topic; browsers then refetch from our own authenticated APIs. Header badge, admin pages and the visitor chat bubble update instantly. Polling stays on as a slower fallback. |
| SEO landing pages | 🟡 | 11 new pages: sell my iPhone, sell a cracked iPhone, iPhone buyback, how we calculate offers, broken iPhone value, battery health, and Ogden / Salt Lake City / Provo / Logan / Tooele (real ZIP lists and meet-point status, no invented claims). "How we grade phones" and "Same-day buyback Utah" redirect to the existing pages instead of duplicating them. FAQ, Service and Breadcrumb structured data; related links; sitemap priorities. E2E checks one h1, description, canonical, valid JSON-LD and unique titles. |
| Loading speed | 🟡 | Skeleton screens on sell, quote, accept, track and admin; phone list cached in memory for 60 s (cleared when you change the catalog). |
| Auto-deploy on merge | ✅ (simulated) / 🔑 | Pull-based systemd timer on the Lightsail box: build beside the live release, swap, health-check, roll back on failure. Needs a one-time `install-autodeploy.sh` run on the server. |
| E2E tests on mobile viewports | 🟡 | Playwright at 320/375/390/430 px (journey, damage diagram, accept, tracking, overflow, 44 px tap targets) and 768/1440 px (layout). Runs against a throwaway Postgres built from the migrations + seed. Becomes ✅ once the workflow is copied in and goes green. |

## Still open
| Requirement | Status |
|---|---|
| Courier scheduling + inspection app | ⬜ (tables ready) |
| Prepaid shipping labels (today: bought by hand, e.g. Pirate Ship) | ⬜ |
| Payout provider + "Paid" confirmation webhook | 🔑 |
| IMEI blacklist / carrier-block lookup | 🔑 paid API |
| Retention cleanup job (drafts, contacts, photos, email log, sessions) | ⬜ |
| Repair costs validated against real repairs | 🔎 all 20 rules are estimates |
| iPhone 11–17 facts confirmed against Apple | 🔎 research queue in admin |
| Chat bubble drag-to-move | ⬜ |

## Deployment blockers (in order)
1. 🔑 **Apply migration 0005** before merging (approve the Supabase prompt when I run it, or paste the file into the Supabase SQL editor). The new code reads its columns, so merging first would break admin and chat.
2. 🔑 `IMEI_HASH_SECRET` in `~/sourbuy/.env.production` (online accept returns "not switched on yet" without it).
3. 🔑 Copy `docs/ci.yml.txt` into `.github/workflows/ci.yml` to switch on the E2E job.
4. 🔑 One-time on the server: `cd ~/sourbuy && git pull && bash scripts/deploy/install-autodeploy.sh`.
5. 🔑 Optional, free: `SUPABASE_SECRET_KEY` (photos), `RESEND_API_KEY` + sourbuy.com DNS records (email), Resend as Supabase SMTP.
6. 🔑 Payment provider + sales-tax handling before `PAYMENTS_ENABLED=true` (retail store).
7. 🔎 Market values for the 7 held-back storage sizes (admin → Spot-check) if you want them quotable.
