-- ResumoSelect commercial licensing foundation.
-- This schema is intentionally isolated from application documents, which
-- remain local on the user's machine.

create schema if not exists commercial;

revoke all on schema commercial from public, anon;
grant usage on schema commercial to authenticated, service_role;

-- PostgREST only exposes explicitly listed schemas on new projects. This
-- manual override is intentional and must be kept in sync if another schema
-- is later added through the Dashboard.
alter role authenticator
  set pgrst.db_schemas = 'public, storage, graphql_public, commercial';
notify pgrst, 'reload config';

alter default privileges for role postgres in schema commercial
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema commercial
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema commercial
  revoke execute on functions from public, anon, authenticated;

do $$
begin
  create type commercial.access_state as enum (
    'trialing',
    'active',
    'grace_period',
    'past_due',
    'canceled',
    'expired',
    'owner'
  );
exception
  when duplicate_object then null;
end
$$;

create table if not exists commercial.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table if not exists commercial.trials (
  user_id uuid primary key references commercial.profiles(user_id) on delete cascade,
  started_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint trials_valid_period check (ends_at > started_at)
);

create table if not exists commercial.entitlements (
  user_id uuid primary key references commercial.profiles(user_id) on delete cascade,
  state commercial.access_state not null,
  source text not null,
  valid_from timestamptz not null,
  valid_until timestamptz,
  grace_until timestamptz,
  updated_at timestamptz not null default clock_timestamp(),
  constraint entitlements_source_not_blank check (length(btrim(source)) between 1 and 40),
  constraint entitlements_valid_period check (
    valid_until is null or valid_until > valid_from
  ),
  constraint entitlements_grace_period check (
    grace_until is null
    or (valid_until is not null and grace_until >= valid_until)
  ),
  constraint entitlements_owner_never_expires check (
    state <> 'owner' or (valid_until is null and grace_until is null)
  ),
  constraint entitlements_non_owner_expiry_required check (
    state = 'owner' or valid_until is not null
  )
);

create table if not exists commercial.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references commercial.profiles(user_id) on delete cascade,
  device_hash text not null,
  display_name text not null,
  activated_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  constraint devices_hash_is_sha256 check (device_hash ~ '^[0-9a-f]{64}$'),
  constraint devices_name_not_blank check (length(btrim(display_name)) between 1 and 100),
  unique (user_id, device_hash)
);

create index if not exists devices_user_active_idx
  on commercial.devices (user_id, last_seen_at desc)
  where revoked_at is null;

create table if not exists commercial.license_issuances (
  id uuid primary key,
  user_id uuid not null references commercial.profiles(user_id) on delete cascade,
  device_id uuid not null references commercial.devices(id) on delete cascade,
  state commercial.access_state not null,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint license_issuances_valid_period check (expires_at > issued_at)
);

create index if not exists license_issuances_user_created_idx
  on commercial.license_issuances (user_id, created_at desc);
create index if not exists license_issuances_device_id_idx
  on commercial.license_issuances (device_id);
create unique index if not exists entitlements_single_owner_idx
  on commercial.entitlements (state)
  where state = 'owner';

alter table commercial.profiles enable row level security;
alter table commercial.trials enable row level security;
alter table commercial.entitlements enable row level security;
alter table commercial.devices enable row level security;
alter table commercial.license_issuances enable row level security;

alter table commercial.profiles force row level security;
alter table commercial.trials force row level security;
alter table commercial.entitlements force row level security;
alter table commercial.devices force row level security;
alter table commercial.license_issuances force row level security;

drop policy if exists profiles_select_own on commercial.profiles;
create policy profiles_select_own
  on commercial.profiles for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

drop policy if exists trials_select_own on commercial.trials;
create policy trials_select_own
  on commercial.trials for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

drop policy if exists entitlements_select_own on commercial.entitlements;
create policy entitlements_select_own
  on commercial.entitlements for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

drop policy if exists devices_select_own on commercial.devices;
create policy devices_select_own
  on commercial.devices for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

drop policy if exists license_issuances_select_own on commercial.license_issuances;
create policy license_issuances_select_own
  on commercial.license_issuances for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

grant select on commercial.profiles,
  commercial.trials,
  commercial.entitlements,
  commercial.devices,
  commercial.license_issuances
