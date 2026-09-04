-- A reversal must preserve any paid period that belongs to the same account
-- in the same provider environment, even when it belongs to another order.

create or replace function commercial.apply_mercado_pago_payment(
  p_event_key text,
  p_provider_payment_id text,
  p_external_reference text,
  p_action text,
  p_payment_status text,
  p_status_detail text,
  p_live_mode boolean,
  p_amount_cents integer,
  p_currency text,
  p_approved_at timestamptz,
  p_provider_updated_at timestamptz,
  p_payload_sha256 text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_order commercial.payment_orders%rowtype;
  v_event commercial.payment_events%rowtype;
  v_period commercial.payment_periods%rowtype;
  v_entitlement commercial.entitlements%rowtype;
  v_new_status text;
  v_access_from timestamptz;
  v_access_until timestamptz;
  v_remaining_from timestamptz;
  v_remaining_until timestamptz;
  v_latest_payment_id text;
  v_result text := 'recorded';
begin
  if p_event_key is null or length(btrim(p_event_key)) not between 1 and 300
    or p_provider_payment_id is null
    or p_provider_payment_id !~ '^[A-Za-z0-9_-]{1,100}$'
    or p_external_reference is null
    or p_action is null
    or p_payment_status is null
    or p_live_mode is null
    or p_amount_cents is null
    or p_currency is null
    or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_payment_event' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_external_reference, 727)
  );

  select *
  into strict v_order
  from commercial.payment_orders
  where external_reference = p_external_reference
  for update;

  insert into commercial.payment_events (
    provider,
    event_key,
    provider_payment_id,
    order_id,
    action,
    payment_status,
    signature_valid,
    live_mode,
    payload_sha256,
    provider_updated_at,
    processing_result
  )
  values (
    'mercado_pago',
    btrim(p_event_key),
    p_provider_payment_id,
    v_order.id,
    left(p_action, 100),
    left(p_payment_status, 50),
    true,
    p_live_mode,
    p_payload_sha256,
    p_provider_updated_at,
    'processing'
  )
  on conflict (provider, event_key) do nothing
  returning * into v_event;

  if not found then
    return jsonb_build_object(
      'duplicate', true,
      'order_id', v_order.id,
      'status', v_order.status
    );
  end if;

  if exists (
    select 1
    from commercial.payment_periods
    where provider_payment_id = p_provider_payment_id
      and order_id <> v_order.id
  ) then
    v_result := 'payment_id_conflict';
  elsif (v_order.environment = 'production') <> p_live_mode then
    v_result := 'environment_mismatch';
  elsif v_order.expected_amount_cents <> p_amount_cents
    or v_order.currency <> upper(p_currency) then
    v_result := 'amount_or_currency_mismatch';
  elsif v_order.billing_mode = 'one_time'
    and exists (
      select 1
      from commercial.payment_periods
      where order_id = v_order.id
        and payment_status = 'approved'
        and provider_payment_id <> p_provider_payment_id
    ) then
    v_result := 'payment_id_conflict';
  end if;

  if v_result <> 'recorded' then
    update commercial.payment_events
    set processing_result = v_result,
        processed_at = v_now
    where id = v_event.id;

    insert into commercial.payment_audit_log (
      order_id, event_id, event_name, details
    )
    values (
      v_order.id,
      v_event.id,
      'payment_rejected_by_validation',
      jsonb_build_object('reason', v_result)
    );

    return jsonb_build_object(
      'duplicate', false,
      'applied', false,
      'order_id', v_order.id,
      'result', v_result
    );
  end if;

  v_new_status := case lower(p_payment_status)
    when 'approved' then 'approved'
    when 'pending' then 'pending'
    when 'in_process' then 'pending'
    when 'in_mediation' then 'pending'
    when 'rejected' then 'rejected'
    when 'cancelled' then 'cancelled'
    when 'refunded' then 'refunded'
    when 'charged_back' then 'charged_back'
    else 'pending'
  end;

  select *
  into v_period
  from commercial.payment_periods
  where provider_payment_id = p_provider_payment_id
  for update;

  if v_new_status = 'approved'
    and (v_period.id is null or v_period.payment_status <> 'approved') then
    select *
    into strict v_entitlement
    from commercial.entitlements
    where user_id = v_order.user_id
    for update;

    v_access_from := greatest(
      v_now,
      coalesce(v_entitlement.valid_until, v_now)
    );
    v_access_until := v_access_from
      + make_interval(days => v_order.access_days);

    insert into commercial.payment_periods (
      order_id,
      provider_payment_id,
      payment_status,
      amount_cents,
      currency,
      live_mode,
      provider_status_detail,
      provider_updated_at,
      access_from,
      access_until,
      approved_at
    )
    values (
      v_order.id,
      p_provider_payment_id,
      'approved',
      p_amount_cents,
      upper(p_currency),
      p_live_mode,
      left(coalesce(p_status_detail, ''), 200),
      p_provider_updated_at,
      v_access_from,
      v_access_until,
      coalesce(p_approved_at, v_now)
    )
    on conflict (provider_payment_id) do update
    set payment_status = 'approved',
        amount_cents = excluded.amount_cents,
        currency = excluded.currency,
        live_mode = excluded.live_mode,
        provider_status_detail = excluded.provider_status_detail,
        provider_updated_at = excluded.provider_updated_at,
        access_from = excluded.access_from,
        access_until = excluded.access_until,
        approved_at = excluded.approved_at,
        updated_at = v_now;

    if v_entitlement.state in ('owner', 'founder') then
      v_result := 'lifetime_access_preserved';
    else
      update commercial.entitlements
      set state = 'active',
          source = 'mercado_pago_checkout_pro',
          valid_from = least(valid_from, v_now),
          valid_until = v_access_until,
          grace_until = null,
          updated_at = v_now
      where user_id = v_order.user_id;

      v_result := 'license_activated';
    end if;
  elsif v_new_status = 'approved' then
    v_result := 'approved_order_unchanged';
  elsif v_new_status in ('refunded', 'charged_back') then
    update commercial.payment_periods
    set payment_status = v_new_status,
        provider_status_detail = left(coalesce(p_status_detail, ''), 200),
        provider_updated_at = p_provider_updated_at,
        updated_at = v_now
    where provider_payment_id = p_provider_payment_id;

    select access_from, access_until, provider_payment_id
    into v_access_from, v_access_until, v_latest_payment_id
    from commercial.payment_periods
    where order_id = v_order.id
      and payment_status = 'approved'
    order by access_until desc
    limit 1;

    select pp.access_from, pp.access_until
    into v_remaining_from, v_remaining_until
    from commercial.payment_periods pp
    join commercial.payment_orders po on po.id = pp.order_id
    where po.user_id = v_order.user_id
      and po.environment = v_order.environment
      and pp.payment_status = 'approved'
    order by pp.access_until desc
    limit 1;

    update commercial.entitlements
    set state = case
          when v_remaining_until is not null and v_remaining_until > v_now
            then 'active'::commercial.access_state
          else 'expired'::commercial.access_state
        end,
        source = 'mercado_pago_checkout_pro',
        valid_until = greatest(coalesce(v_remaining_until, v_now), valid_from),
        grace_until = null,
        updated_at = v_now
    where user_id = v_order.user_id
      and state not in ('owner', 'founder');

    update commercial.payment_orders
    set provider_payment_id = coalesce(v_latest_payment_id, p_provider_payment_id),
        status = case
          when v_latest_payment_id is not null then 'approved'
          else v_new_status
        end,
        provider_status_detail = left(coalesce(p_status_detail, ''), 200),
        access_from = v_access_from,
        access_until = v_access_until,
        updated_at = v_now
    where id = v_order.id;

    v_result := 'license_recomputed_after_reversal';
  else
    insert into commercial.payment_periods (
      order_id,
      provider_payment_id,
      payment_status,
      amount_cents,
      currency,
      live_mode,
      provider_status_detail,
      provider_updated_at
    )
    values (
      v_order.id,
      p_provider_payment_id,
      v_new_status,
      p_amount_cents,
      upper(p_currency),
      p_live_mode,
      left(coalesce(p_status_detail, ''), 200),
      p_provider_updated_at
    )
    on conflict (provider_payment_id) do update
    set payment_status = case
          when commercial.payment_periods.payment_status = 'approved'
            then commercial.payment_periods.payment_status
          else excluded.payment_status
        end,
        provider_status_detail = excluded.provider_status_detail,
        provider_updated_at = excluded.provider_updated_at,
        updated_at = v_now;

    if v_order.status <> 'approved' then
      update commercial.payment_orders
      set provider_payment_id = coalesce(provider_payment_id, p_provider_payment_id),
          status = v_new_status,
          provider_status_detail = left(coalesce(p_status_detail, ''), 200),
          updated_at = v_now
      where id = v_order.id;
    end if;
    v_result := 'payment_status_updated';
  end if;

  if v_new_status = 'approved' then
    update commercial.payment_orders
    set provider_payment_id = p_provider_payment_id,
        status = 'approved',
        provider_status_detail = left(coalesce(p_status_detail, ''), 200),
        approved_at = coalesce(p_approved_at, v_now),
        access_from = coalesce(v_access_from, access_from, v_now),
        access_until = coalesce(v_access_until, access_until, v_now + interval '1 second'),
        updated_at = v_now
    where id = v_order.id;
  end if;

  update commercial.payment_events
  set processing_result = v_result,
      processed_at = v_now
  where id = v_event.id;

  insert into commercial.payment_audit_log (
    order_id, event_id, event_name, details
  )
  values (
    v_order.id,
    v_event.id,
    'payment_event_processed',
    jsonb_build_object(
      'result', v_result,
      'payment_status', v_new_status,
      'billing_mode', v_order.billing_mode
    )
  );

  return jsonb_build_object(
    'duplicate', false,
    'applied', v_result in (
      'license_activated',
      'license_recomputed_after_reversal',
      'payment_status_updated'
    ),
    'order_id', v_order.id,
    'status', v_new_status,
    'result', v_result
  );
end
$$;

revoke all on function commercial.apply_mercado_pago_payment(
  text, text, text, text, text, text, boolean, integer, text,
  timestamptz, timestamptz, text
) from public, anon, authenticated;

grant execute on function commercial.apply_mercado_pago_payment(
  text, text, text, text, text, text, boolean, integer, text,
  timestamptz, timestamptz, text
) to service_role;
