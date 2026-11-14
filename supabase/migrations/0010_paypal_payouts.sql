-- 0010: paying sellers through PayPal Payouts (to their PayPal or Venmo), plus recording cash / Zelle / Venmo by hand.
--
-- app.payouts already exists (0001): one row per buyback, PENDING → PROCESSING → CONFIRMED / FAILED / CANCELLED,
-- and CONFIRMED is only allowed with a provider reference and a confirmation time. The money rules live here, in
-- the database, so no code path (or double click, or retry) can get around them:
--   • a buyback can only be marked PAID when a CONFIRMED payout exists (trigger below);
--   • only one payout can be in flight per buyback; a new attempt is only possible after PayPal has said the last
--     one FAILED (or it came back), and every attempt has its own sender_batch_id, which PayPal pays at most once;
--   • PAID comes only from PayPal's own answer (webhook or "Check with PayPal"), never from the browser.

alter table app.payouts add column if not exists wallet text check (wallet in ('PAYPAL', 'VENMO'));
alter table app.payouts add column if not exists recipient_type text check (recipient_type in ('EMAIL', 'PHONE', 'USER_HANDLE'));
alter table app.payouts add column if not exists receiver text;                 -- the email / phone / Venmo username paid
alter table app.payouts add column if not exists attempt integer not null default 1 check (attempt between 1 and 20);
alter table app.payouts add column if not exists batch_id text;                 -- PayPal payout_batch_id
alter table app.payouts add column if not exists old_batch_ids text[] not null default '{}';  -- earlier, failed attempts
alter table app.payouts add column if not exists provider_status text;          -- PayPal transaction_status as last seen (or CASH / ZELLE / VENMO / OTHER)
alter table app.payouts add column if not exists last_error text;
alter table app.payouts add column if not exists created_by text;
alter table app.payouts add column if not exists updated_at timestamptz not null default now();
create unique index if not exists payouts_batch on app.payouts (batch_id) where batch_id is not null;

/* A buyback is PAID only when a payout says so. */
create or replace function app.paid_needs_payout() returns trigger language plpgsql set search_path to 'pg_catalog', 'app' as $f$
begin
  if new.status = 'PAID' and (tg_op = 'INSERT' or old.status is distinct from 'PAID')
     and not exists (select 1 from app.payouts p where p.transaction_id = new.id and p.status = 'CONFIRMED') then
    raise exception 'A buyback can only be marked paid once its payout is confirmed';
  end if;
  return new;
end $f$;
drop trigger if exists paid_needs_payout on app.transactions;
create trigger paid_needs_payout before insert or update of status on app.transactions for each row execute function app.paid_needs_payout();

/*
 * Step 1 of paying a seller: lock the order, decide which attempt this is, and record it as PENDING *before* we
 * call PayPal. Returns the sender_batch_id to send. "resend" means the last call's outcome is unknown (timeout):
 * sending the same sender_batch_id again is safe, because PayPal refuses a batch id it has already seen.
 * Errors meant for the admin start with "PAYOUT: ".
 */
create or replace function app.begin_payout(p_txn_ref text, p_wallet text, p_recipient_type text, p_receiver text, p_actor text)
returns table (payout_id uuid, sender_batch_id text, amount_cents integer, attempt integer, resend boolean)
language plpgsql set search_path to 'pg_catalog', 'app' as $f$
#variable_conflict use_column
declare
  t record;
  p record;
  amt integer;
  n integer;
  w text := case p_wallet when 'VENMO' then 'Venmo' else 'PayPal' end;
