BEGIN;
SELECT plan(13);

-- This suite exercises trial issuance rather than the separate founder path.
-- Explicitly model a post-founder launch account inside the rolled-back test
-- transaction so the first-50 rule remains deterministic.
UPDATE commercial.launch_settings
SET billing_enabled = true,
    free_access_enabled = false,
    founder_limit = 0;

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (
  '31000000-0000-4000-8000-000000000001',
  'license-hardening@example.invalid',
  clock_timestamp()
);

SELECT set_config(
  'request.jwt.claim.sub',
  '31000000-0000-4000-8000-000000000001',
  true
);

SELECT is(
  commercial.start_trial()->>'state',
  'trialing',
  'test account starts a trial'
);

SELECT is(
  (
    commercial.activate_device(
      repeat('d', 64),
      'Hardening test'
    )->>'active_devices'
  )::integer,
  1,
  'test device is activated'
);

SELECT is(
  commercial.prepare_license(
    '31000000-0000-4000-8000-000000000001',
    repeat('d', 64),
    '32000000-0000-4000-8000-000000000001'
  )->>'license_id',
  '32000000-0000-4000-8000-000000000001',
  'first request creates an issuance'
);

SELECT is(
  commercial.prepare_license(
    '31000000-0000-4000-8000-000000000001',
    repeat('d', 64),
    '32000000-0000-4000-8000-000000000002'
  )->>'license_id',
  '32000000-0000-4000-8000-000000000001',
  'a new request reuses a recent valid issuance'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM commercial.license_issuances
    WHERE user_id = '31000000-0000-4000-8000-000000000001'
  ),
  1,
  'reuse does not grow the issuance table'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM commercial.license_requests
    WHERE user_id = '31000000-0000-4000-8000-000000000001'
  ),
  2,
  'both idempotency keys are durably mapped'
);

SELECT is(
  commercial.prepare_license(
    '31000000-0000-4000-8000-000000000001',
    repeat('d', 64),
    '32000000-0000-4000-8000-000000000002'
  )->>'license_id',
  '32000000-0000-4000-8000-000000000001',
  'retrying a mapped request is deterministic'
);

SELECT ok(
  NOT has_function_privilege(
    'authenticated',
    'commercial.prepare_license(uuid,text,uuid)',
    'EXECUTE'
  ),
  'authenticated clients cannot call license preparation directly'
);

SELECT ok(
  has_function_privilege(
    'service_role',
    'commercial.prepare_license(uuid,text,uuid)',
    'EXECUTE'
  ),
  'only the server role may prepare licenses'
);

INSERT INTO commercial.license_requests (
  request_id, user_id, device_id, issuance_id, requested_at
)
SELECT
  (
    '34000000-0000-4000-8000-'
    || lpad(series::text, 12, '0')
  )::uuid,
  '31000000-0000-4000-8000-000000000001',
  (
    SELECT id FROM commercial.devices
    WHERE user_id = '31000000-0000-4000-8000-000000000001'
      AND device_hash = repeat('d', 64)
  ),
  '32000000-0000-4000-8000-000000000001',
  clock_timestamp()
FROM generate_series(1, 30) AS series;

SELECT throws_ok(
  $$
    SELECT commercial.prepare_license(
      '31000000-0000-4000-8000-000000000001',
      repeat('d', 64),
      '32000000-0000-4000-8000-000000000004'
    )
  $$,
  'P0001',
  'license_request_rate_limit_reached',
  'new UUID mappings are limited per hour'
);

DELETE FROM commercial.license_requests
WHERE user_id = '31000000-0000-4000-8000-000000000001'
  AND request_id <> '32000000-0000-4000-8000-000000000001';

INSERT INTO commercial.license_requests (
  request_id, user_id, device_id, issuance_id, requested_at
)
SELECT
  (
    '35000000-0000-4000-8000-'
    || lpad(series::text, 12, '0')
  )::uuid,
  '31000000-0000-4000-8000-000000000001',
  (
    SELECT id FROM commercial.devices
    WHERE user_id = '31000000-0000-4000-8000-000000000001'
      AND device_hash = repeat('d', 64)
  ),
  '32000000-0000-4000-8000-000000000001',
  clock_timestamp() - interval '2 hours' - make_interval(secs => series)
FROM generate_series(1, 260) AS series;

SELECT is(
  commercial.prepare_license(
    '31000000-0000-4000-8000-000000000001',
    repeat('d', 64),
    '32000000-0000-4000-8000-000000000005'
  )->>'license_id',
  '32000000-0000-4000-8000-000000000001',
  'a valid recent issuance remains reusable'
);

SELECT ok(
  (
    SELECT count(*)
    FROM commercial.license_requests
    WHERE user_id = '31000000-0000-4000-8000-000000000001'
  ) <= 256,
  'request mappings are capped per user'
);

DELETE FROM commercial.license_requests
WHERE user_id = '31000000-0000-4000-8000-000000000001';

UPDATE commercial.license_issuances
SET issued_at = clock_timestamp() - interval '20 minutes'
WHERE id = '32000000-0000-4000-8000-000000000001';

INSERT INTO commercial.license_issuances (
  id, user_id, device_id, state, issued_at, expires_at
)
SELECT
  (
    '33000000-0000-4000-8000-'
    || lpad(series::text, 12, '0')
  )::uuid,
  '31000000-0000-4000-8000-000000000001',
  (
    SELECT id FROM commercial.devices
    WHERE user_id = '31000000-0000-4000-8000-000000000001'
      AND device_hash = repeat('d', 64)
  ),
  'trialing',
  clock_timestamp() - interval '20 minutes',
  clock_timestamp() + interval '1 hour'
FROM generate_series(1, 11) AS series;

SELECT throws_ok(
  $$
    SELECT commercial.prepare_license(
      '31000000-0000-4000-8000-000000000001',
      repeat('d', 64),
      '32000000-0000-4000-8000-000000000003'
    )
  $$,
  'P0001',
  'license_rate_limit_reached',
  'the hourly issuance quota rejects UUID churn'
);

SELECT * FROM finish();
ROLLBACK;
