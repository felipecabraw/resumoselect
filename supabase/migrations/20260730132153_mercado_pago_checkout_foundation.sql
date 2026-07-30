-- Mercado Pago Checkout Pro foundation.
--
-- Payments remain disabled until both the database launch switch and the
-- server-only Edge Function switch are enabled. No client role can create,
-- approve or mutate an order. Only verified provider data reaches
-- `apply_mercado_pago_payment`, which applies the entitlement atomically.

create table commercial.payment_orders (
  id uuid primary key,
  user_id uuid not null
    references commercial.profiles(user_id) on delete cascade,
  provider text not null default 'mercado_pago'
    check (provider = 'mercado_pago'),
  product_code text not null default 'resumoselect_pro_30d'
    check (product_code = 'resumoselect_pro_30d'),
  external_reference text not null unique
    check (external_reference ~ '^rs_[0-9a-f]{32}$'),
  expected_amount_cents integer not null
    check (expected_amount_cents between 100 and 10000000),
  currency text not null
    check (currency = 'BRL'),
  access_days smallint not null
    check (access_days between 1 and 366),
  environment text not null
    check (environment in ('test', 'production')),
  status text not null default 'created'
    check (status in (
      'created', 'preference_created', 'pending', 'approved', 'rejected',
      'cancelled', 'refunded', 'charged_back', 'expired', 'failed'
    )),
  preference_id text unique,
  provider_payment_id text unique,
  checkout_url text,
  provider_status_detail text,
  access_from timestamptz,
  access_until timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint payment_orders_access_period check (
    (access_from is null and access_until is null)
    or (
      access_from is not null
      and access_until is not null
      and access_until > access_from
    )
  ),
  constraint payment_orders_approved_fields check (
    status <> 'approved'
    or (
      provider_payment_id is not null
      and approved_at is not null
      and access_from is not null
      and access_until is not null
    )
  )
);

create index payment_orders_user_created_idx
  on commercial.payment_orders (user_id, created_at desc);
create index payment_orders_user_status_idx
  on commercial.payment_orders (user_id, status, access_until desc);

create table commercial.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider = 'mercado_pago'),
  event_key text not null,
  provider_payment_id text not null,
  order_id uuid references commercial.payment_orders(id) on delete set null,
  action text not null,
  payment_status text not null,
  signature_valid boolean not null,
  live_mode boolean not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  provider_updated_at timestamptz,
  processing_result text not null,
  received_at timestamptz not null default clock_timestamp(),
  processed_at timestamptz not null default clock_timestamp(),
  unique (provider, event_key)
);

create index payment_events_order_received_idx
  on commercial.payment_events (order_id, received_at desc);
create index payment_events_provider_payment_idx
  on commercial.payment_events (provider, provider_payment_id);

create table commercial.payment_audit_log (
  id bigint generated always as identity primary key,
  order_id uuid references commercial.payment_orders(id) on delete set null,
  event_id uuid references commercial.payment_events(id) on delete set null,
  event_name text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp()
);

create index payment_audit_order_created_idx
  on commercial.payment_audit_log (order_id, created_at desc);
create index payment_audit_event_id_idx
  on commercial.payment_audit_log (event_id);

alter table commercial.payment_orders enable row level security;
alter table commercial.payment_orders force row level security;
alter table commercial.payment_events enable row level security;
alter table commercial.payment_events force row level security;
alter table commercial.payment_audit_log enable row level security;
alter table commercial.payment_audit_log force row level security;

create policy payment_orders_select_own
  on commercial.payment_orders for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

create policy payment_orders_server_only
  on commercial.payment_orders for all to anon
  using (false) with check (false);
create policy payment_events_server_only
  on commercial.payment_events for all to anon, authenticated
  using (false) with check (false);
create policy payment_audit_server_only
  on commercial.payment_audit_log for all to anon, authenticated
  using (false) with check (false);

revoke all on commercial.payment_orders,
  commercial.payment_events,
  commercial.payment_audit_log
from public, anon, authenticated;
revoke all on sequence commercial.payment_audit_log_id_seq
from public, anon, authenticated;

grant select on commercial.payment_orders to authenticated;

create or replace function commercial.create_checkout_order(
  p_user_id uuid,
  p_order_id uuid,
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
  v_order commercial.payment_orders%rowtype;
begin
  if p_user_id is null or p_order_id is null then
    raise exception 'invalid_checkout_identity' using errcode = '22023';
  end if;
  if p_expected_amount_cents not between 100 and 10000000 then
    raise exception 'invalid_checkout_amount' using errcode = '22023';
  end if;
  if p_access_days not between 1 and 366 then
    raise exception 'invalid_access_days' using errcode = '22023';
  end if;
  if p_environment not in ('test', 'production') then
    raise exception 'invalid_payment_environment' using errcode = '22023';
  end if;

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
    expected_amount_cents,
    currency,
    access_days,
    environment
  )
  values (
    p_order_id,
    p_user_id,
    'rs_' || replace(p_order_id::text, '-', ''),
    p_expected_amount_cents,
    'BRL',
    p_access_days,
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
      or v_order.expected_amount_cents <> p_expected_amount_cents
      or v_order.access_days <> p_access_days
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
      'environment', v_order.environment,
      'amount_cents', v_order.expected_amount_cents,
      'currency', v_order.currency
    )
  );

  return jsonb_build_object(
    'order_id', v_order.id,
    'external_reference', v_order.external_reference,
    'amount_cents', v_order.expected_amount_cents,
    'currency', v_order.currency,
    'environment', v_order.environment,
    'status', v_order.status
  );
