-- Keep the user-owned commercial operations behind authenticated Edge Functions.
-- The public RPC signatures remain for existing migrations/tests, but are no
-- longer executable by authenticated callers through the Data API.
create or replace function commercial.start_trial_for_user(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
begin
  if p_user_id is null then
    raise exception 'invalid_trial_user';
  end if;

  perform set_config('request.jwt.claim.sub', p_user_id::text, true);
  return commercial.start_trial();
end
$$;

create or replace function commercial.activate_device_for_user(
  p_user_id uuid,
  p_device_hash text,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
begin
  if p_user_id is null then
    raise exception 'invalid_device_user';
  end if;

  perform set_config('request.jwt.claim.sub', p_user_id::text, true);
  return commercial.activate_device(p_device_hash, p_display_name);
end
$$;

revoke all on function commercial.start_trial()
  from public, anon, authenticated;
revoke all on function commercial.activate_device(text, text)
  from public, anon, authenticated;
revoke all on function commercial.start_trial_for_user(uuid)
  from public, anon, authenticated;
revoke all on function commercial.activate_device_for_user(uuid, text, text)
  from public, anon, authenticated;

grant execute on function commercial.start_trial()
  to service_role;
grant execute on function commercial.activate_device(text, text)
  to service_role;
grant execute on function commercial.start_trial_for_user(uuid)
  to service_role;
grant execute on function commercial.activate_device_for_user(uuid, text, text)
  to service_role;
