# BUILD_STATUS — Sour Buy

_Last updated: 2026-11-03 · Iteration 1 (foundation)_

Legend: ✅ Implemented and tested · 🟡 Implemented but not tested · 🔑 Blocked by credentials · 🔎 Blocked by missing research · ⬜ Not implemented

"Tested" means an automated test or a verified database check, not "it looks right."

## Verified so far

- **28/28 unit tests pass** (`npm test`): pricing engine, catalog integrity, ZIP validation, territory eligibility.
- **Database live in Supabase** (`sourbuy`, us-west-1): schema applied, seed applied, counts verified — 34 models, 110 storage tiers, 140 colors, 443 SKUs (matches the TypeScript count exactly), 110 launch-MSRP observations (6 stored as UNKNOWN), 6 carrier-promo observations, 29 Swappa resale observations, 148 research-queue items.
- **Database guardrails verified by deliberately bad writes** (all rejected): editing a published rule set, a SKU mixing two models, a 300 GB storage tier, publishing an unverified meet-point address.
- **Not yet verified:** the Next.js app has never been compiled. The build workspace had no npm registry access, and CI needs a workflow file added by hand (see docs/OPERATIONS.md → CI).

## §1 Architecture & persistence
| Requirement | Status | Notes |
|---|---|---|
| Next.js + TypeScript + App Router + Tailwind | 🟡 | Written and syntax-checked; not yet compiled. |
| PostgreSQL with real persistence | ✅ | Supabase Postgres, private `app` schema. |
| Prisma ORM | ⬜ (deviation) | SQL migrations + `postgres` driver instead; see docs/OPERATIONS.md. |
| Firebase Auth / Realtime | ⬜ (deviation) | Replaced by Supabase Auth + Realtime; iteration 2. |
| Secure object storage for photos | ⬜ | `app.photos` table ready; bucket + upload API in iteration 2. |
| Zod validation, strict TS | 🟡 | All API inputs validated with Zod; `strict: true`. |
| Migrations, seed, env template, deploy, backup/restore docs | ✅ / 🟡 | Migration + seed verified in DB; docs written. |
| Background jobs | ⬜ | Retention/refresh jobs planned. |

## §2 Brand
| Requirement | Status | Notes |
|---|---|---|
| Original logo, icon, horizontal, stacked, white/dark variants | 🟡 | Generated into `public/brand/` at build. Wordmark text uses a font fallback in standalone SVGs (not outlined to paths). |
| Favicons 16/32/48, ICO, 180 Apple, 192/512, maskable 512, OG 1200×630, social 1080 | ✅ | Generated from one SVG master by `scripts/gen-icons.ts`; rendered and visually checked. Regenerated on every `npm run build`. |
| Web manifest + theme colors | 🟡 | `app/manifest.ts`. |
| Photographic assets | ⬜ | None used; hero phone is original SVG. |

## §3 Homepage & hero
| Requirement | Status | Notes |
|---|---|---|
| Hero copy, CTAs, sections (how it works, cracked glass, fulfillment, challenge, grading, trust, FAQ, owner, final CTA) | 🟡 | `app/page.tsx`. No fabricated reviews or totals. |
| Crack animation (once, 5 s or scroll, glass-only, reduced motion, no overflow) | 🟡 | `components/HeroPhone.tsx`. Needs on-device check. |

