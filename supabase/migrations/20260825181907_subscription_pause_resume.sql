-- A customer-facing cancellation pauses renewal so it can be reactivated
-- during the already-paid period. Mercado Pago cancellation is irreversible.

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

  select * into v_order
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

  if not found then return null; end if;

  select max(approved_at) into v_last_payment_at
  from commercial.payment_periods
  where order_id = v_order.id and payment_status = 'approved';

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
    'lifecycle', v_lifecycle,
    'plan_code', v_order.product_code,
    'amount_cents', v_order.expected_amount_cents,
    'currency', v_order.currency,
    'last_payment_at', v_last_payment_at,
    'next_payment_at', case
      when v_order.provider_subscription_status in ('paused', 'cancelled') then null
      else v_order.next_payment_at
    end,
    'access_until', v_order.access_until,
    'cancelled_at', v_order.subscription_cancelled_at,
    'can_cancel', coalesce(
      v_order.provider_subscription_status = 'authorized'
        and v_order.status = 'approved'
        and v_order.access_until > clock_timestamp(), false
    ),
    'can_resume', coalesce(
      v_order.provider_subscription_status = 'paused'
        and v_order.status = 'approved'
        and v_order.access_until > clock_timestamp(), false
    )
  );
end
$$;

revoke all on function commercial.current_subscription(uuid)
from public, anon, authenticated;

grant execute on function commercial.current_subscription(uuid)
to service_role;