begin
  select tr.id, tr.txn_ref, tr.status, coalesce(tr.final_offer_cents, tr.agreed_offer_cents) amount into t
  from app.transactions tr where tr.txn_ref = p_txn_ref for update;
  if t.id is null then raise exception 'PAYOUT: Unknown order.'; end if;
  select * into p from app.payouts po where po.transaction_id = t.id for update;
  amt := t.amount;

  if p.id is not null and p.status = 'CONFIRMED' then raise exception 'PAYOUT: This order is already paid.'; end if;
  if p.id is not null and p.status = 'PROCESSING' then
    raise exception 'PAYOUT: PayPal already has this payout. Use "Check with PayPal" to see where it is.';
  end if;
  if not (t.status in ('INSPECTION_COMPLETED', 'PAYOUT_APPROVED', 'PAYOUT_PROCESSING')
          or (t.status = 'ACTION_REQUIRED' and p.id is not null)) then
    raise exception 'PAYOUT: Finish inspection first (set the status to "Inspection completed" or "Payout approved").';
  end if;
  if amt is null or amt <= 0 then raise exception 'PAYOUT: There is no amount to pay.'; end if;
  if p_wallet not in ('PAYPAL', 'VENMO') or p_recipient_type not in ('EMAIL', 'PHONE', 'USER_HANDLE') or coalesce(p_receiver, '') = '' then
    raise exception 'PAYOUT: We don''t have a PayPal or Venmo account to pay.';
  end if;

  if p.id is not null and p.status = 'PENDING' then
    -- The last call to PayPal never got a clear answer. Same batch id again: PayPal pays it at most once.
    if p.amount_cents <> amt or p.receiver is distinct from p_receiver or p.wallet is distinct from p_wallet then
      raise exception 'PAYOUT: A payout of % to % is still waiting for PayPal''s answer. Check with PayPal before changing the amount or account.',
        to_char(p.amount_cents / 100.0, 'FM$999,990.00'), p.receiver;
    end if;
    update app.payouts set updated_at = now() where id = p.id;
    return query select p.id, p.idempotency_key, p.amount_cents, p.attempt, true;
    return;
  end if;

  if p.id is null then
    n := 1;
    insert into app.payouts (transaction_id, provider, amount_cents, status, idempotency_key, wallet, recipient_type, receiver, attempt, created_by)
    values (t.id, 'PAYPAL', amt, 'PENDING', left('SB-' || t.txn_ref || '-1', 127), p_wallet, p_recipient_type, p_receiver, 1, p_actor)
    returning * into p;
  else
    -- The last attempt FAILED or came back (or was a refused call): a fresh attempt with a fresh batch id.
    n := p.attempt + 1;
    if n > 20 then raise exception 'PAYOUT: Too many attempts. Pay this one by hand.'; end if;
    update app.payouts set provider = 'PAYPAL', amount_cents = amt, status = 'PENDING', idempotency_key = left('SB-' || t.txn_ref || '-' || n, 127),
      wallet = p_wallet, recipient_type = p_recipient_type, receiver = p_receiver, attempt = n,
      old_batch_ids = case when p.batch_id is null then p.old_batch_ids else p.old_batch_ids || p.batch_id end,
      batch_id = null, provider_ref = null, provider_status = null, last_error = null, confirmed_at = null, created_by = p_actor, updated_at = now()
    where id = p.id returning * into p;
  end if;

  if t.status <> 'PAYOUT_PROCESSING' then
    update app.transactions set status = 'PAYOUT_PROCESSING' where id = t.id;
  end if;
  insert into app.transaction_events (transaction_id, status, note, actor) values (t.id, 'PAYOUT_PROCESSING',
    format('We''re sending your %s to your %s. You''ll see it there once %s confirms it.',
      to_char(amt / 100.0, 'FM$999,990.00'), w, w), p_actor);
  insert into app.audit_log (actor, action, entity, entity_id, after)
  values (p_actor, 'PAYOUT_STARTED', 'payouts', p.id::text,
    jsonb_build_object('txnRef', t.txn_ref, 'attempt', n, 'amountCents', amt, 'wallet', p_wallet, 'recipientType', p_recipient_type, 'senderBatchId', p.idempotency_key));
  return query select p.id, p.idempotency_key, amt, n, false;
end $f$;

/* Step 2a: PayPal accepted the batch (or told us it already had it). */
create or replace function app.payout_sent(p_payout_id uuid, p_sender_batch_id text, p_batch_id text, p_batch_status text)
returns boolean language plpgsql set search_path to 'pg_catalog', 'app' as $f$
declare ok boolean;
begin
  update app.payouts set status = 'PROCESSING', batch_id = p_batch_id, provider_status = left(p_batch_status, 40), last_error = null, updated_at = now()
  where id = p_payout_id and idempotency_key = p_sender_batch_id and status = 'PENDING' and (batch_id is null or batch_id = p_batch_id)
  returning true into ok;
  if ok then
    insert into app.audit_log (actor, action, entity, entity_id, after)
    values ('system:paypal', 'PAYOUT_SENT', 'payouts', p_payout_id::text, jsonb_build_object('batchId', p_batch_id, 'batchStatus', p_batch_status));
  end if;
  return coalesce(ok, false);
end $f$;

/*
 * Step 2b: the call to PayPal failed. p_definite = PayPal clearly refused it (so nothing was created and a new
 * attempt is safe); otherwise the outcome is unknown and the payout stays PENDING (pressing Pay again resends the
 * same batch id, which PayPal will never pay twice).
 */
