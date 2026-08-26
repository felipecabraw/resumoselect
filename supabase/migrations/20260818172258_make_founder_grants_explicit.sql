-- Founder access is now an explicit grant, not an automatic consequence of
-- registration order. Existing founder_grants remain valid; new accounts
-- follow the normal trial -> paid-access flow.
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

  -- Preserve a historical founder entitlement even if its grant predates the
  -- registration-order table. It must never be downgraded by re-opening the app.
  select *
  into v_entitlement
  from commercial.entitlements
  where user_id = v_user_id;

  if found and v_entitlement.state = 'founder' then
    select position::smallint
    into v_founder_position
    from commercial.founder_grants
    where user_id = v_user_id;

    select count(*)::integer
    into v_founder_claimed
    from commercial.founder_grants;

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

  -- Only a previously persisted founder_grants row can grant founder access.
  -- registration_order remains an audit record and no longer creates grants.
  select position::smallint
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
