-- ResumoSelect launch promotion.
--
-- The creator remains the sole `owner`. The first 50 eligible registrations
-- receive a permanent `founder` entitlement. Everyone else receives
-- `launch_free` while billing is disabled. Billing can only be enabled by a
-- privileged server-side database change; public clients cannot read or write
-- these controls.

create table if not exists commercial.launch_settings (
  singleton boolean primary key default true check (singleton),
  billing_enabled boolean not null default false,
  free_access_enabled boolean not null default true,
  founder_limit smallint not null default 50
    check (founder_limit between 0 and 500),
  updated_at timestamptz not null default clock_timestamp()
);

insert into commercial.launch_settings (
  singleton, billing_enabled, free_access_enabled, founder_limit
)
values (true, false, true, 50)
on conflict (singleton) do nothing;

create table if not exists commercial.founder_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  position smallint not null unique check (position between 1 and 500),
  granted_at timestamptz not null default clock_timestamp()
);

alter table commercial.launch_settings enable row level security;
alter table commercial.launch_settings force row level security;
alter table commercial.founder_grants enable row level security;
alter table commercial.founder_grants force row level security;

revoke all on commercial.launch_settings
  from public, anon, authenticated;
revoke all on commercial.founder_grants
  from public, anon, authenticated;

alter table commercial.entitlements
  drop constraint if exists entitlements_non_owner_expiry_required;
alter table commercial.entitlements
  drop constraint if exists entitlements_owner_never_expires;

alter table commercial.entitlements
  add constraint entitlements_lifetime_states_never_expire check (
    state not in ('owner', 'founder', 'launch_free')
    or (valid_until is null and grace_until is null)
  );
alter table commercial.entitlements
  add constraint entitlements_temporary_states_expire check (
    state in ('owner', 'founder', 'launch_free')
    or valid_until is not null
  );

create or replace function commercial.effective_access_state(
  p_entitlement commercial.entitlements,
  p_now timestamptz
)
returns commercial.access_state
language sql
immutable
set search_path = pg_catalog, commercial
as $$
  select case
    when p_entitlement.state in ('owner', 'founder', 'launch_free')
      then p_entitlement.state
    when p_entitlement.state = 'canceled'
      then 'canceled'::commercial.access_state
    when p_entitlement.state in ('past_due', 'grace_period')
      and p_entitlement.grace_until is not null
      and p_now < p_entitlement.grace_until
      then 'grace_period'::commercial.access_state
    when p_entitlement.valid_until is not null
      and p_now >= p_entitlement.valid_until
      then 'expired'::commercial.access_state
    else p_entitlement.state
  end
$$;

