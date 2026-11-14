-- 0008: every phone we buy stocks itself in the store.
--
-- Buyback reaches "Device received" (or any later step)  → the phone gets an inventory row, status INTAKE.
-- Inspection completed, or payout approved/processing/paid → INTAKE becomes LISTED, or REFURBISHING when the
--                                                            quote expected repairs (fix it, then list it).
-- Buyback cancelled                                        → the phone goes back to its owner, so an unsold
--                                                            row comes out of stock again.
--
-- The phone's store price follows the list price for its model and storage (market price rounded to the nearest
-- $X9). If that model and storage has no list price yet, one is made from the newest market data, marked
-- MARKET_X9 so "Refresh from market" keeps it fresh. A per-phone override still wins, as before.
--
-- This lives in the database (a trigger on transactions), so it happens however the status changes: the admin
-- order page today, a payout webhook or the courier app later.

-- 1. A new list-price source: made automatically from market data when a phone is stocked.
alter table app.retail_prices drop constraint if exists retail_prices_source_check;
alter table app.retail_prices add constraint retail_prices_source_check
  check (source in ('SWAPPA_X9', 'MARKET_X9', 'MANUAL', 'CSV'));

-- 2. One inventory row per buyback, ever: the stocking step can run any number of times safely.
create unique index if not exists inventory_one_per_buyback
  on app.inventory_items (source_transaction_id) where source_transaction_id is not null;

-- 3. Human-readable reference like INV-7K4Q-M2XD (same alphabet as lib/security.ts newReference).
create or replace function app.new_reference(prefix text) returns text
language sql volatile set search_path = pg_catalog, app as $$
  select prefix || '-' || substr(s, 1, 4) || '-' || substr(s, 5, 4)
  from (
    select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + get_byte(b, i) % 32, 1), '' order by i) s
    from (select decode(replace(gen_random_uuid()::text, '-', ''), 'hex') b) r, generate_series(0, 7) i
  ) x
$$;

-- 4. Market price for a model + storage: newest Swappa sale (not flagged as an anomaly), else the approved
--    market value the buyback pricing uses.
create or replace function app.market_retail_cents(p_model uuid, p_storage uuid) returns integer
language sql stable set search_path = pg_catalog, app as $$
  select coalesce(
    (select o.amount_cents from app.price_observations o
      where o.model_id = p_model and o.storage_id = p_storage and o.price_type = 'USED_RESALE' and o.source_name = 'Swappa'
        and coalesce(o.notes, '') not ilike '%ANOMALY%'
      order by o.observed_at desc limit 1),
    (select b.amount_cents from app.resale_basis b
      where b.model_id = p_model and b.storage_id = p_storage and b.status = 'APPROVED'
      order by coalesce(b.approved_at, b.created_at) desc limit 1))
$$;

-- 5. Make sure a model + storage has a list price. Returns it, or null when there's no market data at all.
create or replace function app.ensure_list_price(p_model uuid, p_storage uuid, p_fallback_cents integer, p_actor text)
returns integer
language plpgsql set search_path = pg_catalog, app as $$
declare
  v_id uuid;
  v_price integer;
  v_market integer;
begin
  select price_cents into v_price from app.retail_prices where model_id = p_model and storage_id = p_storage and condition is null;
  if found then return v_price; end if;
  v_market := coalesce(app.market_retail_cents(p_model, p_storage), p_fallback_cents);
  if v_market is null or v_market <= 0 then return null; end if;
  v_price := app.round_to_x9(v_market);
  insert into app.retail_prices (model_id, storage_id, condition, price_cents, market_ref_cents, source, updated_by)
    values (p_model, p_storage, null, v_price, v_market, 'MARKET_X9', p_actor)
    on conflict do nothing
    returning id into v_id;
  if v_id is null then -- created a moment ago by someone else
    select price_cents into v_price from app.retail_prices where model_id = p_model and storage_id = p_storage and condition is null;
    return v_price;
  end if;
  insert into app.retail_price_history (retail_price_id, old_cents, new_cents, source, changed_by)
    values (v_id, null, v_price, 'MARKET_X9', p_actor);
  return v_price;
end $$;

