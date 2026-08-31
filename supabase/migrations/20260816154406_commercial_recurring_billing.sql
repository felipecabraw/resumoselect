-- Commercial billing model:
-- monthly is a recurring Mercado Pago subscription;
-- annual is a one-time purchase that grants 365 days.
-- This migration only changes the external Supabase schema when explicitly
-- pushed by the project owner. It does not enable billing by itself.

alter table commercial.payment_orders
  add column if not exists billing_mode text not null default 'one_time';

alter table commercial.payment_orders
  drop constraint if exists payment_orders_billing_mode_check;

alter table commercial.payment_orders
  add constraint payment_orders_billing_mode_check
  check (billing_mode in ('one_time', 'recurring'));

alter table commercial.payment_orders
  add column if not exists provider_subscription_id text;

create unique index if not exists payment_orders_provider_subscription_uidx
  on commercial.payment_orders (provider_subscription_id)
  where provider_subscription_id is not null;

create table if not exists commercial.payment_periods (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null
    references commercial.payment_orders(id) on delete cascade,
  provider_payment_id text not null unique,
  payment_status text not null
    check (payment_status in (
      'pending', 'approved', 'rejected', 'cancelled', 'refunded',
      'charged_back', 'expired', 'failed'
    )),
  amount_cents integer not null
    check (amount_cents between 100 and 10000000),
  currency text not null check (currency = 'BRL'),
  live_mode boolean not null,
  provider_status_detail text,
  provider_updated_at timestamptz,
  access_from timestamptz,
  access_until timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint payment_periods_access_period check (
    (access_from is null and access_until is null)
    or (
      access_from is not null
      and access_until is not null
      and access_until > access_from
    )
  )
);

create index if not exists payment_periods_order_status_idx
  on commercial.payment_periods (order_id, payment_status, access_until desc);

alter table commercial.payment_periods enable row level security;
alter table commercial.payment_periods force row level security;

create policy payment_periods_server_only
  on commercial.payment_periods for all to anon, authenticated
  using (false) with check (false);

revoke all on commercial.payment_periods
from public, anon, authenticated;

-- Existing orders are one-time records unless they are created through the
-- catalog-aware RPC below. The product code remains the server-owned source
-- of truth for the billing mode.
drop function if exists commercial.create_checkout_order(
  uuid, uuid, text, integer, smallint, text
);

create or replace function commercial.create_checkout_order(
  p_user_id uuid,
  p_order_id uuid,
  p_product_code text,
  p_expected_amount_cents integer,
  p_access_days smallint,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_email_confirmed boolean;
  v_entitlement commercial.entitlements%rowtype;
  v_billing_enabled boolean;
  v_billing_mode text;
  v_order commercial.payment_orders%rowtype;
begin
  if p_user_id is null or p_order_id is null then
    raise exception 'invalid_checkout_identity' using errcode = '22023';
  end if;

  if (p_product_code, p_expected_amount_cents, p_access_days) not in (
    ('resumoselect_pro_30d', 1990, 30::smallint),
    ('resumoselect_pro_365d', 15990, 365::smallint)
  ) then
    raise exception 'invalid_commercial_plan' using errcode = '22023';
  end if;

  if p_environment not in ('test', 'production') then
    raise exception 'invalid_payment_environment' using errcode = '22023';
  end if;

  v_billing_mode := case p_product_code
    when 'resumoselect_pro_30d' then 'recurring'
    when 'resumoselect_pro_365d' then 'one_time'
  end;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 726)
  );

  select email_confirmed_at is not null
  into strict v_email_confirmed
  from auth.users
  where id = p_user_id
    and not is_anonymous;

  if not v_email_confirmed then
    raise exception 'email_confirmation_required' using errcode = '28000';
  end if;

  select billing_enabled
  into strict v_billing_enabled
  from commercial.launch_settings
  where singleton;

  if not v_billing_enabled then
    raise exception 'payments_disabled' using errcode = 'P0001';
  end if;

  select *
  into strict v_entitlement
  from commercial.entitlements
  where user_id = p_user_id;

  if v_entitlement.state in ('owner', 'founder') then
    raise exception 'lifetime_access_already_granted' using errcode = 'P0001';
  end if;

  insert into commercial.payment_orders (
    id,
    user_id,
    external_reference,
    product_code,
    expected_amount_cents,
    currency,
    access_days,
    billing_mode,
    environment
  )
  values (
    p_order_id,
    p_user_id,
    'rs_' || replace(p_order_id::text, '-', ''),
    p_product_code,
    p_expected_amount_cents,
    'BRL',
    p_access_days,
    v_billing_mode,
    p_environment
  )
  on conflict (id) do nothing
  returning * into v_order;

  if not found then
    select *
    into strict v_order
    from commercial.payment_orders
    where id = p_order_id;

    if v_order.user_id <> p_user_id
      or v_order.product_code <> p_product_code
      or v_order.expected_amount_cents <> p_expected_amount_cents
      or v_order.access_days <> p_access_days
      or v_order.billing_mode <> v_billing_mode
      or v_order.environment <> p_environment then
      raise exception 'idempotency_key_conflict' using errcode = '23505';
    end if;
  end if;

  insert into commercial.payment_audit_log (
    order_id, event_name, details
  )
  values (
    v_order.id,
    'checkout_order_created',
    jsonb_build_object(
      'product_code', v_order.product_code,
      'billing_mode', v_order.billing_mode,
      'environment', v_order.environment,
      'amount_cents', v_order.expected_amount_cents,
      'currency', v_order.currency,
      'access_days', v_order.access_days
    )
  );

  return jsonb_build_object(
    'order_id', v_order.id,
    'external_reference', v_order.external_reference,
    'product_code', v_order.product_code,
    'amount_cents', v_order.expected_amount_cents,
    'currency', v_order.currency,
    'access_days', v_order.access_days,
    'billing_mode', v_order.billing_mode,
    'environment', v_order.environment,
    'status', v_order.status
  );
