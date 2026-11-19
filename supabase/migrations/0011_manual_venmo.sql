-- 0011: "Paid another way?" can record a Venmo payment sent from your own Venmo app (alongside cash, Zelle, other).
-- Same function as 0010 with VENMO added; nothing else changes. Safe to run more than once.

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

revoke all on function app.record_manual_payout(text, text, text, text) from public, anon, authenticated;
