create or replace function commercial.get_mercado_pago_monthly_plan_id()
returns text
language sql
security definer
set search_path = pg_catalog, commercial
as $$
  select nullif(btrim(mercado_pago_monthly_plan_id), '')
  from commercial.launch_settings
  where singleton
$$;

revoke all on function commercial.get_mercado_pago_monthly_plan_id()
  from public, anon, authenticated;
grant execute on function commercial.get_mercado_pago_monthly_plan_id()
  to service_role;

create or replace function commercial.set_mercado_pago_monthly_plan_id(
  p_plan_id text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_plan_id text := btrim(coalesce(p_plan_id, ''));
begin
  if length(v_plan_id) not between 1 and 200 then
    raise exception 'invalid_mercado_pago_monthly_plan_id' using errcode = '22023';
  end if;

  update commercial.launch_settings
  set mercado_pago_monthly_plan_id = v_plan_id,
      updated_at = clock_timestamp()
  where singleton;

  if not found then
    raise exception 'launch_settings_not_found' using errcode = 'P0001';
  end if;

  return v_plan_id;
end
$$;

revoke all on function commercial.set_mercado_pago_monthly_plan_id(text)
  from public, anon, authenticated;
grant execute on function commercial.set_mercado_pago_monthly_plan_id(text)
  to service_role;