end
$$;

revoke all on function commercial.create_checkout_order(
  uuid, uuid, text, integer, smallint, text
) from public, anon, authenticated;

grant execute on function commercial.create_checkout_order(
  uuid, uuid, text, integer, smallint, text
) to service_role;

create or replace function commercial.attach_checkout_subscription(
  p_user_id uuid,
  p_order_id uuid,
  p_subscription_id text,
  p_checkout_url text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_order commercial.payment_orders%rowtype;
begin
  if p_subscription_id is null
    or length(btrim(p_subscription_id)) not between 1 and 200
    or p_checkout_url is null
    or length(btrim(p_checkout_url)) not between 10 and 2000
    or p_checkout_url !~ '^https://' then
    raise exception 'invalid_checkout_subscription' using errcode = '22023';
  end if;

  update commercial.payment_orders
  set provider_subscription_id = btrim(p_subscription_id),
      checkout_url = btrim(p_checkout_url),
      status = 'preference_created',
      updated_at = clock_timestamp()
  where id = p_order_id
    and user_id = p_user_id
    and billing_mode = 'recurring'
    and status in ('created', 'preference_created')
  returning * into v_order;

  if not found then
    raise exception 'checkout_order_not_found' using errcode = 'P0002';
  end if;

  insert into commercial.payment_audit_log (
    order_id, event_name, details
  )
  values (
    v_order.id,
    'checkout_subscription_attached',
    jsonb_build_object(
      'subscription_id', v_order.provider_subscription_id
    )
  );

  return jsonb_build_object(
    'order_id', v_order.id,
    'checkout_id', v_order.provider_subscription_id,
    'checkout_type', 'subscription',
    'checkout_url', v_order.checkout_url,
    'status', 'checkout_created'
  );
end
$$;

revoke all on function commercial.attach_checkout_subscription(
  uuid, uuid, text, text
) from public, anon, authenticated;

grant execute on function commercial.attach_checkout_subscription(
  uuid, uuid, text, text
) to service_role;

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
    or p_provider_payment_id !~ '^[0-9]{1,40}$'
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
    into v_remaining_from, v_remaining_until, v_latest_payment_id
    from commercial.payment_periods
    where order_id = v_order.id
      and payment_status = 'approved'
    order by access_until desc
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
        access_from = v_remaining_from,
        access_until = v_remaining_until,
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