create or replace function commercial.start_trial()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_now timestamptz := clock_timestamp();
  v_email text;
  v_is_confirmed boolean := false;
  v_is_owner boolean := false;
  v_billing_enabled boolean;
  v_free_access_enabled boolean;
  v_founder_limit smallint;
  v_founder_position smallint;
  v_founder_claimed integer;
  v_trial commercial.trials%rowtype;
  v_entitlement commercial.entitlements%rowtype;
  v_created boolean := false;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 721)
  );

  select
    lower(btrim(email)),
    email_confirmed_at is not null
  into strict v_email, v_is_confirmed
  from auth.users
  where id = v_user_id;

  if not v_is_confirmed then
    raise exception 'email_confirmation_required' using errcode = '28000';
  end if;

  insert into commercial.profiles (user_id)
  values (v_user_id)
  on conflict (user_id) do update
    set updated_at = excluded.updated_at;

  select
    billing_enabled,
    free_access_enabled,
    founder_limit
  into strict
    v_billing_enabled,
    v_free_access_enabled,
    v_founder_limit
  from commercial.launch_settings
  where singleton;

  v_is_owner := v_email = 'felipecabraw@gmail.com';

  if v_is_owner then
    insert into commercial.entitlements (
      user_id, state, source, valid_from, valid_until, grace_until
    )
    values (
      v_user_id, 'owner', 'creator', v_now, null, null
    )
    on conflict (user_id) do update
      set state = 'owner',
          source = 'creator',
          valid_from = least(commercial.entitlements.valid_from, excluded.valid_from),
          valid_until = null,
          grace_until = null,
          updated_at = clock_timestamp();

    return jsonb_build_object(
      'created', false,
      'state', 'owner',
      'started_at', null,
      'ends_at', null,
      'billing_enabled', v_billing_enabled,
      'founder_limit', v_founder_limit
    );
  end if;

  -- The registration rank is based on immutable Auth creation order, not on
  -- which user happens to open the app first. The creator account is excluded.
  -- A global lock makes the persistent position grant atomic under concurrency.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('resumoselect-founder-slots', 724)
  );

  select ranked.position::smallint
  into v_founder_position
  from (
    select
      id,
      row_number() over (order by created_at, id) as position
    from auth.users
    where email is not null
      and lower(btrim(email)) <> 'felipecabraw@gmail.com'
  ) ranked
  where ranked.id = v_user_id
    and ranked.position <= v_founder_limit;

  if v_founder_position is not null then
    insert into commercial.founder_grants (user_id, position)
    values (v_user_id, v_founder_position)
    on conflict (user_id) do nothing;
  end if;

  select position
  into v_founder_position
  from commercial.founder_grants
  where user_id = v_user_id;

  select count(*)::integer
  into v_founder_claimed
  from commercial.founder_grants;

  if v_founder_position is not null then
    insert into commercial.entitlements (
      user_id, state, source, valid_from, valid_until, grace_until
    )
    values (
      v_user_id, 'founder', 'founder_launch', v_now, null, null
    )
    on conflict (user_id) do update
      set state = 'founder',
          source = 'founder_launch',
          valid_from = least(commercial.entitlements.valid_from, excluded.valid_from),
          valid_until = null,
          grace_until = null,
          updated_at = clock_timestamp();

    return jsonb_build_object(
      'created', false,
      'state', 'founder',
      'started_at', null,
      'ends_at', null,
      'billing_enabled', v_billing_enabled,
      'founder_position', v_founder_position,
      'founder_limit', v_founder_limit,
      'founder_claimed', v_founder_claimed
    );
  end if;

  if not v_billing_enabled and v_free_access_enabled then
    insert into commercial.entitlements (
      user_id, state, source, valid_from, valid_until, grace_until
    )
    values (
      v_user_id, 'launch_free', 'launch_promotion', v_now, null, null
    )
    on conflict (user_id) do update
      set state = 'launch_free',
          source = 'launch_promotion',
          valid_from = least(commercial.entitlements.valid_from, excluded.valid_from),
          valid_until = null,
          grace_until = null,
          updated_at = clock_timestamp()
      where commercial.entitlements.state not in ('owner', 'founder');

    return jsonb_build_object(
      'created', false,
      'state', 'launch_free',
      'started_at', null,
      'ends_at', null,
      'billing_enabled', false,
      'founder_limit', v_founder_limit,
      'founder_claimed', v_founder_claimed
    );
  end if;

  insert into commercial.trials (user_id, started_at, ends_at)
  values (v_user_id, v_now, v_now + interval '7 days')
  on conflict (user_id) do nothing
  returning * into v_trial;

  if found then
    v_created := true;
  else
    select * into strict v_trial
    from commercial.trials
    where user_id = v_user_id;
  end if;

  insert into commercial.entitlements (
    user_id, state, source, valid_from, valid_until, grace_until
  )
  values (
    v_user_id, 'trialing', 'trial', v_trial.started_at, v_trial.ends_at, null
  )
  on conflict (user_id) do update
    set state = 'trialing',
        source = 'trial',
        valid_from = v_trial.started_at,
        valid_until = v_trial.ends_at,
        grace_until = null,
        updated_at = clock_timestamp()
    where commercial.entitlements.state = 'launch_free';

  select * into strict v_entitlement
  from commercial.entitlements
  where user_id = v_user_id;

  return jsonb_build_object(
    'created', v_created,
    'state', commercial.effective_access_state(v_entitlement, v_now),
    'started_at', v_trial.started_at,
    'ends_at', v_trial.ends_at,
    'billing_enabled', v_billing_enabled,
    'founder_limit', v_founder_limit,
    'founder_claimed', v_founder_claimed
  );