to authenticated;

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
    when p_entitlement.state = 'owner' then 'owner'::commercial.access_state
    when p_entitlement.state = 'canceled' then 'canceled'::commercial.access_state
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
  v_is_owner boolean := false;
  v_trial commercial.trials%rowtype;
  v_entitlement commercial.entitlements%rowtype;
  v_created boolean := false;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  -- Serializes concurrent first-use requests for the same account.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 721)
  );

  insert into commercial.profiles (user_id)
  values (v_user_id)
  on conflict (user_id) do update
    set updated_at = excluded.updated_at;

  select exists (
    select 1
    from auth.users
    where id = v_user_id
      and email_confirmed_at is not null
      and lower(btrim(email)) = 'felipecabraw@gmail.com'
  ) into v_is_owner;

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
      'ends_at', null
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

  -- Rebuilds only a missing derived entitlement from the immutable original
  -- trial dates. It never extends a trial or overwrites a paid/owner state.
  insert into commercial.entitlements (
    user_id, state, source, valid_from, valid_until
  )
  values (
    v_user_id, 'trialing', 'trial', v_trial.started_at, v_trial.ends_at
  )
  on conflict (user_id) do nothing;

  select * into strict v_entitlement
  from commercial.entitlements
  where user_id = v_user_id;

  return jsonb_build_object(
    'created', v_created,
    'state', commercial.effective_access_state(v_entitlement, v_now),
    'started_at', v_trial.started_at,
    'ends_at', v_trial.ends_at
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
  if v_state not in ('trialing', 'active', 'grace_period', 'owner') then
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
  p_device_hash text,
  p_request_id uuid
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
  v_expires_at timestamptz;
  v_existing commercial.license_issuances%rowtype;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;
  if p_device_hash is null or p_device_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_device_hash' using errcode = '22023';
  end if;
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 723)
  );

  select * into strict v_device
  from commercial.devices
  where user_id = v_user_id
    and device_hash = p_device_hash
    and revoked_at is null
  for update;

  select * into v_existing
  from commercial.license_issuances
  where id = p_request_id;

  if found then
    if v_existing.user_id <> v_user_id
      or v_existing.device_id <> v_device.id then
      raise exception 'idempotency_key_conflict' using errcode = '23505';
    end if;

    return jsonb_build_object(
      'license_id', v_existing.id,
      'user_id', v_existing.user_id,
      'device_id', v_existing.device_id,
      'device_hash', p_device_hash,
      'state', v_existing.state,
      'issued_at', v_existing.issued_at,
      'expires_at', v_existing.expires_at
    );
  end if;

  select * into strict v_entitlement
  from commercial.entitlements
  where user_id = v_user_id;

  v_state := commercial.effective_access_state(v_entitlement, v_now);
  if v_state not in ('trialing', 'active', 'grace_period', 'owner') then
    raise exception 'access_inactive' using errcode = 'P0001';
  end if;

  v_expires_at := v_now + interval '7 days';
  if v_state <> 'owner' then
    if v_state = 'grace_period' then
      v_expires_at := least(v_expires_at, v_entitlement.grace_until);
    elsif v_entitlement.valid_until is not null then
      v_expires_at := least(v_expires_at, v_entitlement.valid_until);
    end if;
  end if;

  if v_expires_at <= v_now then
    raise exception 'access_inactive' using errcode = 'P0001';
  end if;

  update commercial.devices
  set last_seen_at = v_now
  where id = v_device.id;

  insert into commercial.license_issuances (
    id, user_id, device_id, state, issued_at, expires_at
  )
  values (
    p_request_id, v_user_id, v_device.id, v_state, v_now, v_expires_at
  );

  return jsonb_build_object(
    'license_id', p_request_id,
    'user_id', v_user_id,
    'device_id', v_device.id,
    'device_hash', p_device_hash,
    'state', v_state,
    'issued_at', v_now,
    'expires_at', v_expires_at
  );
end
$$;

revoke all on function commercial.effective_access_state(
  commercial.entitlements, timestamptz
) from public, anon, authenticated;
revoke all on function commercial.start_trial()
  from public, anon;
revoke all on function commercial.activate_device(
  text, text
) from public, anon;
revoke all on function commercial.prepare_license(
  text, uuid
) from public, anon;

grant execute on function commercial.start_trial()
  to authenticated, service_role;
grant execute on function commercial.activate_device(
  text, text
) to authenticated, service_role;
grant execute on function commercial.prepare_license(
  text, uuid
) to authenticated, service_role;
