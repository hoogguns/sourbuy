# Sour Buy — deploy, backup, restore

## Architecture (and why it deviates from the spec)

| Spec asked for | Built with | Why |
|---|---|---|
| PostgreSQL + Prisma | Supabase Postgres + `postgres` driver + SQL migrations | One free vendor. Prisma can't express our triggers, partial unique indexes, or RLS, so SQL is the source of truth either way. |
| Firebase Auth | Supabase Auth (TOTP MFA) | Same project as the database; MFA level (`aal2`) is checkable server-side. |
| Firebase Realtime / Firestore | Supabase Realtime **doorbells** (iteration 3) | The database rings a random, unguessable public channel with an *empty* message; the browser then asks our server (which checks who's asking) for the data. Nothing private travels over Realtime, so there are no channel policies to get wrong. Polling stays on as a slow safety net. |
| Object storage | Supabase Storage private bucket `device-photos` (iteration 3) | Same project. No public or signed URLs: admins view photos through `/api/admin/photo/[id]`, which re-checks access on every image. |
| Email | Resend HTTP API (iteration 3) | Free tier, one `fetch`, no SDK. Without a key, emails are skipped and logged; nothing breaks. |
| Host | AWS Lightsail (Ubuntu 24.04, Node 22, Caddy for HTTPS) | Always on, no cold starts. Render is retired. |

All business tables live in the `app` schema, which is **not** exposed through Supabase's auto-generated REST API. Only the server touches it, over `DATABASE_URL`. RLS is enabled on every table and `anon`/`authenticated` have no grants — two locks on the same door.

## The server

- Code checkout: `~/sourbuy` (read-only deploy key), secrets in `~/sourbuy/.env.production` (gitignored).
- Live site: `~/sourbuy-current` → a folder in `~/sourbuy-releases/`, run by `sourbuy.service` on 127.0.0.1:3000.
- Caddy (`/etc/caddy/Caddyfile`) terminates HTTPS for sourbuy.com and proxies to the app.

### Automatic deploys (pull-based)

`sourbuy-deploy.timer` runs `scripts/deploy/pull-deploy.sh` every 2 minutes. If `main` moved, it builds the new
commit into a fresh release folder **while the old one keeps serving**, flips the symlink, restarts, and checks
`/api/health`. Build failed → nothing changes. Health check failed → the previous release comes straight back.
A commit that failed isn't retried until something new lands on `main`.

| Task | Command (paste one line at a time) |
|---|---|
| First-time setup | `cd ~/sourbuy && git pull && bash scripts/deploy/install-autodeploy.sh` |
| See deploy logs | `journalctl -u sourbuy-deploy -n 50 --no-pager` |
| Deploy right now | `sudo systemctl start sourbuy-deploy` |
| Rebuild the same commit | `bash ~/sourbuy/scripts/deploy/pull-deploy.sh --force` |
| App logs | `journalctl -u sourbuy -n 50 --no-pager` |
| Roll back by hand | `ls -t ~/sourbuy-releases` then `ln -sfn ~/sourbuy-releases/<older> ~/sourbuy-current && sudo systemctl restart sourbuy` |

Database migrations are **not** run by the deploy. Apply them first (Supabase SQL editor or the Supabase MCP),
then merge. Every migration so far is additive, so old code keeps working against the new schema.

### Environment changes

Edit `~/sourbuy/.env.production`, then `bash ~/sourbuy/scripts/deploy/pull-deploy.sh --force`
(`NEXT_PUBLIC_*` values are baked in at build time, so a restart alone isn't enough for those).

## Turning features on

| Feature | What to set | Where |
|---|---|---|
| Online "Accept offer" | `IMEI_HASH_SECRET` (32+ random chars, never change it later) | `.env.production` |
| Guided photos | `SUPABASE_SECRET_KEY` (Supabase → Project Settings → API Keys → Secret) | `.env.production` |
| Customer + alert emails | `RESEND_API_KEY`, `EMAIL_FROM`; verify sourbuy.com in Resend (3 DNS records at your registrar) | `.env.production` + DNS |
| Magic links at volume | Supabase → Authentication → Emails → SMTP: host `smtp.resend.com`, port 465, user `resend`, password = the Resend API key | Supabase dashboard |
| Alert emails go to | `admin_email` setting (admin → Settings) | Admin |
| Realtime alerts and chat | Nothing — on when `NEXT_PUBLIC_SUPABASE_URL` is set and Realtime public channels are allowed (the default) | — |

## Mail-in labels

Accepting a mail-in offer promises a **prepaid label by email**. Until a shipping integration exists, buy the label
by hand (e.g. Pirate Ship, free account, discounted USPS rates), email it, and set the order to "Awaiting shipment"
with the tracking number in the note. The new-order alert says "send a label".

## Selling Tech Guides blog (WordPress)

The blog at **sourbuy.com/selling-tech-guides/** is a separate, free WordPress install on the same Lightsail box.
It is not part of this repo and the auto-deploy never touches it.

| Piece | Where |
|---|---|
| WordPress files | `/var/www/wp/selling-tech-guides` |
| Database | MySQL/MariaDB on the box, database `wp_guides` (its own user, not Supabase) |
| Theme | "Sour Buy Guides" block theme (cream / forest / lime, "Get my offer" on every page) |
| SEO plugin | Rank Math or Yoast; either one publishes `/selling-tech-guides/sitemap_index.xml` |

**Routing (Caddy).** Inside the `sourbuy.com { … }` block, a `handle /selling-tech-guides/*` sends blog requests
to PHP-FPM with `php_fastcgi`, and everything else still goes to `reverse_proxy 127.0.0.1:3000`. The order of
`try_files` matters: `{path}index.php {path}/index.php {path} /selling-tech-guides/index.php`. With `{path}` first,
the folder itself matched and Caddy answered 404 instead of running WordPress. `cat /etc/caddy/Caddyfile` is the
source of truth; after editing it, run `sudo caddy validate --config /etc/caddy/Caddyfile` and then
`sudo systemctl reload caddy`.

**What the app does for the blog.** `/robots.txt` is the only robots file on the domain, so `app/robots.ts` lists
the blog's sitemap and keeps `/selling-tech-guides/wp-admin/` out of search (except `admin-ajax.php`). The site
footer links to it with a plain `<a>` (not `next/link`), so Next.js never prefetches WordPress pages.
`bash ~/sourbuy/scripts/check-sitemap.sh` also checks that both sitemaps open.

**Keep WordPress away from the app's secrets.** WordPress runs plugins written by strangers, so:
- PHP `open_basedir = /var/www/wp:/tmp`, so PHP can't read files outside the blog.
- `chmod 700 ~` and `chmod 600 ~/sourbuy/.env.production`, so the web server user can't read the app's folder.
- Keep WordPress, the theme and plugins updated, use a strong admin password, and install as few plugins as possible.

**Backups.** Not covered by the Postgres dump above. Back up both halves:
`sudo mysqldump wp_guides > wp_guides-$(date +%F).sql` and
`sudo tar czf wp-files-$(date +%F).tgz -C /var/www/wp selling-tech-guides/wp-content`.

## CI

`.github/workflows/ci.yml` runs two jobs on every PR:
1. **verify** — unit tests, seed generation, production build, whole-repo typecheck.
2. **e2e** — builds a throwaway Postgres from `supabase/migrations` + the seed (`scripts/ci-db.sh`), approves the
   non-anomalous market values (standing in for your spot-check), starts the app, and runs Playwright at
   320 / 375 / 390 / 430 px (full journey: quote → accept → tracking, the damage diagram, sideways-scroll checks)
   plus 768 / 1440 px layout checks. On failure, the report and screenshots are attached to the run.

## Backups

- **Supabase free tier** keeps daily backups for 7 days but restore requires a paid plan. Don't rely on it.
- **Do this instead (free):** weekly logical dump from any machine with Postgres client tools:

```bash
pg_dump "$DATABASE_URL_SESSION" --schema=app --no-owner --format=custom -f sourbuy-$(date +%F).dump
```

Use the **Session pooler** (port 5432) or direct connection string for `pg_dump`; the transaction pooler doesn't support it. Keep at least 4 weekly dumps somewhere other than Supabase (e.g., an encrypted cloud drive). Photos live in Storage, not in the dump; they expire after 90 days anyway.

## Restore

```bash
psql "$TARGET_URL" -c "create schema if not exists app"
pg_restore --no-owner --clean --if-exists -d "$TARGET_URL" sourbuy-YYYY-MM-DD.dump
```

Then re-run the `revoke` block at the end of `0001_schema.sql` to re-lock the schema, and hit `/api/health`.

## Changing pricing rules

Published rule sets are immutable (a trigger enforces it). Change them from admin → Buyback pricing: draft → preview → publish. Every existing quote keeps pointing at the version that priced it.

## Retention jobs (still to do)

Planned scheduled cleanup: expired `quote_drafts`, `customers.delete_after`, `photos.delete_after` (rows + Storage objects), `email_log.delete_after`, `visitor_sessions.expires_at`, and `rate_limits` older than a day.
