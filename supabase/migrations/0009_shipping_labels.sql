-- 0009: prepaid USPS labels for mail-in buybacks (Shippo, pay-on-use).
--
-- The customer gives their address when they accept a mail-in offer; we buy a USPS *pay-on-use return* label
-- right away (charged only if USPS scans it) and show it on their tracking page and in their email.
-- USPS scans then move the buyback along by themselves: in transit → device received (which stocks the phone,
-- migration 0008).

-- Where the phone is coming from, for this order only (the label's "from" address).
alter table app.transactions add column if not exists ship_from jsonb;

create table if not exists app.shipping_labels (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references app.transactions(id) on delete cascade,
  provider text not null default 'SHIPPO' check (provider in ('SHIPPO')),
  provider_ref text not null unique,          -- Shippo transaction object_id
  test_mode boolean not null default false,   -- bought with a shippo_test_ token: USPS never sees it
  is_return boolean not null default true,    -- pay-on-use: no charge unless USPS scans it
  service text,
  rate_cents integer check (rate_cents >= 0), -- what USPS charges if (and only if) it's used
  tracking_number text not null,
  label_url text not null,
  status text not null default 'CREATED'
    check (status in ('CREATED', 'PRE_TRANSIT', 'TRANSIT', 'DELIVERED', 'RETURNED', 'FAILURE', 'CANCELLED', 'REFUND_REQUESTED', 'REFUNDED')),
  last_event_at timestamptz,
  cancelled_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default now()
);
-- One usable label per buyback at a time. Cancelled or refunded ones don't count, so a new one can be made.
create unique index if not exists one_live_label_per_buyback on app.shipping_labels (transaction_id)
  where status not in ('CANCELLED', 'REFUND_REQUESTED', 'REFUNDED');
create index if not exists shipping_labels_tracking on app.shipping_labels (tracking_number);

-- Same lock-down as every other app table: only the server's own database user touches it.
alter table app.shipping_labels enable row level security;
revoke all on app.shipping_labels from anon, authenticated;

-- Where buyback phones are mailed to (set on /admin/shipping; kept in the database, never in git), and the box.
insert into app.settings (key, value) values
  ('receiving_address', 'null'::jsonb),
  ('shipping_parcel', '{"length": 8, "width": 6, "height": 3, "weight": 1}'::jsonb),
  ('auto_labels', 'true'::jsonb)
on conflict (key) do nothing;
