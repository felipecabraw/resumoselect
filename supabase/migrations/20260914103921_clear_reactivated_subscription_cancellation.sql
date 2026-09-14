-- Keep provider lifecycle synchronization idempotent when a cancelled
-- subscription is authorized again. The preceding paused-schedule migration
-- preserved the old cancellation marker for this branch.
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
