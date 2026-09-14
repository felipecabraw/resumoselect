BEGIN;
SELECT plan(33);

SELECT has_schema('commercial', 'commercial schema exists');
SELECT has_table('commercial', 'profiles', 'profiles table exists');
SELECT has_table('commercial', 'trials', 'trials table exists');
SELECT has_table('commercial', 'entitlements', 'entitlements table exists');
SELECT has_table('commercial', 'devices', 'devices table exists');
SELECT has_table(
  'commercial',
  'license_issuances',
  'license issuances table exists'
);

SELECT ok(
  (SELECT relrowsecurity FROM pg_class
   WHERE oid = 'commercial.profiles'::regclass),
  'profiles has RLS'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class
   WHERE oid = 'commercial.trials'::regclass),
  'trials has RLS'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class
   WHERE oid = 'commercial.entitlements'::regclass),
  'entitlements has RLS'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class
   WHERE oid = 'commercial.devices'::regclass),
  'devices has RLS'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class
   WHERE oid = 'commercial.license_issuances'::regclass),
  'license issuances has RLS'
);

UPDATE commercial.launch_settings
SET billing_enabled = true,
    free_access_enabled = false,
    founder_limit = 0;

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (
  '10000000-0000-0000-0000-000000000001',
  'commercial-test@example.invalid',
  clock_timestamp()
);

SELECT set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000001',
  true
);

SELECT is(
  commercial.start_trial()->>'created',
  'true',
  'first request starts trial'
);
SELECT is(
  commercial.start_trial()->>'created',
  'false',
  'later request cannot restart trial'
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.trials
   WHERE user_id = '10000000-0000-0000-0000-000000000001'),
  1,
  'only one trial is stored per account'
);
SELECT is(
  (SELECT ends_at - started_at FROM commercial.trials
   WHERE user_id = '10000000-0000-0000-0000-000000000001'),
  interval '7 days',
  'trial lasts exactly seven days'
);

SELECT is(
  (
    commercial.activate_device(
      repeat('a', 64),
      'Notebook'
    )->>'active_devices'
  )::integer,
  1,
  'first device is activated'
);
SELECT is(
  (
    commercial.activate_device(
      repeat('a', 64),
      'Notebook renomeado'
    )->>'active_devices'
  )::integer,
  1,
  'reactivating the same device is idempotent'
);
SELECT is(
  (
    commercial.activate_device(
      repeat('b', 64),
      'Desktop'
    )->>'active_devices'
  )::integer,
  2,
  'second device is activated'
);
SELECT throws_ok(
  $$
    SELECT commercial.activate_device(
      repeat('c', 64),
      'Terceiro dispositivo'
    )
  $$,
  'P0001',
  'device_limit_reached',
  'third device is rejected atomically'
);

SELECT is(
  commercial.prepare_license(
    '10000000-0000-0000-0000-000000000001',
    repeat('a', 64),
    '20000000-0000-4000-8000-000000000001'
  )->>'state',
  'trialing',
  'active trial can prepare a license'
);
SELECT ok(
  (
    commercial.prepare_license(
      '10000000-0000-0000-0000-000000000001',
      repeat('a', 64),
      '20000000-0000-4000-8000-000000000001'
    )->>'expires_at'
  )::timestamptz
  <= (SELECT ends_at FROM commercial.trials
      WHERE user_id = '10000000-0000-0000-0000-000000000001'),
  'offline license never outlives the trial'
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.license_issuances
   WHERE id = '20000000-0000-4000-8000-000000000001'),
  1,
  'repeating a license request stores only one issuance'
);

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (
  '10000000-0000-0000-0000-000000000003',
  'commercial-paid-license@example.invalid',
  clock_timestamp()
);
INSERT INTO commercial.entitlements (
  user_id, state, source, valid_from, valid_until
)
VALUES (
  '10000000-0000-0000-0000-000000000003',
  'active',
  'mercado_pago_checkout_pro',
  clock_timestamp(),
  clock_timestamp() + interval '30 days'
);
INSERT INTO commercial.devices (
  user_id, device_hash, display_name
)
VALUES (
  '10000000-0000-0000-0000-000000000003',
  repeat('c', 64),
  'Paid license device'
);
SELECT set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000003',
  true
);
SELECT is(
  commercial.prepare_license(
    '10000000-0000-0000-0000-000000000003',
    repeat('c', 64),
    '20000000-0000-4000-8000-000000000003'
  )->>'state',
  'active',
  'paid account receives an active license'
);
SELECT ok(
  (
    commercial.prepare_license(
      '10000000-0000-0000-0000-000000000003',
      repeat('c', 64),
      '20000000-0000-4000-8000-000000000004'
    )->>'expires_at'
  )::timestamptz > clock_timestamp() + interval '29 days',
  'paid license preserves the configured 30-day period'
);

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (
  '10000000-0000-0000-0000-000000000002',
  'felipecabraw@gmail.com',
  clock_timestamp()
);
SELECT set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000002',
  true
);
SELECT is(
  commercial.start_trial()->>'state',
  'owner',
  'confirmed creator email receives owner access'
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.trials
   WHERE user_id = '10000000-0000-0000-0000-000000000002'),
  0,
  'owner account does not consume a trial'
);
SELECT ok(
  (SELECT relforcerowsecurity FROM pg_class
   WHERE oid = 'commercial.entitlements'::regclass),
  'entitlements forces RLS'
);
SELECT ok(
  NOT has_function_privilege(
    'anon',
    'commercial.start_trial()',
    'EXECUTE'
  ),
  'anonymous role cannot start trials'
);
SELECT ok(
  NOT has_function_privilege(
    'authenticated',
    'commercial.start_trial()',
    'EXECUTE'
  ),
  'authenticated role cannot start trials directly'
);

SELECT ok(
  NOT has_schema_privilege('anon', 'commercial', 'USAGE'),
  'anonymous role cannot use commercial schema'
);
SELECT ok(
  has_schema_privilege('authenticated', 'commercial', 'USAGE'),
  'authenticated role may use schema for own read-only records'
);
SELECT ok(
  has_table_privilege(
    'authenticated',
    'commercial.entitlements',
    'SELECT'
  ),
  'authenticated role can select entitlements subject to RLS'
);
SELECT ok(
  NOT has_table_privilege(
    'authenticated',
    'commercial.entitlements',
    'INSERT'
  ),
  'authenticated role cannot write entitlements directly'
);

SELECT * FROM finish();
ROLLBACK;
