-- Sour Buy schema v1
-- Everything lives in the private "app" schema, which Supabase does NOT expose
-- through its auto-generated REST API. Only the server (direct Postgres
-- connection) reads and writes it. RLS is enabled everywhere as a second lock.

create schema if not exists app;
create extension if not exists pgcrypto;

-- ───────────────────────── verification vocabulary ─────────────────────────
create or replace function app.is_verification(v text) returns boolean language sql immutable as $$
  select v in ('VERIFIED_PRIMARY','VERIFIED_SECONDARY','OBSERVED_THIRD_PARTY','NEEDS_REVIEW','UNKNOWN','ADMIN_OVERRIDE')
$$;

-- ───────────────────────── catalog ─────────────────────────
create table app.manufacturers (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null
);

create table app.device_categories (
  slug text primary key,                 -- phone, tablet, watch, laptop
  name text not null,
  auto_quote_enabled boolean not null default false
);

create table app.device_models (
  id uuid primary key default gen_random_uuid(),
  manufacturer_id uuid not null references app.manufacturers(id),
  category_slug text not null references app.device_categories(slug),
  slug text unique not null,
  name text not null,
  generation text,
  release_date date,
  release_verification text not null check (app.is_verification(release_verification)),
  display_type text check (display_type in ('OLED','LCD')),
  biometrics text check (biometrics in ('FACE_ID','TOUCH_ID')),
  discontinued boolean,                  -- null = not established
  quoting_enabled boolean not null default true,
  storage_verification text not null check (app.is_verification(storage_verification)),
  color_verification text not null check (app.is_verification(color_verification)),
  notes text,
  sources jsonb not null default '[]',
  external_refs jsonb not null default '{}',   -- e.g. {"swappa":"apple-iphone-14-pro"}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table app.model_storage (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references app.device_models(id) on delete cascade,
  capacity_gb int not null check (capacity_gb in (16,32,64,128,256,512,1024,2048)),
  unique (model_id, capacity_gb)
);

create table app.model_colors (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references app.device_models(id) on delete cascade,
  name text not null,
  sort int not null default 0,
  unique (model_id, name)
);

create table app.skus (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  model_id uuid not null references app.device_models(id) on delete cascade,
  storage_id uuid not null references app.model_storage(id) on delete cascade,
  color_id uuid not null references app.model_colors(id) on delete cascade,
  enabled boolean not null default true,
  unique (model_id, storage_id, color_id)
);

-- A SKU's storage and color must belong to the SKU's own model.
create or replace function app.sku_consistency() returns trigger language plpgsql as $$
begin
  if (select model_id from app.model_storage where id = new.storage_id) <> new.model_id
     or (select model_id from app.model_colors where id = new.color_id) <> new.model_id then
    raise exception 'SKU storage/color must belong to model %', new.model_id;
  end if;
  return new;
end $$;
create trigger skus_consistency before insert or update on app.skus
  for each row execute function app.sku_consistency();

create table app.carriers (
  code text primary key,
  name text not null
);

-- Eight price concepts, never conflated (spec §4).
create table app.price_observations (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references app.device_models(id) on delete cascade,
  storage_id uuid references app.model_storage(id) on delete cascade,
  color_id uuid references app.model_colors(id) on delete cascade,
  price_type text not null check (price_type in (
    'LAUNCH_MSRP','CURRENT_MFR_RETAIL','UNLOCKED_FULL_PRICE','CARRIER_PROMO',
    'THIRD_PARTY_NEW','REFURBISHED','USED_RESALE')),
  amount_cents int check (amount_cents is null or amount_cents >= 0),   -- null = UNKNOWN
  currency text not null default 'USD',
  condition text,                       -- NEW, USED_MIXED, etc.
  source_name text not null,
  source_url text,
  observed_at timestamptz not null,
  verification text not null check (app.is_verification(verification)),
  notes text,
  created_at timestamptz not null default now(),
  check (amount_cents is not null or verification = 'UNKNOWN')
);
create index on app.price_observations (model_id, price_type, observed_at desc);

create table app.research_queue (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_ref text not null,
  field text not null,
  description text not null,
  reference_url text,
  status text not null default 'OPEN' check (status in ('OPEN','IN_PROGRESS','RESOLVED','WONT_FIX')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (entity_type, entity_ref, field)
);

-- ───────────────────────── pricing ─────────────────────────
create table app.pricing_rule_sets (
  id uuid primary key default gen_random_uuid(),
  version int unique not null,
  status text not null default 'DRAFT' check (status in ('DRAFT','PUBLISHED','RETIRED')),
  params jsonb not null,               -- RuleSetParams (market variables, fulfillment, battery, lock…)
  notes text,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  published_by uuid
);
-- Only one published rule set at a time.
create unique index one_published_rule_set on app.pricing_rule_sets ((status)) where status = 'PUBLISHED';

-- Published rule sets are frozen: change pricing by publishing a new version.
create or replace function app.freeze_published_rules() returns trigger language plpgsql as $$
begin
  if old.status = 'PUBLISHED' and (new.params is distinct from old.params or new.version <> old.version) then
    raise exception 'Published rule set v% is immutable; create a new version', old.version;
  end if;
  return new;
end $$;
create trigger rule_sets_freeze before update on app.pricing_rule_sets
  for each row execute function app.freeze_published_rules();

create table app.defect_types (
  code text primary key,
  name text not null,
  region text not null,
  kind text not null check (kind in ('COSMETIC','FUNCTIONAL')),
  exclusive_group text,
  superseded_by text[] not null default '{}',
  blocks_auto_quote boolean not null default false,
  description text,
  sort int not null default 0
);

create table app.repair_cost_rules (
  id uuid primary key default gen_random_uuid(),
  rule_set_id uuid not null references app.pricing_rule_sets(id) on delete cascade,
  defect_code text not null references app.defect_types(code),
  model_id uuid references app.device_models(id) on delete cascade,     -- null = all models
  adjustment_type text not null check (adjustment_type in ('FIXED','PERCENT')),
  amount numeric not null check (amount >= 0),
  min_cents int check (min_cents >= 0),
  max_cents int check (max_cents >= 0),
  validated boolean not null default false,
  source text not null default 'INITIAL_ASSUMPTION',
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  check (min_cents is null or max_cents is null or min_cents <= max_cents)
);
-- Conflicting rules are impossible: one rule per (rule set, defect, model).
create unique index repair_rule_unique on app.repair_cost_rules
  (rule_set_id, defect_code, coalesce(model_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Scoped modifiers (color premiums, per-model/SKU overrides, effective dates).
create table app.pricing_modifiers (
  id uuid primary key default gen_random_uuid(),
  rule_set_id uuid not null references app.pricing_rule_sets(id) on delete cascade,
  kind text not null check (kind in ('COLOR','CONDITION','BATTERY','CARRIER_LOCK','STORAGE','MODEL_BASE')),
  key text not null,
  model_id uuid references app.device_models(id) on delete cascade,
  sku_id uuid references app.skus(id) on delete cascade,
  adjustment_type text not null check (adjustment_type in ('FIXED','PERCENT')),
  amount numeric not null,
  min_cents int,
  max_cents int,
  effective_from timestamptz not null default now(),
  effective_to timestamptz
);
create unique index modifier_unique on app.pricing_modifiers
  (rule_set_id, kind, key, coalesce(model_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(sku_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- What we expect to sell a repaired, "Great" condition unit for.
create table app.resale_basis (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references app.device_models(id) on delete cascade,
  storage_id uuid references app.model_storage(id) on delete cascade,   -- null = model-level (base tier)
  amount_cents int not null check (amount_cents > 0),
  derived_from uuid references app.price_observations(id),
  status text not null default 'PENDING_REVIEW' check (status in ('PENDING_REVIEW','APPROVED','RETIRED')),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index resale_basis_active on app.resale_basis
  (model_id, coalesce(storage_id, '00000000-0000-0000-0000-000000000000'::uuid)) where status <> 'RETIRED';

-- ───────────────────────── territories & fulfillment ─────────────────────────
create table app.territories (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  enabled boolean not null default true,
  booking_open boolean not null default false,  -- true only once schedules/capacity are real
  notes text
);
create table app.territory_zips (
  territory_id uuid not null references app.territories(id) on delete cascade,
  zip char(5) not null check (zip ~ '^[0-9]{5}$'),
  city text not null,
  source text not null default 'INITIAL_SEED_UNVERIFIED',
  primary key (zip)                              -- a ZIP belongs to one territory
);
create table app.territory_schedules (
  id uuid primary key default gen_random_uuid(),
  territory_id uuid not null references app.territories(id) on delete cascade,
  method text not null check (method in ('DROPOFF','COURIER')),
  weekday int not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  slot_minutes int not null default 30,
  capacity_per_slot int not null default 1 check (capacity_per_slot >= 0),
  check (start_time < end_time)
);
create table app.blackout_dates (
  territory_id uuid not null references app.territories(id) on delete cascade,
  day date not null,
  reason text,
  primary key (territory_id, day)
);
create table app.meet_points (
  id uuid primary key default gen_random_uuid(),
  territory_id uuid not null references app.territories(id) on delete cascade,
  city text not null,
  address text,                                   -- unpublished until verified
  verified boolean not null default false,
  published boolean not null default false,
  check (not published or (verified and address is not null))
);

-- ───────────────────────── customer journey ─────────────────────────
create table app.quote_drafts (
  id uuid primary key default gen_random_uuid(),
  session_token_hash text unique not null,        -- sha256 of the random cookie value
  answers jsonb not null default '{}',
  step text,
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

create table app.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_number text unique not null,              -- human reference, NOT an access credential
  access_token_hash text unique not null,         -- sha256 of the secret in the results link
  rule_set_id uuid references app.pricing_rule_sets(id),
  model_id uuid references app.device_models(id),
  sku_id uuid references app.skus(id),
  status text not null check (status in ('OFFERED','NO_OFFER','MANUAL_REVIEW')),
  inputs jsonb not null,                          -- declared device + condition (no IMEI)
  snapshot jsonb not null,                        -- full engine output incl. breakdown
  standard_offer_cents int check (standard_offer_cents >= 0),
  dropoff_offer_cents int check (dropoff_offer_cents >= 0),
  courier_offer_cents int check (courier_offer_cents >= 0),
  zip char(5),
  same_day_eligible boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (courier_offer_cents is null or dropoff_offer_cents is null or courier_offer_cents <= dropoff_offer_cents),
  check (dropoff_offer_cents is null or dropoff_offer_cents <= standard_offer_cents)
);
create index on app.quotes (created_at desc);

-- Quotes are immutable records of what we offered and why.
create or replace function app.quotes_immutable() returns trigger language plpgsql as $$
begin
  if new.inputs is distinct from old.inputs or new.snapshot is distinct from old.snapshot
     or new.standard_offer_cents is distinct from old.standard_offer_cents
     or new.dropoff_offer_cents is distinct from old.dropoff_offer_cents
     or new.courier_offer_cents is distinct from old.courier_offer_cents
     or new.rule_set_id is distinct from old.rule_set_id
     or new.expires_at is distinct from old.expires_at then
    raise exception 'Quotes are immutable; issue a new quote or a challenge revision instead';
  end if;
  return new;
end $$;
create trigger quotes_immutable before update on app.quotes
  for each row execute function app.quotes_immutable();

create table app.quote_defects (
  quote_id uuid not null references app.quotes(id) on delete cascade,
  defect_code text not null references app.defect_types(code),
  follow_ups jsonb not null default '{}',
  primary key (quote_id, defect_code)
);

create table app.customers (
  id uuid primary key default gen_random_uuid(),
  name text,
  email text,
  phone text,
  purpose text not null,                          -- why we collected it
  created_at timestamptz not null default now(),
  delete_after timestamptz,                       -- retention for unconverted inquiries
  check (email is not null or phone is not null)
);

create table app.photos (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid references app.quotes(id) on delete cascade,
  kind text not null check (kind in ('FRONT_ON','FRONT_OFF','BACK','SIDE','DEFECT_CLOSEUP','DETAILS','CHALLENGE_EVIDENCE','INSPECTION')),
  storage_path text unique not null,              -- private bucket object key
  mime text not null check (mime in ('image/jpeg','image/png','image/webp','image/heic')),
  bytes int not null check (bytes > 0 and bytes <= 10485760),
  created_at timestamptz not null default now(),
  delete_after timestamptz not null default now() + interval '90 days'
);

create table app.price_challenges (
  id uuid primary key default gen_random_uuid(),
  ticket_ref text unique not null,
  quote_id uuid not null references app.quotes(id),
  customer_id uuid references app.customers(id),
  competitor_name text not null,
  competitor_url text,
  competitor_offer_cents int not null check (competitor_offer_cents > 0),
  comparable_payment_method boolean,
  evidence_photo_id uuid references app.photos(id),
  contact_method text not null check (contact_method in ('EMAIL','SMS','PHONE','NONE')),
  message text,
  status text not null default 'NEW' check (status in ('NEW','IN_REVIEW','NEEDS_INFO','APPROVED','DECLINED','CLOSED')),
  revised_offer_cents int check (revised_offer_cents >= 0),
  owner_response text,
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create table app.transactions (
  id uuid primary key default gen_random_uuid(),
  txn_ref text unique not null,
  access_token_hash text unique not null,
  quote_id uuid not null references app.quotes(id),
  customer_id uuid not null references app.customers(id),
  method text not null check (method in ('MAIL_IN','DROPOFF','COURIER')),
  agreed_offer_cents int not null check (agreed_offer_cents >= 0),
  final_offer_cents int check (final_offer_cents >= 0),
  status text not null default 'QUOTE_ACCEPTED',
  imei_last4 char(4),                             -- full IMEI never stored in clear
  imei_hash text,
  ownership_attested boolean not null default false,
  activation_lock_off boolean,
  idempotency_key text unique not null,
  created_at timestamptz not null default now(),
  retain_until timestamptz                        -- legal/tax retention
);
create table app.transaction_events (
  id bigint generated always as identity primary key,
  transaction_id uuid not null references app.transactions(id) on delete cascade,
  status text not null,
  note text,
  actor text not null,                            -- 'system', 'customer', admin uid, courier id
  created_at timestamptz not null default now()
);

-- One payout per transaction, enforced by the database.
create table app.payouts (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid unique not null references app.transactions(id),
  provider text not null,
  provider_ref text unique,
  amount_cents int not null check (amount_cents > 0),
  status text not null default 'PENDING' check (status in ('PENDING','PROCESSING','CONFIRMED','FAILED','CANCELLED')),
  idempotency_key text unique not null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'CONFIRMED' or (confirmed_at is not null and provider_ref is not null))
);

create table app.courier_jobs (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid unique not null references app.transactions(id),
  slot_start timestamptz not null,
  slot_end timestamptz not null,
  assigned_to text,
  status text not null default 'REQUESTED' check (status in ('REQUESTED','ASSIGNED','EN_ROUTE','ARRIVED','INSPECTING','ACCEPTED','DISCREPANCY','PAYOUT_AUTHORIZED','COMPLETED','CANCELLED')),
  inspection jsonb not null default '{}',
  inspection_started_at timestamptz,
  inspection_finished_at timestamptz,
  created_at timestamptz not null default now()
);

-- ───────────────────────── consent, telemetry, messaging ─────────────────────────
create table app.visitor_sessions (
  id uuid primary key default gen_random_uuid(),
  visitor_ref text not null,                      -- random pseudonym, rotates per retention policy
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  visit_count int not null default 1,
  landing_path text,
  referrer_host text,
  utm jsonb not null default '{}',
  device_type text,
  browser_family text,
  consent_analytics boolean not null default false,
  consent_messaging boolean not null default false,
  expires_at timestamptz not null default now() + interval '180 days'
);
create index on app.visitor_sessions (last_seen desc);

create table app.consent_records (
  id bigint generated always as identity primary key,
  visitor_ref text not null,
  analytics boolean not null,
  messaging boolean not null,
  policy_version text not null,
  created_at timestamptz not null default now()
);

create table app.analytics_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references app.visitor_sessions(id) on delete cascade,
  type text not null,                             -- page_view, wizard_step, quote_completed…
  path text,
  step text,
  duration_ms int,
  at timestamptz not null default now()
);
create index on app.analytics_events (session_id, at);

create table app.visitor_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references app.visitor_sessions(id) on delete cascade,
  direction text not null check (direction in ('ADMIN_TO_VISITOR','VISITOR_TO_ADMIN')),
  body text not null check (length(body) between 1 and 1000),
  sent_by uuid,
  delivered_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now()
);

-- ───────────────────────── admin ─────────────────────────
create table app.admin_users (
  uid uuid primary key,                           -- Supabase auth.users.id, explicitly allow-listed
  email text not null,
  created_at timestamptz not null default now()
);

create table app.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null,                             -- PRICE_CHALLENGE, MESSAGE, MANUAL_REVIEW…
  ref_id uuid,
  title text not null,
  preview text,                                   -- never contains contact details or IMEI
  urgent boolean not null default false,
  read_at timestamptz,
  acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);
create index on app.admin_notifications (acknowledged_at nulls first, created_at desc);

create table app.audit_log (
  id bigint generated always as identity primary key,
  actor text not null,
  action text not null,
  entity text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  at timestamptz not null default now()
);

create table app.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table app.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

-- ───────────────────────── lock it down ─────────────────────────
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;
revoke all on schema app from anon, authenticated;
revoke all on all tables in schema app from anon, authenticated;
revoke all on all functions in schema app from anon, authenticated, public;
alter default privileges in schema app revoke all on tables from anon, authenticated;