-- 6. Stock the phone from one buyback. Safe to call again: returns the existing row's id.
create or replace function app.stock_from_buyback(p_txn uuid) returns uuid
language plpgsql set search_path = pg_catalog, app as $$
declare
  t app.transactions%rowtype;
  q app.quotes%rowtype;
  v_id uuid;
  v_storage uuid;
  v_color uuid;
  v_cond text;
  v_repairs integer;
  v_basis integer;
  v_carrier text;
  v_lock text;
  v_imei_hash text;
  v_imei_last4 text;
  v_ref text;
  v_price integer;
  v_notes text;
  v_actor constant text := 'system:auto-stock';
begin
  select id into v_id from app.inventory_items where source_transaction_id = p_txn;
  if v_id is not null then return v_id; end if;

  select * into t from app.transactions where id = p_txn;
  if not found then return null; end if;
  select * into q from app.quotes where id = t.quote_id;
  if q.model_id is null then return null; end if;

  select s.id into v_storage from app.model_storage s
    where s.model_id = q.model_id and (q.inputs ->> 'storageGb') ~ '^[0-9]{1,5}$' and s.capacity_gb = (q.inputs ->> 'storageGb')::int;
  if v_storage is null then
    -- Can't tell which phone it is: leave a note in the audit log so the admin adds it by hand.
    insert into app.audit_log (actor, action, entity, entity_id, before, after)
      values (v_actor, 'INVENTORY_AUTO_SKIPPED', 'transactions', p_txn::text, null, jsonb_build_object('reason', 'unknown storage', 'txn', t.txn_ref));
    return null;
  end if;
  select c.id into v_color from app.model_colors c where c.model_id = q.model_id and lower(c.name) = lower(q.inputs ->> 'color') limit 1;

  v_cond := case when q.inputs ->> 'condition' in ('EXCELLENT', 'GREAT', 'GOOD', 'FAIR') then q.inputs ->> 'condition' else 'GOOD' end;
  -- Repairs the quote expected (each REPAIR:* line, plus a battery service), as a positive number of cents.
  select coalesce(sum(-(l ->> 'cents')::int), 0) into v_repairs
    from jsonb_array_elements(coalesce(q.snapshot -> 'result' -> 'lines', '[]'::jsonb)) l
    where (l ->> 'code' like 'REPAIR:%' or l ->> 'code' = 'BATTERY') and (l ->> 'cents') ~ '^-?[0-9]+$' and (l ->> 'cents')::int < 0;
  select (l ->> 'cents')::int into v_basis
    from jsonb_array_elements(coalesce(q.snapshot -> 'result' -> 'lines', '[]'::jsonb)) l
    where l ->> 'code' = 'RESALE_BASIS' and (l ->> 'cents') ~ '^[0-9]+$' limit 1;

  select code into v_carrier from app.carriers where code = q.inputs ->> 'originalCarrier';
  v_lock := case when q.inputs ->> 'lockStatus' in ('UNLOCKED', 'LOCKED') then q.inputs ->> 'lockStatus' else 'UNKNOWN' end;

  v_notes := 'Stocked automatically from buyback ' || t.txn_ref || '.';
  if q.inputs ->> 'condition' is distinct from v_cond then
    v_notes := v_notes || ' Condition set to good until inspected (quote said "' || coalesce(q.inputs ->> 'condition', 'nothing') || '").';
  end if;
  v_imei_hash := t.imei_hash;
  v_imei_last4 := t.imei_last4;
  if v_imei_hash is not null and exists (select 1 from app.inventory_items where imei_hash = v_imei_hash) then
    -- We've had this exact phone before (bought, sold, bought again). Keep the old row's IMEI; note it here.
    v_imei_hash := null;
    v_notes := v_notes || ' Same IMEI as an earlier stock item (ending ' || coalesce(v_imei_last4, '?') || ').';
  end if;

  v_price := app.ensure_list_price(q.model_id, v_storage, v_basis, v_actor);
  v_ref := app.new_reference('INV');

  insert into app.inventory_items (stock_ref, model_id, storage_id, color_id, sku_id, condition, carrier, lock_status,
      imei_last4, imei_hash, status, cost_cents, repair_cost_cents, source_quote_id, source_transaction_id, notes)
    values (v_ref, q.model_id, v_storage, v_color, q.sku_id, v_cond, v_carrier, v_lock,
      v_imei_last4, v_imei_hash, 'INTAKE', coalesce(t.final_offer_cents, t.agreed_offer_cents), v_repairs, q.id, t.id, v_notes)
    on conflict (source_transaction_id) where source_transaction_id is not null do nothing
    returning id into v_id;
  if v_id is null then -- stocked a moment ago by a concurrent update
    select id into v_id from app.inventory_items where source_transaction_id = p_txn;
    return v_id;
  end if;

  insert into app.audit_log (actor, action, entity, entity_id, before, after)
    values (v_actor, 'INVENTORY_AUTO_STOCKED', 'inventory_items', v_id::text, null,
      jsonb_build_object('stockRef', v_ref, 'txn', t.txn_ref, 'condition', v_cond, 'cost', coalesce(t.final_offer_cents, t.agreed_offer_cents),
        'repairs', v_repairs, 'listPrice', v_price));
  return v_id;
