-- A rejected card test can return HTTP 402 before the Orders API creates an
-- order resource. Preserve that business outcome instead of calling it a
-- technical failure in the commercial order audit.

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
declare
  v_rejected boolean := p_reason = 'mercado_pago_payment_rejected';
begin
  update commercial.payment_orders
  set status = case when v_rejected then 'rejected' else 'failed' end,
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
      case when v_rejected then 'payment_rejected' else 'checkout_preference_failed' end,
      jsonb_build_object('reason', left(coalesce(p_reason, 'provider_error'), 200))
    );
  end if;
end
$$;

revoke all on function commercial.fail_checkout_order(
  uuid, uuid, text
) from public, anon, authenticated;

grant execute on function commercial.fail_checkout_order(
  uuid, uuid, text
) to service_role;