end
$$;

create or replace function commercial.attach_checkout_preference(
  p_user_id uuid,
  p_order_id uuid,
  p_preference_id text,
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
  if p_preference_id is null
    or length(btrim(p_preference_id)) not between 1 and 200
    or p_checkout_url is null
    or length(btrim(p_checkout_url)) not between 10 and 2000
    or p_checkout_url !~ '^https://' then
    raise exception 'invalid_checkout_preference' using errcode = '22023';
  end if;

  update commercial.payment_orders
  set preference_id = btrim(p_preference_id),
      checkout_url = btrim(p_checkout_url),
      status = 'preference_created',
      updated_at = clock_timestamp()
  where id = p_order_id
    and user_id = p_user_id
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
    'checkout_preference_attached',
    jsonb_build_object('preference_id', v_order.preference_id)
  );

  return jsonb_build_object(
    'order_id', v_order.id,
    'preference_id', v_order.preference_id,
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
    )
    values (
      p_order_id,
      'checkout_preference_failed',
      jsonb_build_object('reason', left(coalesce(p_reason, 'provider_error'), 200))
    );
  end if;
end
$$;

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
  v_entitlement commercial.entitlements%rowtype;
  v_new_status text;
  v_access_from timestamptz;
  v_access_until timestamptz;
  v_remaining_until timestamptz;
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

  if (v_order.environment = 'production') <> p_live_mode then
    v_result := 'environment_mismatch';
  elsif v_order.expected_amount_cents <> p_amount_cents
    or v_order.currency <> upper(p_currency) then
    v_result := 'amount_or_currency_mismatch';
  elsif v_order.provider_payment_id is not null
    and v_order.provider_payment_id <> p_provider_payment_id then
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

  if v_new_status = 'approved' and v_order.status <> 'approved' then
    select *
    into strict v_entitlement
    from commercial.entitlements
    where user_id = v_order.user_id
    for update;

    if v_entitlement.state in ('owner', 'founder') then
      v_result := 'lifetime_access_preserved';
    else
      v_access_from := greatest(
        v_now,
        coalesce(v_entitlement.valid_until, v_now)
      );
      v_access_until := v_access_from
        + make_interval(days => v_order.access_days);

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

    update commercial.payment_orders
    set provider_payment_id = p_provider_payment_id,
        status = 'approved',
        provider_status_detail = left(coalesce(p_status_detail, ''), 200),
        approved_at = coalesce(p_approved_at, v_now),
        access_from = case
          when v_result = 'license_activated' then v_access_from
          else v_now
        end,
        access_until = case
          when v_result = 'license_activated' then v_access_until
          else v_now + interval '1 second'
        end,
        updated_at = v_now
    where id = v_order.id;
  elsif v_new_status in ('refunded', 'charged_back')
    and v_order.status = 'approved' then
    update commercial.payment_orders
    set status = v_new_status,
        provider_status_detail = left(coalesce(p_status_detail, ''), 200),
        updated_at = v_now
    where id = v_order.id;

    select max(access_until)
    into v_remaining_until
    from commercial.payment_orders
    where user_id = v_order.user_id
      and status = 'approved';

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

    v_result := 'license_recomputed_after_reversal';
  elsif v_order.status <> 'approved' then
    update commercial.payment_orders
    set provider_payment_id = coalesce(
          provider_payment_id,
          p_provider_payment_id
        ),
        status = v_new_status,
        provider_status_detail = left(coalesce(p_status_detail, ''), 200),
        updated_at = v_now
    where id = v_order.id;
    v_result := 'payment_status_updated';
  else
    v_result := 'approved_order_unchanged';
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
      'payment_status', v_new_status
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

revoke all on function commercial.create_checkout_order(
  uuid, uuid, integer, smallint, text
) from public, anon, authenticated;
revoke all on function commercial.attach_checkout_preference(
  uuid, uuid, text, text
) from public, anon, authenticated;
revoke all on function commercial.fail_checkout_order(
  uuid, uuid, text
) from public, anon, authenticated;
revoke all on function commercial.apply_mercado_pago_payment(
  text, text, text, text, text, text, boolean, integer, text,
  timestamptz, timestamptz, text
) from public, anon, authenticated;

grant execute on function commercial.create_checkout_order(
  uuid, uuid, integer, smallint, text
) to service_role;
grant execute on function commercial.attach_checkout_preference(
  uuid, uuid, text, text
) to service_role;
grant execute on function commercial.fail_checkout_order(
  uuid, uuid, text
) to service_role;
grant execute on function commercial.apply_mercado_pago_payment(
  text, text, text, text, text, text, boolean, integer, text,
  timestamptz, timestamptz, text
) to service_role;
