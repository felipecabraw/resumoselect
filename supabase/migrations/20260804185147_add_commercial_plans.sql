-- Adds the annual product while keeping every commercial decision on the
-- server. The client sends only a stable product code selected from the
-- published catalog; amount and duration are validated by the Edge Function
-- and persisted on the order before Mercado Pago is called.

alter table commercial.payment_orders
  drop constraint if exists payment_orders_product_code_check;

alter table commercial.payment_orders
  add constraint payment_orders_product_code_check
  check (product_code in (
    'resumoselect_pro_30d',
    'resumoselect_pro_365d'
  ));

drop function if exists commercial.create_checkout_order(
  uuid, uuid, integer, smallint, text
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
