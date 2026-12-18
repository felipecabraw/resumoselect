-- Move new commercial payments to Stripe and Asaas while retaining Mercado Pago rows as history.
alter table commercial.payment_orders
  alter column provider drop default,
  drop constraint payment_orders_provider_check,
  add constraint payment_orders_provider_check
    check (provider in ('mercado_pago', 'stripe', 'asaas'));

alter table commercial.payment_events
  drop constraint payment_events_provider_check,
  add constraint payment_events_provider_check
    check (provider in ('mercado_pago', 'stripe', 'asaas'));

alter table commercial.payment_orders
  add column provider_checkout_id text,
  add constraint payment_orders_provider_checkout_id_check
    check (
      provider_checkout_id is null
      or length(btrim(provider_checkout_id)) between 1 and 200
    );

create unique index payment_orders_provider_checkout_id_unique
  on commercial.payment_orders (provider, environment, provider_checkout_id)
  where provider_checkout_id is not null;

create unique index payment_orders_provider_subscription_id_unique
  on commercial.payment_orders (provider, environment, provider_subscription_id)
  where provider in ('stripe', 'asaas')
    and provider_subscription_id is not null;

alter table commercial.payment_periods
  add column provider text;

update commercial.payment_periods
set provider = 'mercado_pago'
where provider is null;

alter table commercial.payment_periods
  alter column provider set not null,
  add constraint payment_periods_provider_check
    check (provider in ('mercado_pago', 'stripe', 'asaas'));

-- This setting only belonged to the removed Mercado Pago checkout path.
alter table commercial.launch_settings
  drop column mercado_pago_monthly_plan_id;

drop function commercial.create_checkout_order(uuid, uuid, text, integer, smallint, text);
drop function commercial.attach_checkout_preference(uuid, uuid, text, text);
drop function commercial.apply_mercado_pago_payment(
  text, text, text, text, text, text, boolean, integer, text,
  timestamptz, timestamptz, text
);