## §4 Catalog
| Requirement | Status | Notes |
|---|---|---|
| Every iPhone 11 → 18 incl. SE, e, Air, Duo | ✅ | 34 models (matches Swappa's list, read 2026-11-03). No base iPhone 18 / 18 Air — not released. |
| Canonical SKU per real storage × color | ✅ | 443 SKUs. iPhone 18 Pro / Pro Max have **0 SKUs** until colors are verified. |
| Eight separate price concepts | ✅ | `price_observations.price_type` (DB-constrained). |
| Source, timestamp, currency, condition, verification on every price | ✅ | DB check: null amount only allowed when UNKNOWN. |
| Facts verified against Apple | 🔎 | Only iPhone Duo storage/colors are Apple-verified (Apple Newsroom MY). 11–17 lineup is NEEDS_REVIEW (team knowledge); 17e/18 Pro from secondary sources. All queued in `app.research_queue`. |
| 18 Pro / Pro Max colors, 512 GB–2 TB prices, release dates | 🔎 | Marked UNKNOWN. |
| Current Apple retail / discontinued status for 16, 17 lines | 🔎 | Queued. |
| Admin refresh / override controls | ⬜ | Iteration 2 (admin). |

## §5–6 Pricing engine & cracked-glass difference
| Requirement | Status | Notes |
|---|---|---|
| Server-side engine: resale − repairs − fees − shipping − reserves − margin | ✅ | `lib/pricing/engine.ts`, 21 tests. |
| Condition, storage, color, carrier lock, financing, battery buckets | ✅ | Battery buckets: <85, 85–89, 90–93, 94–95, 96–99, 100, unknown (spec's "94–95 / 95–99" overlap resolved). |
| Independent per-defect deductions; multiple defects | ✅ | |
| No double deductions | ✅ | Exclusive groups + superseded-by rules; tested. |
| Cracked glass/display OK priced as glass repair | ✅ | Tested against dead-display pricing. |
| Model-specific repair overrides | ✅ | Tested. |
| Profit floor, never negative, minimum offer | ✅ | |
| Versioned, immutable rule sets & quotes | ✅ | DB triggers verified. |
| Fixed/percent/min/max adjustments | ✅ | |
| Repair costs validated against real repairs | 🔎 | All 20 seeded rules are `validated=false` business assumptions. |
| Resale values approved for live offers | 🔎 | 29 Swappa-derived bases are PENDING_REVIEW → quotes route to "needs a human" until approved (SQL in docs/OPERATIONS.md). |
| Cracked-glass policy SEO page | 🟡 | `/how-we-price-damage`. |

## §7–9 Wizard, damage assessment, honesty promise
| Requirement | Status | Notes |
|---|---|---|
| One question per screen, progress, big targets, back without losing answers | 🟡 | `components/Wizard.tsx`. |
| Server-side expiring draft autosave via random cookie | 🟡 | `/api/draft`, 7-day expiry, token stored hashed. |
| Branching (unlocked skips lock step; damage step only when needed; non-phone → manual) | 🟡 | |
| Numeric keyboard for ZIP; no IMEI for a quote | 🟡 | IMEI not requested anywhere yet. |
| "Great shape… except one little thing" + multi-defect checklist + crack follow-ups + "Not sure" | 🟡 | |
| Interactive phone diagram, defect illustrations, guided photo capture | ⬜ | Iteration 2. |
| Condition guide + honesty copy | 🟡 | `/condition-guide`. |

## §10–11 Same-day Utah & quote results
| Requirement | Status | Notes |
|---|---|---|
| ZIP-list eligibility (not distance) | ✅ | 70 ZIPs across 5 territories; tested. ZIP list itself 🔎 needs USPS confirmation. |
| Drop-off 7–12 %, courier 9–17 %, configurable, drop-off ≥ courier | ✅ | Clamped and tested. |
| Meet points unpublished until verified | ✅ | DB constraint verified. |
| No appointments advertised until bookings open | 🟡 | `booking_open=false`; UI says a time is confirmed first. |
| Schedules, capacity, blackout dates | 🟡 | Tables only; no admin UI. |
| Courier workflow + inspection app | ⬜ | `app.courier_jobs` table ready. |
| Results: mail-in first, same-day alongside, $ and % difference, breakdown, expiry, quote number | 🟡 | `/quote/[token]`. |
| Results reachable only by unguessable link | 🟡 | 256-bit token, stored as SHA-256. |
| Accept offer | ⬜ | Shows an honest "opens soon" path to contact. |

## §12, 14 Price challenge & notifications
| Requirement | Status | Notes |
|---|---|---|
| Humorous link, prefilled quote, minimal fields, comparability questions | 🟡 | `/challenge/[token]`. |
| Ticket + persistent record + urgent admin notification row in one transaction | 🟡 | Preview excludes contact details. |
| Screenshot evidence upload | ⬜ | Needs storage bucket. |
| Real-time red animated admin alert, acknowledge, email alert | ⬜ / 🔑 | Admin UI iteration 2; email needs a provider key. |

## §13, 16–20 Admin, telemetry, messaging, transactions
| Requirement | Status |
|---|---|
| Admin auth (allow-listed UID, MFA) and dashboard | ⬜ (tables ready) |
| Consent banner, telemetry, live/historical visitors | ⬜ (tables ready) |
| Admin-to-visitor floating message | ⬜ (table ready) |
| Customer contact collection with stated purpose + 90-day retention | 🟡 (challenge flow) |
| Transactions, tracking links, payouts with duplicate protection | ⬜ (DB enforces one payout per transaction and idempotency keys) |
| Admin pricing control panel | ⬜ |

## §21–25 Copy, owner promise, footer, a11y, SEO
| Requirement | Status | Notes |
|---|---|---|
| Brand voice, no unsupported superlatives | 🟡 | |
| Owner's promise section | 🟡 | |
| Footer exact phrase, dynamic ©, all 11 links resolve | 🟡 | |
| Mobile-first, 44 px targets, focus, reduced motion, safe areas | 🟡 | Needs device-width testing (320–1440 px). |
| Sitemap, robots, canonicals, OG, FAQ structured data | 🟡 | |
| 13 SEO landing pages (cities, broken iPhone value, battery…) | ⬜ | 1 of 13 done (`/how-we-price-damage`). |

## §26 Security
| Requirement | Status |
|---|---|
| Security headers (HSTS, CSP, frame-deny, nosniff, referrer, permissions) | 🟡 |
| Strict input validation, same-origin (CSRF) check on writes | 🟡 |
| Postgres-backed rate limiting (hashed IPs) | 🟡 |
| Private schema + RLS + revoked grants | ✅ |
| Duplicate payout protection (unique transaction, idempotency, confirmation required) | ✅ (DB constraints) |
| Admin MFA, webhook signatures, upload validation, retention jobs | ⬜ |

## §27 Tests
| Requirement | Status |
|---|---|
| SKU validity, invalid combos, pricing, multi-defect, battery, fulfillment, profit floor, expiry, territory, ZIP | ✅ |
| Challenge submission, admin auth, consent, presence, messaging, quote privacy, duplicate payment, E2E on mobile viewports | ⬜ |

## Deployment blockers
1. 🔑 **Database password** for `DATABASE_URL` (Supabase dashboard → Database → reset password) — needed by Render.
2. 🔑 **Public contact email** for `/contact`.
3. 🔑 **CI workflow** must be added by hand once (connector can't write `.github/workflows`).
4. 🔑 Payout provider and email provider (later iterations).
5. 🔎 Approve resale bases before quotes show real offers.
