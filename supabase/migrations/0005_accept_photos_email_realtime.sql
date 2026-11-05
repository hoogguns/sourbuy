-- Sour Buy schema v5 (iteration 3): self-serve accept, guided photos, email log, realtime doorbells.
-- Safe on plain Postgres too (CI runs it there): Supabase-only pieces are skipped when their schema is missing.

-- ───────── self-serve accept ─────────
alter table app.transactions add column if not exists user_id uuid;
alter table app.transactions add column if not exists payout_preference jsonb;            -- {method, handle}; never bank or card numbers
alter table app.transactions add column if not exists attestations jsonb not null default '{}';
alter table app.transactions add column if not exists same_day_requested boolean not null default false;
create index if not exists transactions_user on app.transactions (user_id) where user_id is not null;
create index if not exists transactions_imei on app.transactions (imei_hash) where imei_hash is not null;
-- One live order per quote: a double tap or a second tab can't accept the same quote twice.
create unique index if not exists one_open_txn_per_quote on app.transactions (quote_id) where status <> 'CANCELLED';

-- ───────── guided photos ─────────
alter table app.photos add column if not exists review_status text not null default 'NEW';
alter table app.photos drop constraint if exists photos_review_status_check;
alter table app.photos add constraint photos_review_status_check check (review_status in ('NEW','OK','FLAGGED'));
alter table app.photos add column if not exists reviewed_at timestamptz;
alter table app.photos add column if not exists width int;
alter table app.photos add column if not exists height int;
create index if not exists photos_quote on app.photos (quote_id, created_at);
create index if not exists photos_review on app.photos (review_status, created_at desc);

-- ───────── email log (what was sent, never the message itself) ─────────
create table if not exists app.email_log (
  id uuid primary key default gen_random_uuid(),
  template text not null,
  to_hash text not null,                          -- sha256 of the address: traceable, not readable
  ref text,                                       -- order / ticket reference
  status text not null check (status in ('SENT','FAILED','SKIPPED_NO_PROVIDER')),
  provider_ref text,
  error text,
  created_at timestamptz not null default now(),
  delete_after timestamptz not null default now() + interval '180 days'
);
create index if not exists email_log_created on app.email_log (created_at desc);

insert into app.settings (key, value) values ('email_admin_alerts', 'true'::jsonb) on conflict (key) do nothing;

-- ───────── realtime "doorbells" ─────────
-- The database rings an unguessable public channel with an EMPTY payload; the browser then asks the
-- server (which checks who's asking) for the actual data. Nothing private ever travels over Realtime.
alter table app.visitor_sessions add column if not exists rt_topic text not null default ('vis-' || replace(gen_random_uuid()::text, '-', ''));
insert into app.settings (key, value) values ('realtime_admin_topic', to_jsonb('adm-' || replace(gen_random_uuid()::text, '-', '')))
  on conflict (key) do nothing;

create or replace function app.ring(topic text) returns void language plpgsql security definer set search_path = pg_catalog, app as $$
begin
  if topic is null then return; end if;
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    execute 'select realtime.send($1, $2, $3, false)' using '{}'::jsonb, 'ping', topic;
  end if;
exception when others then
  null; -- a doorbell must never break the write that rang it
end $$;

create or replace function app.ring_admin() returns trigger language plpgsql security definer set search_path = pg_catalog, app as $$
begin
  perform app.ring((select value #>> '{}' from app.settings where key = 'realtime_admin_topic'));
  return null;
end $$;
drop trigger if exists admin_notifications_ring on app.admin_notifications;
create trigger admin_notifications_ring after insert or update of acknowledged_at on app.admin_notifications
  for each statement execute function app.ring_admin();

create or replace function app.ring_visitor() returns trigger language plpgsql security definer set search_path = pg_catalog, app as $$
begin
  if new.direction = 'ADMIN_TO_VISITOR' then
    perform app.ring((select rt_topic from app.visitor_sessions where id = new.session_id));
  end if;
  return null;
end $$;
drop trigger if exists visitor_messages_ring on app.visitor_messages;
create trigger visitor_messages_ring after insert on app.visitor_messages
  for each row execute function app.ring_visitor();

-- ───────── private photo bucket (Supabase only) ─────────
do $$ begin
  if to_regclass('storage.buckets') is not null then
    execute $sql$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('device-photos', 'device-photos', false, 5242880, array['image/jpeg'])
      on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types
    $sql$;
  end if;
end $$;

-- ───────── lock it down, same as every other migration ─────────
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;
revoke all on all tables in schema app from anon, authenticated;
revoke all on all functions in schema app from anon, authenticated, public;