create or replace function app.payout_call_failed(p_payout_id uuid, p_sender_batch_id text, p_definite boolean, p_error text)
returns void language plpgsql set search_path to 'pg_catalog', 'app' as $f$
begin
  update app.payouts set status = case when p_definite then 'FAILED' else status end, last_error = left(p_error, 500), updated_at = now()
  where id = p_payout_id and idempotency_key = p_sender_batch_id and status = 'PENDING';
  insert into app.audit_log (actor, action, entity, entity_id, after)
  values ('system:paypal', case when p_definite then 'PAYOUT_REFUSED' else 'PAYOUT_CALL_UNCLEAR' end, 'payouts', p_payout_id::text, jsonb_build_object('error', left(p_error, 500)));
end $f$;

/*
 * Step 3: what PayPal says about the payout's item (from a verified webhook, re-read from PayPal's API, or from
 * "Check with PayPal"). Only SUCCESS, for exactly the amount we sent, marks the buyback PAID.
 * Returns {result: PAID | FAILED | UPDATED | UNCHANGED | UNKNOWN, ...} for the caller's email and message.
 */
create or replace function app.apply_payout_item(p_batch_id text, p_item_id text, p_status text, p_sender_item_id text,
  p_amount_cents integer, p_currency text, p_error text)
returns jsonb language plpgsql set search_path to 'pg_catalog', 'app' as $f$
declare
  p record;
  t record;
  st text;
  amt text;
begin
  select po.* into p from app.payouts po where po.batch_id = p_batch_id for update;
  if p.id is null then
    -- The call that created this batch never got an answer back to us: adopt it, but only for the attempt that is
    -- still waiting, on the same order, and never a batch from an earlier attempt.
    select po.* into p from app.payouts po join app.transactions tr on tr.id = po.transaction_id
    where po.status = 'PENDING' and po.batch_id is null and tr.txn_ref = p_sender_item_id and not (p_batch_id = any(po.old_batch_ids))
    for update of po;
    if p.id is null then return jsonb_build_object('result', 'UNKNOWN'); end if;
    update app.payouts set batch_id = p_batch_id where id = p.id;
  end if;
  select tr.id, tr.txn_ref, tr.status, c.email into t
  from app.transactions tr join app.customers c on c.id = tr.customer_id where tr.id = p.transaction_id for update of tr;
  amt := to_char(p.amount_cents / 100.0, 'FM$999,990.00');

  st := case
    when p_status = 'SUCCESS' then 'CONFIRMED'
    when p_status in ('PENDING', 'UNCLAIMED', 'ONHOLD') then 'PROCESSING'
    when p_status in ('RETURNED', 'REFUNDED', 'REVERSED') then 'CANCELLED'
    else 'FAILED' end;

  if p.status = 'CONFIRMED' then
    if st <> 'CONFIRMED' and p.provider_status is distinct from p_status then
      update app.payouts set provider_status = p_status, last_error = left(p_error, 500), updated_at = now() where id = p.id;
      insert into app.admin_notifications (type, ref_id, title, preview, urgent)
      values ('PAYOUT_PROBLEM', t.id, 'PayPal reversed a payout: ' || t.txn_ref, format('%s that was paid is now "%s" at PayPal. Check your PayPal account.', amt, lower(p_status)), true);
      return jsonb_build_object('result', 'UPDATED', 'txnRef', t.txn_ref);
    end if;
    return jsonb_build_object('result', 'UNCHANGED', 'txnRef', t.txn_ref);
  end if;
  if p.status in ('FAILED', 'CANCELLED') then return jsonb_build_object('result', 'UNCHANGED', 'txnRef', t.txn_ref); end if;

  if st = 'CONFIRMED' and (p_amount_cents is distinct from p.amount_cents or coalesce(p_currency, '') <> 'USD') then
    insert into app.admin_notifications (type, ref_id, title, preview, urgent)
    values ('PAYOUT_PROBLEM', t.id, 'Payout amount mismatch: ' || t.txn_ref,
      format('PayPal reports %s %s; we sent %s. Not marked paid. Check your PayPal account.', coalesce(p_currency, '?'), coalesce((p_amount_cents / 100.0)::text, '?'), amt), true);
    return jsonb_build_object('result', 'UNCHANGED', 'txnRef', t.txn_ref, 'problem', 'amount mismatch');
  end if;

  if st = p.status and p.provider_status is not distinct from p_status then
    return jsonb_build_object('result', 'UNCHANGED', 'txnRef', t.txn_ref);
  end if;

  update app.payouts set status = st, provider_status = p_status, provider_ref = coalesce(p_item_id, provider_ref),
    confirmed_at = case when st = 'CONFIRMED' then now() else confirmed_at end,
    last_error = case when st in ('FAILED', 'CANCELLED') then left(coalesce(p_error, p_status), 500) else last_error end, updated_at = now()
  where id = p.id;
  insert into app.audit_log (actor, action, entity, entity_id, before, after)
  values ('system:paypal', 'PAYOUT_' || st, 'payouts', p.id::text, jsonb_build_object('status', p.status, 'providerStatus', p.provider_status),
    jsonb_build_object('status', st, 'providerStatus', p_status, 'itemId', p_item_id, 'batchId', p_batch_id));

  if st = 'CONFIRMED' then
    update app.transactions set status = 'PAID' where id = t.id;
    insert into app.transaction_events (transaction_id, status, note, actor)
    values (t.id, 'PAID', format('Paid! %s went to your %s.', amt, case p.wallet when 'VENMO' then 'Venmo' else 'PayPal' end), 'system:paypal');
    insert into app.audit_log (actor, action, entity, entity_id, before, after)
    values ('system:paypal', 'BUYBACK_STATUS', 'transactions', t.id::text, jsonb_build_object('status', t.status), jsonb_build_object('status', 'PAID'));
    insert into app.admin_notifications (type, ref_id, title, preview, urgent)
    values ('PAYOUT_SENT', t.id, 'Paid: ' || t.txn_ref, format('%s confirmed by %s.', amt, case p.wallet when 'VENMO' then 'Venmo' else 'PayPal' end), false);
    return jsonb_build_object('result', 'PAID', 'txnRef', t.txn_ref, 'email', t.email, 'amountCents', p.amount_cents, 'wallet', p.wallet);
  end if;
  if st in ('FAILED', 'CANCELLED') then
    insert into app.admin_notifications (type, ref_id, title, preview, urgent)
    values ('PAYOUT_PROBLEM', t.id, 'Payout didn''t go through: ' || t.txn_ref,
      format('PayPal says "%s"%s. Fix the account with the customer, then press Pay again.', lower(p_status), coalesce(': ' || left(p_error, 140), '')), true);
    return jsonb_build_object('result', 'FAILED', 'txnRef', t.txn_ref);
  end if;
  if p_status = 'UNCLAIMED' then
    insert into app.admin_notifications (type, ref_id, title, preview, urgent)
    values ('PAYOUT_PROBLEM', t.id, 'Payout waiting to be claimed: ' || t.txn_ref,
      format('%s is waiting at PayPal for %s, who has no account there yet. Ask them to sign up with it; unclaimed money comes back after 30 days.', amt, p.receiver), false);
  end if;
  return jsonb_build_object('result', 'UPDATED', 'txnRef', t.txn_ref);
