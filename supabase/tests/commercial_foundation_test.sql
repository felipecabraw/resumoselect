BEGIN;
SELECT plan(25);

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

INSERT INTO auth.users (id, email)
VALUES (
  '10000000-0000-0000-0000-000000000001',
  'commercial-test@example.invalid'
);

SELECT is(
  commercial.start_trial(
    '10000000-0000-0000-0000-000000000001',
    '2026-01-01T12:00:00Z'
  )->>'created',
  'true',
  'first request starts trial'
);
SELECT is(
  commercial.start_trial(
    '10000000-0000-0000-0000-000000000001',
    '2026-01-03T12:00:00Z'
  )->>'created',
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
      '10000000-0000-0000-0000-000000000001',
      repeat('a', 64),
      'Notebook',
      '2026-01-01T12:01:00Z'
    )->>'active_devices'
  )::integer,
  1,
  'first device is activated'
);
SELECT is(
  (
    commercial.activate_device(
      '10000000-0000-0000-0000-000000000001',
      repeat('a', 64),
      'Notebook renomeado',
      '2026-01-01T12:02:00Z'
    )->>'active_devices'
  )::integer,
  1,
  'reactivating the same device is idempotent'
);
SELECT is(
  (
    commercial.activate_device(
      '10000000-0000-0000-0000-000000000001',
      repeat('b', 64),
      'Desktop',
      '2026-01-01T12:03:00Z'
    )->>'active_devices'
  )::integer,
  2,
  'second device is activated'
);
SELECT throws_ok(
  $$
    SELECT commercial.activate_device(
      '10000000-0000-0000-0000-000000000001',
      repeat('c', 64),
      'Terceiro dispositivo',
      '2026-01-01T12:04:00Z'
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
    '2026-01-07T12:00:00Z'
  )->>'state',
  'trialing',
  'active trial can prepare a license'
);
SELECT is(
  (
    commercial.prepare_license(
      '10000000-0000-0000-0000-000000000001',
      repeat('a', 64),
      '2026-01-07T12:00:00Z'
    )->>'expires_at'
  )::timestamptz,
  '2026-01-08T12:00:00Z'::timestamptz,
  'offline license never outlives the trial'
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
