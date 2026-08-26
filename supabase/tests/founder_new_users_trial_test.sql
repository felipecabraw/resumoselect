BEGIN;
SELECT plan(8);

UPDATE commercial.launch_settings
SET billing_enabled = true,
    free_access_enabled = false,
    founder_limit = 2,
    updated_at = clock_timestamp()
WHERE singleton;

INSERT INTO auth.users (id, email, email_confirmed_at, created_at)
VALUES (
  '42000000-0000-0000-0000-000000000001',
  'legacy-founder@example.invalid',
  clock_timestamp(),
  '2026-02-01 00:00:01+00'
);
INSERT INTO auth.users (id, email, email_confirmed_at, created_at)
VALUES (
  '42000000-0000-0000-0000-000000000002',
  'new-trial-user@example.invalid',
  clock_timestamp(),
  '2026-02-01 00:00:02+00'
);

INSERT INTO commercial.founder_grants (user_id, position)
VALUES ('42000000-0000-0000-0000-000000000001', 1);
INSERT INTO commercial.entitlements (
  user_id, state, source, valid_from, valid_until, grace_until
)
VALUES (
  '42000000-0000-0000-0000-000000000001',
  'founder',
  'founder_launch',
  clock_timestamp(),
  null,
  null
);

SELECT set_config(
  'request.jwt.claim.sub',
  '42000000-0000-0000-0000-000000000002',
  true
);
SELECT is(
  commercial.start_trial()->>'state',
  'trialing',
  'new users receive only the seven-day trial'
);
SELECT is(
  (SELECT state FROM commercial.entitlements
   WHERE user_id = '42000000-0000-0000-0000-000000000002'),
  'trialing'::commercial.access_state,
  'new users are not persisted as founders'
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.founder_grants),
  1,
  'new users do not create founder grants'
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.trials
   WHERE user_id = '42000000-0000-0000-0000-000000000002'),
  1,
  'new users receive one trial record'
);
SELECT is(
  commercial.start_trial()->>'state',
  'trialing',
  'trial provisioning remains idempotent'
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.trials
   WHERE user_id = '42000000-0000-0000-0000-000000000002'),
  1,
  'reopening the app does not create another trial'
);

SELECT set_config(
  'request.jwt.claim.sub',
  '42000000-0000-0000-0000-000000000001',
  true
);
SELECT is(
  commercial.start_trial()->>'state',
  'founder',
  'existing founder grants remain lifetime access'
);
SELECT is(
  (SELECT state FROM commercial.entitlements
   WHERE user_id = '42000000-0000-0000-0000-000000000001'),
  'founder'::commercial.access_state,
  'existing founder entitlement is not downgraded'
);

SELECT * FROM finish();
ROLLBACK;