create function commercial.create_checkout_order(
  p_user_id uuid,
  p_order_id uuid,
  p_product_code text,
  p_expected_amount_cents integer,
  p_access_days smallint,
  p_environment text,
  p_provider text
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
  v_created boolean := false;
begin
  if p_user_id is null or p_order_id is null
    or p_provider is null
    or p_provider not in ('stripe', 'asaas') then
    raise exception 'invalid_checkout_identity' using errcode = '22023';
  end if;

  if p_product_code is null
    or p_expected_amount_cents is null
    or p_access_days is null
    or (p_product_code, p_expected_amount_cents, p_access_days) not in (
      ('resumoselect_pro_30d', 1990, 30::smallint),
      ('resumoselect_pro_365d', 15990, 365::smallint)
    ) then
    raise exception 'invalid_commercial_plan' using errcode = '22023';
  end if;

  if p_environment is null or p_environment not in ('test', 'production') then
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

  select billing_enabled into strict v_billing_enabled
  from commercial.launch_settings where singleton;

  if not v_billing_enabled then
    raise exception 'payments_disabled' using errcode = 'P0001';
  end if;

  select * into strict v_entitlement
  from commercial.entitlements where user_id = p_user_id;

  if v_entitlement.state in ('owner', 'founder') then
    raise exception 'lifetime_access_already_granted' using errcode = 'P0001';
  end if;

  if v_billing_mode = 'recurring' and exists (
    select 1
    from commercial.payment_orders
    where user_id = p_user_id
      and id <> p_order_id
      and environment = p_environment
      and billing_mode = 'recurring'
      and (
        (
          status = 'approved'
          and access_until is not null
          and access_until > clock_timestamp()
          and provider_subscription_status is distinct from 'cancelled'
        )
        or (
          status = 'created'
          and created_at > clock_timestamp() - interval '10 minutes'
        )
        or (
          status in ('preference_created', 'pending')
          and provider_subscription_status is distinct from 'cancelled'
          and (
            provider_subscription_id is not null
            or (
              provider_checkout_id is not null
              and created_at > clock_timestamp() - interval '24 hours'
            )
          )
        )
      )
  ) then
    raise exception 'active_subscription_exists' using errcode = 'P0001';
  end if;

  if v_billing_mode = 'recurring' and exists (
    select 1 from commercial.payment_orders
    where user_id = p_user_id
      and environment = p_environment
      and product_code = 'resumoselect_pro_365d'
      and status = 'approved'
      and access_until > clock_timestamp()
  ) then
    raise exception 'annual_plan_active' using errcode = 'P0001';
  end if;
  insert into commercial.payment_orders (
    id, user_id, provider, external_reference, product_code,
    expected_amount_cents, currency, access_days, billing_mode, environment
  ) values (
    p_order_id, p_user_id, p_provider,
    'rs_' || replace(p_order_id::text, '-', ''),
    p_product_code, p_expected_amount_cents, 'BRL', p_access_days,
    v_billing_mode, p_environment
  )
  on conflict (id) do nothing
  returning * into v_order;

  if found then
    v_created := true;
  else
    select * into strict v_order
    from commercial.payment_orders where id = p_order_id;

    if v_order.user_id <> p_user_id
      or v_order.provider <> p_provider
      or v_order.product_code <> p_product_code
      or v_order.expected_amount_cents <> p_expected_amount_cents
      or v_order.access_days <> p_access_days
      or v_order.billing_mode <> v_billing_mode
      or v_order.environment <> p_environment
      or v_order.status in (
        'approved', 'rejected', 'cancelled', 'refunded',
        'charged_back', 'expired', 'failed'
      ) then
      raise exception 'idempotency_key_conflict' using errcode = '23505';
    end if;
  end if;

  if v_created then
    insert into commercial.payment_audit_log (
      order_id, event_name, details
    ) values (
      v_order.id,
      'checkout_order_created',
      jsonb_build_object(
        'provider', v_order.provider,
        'product_code', v_order.product_code,
        'billing_mode', v_order.billing_mode,
        'environment', v_order.environment,
        'amount_cents', v_order.expected_amount_cents,
        'currency', v_order.currency,
        'access_days', v_order.access_days
      )
    );
  end if;

  return jsonb_build_object(
    'order_id', v_order.id,
    'external_reference', v_order.external_reference,
    'provider', v_order.provider,
    'provider_checkout_id', v_order.provider_checkout_id,
    'checkout_url', v_order.checkout_url,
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

create function commercial.attach_provider_checkout(
  p_user_id uuid,
  p_order_id uuid,
  p_provider_checkout_id text,
  p_checkout_url text,
  p_provider text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_order commercial.payment_orders%rowtype;
  v_changed boolean;
begin
  if p_user_id is null
    or p_order_id is null
    or p_provider is null
    or p_provider not in ('stripe', 'asaas')
    or p_provider_checkout_id is null
    or length(btrim(p_provider_checkout_id)) not between 1 and 200
    or p_checkout_url is null
    or length(btrim(p_checkout_url)) not between 10 and 2000
    or btrim(p_checkout_url) !~ '^https://[^[:space:]]+$' then
    raise exception 'invalid_provider_checkout' using errcode = '22023';
  end if;

  select * into v_order
  from commercial.payment_orders
  where id = p_order_id
    and user_id = p_user_id
    and provider = p_provider
  for update;

  if not found then
    raise exception 'checkout_order_not_found' using errcode = 'P0002';
  end if;

  if v_order.status not in ('created', 'preference_created', 'pending', 'approved')
    or (
      v_order.provider_checkout_id is not null
      and v_order.provider_checkout_id <> btrim(p_provider_checkout_id)
    )
    or (
      v_order.checkout_url is not null
      and v_order.checkout_url <> btrim(p_checkout_url)
    ) then
    raise exception 'checkout_order_already_attached' using errcode = '23505';
  end if;

  v_changed := v_order.provider_checkout_id is null
    or v_order.checkout_url is null;

  if v_changed then
    update commercial.payment_orders
    set provider_checkout_id = btrim(p_provider_checkout_id),
        checkout_url = btrim(p_checkout_url),
        status = case when status = 'created' then 'preference_created' else status end,
        updated_at = clock_timestamp()
    where id = v_order.id
    returning * into v_order;

    insert into commercial.payment_audit_log (
      order_id, event_name, details
    ) values (
      v_order.id,
      'provider_checkout_attached',
      jsonb_build_object(
        'provider', v_order.provider,
        'provider_checkout_id', v_order.provider_checkout_id
      )
    );
  end if;

  return jsonb_build_object(
    'order_id', v_order.id,
    'provider', v_order.provider,
    'provider_checkout_id', v_order.provider_checkout_id,
    'checkout_url', v_order.checkout_url,
    'status', v_order.status
  );
end
$$;

create or replace function commercial.fail_checkout_order(
  p_user_id uuid,
  p_order_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
begin
  update commercial.payment_orders
  set status = 'failed',
      provider_status_detail = left(coalesce(p_reason, 'provider_error'), 200),
      updated_at = clock_timestamp()
  where id = p_order_id
    and user_id = p_user_id
    and status in ('created', 'preference_created');

  if found then
    insert into commercial.payment_audit_log (
      order_id, event_name, details
    ) values (
      p_order_id,
      'checkout_creation_failed',
      jsonb_build_object('reason', left(coalesce(p_reason, 'provider_error'), 200))
    );
  end if;
end
$$;

create function commercial.apply_provider_checkout_status(
  p_provider text,
  p_event_key text,
  p_provider_checkout_id text,
  p_action text,
  p_checkout_status text,
  p_live_mode boolean,
  p_provider_updated_at timestamptz,
  p_payload_sha256 text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_order commercial.payment_orders%rowtype;
  v_event commercial.payment_events%rowtype;
  v_result text := 'order_state_preserved';
  v_changed boolean := false;
begin
  if p_provider is null or p_provider not in ('stripe', 'asaas')
    or p_event_key is null or length(btrim(p_event_key)) not between 1 and 300
    or p_provider_checkout_id is null
    or p_provider_checkout_id !~ '^[A-Za-z0-9_-]{1,200}$'
    or p_action is null or length(btrim(p_action)) not between 1 and 100
    or p_checkout_status is null
    or p_checkout_status not in ('cancelled', 'expired')
    or p_live_mode is null
    or p_provider_updated_at is null
    or p_payload_sha256 is null
    or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_provider_checkout_event' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_provider || ':' || p_provider_checkout_id, 728)
  );

  select * into strict v_order
  from commercial.payment_orders
  where provider = p_provider
    and environment = case when p_live_mode then 'production' else 'test' end
    and provider_checkout_id = p_provider_checkout_id
  for update;

  insert into commercial.payment_events (
    provider, event_key, provider_payment_id, order_id, action,
    payment_status, signature_valid, live_mode, payload_sha256,
    provider_updated_at, processing_result
  ) values (
    p_provider, btrim(p_event_key), p_provider_checkout_id, v_order.id,
    left(btrim(p_action), 100), p_checkout_status, true, p_live_mode,
    p_payload_sha256, p_provider_updated_at, 'processing'
  )
  on conflict (provider, event_key) do nothing
  returning * into v_event;

  if not found then
    return jsonb_build_object(
      'duplicate', true, 'order_id', v_order.id, 'status', v_order.status
    );
  end if;

  if v_order.status in ('created', 'preference_created', 'pending') then
    update commercial.payment_orders
    set status = p_checkout_status,
        provider_status_detail = left(btrim(p_action), 200),
        updated_at = clock_timestamp()
    where id = v_order.id;

    v_changed := true;
    v_result := 'checkout_status_updated';
  end if;

  update commercial.payment_events
  set processing_result = v_result, processed_at = clock_timestamp()
  where id = v_event.id;

  insert into commercial.payment_audit_log (
    order_id, event_id, event_name, details
  ) values (
    v_order.id, v_event.id, 'provider_checkout_status_processed',
    jsonb_build_object(
      'provider', p_provider,
      'provider_checkout_id', p_provider_checkout_id,
      'checkout_status', p_checkout_status,
      'result', v_result,
      'provider_updated_at', p_provider_updated_at
    )
  );

  return jsonb_build_object(
    'duplicate', false,
    'applied', v_changed,
    'order_id', v_order.id,
    'status', case when v_changed then p_checkout_status else v_order.status end,
    'result', v_result
  );
end
$$;
create function commercial.apply_provider_payment(
  p_provider text,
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
  p_payload_sha256 text,
  p_provider_subscription_id text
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
  if p_provider is null or p_provider not in ('stripe', 'asaas')
    or p_event_key is null
    or length(btrim(p_event_key)) not between 1 and 300
    or p_provider_payment_id is null
    or p_provider_payment_id !~ '^[A-Za-z0-9_-]{1,200}$'
    or p_external_reference is null
    or p_external_reference !~ '^rs_[0-9a-f]{32}$'
    or p_action is null
    or length(btrim(p_action)) not between 1 and 100
    or p_payment_status is null
    or length(btrim(p_payment_status)) not between 1 and 50
    or p_live_mode is null
    or p_amount_cents is null
    or p_currency is null
    or p_payload_sha256 is null
    or p_payload_sha256 !~ '^[0-9a-f]{64}$'
    or (
      p_provider_subscription_id is not null
      and p_provider_subscription_id !~ '^[A-Za-z0-9_-]{1,200}$'
    ) then
    raise exception 'invalid_payment_event' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_external_reference, 727)
  );

  select * into strict v_order
  from commercial.payment_orders
  where external_reference = p_external_reference
  for update;

  insert into commercial.payment_events (
    provider, event_key, provider_payment_id, order_id, action,
    payment_status, signature_valid, live_mode, payload_sha256,
    provider_updated_at, processing_result
  ) values (
    p_provider, btrim(p_event_key), p_provider_payment_id, v_order.id,
    left(btrim(p_action), 100), left(btrim(p_payment_status), 50),
    true, p_live_mode, p_payload_sha256, p_provider_updated_at, 'processing'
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

  v_new_status := case lower(btrim(p_payment_status))
    when 'approved' then 'approved'
    when 'pending' then 'pending'
    when 'in_process' then 'pending'
    when 'in_mediation' then 'pending'
    when 'rejected' then 'rejected'
    when 'cancelled' then 'cancelled'
    when 'refunded' then 'refunded'
    when 'charged_back' then 'charged_back'
    when 'expired' then 'expired'
    when 'failed' then 'failed'
    else 'pending'
  end;

  if v_order.provider <> p_provider then
    v_result := 'provider_mismatch';
  elsif exists (
    select 1 from commercial.payment_periods
    where provider_payment_id = p_provider_payment_id
      and (provider <> p_provider or order_id <> v_order.id)
  ) or exists (
    select 1 from commercial.payment_orders
    where provider_payment_id = p_provider_payment_id
      and id <> v_order.id
  ) then
    v_result := 'payment_id_conflict';
  elsif (v_order.environment = 'production') <> p_live_mode then
    v_result := 'environment_mismatch';
  elsif v_order.expected_amount_cents <> p_amount_cents
    or v_order.currency <> upper(btrim(p_currency)) then
    v_result := 'amount_or_currency_mismatch';
  elsif v_order.billing_mode = 'one_time'
    and exists (
      select 1 from commercial.payment_periods
      where order_id = v_order.id
        and payment_status = 'approved'
        and provider_payment_id <> p_provider_payment_id
    ) then
    v_result := 'payment_id_conflict';
  elsif v_order.billing_mode = 'one_time'
    and p_provider_subscription_id is not null then
    v_result := 'unexpected_subscription_id';
  elsif p_provider_subscription_id is not null
    and v_order.provider_subscription_id is not null
    and v_order.provider_subscription_id <> p_provider_subscription_id then
    v_result := 'subscription_id_conflict';
  elsif p_provider_subscription_id is not null
    and exists (
      select 1 from commercial.payment_orders
      where provider = p_provider
        and environment = v_order.environment
        and provider_subscription_id = p_provider_subscription_id
        and id <> v_order.id
    ) then
    v_result := 'subscription_id_conflict';
  end if;

  if v_result <> 'recorded' then
    update commercial.payment_events
    set processing_result = v_result, processed_at = v_now
    where id = v_event.id;

    insert into commercial.payment_audit_log (
      order_id, event_id, event_name, details
    ) values (
      v_order.id, v_event.id, 'payment_rejected_by_validation',
      jsonb_build_object('provider', p_provider, 'reason', v_result)
    );

    return jsonb_build_object(
      'duplicate', false, 'applied', false,
      'order_id', v_order.id, 'result', v_result
    );
  end if;

  select * into v_period
  from commercial.payment_periods
  where provider_payment_id = p_provider_payment_id
    and provider = p_provider
  for update;

  if v_period.id is not null
    and p_provider_updated_at is not null
    and v_period.provider_updated_at is not null
    and p_provider_updated_at < v_period.provider_updated_at then
    v_result := 'stale_provider_event';
  elsif v_period.id is not null
    and v_period.payment_status in ('refunded', 'charged_back')
    and v_new_status = 'approved'
    and (
      p_provider_updated_at is null
      or v_period.provider_updated_at is null
      or p_provider_updated_at <= v_period.provider_updated_at
    ) then
    v_result := 'stale_provider_event';
  end if;

  if v_result = 'stale_provider_event' then
    update commercial.payment_events
    set processing_result = v_result, processed_at = v_now
    where id = v_event.id;

    insert into commercial.payment_audit_log (
      order_id, event_id, event_name, details
    ) values (
      v_order.id, v_event.id, 'stale_payment_event_ignored',
      jsonb_build_object(
        'provider', p_provider,
        'provider_payment_id', p_provider_payment_id
      )
    );

    return jsonb_build_object(
      'duplicate', false, 'applied', false,
      'order_id', v_order.id, 'result', v_result
    );
  end if;

  if p_provider_subscription_id is not null
    and v_order.billing_mode = 'recurring' then
    update commercial.payment_orders
    set provider_subscription_id = coalesce(
          provider_subscription_id, p_provider_subscription_id
        ),
        provider_subscription_status = case
          when provider_subscription_status is null
            or provider_subscription_status = 'pending' then 'authorized'
          else provider_subscription_status
        end,
        updated_at = v_now
    where id = v_order.id
    returning * into v_order;
  end if;

  select * into v_period
  from commercial.payment_periods
  where provider_payment_id = p_provider_payment_id
    and provider = p_provider
  for update;

  if v_new_status = 'approved'
    and (v_period.id is null or v_period.payment_status <> 'approved') then
    select * into strict v_entitlement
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
      order_id, provider, provider_payment_id, payment_status,
      amount_cents, currency, live_mode, provider_status_detail,
      provider_updated_at, access_from, access_until, approved_at
    ) values (
      v_order.id, p_provider, p_provider_payment_id, 'approved',
      p_amount_cents, upper(btrim(p_currency)), p_live_mode,
      left(coalesce(p_status_detail, ''), 200), p_provider_updated_at,
      v_access_from, v_access_until, coalesce(p_approved_at, v_now)
    )
    on conflict (provider_payment_id) do update
    set payment_status = 'approved',
        provider = excluded.provider,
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
          source = 'payment_provider_checkout',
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
    insert into commercial.payment_periods (
      order_id, provider, provider_payment_id, payment_status,
      amount_cents, currency, live_mode, provider_status_detail,
      provider_updated_at
    ) values (
      v_order.id, p_provider, p_provider_payment_id, v_new_status,
      p_amount_cents, upper(btrim(p_currency)), p_live_mode,
      left(coalesce(p_status_detail, ''), 200), p_provider_updated_at
    )
    on conflict (provider_payment_id) do update
    set payment_status = excluded.payment_status,
        provider = excluded.provider,
        provider_status_detail = excluded.provider_status_detail,
        provider_updated_at = excluded.provider_updated_at,
        updated_at = v_now;

    select access_from, access_until, provider_payment_id
    into v_access_from, v_access_until, v_latest_payment_id
    from commercial.payment_periods
    where order_id = v_order.id
      and payment_status = 'approved'
    order by access_until desc nulls last
    limit 1;

    select pp.access_from, pp.access_until
    into v_remaining_from, v_remaining_until
    from commercial.payment_periods pp
    join commercial.payment_orders po on po.id = pp.order_id
    where po.user_id = v_order.user_id
      and po.environment = v_order.environment
      and pp.payment_status = 'approved'
    order by pp.access_until desc nulls last
    limit 1;

    update commercial.entitlements
    set state = case
          when v_remaining_until is not null and v_remaining_until > v_now
            then 'active'::commercial.access_state
          else 'expired'::commercial.access_state
        end,
        source = 'payment_provider_checkout',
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
      order_id, provider, provider_payment_id, payment_status,
      amount_cents, currency, live_mode, provider_status_detail,
      provider_updated_at
    ) values (
      v_order.id, p_provider, p_provider_payment_id, v_new_status,
      p_amount_cents, upper(btrim(p_currency)), p_live_mode,
      left(coalesce(p_status_detail, ''), 200), p_provider_updated_at
    )
    on conflict (provider_payment_id) do update
    set payment_status = case
          when commercial.payment_periods.payment_status
            in ('approved', 'refunded', 'charged_back')
            then commercial.payment_periods.payment_status
          else excluded.payment_status
        end,
        provider_status_detail = excluded.provider_status_detail,
        provider_updated_at = excluded.provider_updated_at,
        updated_at = v_now;

    if v_order.status not in ('approved', 'refunded', 'charged_back') then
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
        access_until = coalesce(
          v_access_until, access_until, v_now + interval '1 second'
        ),
        updated_at = v_now
    where id = v_order.id;
  end if;

  update commercial.payment_events
  set processing_result = v_result, processed_at = v_now
  where id = v_event.id;

  insert into commercial.payment_audit_log (
    order_id, event_id, event_name, details
  ) values (
    v_order.id, v_event.id, 'payment_event_processed',
    jsonb_build_object(
      'provider', p_provider,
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

drop function commercial.current_subscription(uuid);

create function commercial.current_subscription(
  p_user_id uuid,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_order commercial.payment_orders%rowtype;
  v_last_payment_at timestamptz;
  v_lifecycle text;
  v_annual_access_active boolean;
begin
  if p_user_id is null
    or p_environment is null
    or p_environment not in ('test', 'production') then
    raise exception 'invalid_subscription_identity' using errcode = '22023';
  end if;

  select * into v_order
  from commercial.payment_orders
  where user_id = p_user_id
    and environment = p_environment
    and provider in ('stripe', 'asaas')
    and billing_mode = 'recurring'
    and provider_subscription_id is not null
  order by
    case
      when status = 'approved'
        and access_until is not null
        and access_until > clock_timestamp() then 0
      when provider_subscription_status = 'authorized'
        and status in ('created', 'preference_created', 'pending') then 1
      else 2
    end,
    created_at desc
  limit 1;

  if not found then return null; end if;

  select max(approved_at) into v_last_payment_at
  from commercial.payment_periods
  where order_id = v_order.id
    and provider = v_order.provider
    and payment_status = 'approved';

  select exists (
    select 1
    from commercial.payment_orders
    where user_id = p_user_id
      and product_code = 'resumoselect_pro_365d' and environment = v_order.environment
      and status = 'approved'
      and access_until is not null
      and access_until > clock_timestamp()
  ) into v_annual_access_active;

  v_lifecycle := case
    when v_order.status = 'approved'
      and v_order.access_until > clock_timestamp()
      and v_order.provider_subscription_status in ('paused', 'cancelled')
      then 'cancellation_scheduled'
    when v_order.status = 'approved'
      and v_order.access_until > clock_timestamp()
      then 'active'
    when v_order.provider_subscription_status = 'authorized'
      and v_order.status in ('created', 'preference_created', 'pending')
      then 'awaiting_first_charge'
    when v_order.provider_subscription_status = 'paused'
      then 'past_due'
    else 'ended'
  end;

  return jsonb_build_object(
    'order_id', v_order.id,
    'subscription_id', v_order.provider_subscription_id,
    'provider', v_order.provider,
    'environment', v_order.environment,
    'lifecycle', v_lifecycle,
    'plan_code', v_order.product_code,
    'amount_cents', v_order.expected_amount_cents,
    'currency', v_order.currency,
    'last_payment_at', v_last_payment_at,
    'next_payment_at', case
      when v_order.provider_subscription_status in ('paused', 'cancelled')
        then null
      else v_order.next_payment_at
    end,
    'access_until', v_order.access_until,
    'cancelled_at', v_order.subscription_cancelled_at,
    'can_cancel', coalesce(
      v_order.provider in ('stripe', 'asaas')
        and not v_annual_access_active
        and v_order.provider_subscription_status = 'authorized'
        and v_order.status = 'approved'
        and v_order.access_until > clock_timestamp(),
      false
    ),
    'can_resume', coalesce(
      v_order.provider in ('stripe', 'asaas')
        and not v_annual_access_active
        and v_order.provider_subscription_status = 'paused'
        and v_order.status = 'approved'
        and v_order.access_until > clock_timestamp(),
      false
    )
  );
end
$$;

drop function commercial.cancellable_subscription_candidates(uuid);

create function commercial.cancellable_subscription_candidates(
  p_user_id uuid,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
begin
  if p_user_id is null or p_environment is null or p_environment not in ('test', 'production') then
    raise exception 'invalid_subscription_identity' using errcode = '22023';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', payment_order.id,
          'provider', payment_order.provider,
          'environment', payment_order.environment,
          'provider_subscription_id', payment_order.provider_subscription_id,
          'provider_subscription_status', payment_order.provider_subscription_status,
          'status', payment_order.status,
          'expected_amount_cents', payment_order.expected_amount_cents,
          'currency', payment_order.currency,
          'access_until', payment_order.access_until
        )
        order by payment_order.created_at
      )
      from commercial.payment_orders as payment_order
      where payment_order.user_id = p_user_id
        and payment_order.environment = p_environment
        and payment_order.provider in ('stripe', 'asaas')
        and payment_order.billing_mode = 'recurring'
        and payment_order.provider_subscription_id is not null
        and payment_order.provider_subscription_status <> 'cancelled'
        and (
          payment_order.status = 'pending'
          or (
            payment_order.status = 'approved'
            and payment_order.access_until is not null
            and payment_order.access_until > clock_timestamp()
          )
        )
    ),
    '[]'::jsonb
  );
end
$$;

create or replace function commercial.sync_subscription_lifecycle(
  p_user_id uuid,
  p_order_id uuid,
  p_provider_status text,
  p_next_payment_at timestamptz,
  p_cancelled_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_order commercial.payment_orders%rowtype;
  v_changed boolean := false;
  v_next_payment_at timestamptz;
begin
  if p_user_id is null
    or p_order_id is null
    or p_provider_status not in ('pending', 'authorized', 'paused', 'cancelled')
    or (p_provider_status = 'cancelled' and p_cancelled_at is null) then
    raise exception 'invalid_subscription_lifecycle' using errcode = '22023';
  end if;

  v_next_payment_at := case
    when p_provider_status in ('paused', 'cancelled') then null
    else p_next_payment_at
  end;

  select * into v_order
  from commercial.payment_orders
  where id = p_order_id
    and user_id = p_user_id
    and provider in ('stripe', 'asaas')
    and billing_mode = 'recurring'
    and provider_subscription_id is not null
  for update;

  if not found then
    raise exception 'subscription_not_found' using errcode = 'P0002';
  end if;

  v_changed := v_order.provider_subscription_status is distinct from p_provider_status
    or v_order.next_payment_at is distinct from v_next_payment_at
    or (
      p_provider_status = 'cancelled'
      and v_order.subscription_cancelled_at is null
    )
    or (
      p_provider_status = 'authorized'
      and v_order.subscription_cancelled_at is not null
    );

  update commercial.payment_orders
  set provider_subscription_status = p_provider_status,
      next_payment_at = v_next_payment_at,
      subscription_cancelled_at = case
        when p_provider_status = 'cancelled'
          then coalesce(subscription_cancelled_at, p_cancelled_at)
        when p_provider_status = 'authorized' then null
        else subscription_cancelled_at
      end,
      updated_at = case when v_changed then clock_timestamp() else updated_at end
  where id = v_order.id
  returning * into v_order;

  if v_changed then
    insert into commercial.payment_audit_log (
      order_id, event_name, details
    ) values (
      v_order.id,
      'subscription_lifecycle_synced',
      jsonb_build_object(
        'provider', v_order.provider,
        'provider_status', v_order.provider_subscription_status,
        'next_payment_at', v_order.next_payment_at,
        'cancelled_at', v_order.subscription_cancelled_at
      )
    );
  end if;

  return commercial.current_subscription(p_user_id, v_order.environment);
end
$$;

revoke all on function commercial.create_checkout_order(
  uuid, uuid, text, integer, smallint, text, text
) from public, anon, authenticated;
grant execute on function commercial.create_checkout_order(
  uuid, uuid, text, integer, smallint, text, text
) to service_role;

revoke all on function commercial.attach_provider_checkout(
  uuid, uuid, text, text, text
) from public, anon, authenticated;
grant execute on function commercial.attach_provider_checkout(
  uuid, uuid, text, text, text
) to service_role;

revoke all on function commercial.apply_provider_checkout_status(
  text, text, text, text, text, boolean, timestamptz, text
) from public, anon, authenticated;
grant execute on function commercial.apply_provider_checkout_status(
  text, text, text, text, text, boolean, timestamptz, text
) to service_role;
revoke all on function commercial.apply_provider_payment(
  text, text, text, text, text, text, text, boolean, integer, text,
  timestamptz, timestamptz, text, text
) from public, anon, authenticated;
grant execute on function commercial.apply_provider_payment(
  text, text, text, text, text, text, text, boolean, integer, text,
  timestamptz, timestamptz, text, text
) to service_role;

revoke all on function commercial.fail_checkout_order(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function commercial.fail_checkout_order(uuid, uuid, text)
  to service_role;

revoke all on function commercial.current_subscription(uuid, text)
  from public, anon, authenticated;
grant execute on function commercial.current_subscription(uuid, text)
  to service_role;

revoke all on function commercial.cancellable_subscription_candidates(uuid, text)
  from public, anon, authenticated;
grant execute on function commercial.cancellable_subscription_candidates(uuid, text)
  to service_role;

revoke all on function commercial.sync_subscription_lifecycle(
  uuid, uuid, text, timestamptz, timestamptz
) from public, anon, authenticated;
grant execute on function commercial.sync_subscription_lifecycle(
  uuid, uuid, text, timestamptz, timestamptz
) to service_role;

