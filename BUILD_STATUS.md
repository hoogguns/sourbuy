# BUILD_STATUS — Sour Buy

_Last updated: 2026-11-13 · Iteration 5 in progress (immersive home page, Guides strip) · iteration 4 complete 2026-11-08_

Legend: ✅ Implemented and tested · 🟡 Implemented but not tested · 🔑 Blocked by credentials · 🔎 Blocked by missing research · ⬜ Not implemented

"Tested" means an automated test or a verified database check, not "it looks right."

## Verified so far

- **Unit tests**: iteration 2's 46 plus 13 new ones (damage mapping, accept rules, payout-handle guard, email escaping, photo byte-sniffing) — the 13 new ones pass locally; CI runs the full set.
- **Photo privacy pipeline**: checked locally with sharp — a 3000×2000 JPEG carrying GPS + camera EXIF and orientation 6 comes out as a 1333×2000 JPEG with **no EXIF** and the rotation baked in.
- **Auto-deploy script**: simulated end-to-end (deploy, no-op tick, failed build leaves the live release untouched, failed health check rolls back, a known-bad commit isn't retried, next good commit goes live).
- **Database (Supabase `sourbuy`)**: migrations 0001–0007 applied and verified (0005: one-open-order index, email log, triggers, private photo bucket; 0006: market-value columns and 4 market tables; 0007: Samsung Galaxy catalog; RLS on every `app` table, no public access). Market values: all 153 suggestions approved (100 iPhone, 53 Galaxy), none waiting (checked 2026-11-07).
- **CI**: ✅ `verify` and ✅ `e2e` green before every merge since PR #4 (latest: #13). 114+ browser checks at 320–1440 px, full quote → accept → tracking journey. Job time limits, an npm retry and a Playwright browser cache keep the Browser step from hanging.
- **Legal**: Terms of Service and Privacy Policy approved by counsel for use on the site (2026-11-05); draft banners removed, and E2E fails if one comes back.
- **Production (sourbuy.com on Lightsail)**: ✅ auto-deploy installed (PR #5 fixed dependency reuse on first deploy). ✅ Photo uploads fixed (PR #6: `/api/photos` skips the Node middleware, which broke multipart bodies). ✅ Live alerts verified: Realtime partitions created by the first browser connection and a database ping delivered.

## Iteration 5 — in progress
| Requirement | Status | Notes |
|---|---|---|
| Immersive home page | ✅ (E2E) | PR #15. Phone fully on screen on landing at every size (320×548 up to 1440), glass cracks once it's been in full view for 1.2 s. Pinned cracked-glass story (4 beats), reveal-on-scroll, scroll progress bar. Reduced motion and no-JavaScript visitors see everything. |
| Home page sideways lock | ⏸ parked (PR #16, not merged) | `overflow-x: clip` + `touch-action: pan-y pinch-zoom` on the home page, calmer motion. The wobble Brandon saw went away on its own; kept in reserve. |
| "Fresh from the Guides" strip on the home page | ✅ (unit + E2E with a mocked feed) · 🟡 live once posts are published | Latest 8 published posts from the WordPress blog, one at a time: category, title, teaser, link. Loads only when scrolled near; same-site request, published posts only, titles shown as plain text, only links under /selling-tech-guides/ kept. Moves on every 6 s, never while touched, hovered, focused, off screen or with reduced motion; pause/back/next buttons. Falls back to a "Browse the guides" link if WordPress can't be reached. |
| Sour Buy Writer (WordPress plugin, outside this repo) | 🟡 tested with a stand-in WordPress | 1.1: Groq instead of Gemini (key at console.groq.com/keys). 1.2: starter set of 7 categories; the AI files each draft using category names and descriptions; "Sort uncategorized posts" (25 per click, one request). |

## Iteration 4 — what changed
| Requirement | Status | Notes |
|---|---|---|
| Quote line "Market data, Nov 3, 2026" (no source name, no time; date = day the value last changed) | ✅ | PR #7, unit-tested. Old frozen quotes relabelled at display time. Formula values say "Market estimate". |
| Hidden store on Lightsail (EPROTO proxy error) | ✅ | PR #7: no middleware rewrite any more (header tag + config rewrite). E2E runs a second server started exactly like Lightsail (127.0.0.1, X-Forwarded-Proto https) and checks the store opens and can't be reached any other way. |
| Automatic market values: launch price × age estimate | ✅ (verified in production) | PR #8. Default iPhone curve keeps 100% when nearly new, 78%/year after; typical miss 8% against the 38 imported iPhone values, leaning low. Samsung has its own, more cautious curve (not fitted yet). "Fitted to your approved values" suggests numbers in admin. First nightly check ran 2026-11-05 17:36 UTC: 100 suggestions, 0 errors. |
| Paste-a-link price sources (public or paid hidden URL), read daily, with your % / $ offsets | 🟡 | CSV, JSON, HTML tables, or "iPhone 14 Pro 256GB $412" lines. Parsing, matching, offsets and URL guards unit-tested; not yet run against a real source (none added). https only; private/internal addresses refused inside the DNS lookup; 3 redirects, 20 s, 5 MB; links masked in admin and audit log. |
| Review before anything big changes | ✅ | Same-source moves ≤15% apply themselves; <2% / <$5 ignored; first values, source switches, big swings and hidden sizes wait in Admin → Market values. Hand-set values are locked 🔒. Every rule unit-tested. |
| iPhone 18 Pro / 18 Pro Max / Duo quotable | ✅ (database check) | Their first values were approved with the rest of the iPhone values. |
| Terms forbid scraping and commercial use of our prices (modeled on Swappa's terms, in our own words) | ✅ approved by counsel (2026-11-05) | Limited personal licence; no robots/scrapers/headless browsers; no building price lists, datasets or AI training from our prices; no getting around robots.txt or rate limits; block/cancel remedies. Quote screen says "By tapping Show my offer you agree to our Terms". E2E checks the section renders. |
| Bot throttle that lets Google through | ✅ (unit + E2E) | Middleware token bucket per IP (240 burst, 2/s), 429 + Retry-After. Google, Bing and Apple crawlers verified by reverse + forward DNS and never throttled; a fake "Googlebot" is refused. Scripting tools (curl, python-requests, Scrapy…) refused on the APIs. Quote creation capped per IP: 7 / 10 min, 12 / hour, 15 / day (every quote counts, same phone or not; the signed-in admin and the server itself are exempt). E2E proves the 8th quote in 10 minutes gets 429. robots.txt shuts out AI-training crawlers (GPTBot, CCBot, Google-Extended…) without touching search. In memory, $0. |
| Helper keys: your devices and trusted AI assistants skip the limits | ✅ (unit + E2E) · on in production (`HELPER_KEY_SECRET` set; first key issued 2026-11-07) | Admin → Helper keys: "Exempt this device" (6 months, HttpOnly cookie) or a key for an AI assistant (1 day–90 days), sent as the `X-SourBuy-Key` header or entered once at /helper. Keys are HMAC-signed, so the middleware checks them in memory (no database) and they expire on their own; revoking stops quotes immediately. The signed-in admin is never capped. E2E: a keyed visitor makes 10 quotes uncapped and gets past the tool block; a forged key doesn't; /helper stores and forgets an HttpOnly cookie. |
| Every sitemap page live | ✅ (E2E) | CI loads all 24 sitemap URLs: 200, no redirect, not noindex, canonical matches, not blocked by robots.txt. `scripts/check-sitemap.sh` checks the live site. |
| Samsung Galaxy S21–S26 (base, +, Ultra, FE, Edge) | ✅ (CI + database check) · 🔎 facts in the research queue | PR #9: 24 models, 55 storage sizes, 323 real SKUs from Samsung US Newsroom pages (base prices, dates, colors primary; most upper-tier prices product knowledge, flagged in the research queue). Wizard asks Apple / Samsung / someone else; brand-aware hints, search ("samsung s24", "S24+"), price-source matching, anti-theft wording (Google/Samsung accounts), get-it-ready steps. Migration run locally twice (idempotent); CI runs it after the seed. 53 of 55 storage sizes have approved market values and quote; S23 FE and S26 FE 256GB have no launch price yet, so they don't. |
| Galaxy phones labelled "Samsung", never "Apple Galaxy" | ✅ (unit) | PR #11: brand comes from the catalog, not a hard-coded "Apple"; search and FAQ updated. |
| Price-challenge link looks like a button | ✅ (E2E) | PR #13: "The other guys offered more. Can you beat it?" with a 2px forest border on the lemon pill (lime on hover). The /challenge page quotes the same words. E2E checks it's visible, links to the challenge form and has the border. |
| Selling Tech Guides blog (WordPress at /selling-tech-guides/) | 🟡 server set up by Brandon · ✅ (E2E) app side | Free WordPress beside the app, routed by Caddy, kept away from the app's secrets (`open_basedir`, locked home folder). "Sour Buy Guides" block theme matches the buyback site. This repo: robots.txt lists the blog's `sitemap_index.xml` and keeps `wp-admin` out of search; footer links to Guides; `check-sitemap.sh` checks both sitemaps; setup written up in docs/OPERATIONS.md. |

## Iteration 3 — what changed
| Requirement | Status | Notes |
|---|---|---|
| Customer self-serve "accept offer" | 🟡 | Accept button on the quote → method, contact, IMEI (Luhn-checked, stored as keyed hash + last 4), PayPal/Venmo/Zelle handle, six required boxes (owner, not lost/stolen, paid off, Activation Lock off, erased, honest). Creates the order, emails the tracking link, alerts admin. DB enforces one open order per quote; idempotency key blocks double taps; an IMEI already in an open order is refused. Rules unit-tested; full journey covered by E2E once the job is on. |
| Lost/stolen, financing, Activation Lock, ownership checks before a transaction | 🟡 | Customer attestations recorded with a timestamp. No third-party IMEI blacklist lookup yet (paid APIs). |
| Interactive phone diagram with selectable regions | 🟡 | Original SVG: front, top of screen (Face ID), back, cameras, left, right, top, bottom, inside. Every region is also a labelled chip for keyboard and screen-reader users. Regions with a problem turn red. |
| Conditional follow-up questions, "I'm not sure" | ✅ / 🟡 | Cracked glass → display / touch / marks / Face ID / lifting; back glass → severity / camera area; won't turn on → signs / charging / water; no service → lock / No SIM / blocked IMEI. Mapping to engine codes is unit-tested; "Not sure" is priced conservatively, never refused. |
| Defect illustrations | 🟡 | One original glyph per defect type. |
| Guided photo upload | ✅ (verified in production: stored privately, 1600×1200 JPEG, 90-day expiry) | Six slots on the quote and tracking pages. Browser shrinks to JPEG; server checks the bytes (not the name), re-encodes (EXIF/GPS gone), stores in the private `device-photos` bucket. 12 per phone, 8 MB each. Needs `SUPABASE_SECRET_KEY`; hidden until then. |
| Admin photo reviews | 🟡 | New **Photos** tab + a photo grid on each quote. Images stream through an admin-only route; no public or signed URLs. Mark "looks right" or "flag". |
| Email notifications | 🔑 | Order accepted (with tracking link), status updates (checkbox to skip), price-challenge replies, admin alerts for new orders and challenges. Without `RESEND_API_KEY` everything still works and emails are logged as skipped. The log keeps a hash of the address, never the body. |
| Magic links at volume | 🔑 | Point Supabase Auth SMTP at Resend (settings in docs/OPERATIONS.md). |
| Realtime alerts and chat | ✅ (delivery verified in production) | "Doorbell" pattern: DB triggers call `realtime.send` with an empty payload on a random 128-bit topic; browsers then refetch from our own authenticated APIs. Header badge, admin pages and the visitor chat bubble update instantly. Polling stays on as a slower fallback. |
| SEO landing pages | 🟡 | 11 new pages: sell my iPhone, sell a cracked iPhone, iPhone buyback, how we calculate offers, broken iPhone value, battery health, and Ogden / Salt Lake City / Provo / Logan / Tooele (real ZIP lists and meet-point status, no invented claims). "How we grade phones" and "Same-day buyback Utah" redirect to the existing pages instead of duplicating them. FAQ, Service and Breadcrumb structured data; related links; sitemap priorities. E2E checks one h1, description, canonical, valid JSON-LD and unique titles. |
| Loading speed | 🟡 | Skeleton screens on sell, quote, accept, track and admin; phone list cached in memory for 60 s (cleared when you change the catalog). |
| Auto-deploy on merge | ✅ | Pull-based systemd timer on the Lightsail box: build beside the live release, swap, health-check, roll back on failure. Dependencies reinstall whenever package.json changes. |
| E2E tests on mobile viewports | ✅ | Playwright at 320/375/390/430 px (journey, damage diagram, accept, tracking, overflow, 44 px tap targets) and 768/1440 px (layout). Runs against a throwaway Postgres built from the migrations + seed. Becomes ✅ once the workflow is copied in and goes green. |

## Still open
| Requirement | Status |
|---|---|
| Courier scheduling + inspection app | ⬜ (tables ready) |
| Prepaid shipping labels (today: bought by hand, e.g. Pirate Ship) | ⬜ |
| Payout provider + "Paid" confirmation webhook | 🔑 |
| IMEI blacklist / carrier-block lookup | 🔑 paid API |
| Retention cleanup job (drafts, contacts, photos, email log, sessions) | ⬜ |
| Repair costs validated against real repairs | 🔎 all 20 rules are estimates, and they apply to Galaxy phones too (Ultra screens cost more — add Samsung-specific rules) |
| iPhone 11–17 facts confirmed against Apple | 🔎 research queue in admin |
| Galaxy upper-tier launch prices, S21/S21+/S22 colors confirmed against Samsung | 🔎 research queue in admin (S23 FE and S26 FE 256GB prices unknown → no estimate until set) |
| Samsung SEO landing page | ⬜ |
| A real daily price source | ⬜ your call (check the site's terms first) |
| Chat bubble drag-to-move | ⬜ |

## Deployment blockers
1. 🔑 Optional, free: `RESEND_API_KEY` + sourbuy.com DNS records (email), Resend as Supabase SMTP.
2. 🔑 Payment provider + sales-tax handling before `PAYMENTS_ENABLED=true` (retail store).