end
$$;

create or replace function commercial.activate_device(
  p_device_hash text,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_now timestamptz := clock_timestamp();
  v_device commercial.devices%rowtype;
  v_entitlement commercial.entitlements%rowtype;
  v_state commercial.access_state;
  v_active_count integer;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;
  if p_device_hash is null or p_device_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_device_hash' using errcode = '22023';
  end if;
  if p_display_name is null or length(btrim(p_display_name)) not between 1 and 100 then
    raise exception 'invalid_display_name' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 722)
  );

  select * into strict v_entitlement
  from commercial.entitlements
  where user_id = v_user_id;

  v_state := commercial.effective_access_state(v_entitlement, v_now);
  if v_state not in (
    'trialing', 'active', 'grace_period', 'owner', 'founder', 'launch_free'
  ) then
    raise exception 'access_inactive' using errcode = 'P0001';
  end if;

  select * into v_device
  from commercial.devices
  where user_id = v_user_id and device_hash = p_device_hash
  for update;

  if found then
    if v_device.revoked_at is not null then
      select count(*) into v_active_count
      from commercial.devices
      where user_id = v_user_id and revoked_at is null;

      if v_active_count >= 2 then
        raise exception 'device_limit_reached' using errcode = 'P0001';
      end if;
    end if;

    update commercial.devices
    set display_name = btrim(p_display_name),
        last_seen_at = v_now,
        revoked_at = null
    where id = v_device.id
    returning * into v_device;
  else
    select count(*) into v_active_count
    from commercial.devices
    where user_id = v_user_id and revoked_at is null;

    if v_active_count >= 2 then
      raise exception 'device_limit_reached' using errcode = 'P0001';
    end if;

    insert into commercial.devices (
      user_id, device_hash, display_name, activated_at, last_seen_at
    )
    values (
      v_user_id, p_device_hash, btrim(p_display_name), v_now, v_now
    )
    returning * into v_device;
  end if;

  return jsonb_build_object(
    'device_id', v_device.id,
    'state', v_state,
    'active_devices', (
      select count(*) from commercial.devices
      where user_id = v_user_id and revoked_at is null
    ),
    'max_devices', 2
  );
end
$$;

