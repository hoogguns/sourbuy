-- Sour Buy schema v2: retail side, customer accounts, pricing imports.
-- Same database as buyback, on purpose: an inventory item links back to the
-- quote/transaction that bought it, so margin per phone is one join away.

-- $X9 rounding (ties round down). Mirrors lib/retail/pricing.ts roundToX9Cents.
create or replace function app.round_to_x9(cents int) returns int language sql immutable as $$
  select greatest(9, case when (d - dn) <= (dn + 10 - d) then dn else dn + 10 end) * 100
  from (select d, d - (((d - 9) % 10) + 10) % 10 as dn from (select round(cents / 100.0)::int as d) a) b
$$;

-- Buyback quotes can belong to a signed-in customer.
alter table app.quotes add column if not exists user_id uuid;
create index if not exists quotes_user on app.quotes (user_id) where user_id is not null;

-- ───────── inventory: one row per physical phone ─────────
create table app.inventory_items (
  id uuid primary key default gen_random_uuid(),
  stock_ref text unique not null,                 -- human label, e.g. INV-7K4Q-M2XD
  model_id uuid not null references app.device_models(id),
  storage_id uuid not null references app.model_storage(id),
  color_id uuid references app.model_colors(id),
  sku_id uuid references app.skus(id),
  condition text not null check (condition in ('EXCELLENT','GREAT','GOOD','FAIR')),
  battery_health int check (battery_health between 0 and 100),
  carrier text references app.carriers(code),
  lock_status text not null default 'UNKNOWN' check (lock_status in ('UNLOCKED','LOCKED','UNKNOWN')),
  imei_last4 char(4),
  imei_hash text unique,                          -- full IMEI never stored in clear
  status text not null default 'INTAKE' check (status in ('INTAKE','REFURBISHING','READY','LISTED','RESERVED','SOLD','RETURNED','SCRAPPED')),
  cost_cents int check (cost_cents >= 0),          -- what we paid
  repair_cost_cents int not null default 0 check (repair_cost_cents >= 0),
  price_override_cents int check (price_override_cents > 0),
  source_quote_id uuid references app.quotes(id),
  source_transaction_id uuid references app.transactions(id),
  location text,
  notes text,
  listed_at timestamptz,
  sold_at timestamptz,
  reserved_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on app.inventory_items (status, model_id);

create or replace function app.inventory_consistency() returns trigger language plpgsql as $$
begin
  if (select model_id from app.model_storage where id = new.storage_id) <> new.model_id
     or (new.color_id is not null and (select model_id from app.model_colors where id = new.color_id) <> new.model_id) then
    raise exception 'Inventory storage/color must belong to the item''s model';
  end if;
  new.updated_at := now();
  if new.status = 'LISTED' and new.listed_at is null then new.listed_at := now(); end if;
  if new.status = 'SOLD' and new.sold_at is null then new.sold_at := now(); end if;
  return new;
end $$;
create trigger inventory_consistency before insert or update on app.inventory_items
  for each row execute function app.inventory_consistency();

-- ───────── retail list prices (model + storage [+ condition]) ─────────
create table app.retail_prices (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references app.device_models(id) on delete cascade,
  storage_id uuid not null references app.model_storage(id) on delete cascade,
  condition text check (condition in ('EXCELLENT','GREAT','GOOD','FAIR')),   -- null = any condition
  price_cents int not null check (price_cents > 0),
  market_ref_cents int,                           -- market price it was derived from, if any
  source text not null check (source in ('SWAPPA_X9','MANUAL','CSV')),
  updated_by text,
  updated_at timestamptz not null default now()
);
create unique index retail_price_unique on app.retail_prices (model_id, storage_id, coalesce(condition, '*'));

create table app.price_import_batches (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('RETAIL_LIST','INVENTORY_PRICE','RESALE_BASIS')),
  filename text,
  uploaded_by text not null,
  status text not null default 'PREVIEW' check (status in ('PREVIEW','APPLIED','DISCARDED')),
  rows_total int not null default 0,
  rows_valid int not null default 0,
  preview jsonb not null default '[]',             -- [{key, label, oldCents, newCents, error}]
  created_at timestamptz not null default now(),
  applied_at timestamptz
);

-- Every retail price change, whoever made it.
create table app.retail_price_history (
  id bigint generated always as identity primary key,
  retail_price_id uuid references app.retail_prices(id) on delete set null,
  inventory_item_id uuid references app.inventory_items(id) on delete set null,
  old_cents int,
  new_cents int,
  source text not null,
  batch_id uuid references app.price_import_batches(id),
  changed_by text not null,
  changed_at timestamptz not null default now()
);

-- ───────── carts & orders ─────────
create table app.carts (
  id uuid primary key default gen_random_uuid(),
  token_hash text unique not null,
  user_id uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days'
);
create table app.cart_items (
  cart_id uuid not null references app.carts(id) on delete cascade,
  inventory_item_id uuid not null references app.inventory_items(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (cart_id, inventory_item_id)
);

create table app.retail_orders (
  id uuid primary key default gen_random_uuid(),
  order_ref text unique not null,
  access_token_hash text unique not null,
  user_id uuid,
  email text not null,
  name text not null,
  phone text,
  shipping jsonb not null,
  status text not null default 'PENDING_PAYMENT' check (status in ('TEST_NO_PAYMENT','PENDING_PAYMENT','PAID','FULFILLING','SHIPPED','DELIVERED','CANCELLED','REFUNDED')),
  is_test boolean not null default false,
  subtotal_cents int not null check (subtotal_cents >= 0),
  shipping_cents int not null default 0 check (shipping_cents >= 0),
  tax_cents int,                                   -- null until a tax provider calculates it
  total_cents int not null check (total_cents >= 0),
  payment_provider text,
  payment_ref text unique,
  idempotency_key text unique not null,
  tracking text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  shipped_at timestamptz,
  check (status <> 'PAID' or (payment_ref is not null and paid_at is not null)),
  check (not is_test or status in ('TEST_NO_PAYMENT','CANCELLED'))
);
create index on app.retail_orders (created_at desc);
create index on app.retail_orders (lower(email));

create table app.retail_order_items (
  order_id uuid not null references app.retail_orders(id) on delete cascade,
  inventory_item_id uuid not null references app.inventory_items(id),
  price_cents int not null check (price_cents > 0),
  live boolean not null,                           -- false for test orders
  primary key (order_id, inventory_item_id)
);
-- A physical phone can only be sold once (test orders don't count).
create unique index one_live_sale_per_item on app.retail_order_items (inventory_item_id) where live;

create table app.retail_order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references app.retail_orders(id) on delete cascade,
  status text not null,
  note text,
  actor text not null,
  created_at timestamptz not null default now()
);

-- lock down the new tables the same way
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;
revoke all on all tables in schema app from anon, authenticated;
revoke all on all functions in schema app from anon, authenticated, public;
