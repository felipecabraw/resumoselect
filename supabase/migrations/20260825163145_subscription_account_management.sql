-- Canonical recurring subscription lifecycle and customer self-service.

alter table commercial.payment_orders
  add column if not exists provider_subscription_status text;

alter table commercial.payment_orders
  add column if not exists next_payment_at timestamptz;

alter table commercial.payment_orders
  add column if not exists subscription_cancelled_at timestamptz;

alter table commercial.payment_orders
  drop constraint if exists payment_orders_provider_subscription_status_check;

alter table commercial.payment_orders
  add constraint payment_orders_provider_subscription_status_check
  check (
    provider_subscription_status is null
    or provider_subscription_status in (
      'pending', 'authorized', 'paused', 'cancelled'
    )
  );

update commercial.payment_orders
set provider_subscription_status = case
      when status = 'approved' then 'authorized'
      else 'pending'
    end,
    updated_at = clock_timestamp()
where billing_mode = 'recurring'
  and provider_subscription_id is not null
  and provider_subscription_status is null;

create or replace function commercial.current_subscription(
  p_user_id uuid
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
begin
  if p_user_id is null then
    raise exception 'invalid_subscription_identity' using errcode = '22023';
  end if;

  select *
  into v_order
  from commercial.payment_orders
  where user_id = p_user_id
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

  if not found then
    return null;
  end if;

  select max(approved_at)
  into v_last_payment_at
  from commercial.payment_periods
  where order_id = v_order.id
    and payment_status = 'approved';

  v_lifecycle := case
    when v_order.status = 'approved'
      and v_order.access_until > clock_timestamp()
      and v_order.provider_subscription_status = 'cancelled'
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
    'lifecycle', v_lifecycle,
    'plan_code', v_order.product_code,
    'amount_cents', v_order.expected_amount_cents,
    'currency', v_order.currency,
    'last_payment_at', v_last_payment_at,
    'next_payment_at', case
      when v_order.provider_subscription_status = 'cancelled' then null
      else v_order.next_payment_at
    end,
    'access_until', v_order.access_until,
    'cancelled_at', v_order.subscription_cancelled_at,
    'can_cancel', coalesce(
      v_order.provider_subscription_status = 'authorized'
        and v_order.status = 'approved'
        and v_order.access_until > clock_timestamp(),
      false
    )
  );
end
$$;

revoke all on function commercial.current_subscription(uuid)
from public, anon, authenticated;

grant execute on function commercial.current_subscription(uuid)
to service_role;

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
begin
  if p_user_id is null
    or p_order_id is null
    or p_provider_status not in ('pending', 'authorized', 'paused', 'cancelled')
    or (p_provider_status = 'cancelled' and p_cancelled_at is null) then
    raise exception 'invalid_subscription_lifecycle' using errcode = '22023';
  end if;

  select *
  into v_order
  from commercial.payment_orders
  where id = p_order_id
    and user_id = p_user_id
    and billing_mode = 'recurring'
    and provider_subscription_id is not null
  for update;

  if not found then
    raise exception 'subscription_not_found' using errcode = 'P0002';
  end if;

  v_changed := v_order.provider_subscription_status is distinct from p_provider_status
    or v_order.next_payment_at is distinct from p_next_payment_at
    or (
      p_provider_status = 'cancelled'
      and v_order.subscription_cancelled_at is null
    );

  update commercial.payment_orders
  set provider_subscription_status = p_provider_status,
      next_payment_at = case
        when p_provider_status = 'cancelled' then null
        else p_next_payment_at
      end,
      subscription_cancelled_at = case
        when p_provider_status = 'cancelled'
          then coalesce(subscription_cancelled_at, p_cancelled_at)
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
        'provider_status', v_order.provider_subscription_status,
        'next_payment_at', v_order.next_payment_at,
        'cancelled_at', v_order.subscription_cancelled_at
      )
    );
  end if;

  return commercial.current_subscription(p_user_id);
end
$$;

revoke all on function commercial.sync_subscription_lifecycle(
  uuid, uuid, text, timestamptz, timestamptz
) from public, anon, authenticated;

grant execute on function commercial.sync_subscription_lifecycle(
  uuid, uuid, text, timestamptz, timestamptz
) to service_role;

create or replace function commercial.attach_authorized_subscription(
  p_user_id uuid,
  p_order_id uuid,
  p_subscription_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_order commercial.payment_orders%rowtype;
  v_attached boolean := false;
begin
  if p_user_id is null
    or p_order_id is null
    or p_subscription_id is null
    or length(btrim(p_subscription_id)) not between 16 and 200
    or btrim(p_subscription_id) !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'invalid_checkout_subscription' using errcode = '22023';
  end if;

  select * into v_order
  from commercial.payment_orders
  where id = p_order_id
    and user_id = p_user_id
    and billing_mode = 'recurring'
  for update;

  if not found then
    raise exception 'checkout_order_not_found' using errcode = 'P0002';
  end if;

  if v_order.provider_subscription_id is not null
    and v_order.provider_subscription_id <> btrim(p_subscription_id) then
    raise exception 'idempotency_key_conflict' using errcode = '23505';
  end if;

  if v_order.provider_subscription_id is null then
    update commercial.payment_orders
    set provider_subscription_id = btrim(p_subscription_id),
        provider_subscription_status = 'authorized',
        checkout_url = null,
        status = 'pending',
        updated_at = clock_timestamp()
    where id = v_order.id
      and status in ('created', 'preference_created', 'pending')
    returning * into v_order;

    if not found then
      raise exception 'checkout_order_not_found' using errcode = 'P0002';
    end if;
    v_attached := true;
  end if;

  if v_attached then
    insert into commercial.payment_audit_log (
      order_id, event_name, details
    ) values (
      v_order.id,
      'authorized_subscription_attached',
      jsonb_build_object(
        'subscription_id', v_order.provider_subscription_id,
        'status', v_order.status
      )
    );
  end if;

  return jsonb_build_object(
    'order_id', v_order.id,
    'checkout_id', v_order.provider_subscription_id,
    'checkout_type', 'subscription',
    'status', 'payment_pending'
  );
end
$$;

revoke all on function commercial.attach_authorized_subscription(
  uuid, uuid, text
) from public, anon, authenticated;

grant execute on function commercial.attach_authorized_subscription(
  uuid, uuid, text
) to service_role;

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
      and billing_mode = 'recurring'
      and status = 'approved'
      and access_until is not null
      and access_until > clock_timestamp()
  ) then
    raise exception 'active_subscription_exists' using errcode = 'P0001';
  end if;

  insert into commercial.payment_orders (
    id, user_id, external_reference, product_code,
    expected_amount_cents, currency, access_days, billing_mode, environment
  ) values (
    p_order_id, p_user_id,
    'rs_' || replace(p_order_id::text, '-', ''),
    p_product_code, p_expected_amount_cents, 'BRL', p_access_days,
    v_billing_mode, p_environment
  )
  on conflict (id) do nothing
  returning * into v_order;

  if not found then
    select * into strict v_order
    from commercial.payment_orders where id = p_order_id;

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
  ) values (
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
