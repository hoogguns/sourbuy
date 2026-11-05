-- Iteration 4: automatic market values.
--  * every market value records where it came from (origin), when it last changed (changed_at), and
--    whether Brandon set it by hand (locked: the nightly check never touches those)
--  * price sources: links Brandon pastes in, read once a day
--  * proposals: changes waiting for Brandon's yes
-- Safe to run more than once.

-- ───────── market values: origin, lock, change date ─────────
alter table app.resale_basis add column if not exists origin text not null default 'LEGACY';
alter table app.resale_basis add column if not exists source_id uuid;
alter table app.resale_basis add column if not exists locked boolean not null default false;
alter table app.resale_basis add column if not exists changed_at timestamptz;
do $$ begin
  alter table app.resale_basis add constraint resale_basis_origin_check check (origin in ('LEGACY','MANUAL','FEED','FORMULA'));
exception when duplicate_object then null; end $$;

-- Values Brandon edited by hand (the audit log shows the amount changing) become locked manual values.
update app.resale_basis b set origin = 'MANUAL', locked = true,
  changed_at = (select max(a.at) from app.audit_log a where a.entity = 'resale_basis' and a.entity_id = b.id::text
                  and a.action in ('RESALE_BASIS_APPROVED','RESALE_BASIS_HIDDEN')
                  and (a.before->>'amount_cents') is distinct from (a.after->>'amount_cents'))
where b.changed_at is null and exists (
  select 1 from app.audit_log a where a.entity = 'resale_basis' and a.entity_id = b.id::text
    and a.action in ('RESALE_BASIS_APPROVED','RESALE_BASIS_HIDDEN')
    and (a.before->>'amount_cents') is distinct from (a.after->>'amount_cents'));
-- Everything else: the day its market data was read.
update app.resale_basis b set changed_at = coalesce((select o.observed_at from app.price_observations o where o.id = b.derived_from), b.approved_at, b.created_at)
where b.changed_at is null;
alter table app.resale_basis alter column changed_at set default now();
alter table app.resale_basis alter column changed_at set not null;

-- ───────── price sources ─────────
create table if not exists app.market_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  url text not null check (url ~ '^https://'),        -- may contain a paid access token: server-side only
  enabled boolean not null default true,
  priority int not null default 100,                  -- lower wins when two sources price the same phone
  adjust_pct numeric not null default 0 check (adjust_pct between -0.9 and 1),
  adjust_cents int not null default 0 check (adjust_cents between -100000 and 100000),
  row_filter text check (row_filter is null or length(row_filter) <= 60),
  last_checked_at timestamptz,
  last_ok_at timestamptz,
  last_status text check (last_status in ('OK','ERROR')),
  last_error text,
  last_report jsonb,
  created_at timestamptz not null default now()
);

do $$ begin
  alter table app.resale_basis add constraint resale_basis_source_fk foreign key (source_id) references app.market_sources(id) on delete set null;
exception when duplicate_object then null; end $$;

-- The latest price each source gave for each phone + storage. changed_at only moves when the price does.
create table if not exists app.market_source_prices (
  source_id uuid not null references app.market_sources(id) on delete cascade,
  storage_id uuid not null references app.model_storage(id) on delete cascade,
  amount_cents int not null check (amount_cents > 0),
  rows int not null default 1,
  seen_at timestamptz not null default now(),
  changed_at timestamptz not null default now(),
  primary key (source_id, storage_id)
);

-- ───────── proposals waiting for a yes ─────────
create table if not exists app.market_proposals (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references app.device_models(id) on delete cascade,
  storage_id uuid not null references app.model_storage(id) on delete cascade,
  amount_cents int not null check (amount_cents > 0),
  origin text not null check (origin in ('FEED','FORMULA')),
  source_id uuid references app.market_sources(id) on delete set null,
  current_cents int,
  reason text not null,
  status text not null default 'PENDING' check (status in ('PENDING','APPLIED','DISMISSED','SUPERSEDED')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);
create unique index if not exists market_proposals_one_pending on app.market_proposals (storage_id) where status = 'PENDING';
create index if not exists market_proposals_recent on app.market_proposals (storage_id, created_at desc);

-- One row per nightly (or "check now") run.
create table if not exists app.market_runs (
  id bigint generated always as identity primary key,
  trigger text not null check (trigger in ('SCHEDULE','ADMIN')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  applied int not null default 0,
  proposed int not null default 0,
  unchanged int not null default 0,
  errors text[] not null default '{}'
);

-- ───────── settings ─────────
insert into app.settings (key, value) values
  ('market_formula', '{"enabled": true, "default": {"start": 1.0, "annual": 0.78, "storageShare": 0.5, "floor": 0.08}, "byManufacturer": {"samsung": {"start": 0.75, "annual": 0.7, "storageShare": 0.5, "floor": 0.06}}}'),
  ('market_rules', '{"autoApply": true, "maxAutoChangePct": 0.15, "minChangePct": 0.02, "minChangeCents": 500}'),
  ('market_last_run', '"1970-01-01T00:00:00Z"')
on conflict (key) do nothing;

-- ───────── lock it down (same as every other app table) ─────────
alter table app.market_sources enable row level security;
alter table app.market_source_prices enable row level security;
alter table app.market_proposals enable row level security;
alter table app.market_runs enable row level security;
revoke all on app.market_sources, app.market_source_prices, app.market_proposals, app.market_runs from anon, authenticated;