end $f$;

/* PayPal refused a whole batch (no items were created). */
create or replace function app.payout_batch_denied(p_batch_id text, p_sender_batch_id text, p_error text)
returns boolean language plpgsql set search_path to 'pg_catalog', 'app' as $f$
declare p record;
begin
  select po.* into p from app.payouts po
  where (po.batch_id = p_batch_id or (po.batch_id is null and po.idempotency_key = p_sender_batch_id)) and po.status in ('PENDING', 'PROCESSING')
  for update;
  if p.id is null then return false; end if;
  update app.payouts set status = 'FAILED', batch_id = coalesce(batch_id, p_batch_id), provider_status = 'DENIED', last_error = left(coalesce(p_error, 'Batch denied'), 500), updated_at = now()
  where id = p.id;
  insert into app.audit_log (actor, action, entity, entity_id, after)
  values ('system:paypal', 'PAYOUT_FAILED', 'payouts', p.id::text, jsonb_build_object('batchId', p_batch_id, 'providerStatus', 'DENIED'));
  insert into app.admin_notifications (type, ref_id, title, preview, urgent)
  select 'PAYOUT_PROBLEM', tr.id, 'PayPal refused a payout: ' || tr.txn_ref, left('PayPal denied the batch. ' || coalesce(p_error, ''), 200), true
  from app.transactions tr where tr.id = p.transaction_id;
  return true;
end $f$;

/*
 * Paid outside PayPal (cash at a same-day drop-off, Zelle from your bank, Venmo from your own Venmo app). You are the confirmation here, so the
 * admin page asks you to say how and to give a reference; it's audit-logged like everything else.
 */
create or replace function app.record_manual_payout(p_txn_ref text, p_how text, p_reference text, p_actor text)
returns jsonb language plpgsql set search_path to 'pg_catalog', 'app' as $f$
declare
  t record;
  p record;
  n integer;
