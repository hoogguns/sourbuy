#!/usr/bin/env bash
# Builds a throwaway Sour Buy database for the end-to-end tests (plain Postgres in CI).
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL must point at the CI database}"
PSQL=(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q)

# Supabase has these roles built in; the migrations revoke privileges from them.
"${PSQL[@]}" -c "do \$\$ begin create role anon nologin; exception when duplicate_object then null; end \$\$;"
"${PSQL[@]}" -c "do \$\$ begin create role authenticated nologin; exception when duplicate_object then null; end \$\$;"

# The seed needs tables from 0001–0006; migrations from 0007 on (Samsung, …) add data on top of a seeded
# database, the way production got them. So: 0001–0006, then the seed, then the rest.
SEED_AFTER=0006
npm run seed:build
seeded=0
for f in supabase/migrations/*.sql; do
  n=$(basename "$f" | cut -c1-4)
  if [ "$seeded" = 0 ] && [ "$n" \> "$SEED_AFTER" ]; then echo "seed"; "${PSQL[@]}" -f supabase/seed/seed.sql; seeded=1; fi
  echo "migrate $f"; "${PSQL[@]}" -f "$f"
done
[ "$seeded" = 1 ] || { echo "seed"; "${PSQL[@]}" -f supabase/seed/seed.sql; }

# CI stands in for Brandon's spot-check: approve every per-storage market value that isn't flagged.
"${PSQL[@]}" -c "update app.resale_basis b set status = 'APPROVED', approved_at = now()
  from app.price_observations o
  where o.id = b.derived_from and b.status = 'PENDING_REVIEW' and b.storage_id is not null and coalesce(o.notes, '') not ilike '%ANOMALY%'"
"${PSQL[@]}" -At -c "select 'approved market values: ' || count(*) from app.resale_basis where status = 'APPROVED'"
