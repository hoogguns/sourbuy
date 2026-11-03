# Sour Buy — deploy, backup, restore

## Architecture (and why it deviates from the spec)

| Spec asked for | Built with | Why |
|---|---|---|
| PostgreSQL + Prisma | Supabase Postgres + `postgres` driver + SQL migrations | One free vendor. Prisma can't express our triggers, partial unique indexes, or RLS, so SQL is the source of truth either way. |
| Firebase Auth | Supabase Auth (TOTP MFA) — *iteration 2* | Same project as the database; MFA level (`aal2`) is checkable server-side. |
| Firebase Realtime / Firestore | Supabase Realtime private channels — *iteration 2* | Channel access is authorized by Postgres policies, so private data never leaks through client subscriptions. |
| Object storage | Supabase Storage private bucket — *iteration 2* | Same project, signed URLs only. |
| Host | Render free web service | Commercial use allowed on the free tier (Vercel Hobby is non-commercial). Free instances sleep after ~15 min idle; the first visit after that takes ~30–60 s. |

All business tables live in the `app` schema, which is **not** exposed through Supabase's auto-generated REST API. Only the server touches it, over `DATABASE_URL`. RLS is enabled on every table and `anon`/`authenticated` have no grants — two locks on the same door.

## First deploy

1. **Database** — already created and seeded: Supabase project `sourbuy` (`jsetsksysejqnuqnapgy`, us-west-1).
   To rebuild from scratch: run `supabase/migrations/0001_schema.sql`, then `npm run seed:build` and run `supabase/seed/seed.sql`. The seed is idempotent.
2. **Get the DB password** — Supabase dashboard → Project Settings → Database → *Reset database password* (save it in a password manager). Copy the **Transaction pooler** connection string.
3. **Render** — New → Blueprint → select `hoogguns/sourbuy`. Fill `DATABASE_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL`.
4. Open `/api/health` — expect `{"ok":true,"db":"up"}`.

## Turning on real offers

Seeded market values are **PENDING_REVIEW**, so every quote currently says "this one needs a human". That's deliberate: nobody approved those numbers yet. Review them, then approve in the Supabase SQL editor:

```sql
-- see what you're approving
select m.name, s.capacity_gb, b.amount_cents/100 as resale_usd, o.notes
from app.resale_basis b
join app.device_models m on m.id = b.model_id
left join app.model_storage s on s.id = b.storage_id
left join app.price_observations o on o.id = b.derived_from
where b.status = 'PENDING_REVIEW' order by m.release_date desc;

-- approve the ones you trust (example: everything except thin-data newest models)
update app.resale_basis b set status = 'APPROVED', approved_at = now()
from app.device_models m
where m.id = b.model_id and b.status = 'PENDING_REVIEW'
  and m.slug not in ('iphone-18-pro', 'iphone-18-pro-max', 'iphone-duo');
```

## Changing pricing rules

Published rule sets are immutable (a trigger enforces it). To change fees, margins, battery or fulfillment percentages: insert version N+1 as `DRAFT`, copy repair rules to it, then in one transaction retire the old version and publish the new. Every existing quote keeps pointing at the version that priced it.

## CI

The GitHub connector used to build this repo can't write workflow files, so CI must be added once by hand: create `.github/workflows/ci.yml` with the contents in `docs/ci.yml.txt`.

## Backups

- **Supabase free tier** keeps daily backups for 7 days but restore requires a paid plan. Don't rely on it.
- **Do this instead (free):** weekly logical dump from any machine with Postgres client tools:

```bash
pg_dump "$DATABASE_URL_SESSION" --schema=app --no-owner --format=custom -f sourbuy-$(date +%F).dump
```

Use the **Session pooler** (port 5432) or direct connection string for `pg_dump`; the transaction pooler doesn't support it. Keep at least 4 weekly dumps somewhere other than Supabase (e.g., an encrypted cloud drive).

## Restore

```bash
psql "$TARGET_URL" -c "create schema if not exists app"
pg_restore --no-owner --clean --if-exists -d "$TARGET_URL" sourbuy-YYYY-MM-DD.dump
```

Then re-run the `revoke` block at the end of `0001_schema.sql` to re-lock the schema, and hit `/api/health`.

## Retention jobs (iteration 2)

Planned scheduled cleanup: expired `quote_drafts`, `customers.delete_after`, `photos.delete_after`, `visitor_sessions.expires_at`, and `rate_limits` older than a day.
