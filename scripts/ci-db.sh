#!/usr/bin/env bash
# Builds a throwaway Sour Buy database for the end-to-end tests (plain Postgres in CI).
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL must point at the CI database}"
PSQL=(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q)

# Supabase has these roles built in; the migrations revoke privileges from them.
"${PSQL[@]}" -c "do \$\$ begin create role anon nologin; exception when duplicate_object then null; end \$\$;"
"${PSQL[@]}" -c "do \$\$ begin create role authenticated nologin; exception when duplicate_object then null; end \$\$;"

for f in supabase/migrations/*.sql; do echo "migrate $f"; "${PSQL[@]}" -f "$f"; done
npm run seed:build
"${PSQL[@]}" -f supabase/seed/seed.sql

# CI stands in for Brandon's spot-check: approve every per-storage market value that isn't flagged.
"${PSQL[@]}" -c "update app.resale_basis b set status = 'APPROVED', approved_at = now()
  from app.price_observations o
  where o.id = b.derived_from and b.status = 'PENDING_REVIEW' and b.storage_id is not null and coalesce(o.notes, '') not ilike '%ANOMALY%'"
"${PSQL[@]}" -At -c "select 'approved market values: ' || count(*) from app.resale_basis where status = 'APPROVED'"
