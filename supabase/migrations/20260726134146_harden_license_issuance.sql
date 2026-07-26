-- Harden license issuance behind the server-only Edge Function.
-- Accepted client requests are mapped to an issuance within bounded retention,
-- while recent valid issuances are reused to keep refreshes inexpensive.

create table if not exists commercial.license_requests (
  request_id uuid primary key,
  user_id uuid not null references commercial.profiles(user_id) on delete cascade,
  device_id uuid not null references commercial.devices(id) on delete cascade,
  issuance_id uuid not null references commercial.license_issuances(id) on delete cascade,
  requested_at timestamptz not null default clock_timestamp()
);

create index if not exists license_requests_user_requested_idx
  on commercial.license_requests (user_id, requested_at desc);
create index if not exists license_requests_device_id_idx
  on commercial.license_requests (device_id);
create index if not exists license_requests_issuance_idx
  on commercial.license_requests (issuance_id);

alter table commercial.license_requests enable row level security;
alter table commercial.license_requests force row level security;

revoke all on commercial.license_requests from public, anon, authenticated;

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
  if v_state not in ('trialing', 'active', 'grace_period', 'owner') then
    raise exception 'access_inactive' using errcode = 'P0001';
  end if;

  select count(*) into v_hourly_requests
  from commercial.license_requests
  where user_id = p_user_id
    and requested_at >= v_now - interval '1 hour';

  if v_hourly_requests >= 32 then
    raise exception 'license_request_rate_limit_reached' using errcode = 'P0001';
  end if;

  -- Reuse a still-valid issuance created in the last minute. Each accepted
  -- request receives a bounded mapping so immediate retries are deterministic,
  -- while a fresh online validation can advance trusted server time promptly.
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

  -- Bounded per-user retention keeps UUID churn from moving growth from the
  -- issuance table into the request table.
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

revoke all on function commercial.prepare_license(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function commercial.prepare_license(uuid, text, uuid)
  to service_role;

-- Remove the former user-callable overload after the Edge Function has moved
-- to the server-only overload.
drop function if exists commercial.prepare_license(text, uuid);