create or replace function commercial.prepare_license(
  p_user_id uuid,
  p_device_hash text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_device commercial.devices%rowtype;
  v_entitlement commercial.entitlements%rowtype;
  v_state commercial.access_state;
  v_expires_at timestamptz;
  v_issuance commercial.license_issuances%rowtype;
  v_request commercial.license_requests%rowtype;
  v_hourly_issuances integer;
  v_hourly_requests integer;
begin
  if p_user_id is null then
    raise exception 'user_id_required' using errcode = '22023';
  end if;
  if p_device_hash is null or p_device_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_device_hash' using errcode = '22023';
  end if;
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 723)
  );

  select * into strict v_device
  from commercial.devices
  where user_id = p_user_id
    and device_hash = p_device_hash
    and revoked_at is null
  for update;

  select * into v_request
  from commercial.license_requests
  where request_id = p_request_id;

  if found then
    if v_request.user_id <> p_user_id
      or v_request.device_id <> v_device.id then
      raise exception 'idempotency_key_conflict' using errcode = '23505';
    end if;

    select * into strict v_issuance
    from commercial.license_issuances
    where id = v_request.issuance_id;

    return jsonb_build_object(
      'license_id', v_issuance.id,
      'user_id', v_issuance.user_id,
      'device_id', v_issuance.device_id,
      'device_hash', p_device_hash,
      'state', v_issuance.state,
      'issued_at', v_issuance.issued_at,
      'expires_at', v_issuance.expires_at
    );
  end if;

  select * into strict v_entitlement
  from commercial.entitlements
  where user_id = p_user_id;

  v_state := commercial.effective_access_state(v_entitlement, v_now);
  if v_state not in (
    'trialing', 'active', 'grace_period', 'owner', 'founder', 'launch_free'
  ) then
    raise exception 'access_inactive' using errcode = 'P0001';
  end if;

  select count(*) into v_hourly_requests
  from commercial.license_requests
  where user_id = p_user_id
    and requested_at >= v_now - interval '1 hour';

  if v_hourly_requests >= 32 then
    raise exception 'license_request_rate_limit_reached' using errcode = 'P0001';
  end if;

  select * into v_issuance
  from commercial.license_issuances
  where user_id = p_user_id
    and device_id = v_device.id
    and state = v_state
    and issued_at >= v_now - interval '1 minute'
    and expires_at > v_now
  order by issued_at desc
  limit 1;

  if not found then
    select count(*) into v_hourly_issuances
    from commercial.license_issuances
    where user_id = p_user_id
      and issued_at >= v_now - interval '1 hour';

    if v_hourly_issuances >= 12 then
      raise exception 'license_rate_limit_reached' using errcode = 'P0001';
    end if;

    -- Every signed offline license is intentionally short-lived, including
    -- lifetime founder and free-launch accounts. Online refresh renews it.
    v_expires_at := v_now + interval '7 days';
    if v_state not in ('owner', 'founder', 'launch_free') then
      if v_state = 'grace_period' then
        v_expires_at := least(v_expires_at, v_entitlement.grace_until);
      elsif v_entitlement.valid_until is not null then
        v_expires_at := least(v_expires_at, v_entitlement.valid_until);
      end if;
    end if;

    if v_expires_at <= v_now then
      raise exception 'access_inactive' using errcode = 'P0001';
    end if;

    insert into commercial.license_issuances (
      id, user_id, device_id, state, issued_at, expires_at
    )
    values (
      p_request_id, p_user_id, v_device.id, v_state, v_now, v_expires_at
    )
    returning * into v_issuance;
  end if;

  insert into commercial.license_requests (
    request_id, user_id, device_id, issuance_id, requested_at
  )
  values (
    p_request_id, p_user_id, v_device.id, v_issuance.id, v_now
  );

  update commercial.devices
  set last_seen_at = v_now
  where id = v_device.id;

  delete from commercial.license_requests
  where user_id = p_user_id
    and requested_at < v_now - interval '90 days';

  delete from commercial.license_requests
  where request_id in (
    select request_id
    from commercial.license_requests
    where user_id = p_user_id
    order by requested_at desc, request_id desc
    offset 256
  );

  delete from commercial.license_issuances issuance
  where issuance.user_id = p_user_id
    and issuance.expires_at < v_now - interval '90 days'
    and not exists (
      select 1
      from commercial.license_requests request
      where request.issuance_id = issuance.id
    );

  return jsonb_build_object(
    'license_id', v_issuance.id,
    'user_id', v_issuance.user_id,
    'device_id', v_issuance.device_id,
    'device_hash', p_device_hash,
    'state', v_issuance.state,
    'issued_at', v_issuance.issued_at,
    'expires_at', v_issuance.expires_at
  );
end
$$;

revoke all on function commercial.effective_access_state(
  commercial.entitlements, timestamptz
) from public, anon, authenticated;
revoke all on function commercial.start_trial()
  from public, anon;
revoke all on function commercial.activate_device(text, text)
  from public, anon;
revoke all on function commercial.prepare_license(uuid, text, uuid)
  from public, anon, authenticated;

grant execute on function commercial.start_trial()
  to authenticated, service_role;
grant execute on function commercial.activate_device(text, text)
  to authenticated, service_role;
grant execute on function commercial.prepare_license(uuid, text, uuid)
  to service_role;