end $$;

-- 7. Once we own it (inspected, or payout under way): list it, or send it to repairs first.
create or replace function app.list_from_buyback(p_txn uuid) returns void
language plpgsql set search_path = pg_catalog, app as $$
declare r record;
begin
  for r in
    update app.inventory_items set status = case when repair_cost_cents > 0 then 'REFURBISHING' else 'LISTED' end
      where source_transaction_id = p_txn and status = 'INTAKE'
      returning id, status
  loop
    insert into app.audit_log (actor, action, entity, entity_id, before, after)
      values ('system:auto-stock', 'INVENTORY_AUTO_' || r.status, 'inventory_items', r.id::text, jsonb_build_object('status', 'INTAKE'), jsonb_build_object('status', r.status));
  end loop;
end $$;

-- 8. The trigger that ties it to the buyback's status.
create or replace function app.buyback_auto_stock() returns trigger
language plpgsql set search_path = pg_catalog, app as $$
declare r record;
begin
  if tg_op = 'UPDATE' and new.final_offer_cents is distinct from old.final_offer_cents then
    -- Inspection changed the price: what we paid changes too (unless the admin already typed a cost by hand).
    update app.inventory_items set cost_cents = coalesce(new.final_offer_cents, new.agreed_offer_cents)
      where source_transaction_id = new.id and cost_cents is not distinct from coalesce(old.final_offer_cents, old.agreed_offer_cents);
  end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return null; end if;

  if new.status in ('DEVICE_RECEIVED', 'INSPECTION_IN_PROGRESS', 'INSPECTION_COMPLETED', 'PAYOUT_APPROVED', 'PAYOUT_PROCESSING', 'PAID') then
    perform app.stock_from_buyback(new.id);
  end if;
  if new.status in ('INSPECTION_COMPLETED', 'PAYOUT_APPROVED', 'PAYOUT_PROCESSING', 'PAID') then
    perform app.list_from_buyback(new.id);
  elsif new.status = 'CANCELLED' then
    -- The phone goes back to its owner. Take it out of stock, unless it's already on a customer's order.
    for r in
      delete from app.inventory_items i
        where i.source_transaction_id = new.id and i.status in ('INTAKE', 'REFURBISHING', 'READY', 'LISTED')
          and not exists (select 1 from app.retail_order_items oi where oi.inventory_item_id = i.id)
        returning i.id, i.stock_ref
    loop
      insert into app.audit_log (actor, action, entity, entity_id, before, after)
        values ('system:auto-stock', 'INVENTORY_AUTO_REMOVED', 'inventory_items', r.id::text, jsonb_build_object('stockRef', r.stock_ref, 'txn', new.txn_ref), null);
    end loop;
  end if;
  return null;
end $$;

drop trigger if exists buyback_auto_stock on app.transactions;
create trigger buyback_auto_stock
  after insert or update of status, final_offer_cents on app.transactions
  for each row execute function app.buyback_auto_stock();

-- Internal helpers: nobody but the app's own database user calls these.
revoke all on function app.new_reference(text), app.market_retail_cents(uuid, uuid), app.ensure_list_price(uuid, uuid, integer, text),
  app.stock_from_buyback(uuid), app.list_from_buyback(uuid), app.buyback_auto_stock() from public;

-- 9. Phones already bought before this migration get stocked now, exactly as if their status had just changed.
do $$
declare t record;
begin
  for t in select id, status from app.transactions
    where status in ('DEVICE_RECEIVED', 'INSPECTION_IN_PROGRESS', 'INSPECTION_COMPLETED', 'PAYOUT_APPROVED', 'PAYOUT_PROCESSING', 'PAID')
    order by created_at
  loop
    perform app.stock_from_buyback(t.id);
    if t.status in ('INSPECTION_COMPLETED', 'PAYOUT_APPROVED', 'PAYOUT_PROCESSING', 'PAID') then perform app.list_from_buyback(t.id); end if;
  end loop;
end $$;
