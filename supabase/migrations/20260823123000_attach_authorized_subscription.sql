-- Persist an authorized recurring subscription without a hosted checkout URL.
-- Access remains gated by apply_mercado_pago_payment after an approved charge.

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

  select *
  into v_order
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
    )
    values (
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
