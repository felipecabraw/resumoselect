-- Return only the minimal server-side data required to cancel every active
-- recurring subscription belonging to one authenticated account.

create or replace function commercial.cancellable_subscription_candidates(
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
begin
  if p_user_id is null then
    raise exception 'invalid_subscription_identity' using errcode = '22023';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', payment_order.id,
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

revoke all on function commercial.cancellable_subscription_candidates(uuid)
from public, anon, authenticated;

grant execute on function commercial.cancellable_subscription_candidates(uuid)
to service_role;