begin
  if p_how not in ('CASH', 'ZELLE', 'VENMO', 'OTHER') then raise exception 'PAYOUT: Say how you paid.'; end if;
  if length(coalesce(trim(p_reference), '')) < 2 then raise exception 'PAYOUT: Add a reference (Venmo transaction ID, Zelle confirmation, "cash at Ogden drop-off", …).'; end if;
  select tr.id, tr.txn_ref, tr.status, coalesce(tr.final_offer_cents, tr.agreed_offer_cents) amount, c.email into t
  from app.transactions tr join app.customers c on c.id = tr.customer_id where tr.txn_ref = p_txn_ref for update of tr;
  if t.id is null then raise exception 'PAYOUT: Unknown order.'; end if;
  if t.status in ('PAID', 'CANCELLED') then raise exception 'PAYOUT: This order is % already.', lower(t.status); end if;
  if t.status not in ('INSPECTION_COMPLETED', 'PAYOUT_APPROVED', 'PAYOUT_PROCESSING', 'ACTION_REQUIRED') then
    raise exception 'PAYOUT: Finish inspection first (set the status to "Inspection completed" or "Payout approved").';
  end if;
  if t.amount is null or t.amount <= 0 then raise exception 'PAYOUT: There is no amount to pay.'; end if;
  select * into p from app.payouts po where po.transaction_id = t.id for update;
  if p.id is not null and p.status in ('PENDING', 'PROCESSING') then
    raise exception 'PAYOUT: A PayPal payout is still in flight for this order. Check with PayPal first, so nobody gets paid twice.';
  end if;
  if p.id is not null and p.status = 'CONFIRMED' then raise exception 'PAYOUT: This order is already paid.'; end if;
  n := coalesce(p.attempt + 1, 1);
  if p.id is null then
    insert into app.payouts (transaction_id, provider, provider_ref, amount_cents, status, idempotency_key, attempt, provider_status, confirmed_at, created_by, last_error)
    values (t.id, 'MANUAL', 'MANUAL-' || t.txn_ref || '-' || n, t.amount, 'CONFIRMED', 'MANUAL-' || t.txn_ref || '-' || n, n, p_how, now(), p_actor, left(trim(p_reference), 200))
    returning * into p;
  else
    update app.payouts set provider = 'MANUAL', provider_ref = 'MANUAL-' || t.txn_ref || '-' || n, amount_cents = t.amount, status = 'CONFIRMED',
      idempotency_key = 'MANUAL-' || t.txn_ref || '-' || n, attempt = n, provider_status = p_how, confirmed_at = now(), created_by = p_actor,
      old_batch_ids = case when p.batch_id is null then p.old_batch_ids else p.old_batch_ids || p.batch_id end, batch_id = null,
      wallet = null, recipient_type = null, receiver = null, last_error = left(trim(p_reference), 200), updated_at = now()
    where id = p.id returning * into p;
  end if;
  update app.transactions set status = 'PAID' where id = t.id;
  insert into app.transaction_events (transaction_id, status, note, actor)
  values (t.id, 'PAID', format('Paid! %s %s.', to_char(t.amount / 100.0, 'FM$999,990.00'),
    case p_how when 'CASH' then 'in cash' when 'ZELLE' then 'by Zelle' when 'VENMO' then 'to your Venmo' else 'sent' end), p_actor);
  insert into app.audit_log (actor, action, entity, entity_id, after)
  values (p_actor, 'PAYOUT_MANUAL', 'payouts', p.id::text, jsonb_build_object('txnRef', t.txn_ref, 'how', p_how, 'reference', left(trim(p_reference), 200), 'amountCents', t.amount));
  insert into app.audit_log (actor, action, entity, entity_id, before, after)
  values (p_actor, 'BUYBACK_STATUS', 'transactions', t.id::text, jsonb_build_object('status', t.status), jsonb_build_object('status', 'PAID'));
  return jsonb_build_object('result', 'PAID', 'txnRef', t.txn_ref, 'email', t.email, 'amountCents', t.amount, 'how', p_how);
end $f$;

revoke all on function app.paid_needs_payout() from public, anon, authenticated;
revoke all on function app.begin_payout(text, text, text, text, text) from public, anon, authenticated;
revoke all on function app.payout_sent(uuid, text, text, text) from public, anon, authenticated;
revoke all on function app.payout_call_failed(uuid, text, boolean, text) from public, anon, authenticated;
revoke all on function app.apply_payout_item(text, text, text, text, integer, text, text) from public, anon, authenticated;
revoke all on function app.payout_batch_denied(text, text, text) from public, anon, authenticated;
revoke all on function app.record_manual_payout(text, text, text, text) from public, anon, authenticated;
