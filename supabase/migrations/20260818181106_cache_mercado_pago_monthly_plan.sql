-- Cache the provider plan ID so the monthly recurring checkout is created
-- once and reused for every subscriber.
alter table commercial.launch_settings
  add column if not exists mercado_pago_monthly_plan_id text;

alter table commercial.launch_settings
  drop constraint if exists launch_settings_monthly_plan_id_check;

alter table commercial.launch_settings
  add constraint launch_settings_monthly_plan_id_check
  check (
    mercado_pago_monthly_plan_id is null
    or length(btrim(mercado_pago_monthly_plan_id)) between 1 and 200
  );
