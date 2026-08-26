BEGIN;
SELECT plan(22);

SELECT has_table('commercial', 'launch_settings', 'launch settings table exists');
SELECT has_table('commercial', 'founder_grants', 'founder grants table exists');
SELECT has_table('commercial', 'registration_order', 'registration order table exists');
SELECT ok(
  (SELECT relforcerowsecurity FROM pg_class
   WHERE oid = 'commercial.launch_settings'::regclass),
  'launch settings forces RLS'
);
SELECT ok(
  (SELECT relforcerowsecurity FROM pg_class
   WHERE oid = 'commercial.founder_grants'::regclass),
  'founder grants forces RLS'
);
SELECT ok(
  (SELECT relforcerowsecurity FROM pg_class
   WHERE oid = 'commercial.registration_order'::regclass),
  'registration order forces RLS'
);
SELECT ok(
  NOT has_table_privilege(
    'authenticated',
    'commercial.launch_settings',
    'SELECT'
  ),
  'clients cannot read the billing switch'
);
SELECT ok(
  NOT has_table_privilege(
    'authenticated',
    'commercial.founder_grants',
    'INSERT'
  ),
  'clients cannot grant founder access'
);
SELECT ok(
  NOT has_table_privilege(
    'authenticated',
    'commercial.registration_order',
    'SELECT'
  ),
  'clients cannot inspect registration positions'
);

UPDATE commercial.launch_settings
SET billing_enabled = false,
    free_access_enabled = true,
    founder_limit = 2,
    updated_at = clock_timestamp()
WHERE singleton;

INSERT INTO auth.users (id, email, email_confirmed_at, created_at)
VALUES (
  '41000000-0000-0000-0000-000000000001',
  'founder-one@example.invalid',
  clock_timestamp(),
  '2026-01-01 00:00:01+00'
);
INSERT INTO auth.users (id, email, email_confirmed_at, created_at)
VALUES (
  '41000000-0000-0000-0000-000000000002',
  'founder-two@example.invalid',
  clock_timestamp(),
  '2026-01-01 00:00:02+00'
);
INSERT INTO auth.users (id, email, email_confirmed_at, created_at)
VALUES (
  '41000000-0000-0000-0000-000000000003',
  'launch-user@example.invalid',
  clock_timestamp(),
  '2026-01-01 00:00:03+00'
);

INSERT INTO commercial.founder_grants (user_id, position)
VALUES ('41000000-0000-0000-0000-000000000001', 1);
INSERT INTO commercial.entitlements (
  user_id, state, source, valid_from, valid_until, grace_until
)
VALUES (
  '41000000-0000-0000-0000-000000000001',
  'founder',
  'founder_launch',
  clock_timestamp(),
  null,
  null
);

SELECT set_config(
  'request.jwt.claim.sub',
  '41000000-0000-0000-0000-000000000001',
  true
);
SELECT is(
  commercial.start_trial()->>'state',
  'founder',
  'first registration receives founder access'
);
SELECT is(
  (SELECT position FROM commercial.founder_grants
   WHERE user_id = '41000000-0000-0000-0000-000000000001'),
  1::smallint,
  'first registration keeps founder position one'
);

SELECT set_config(
  'request.jwt.claim.sub',
  '41000000-0000-0000-0000-000000000002',
  true
);
SELECT is(
  commercial.start_trial()->>'state',
  'launch_free',
  'new registration receives launch access but not founder access'
);
SELECT ok(
  (SELECT position FROM commercial.founder_grants
   WHERE user_id = '41000000-0000-0000-0000-000000000002') IS NULL,
  'new registration does not receive a founder position'
);

SELECT set_config(
  'request.jwt.claim.sub',
  '41000000-0000-0000-0000-000000000003',
  true
);
SELECT is(
  commercial.start_trial()->>'state',
  'launch_free',
  'later registration stays free while billing is disabled'
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.founder_grants),
  1,
  'founder grants remain limited to explicit grants'
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.trials),
  0,
  'free launch access does not consume any trial'
);

SELECT is(
  commercial.start_trial()->>'state',
  'launch_free',
  'free launch provisioning is idempotent'
);

DELETE FROM auth.users
WHERE id = '41000000-0000-0000-0000-000000000002';

SELECT is(
  (SELECT count(*)::integer FROM commercial.registration_order
   WHERE position <= 2),
  2,
  'deleting an account does not reopen a founder position'
);

INSERT INTO auth.users (id, email, email_confirmed_at, created_at)
VALUES (
  '41000000-0000-0000-0000-000000000004',
  'later-user@example.invalid',
  clock_timestamp(),
  '2026-01-01 00:00:04+00'
);
SELECT set_config(
  'request.jwt.claim.sub',
  '41000000-0000-0000-0000-000000000004',
  true
);
SELECT is(
  commercial.start_trial()->>'state',
  'launch_free',
  'a later registration cannot inherit a deleted founder slot'
);

UPDATE commercial.launch_settings
SET billing_enabled = true,
    free_access_enabled = false,
    updated_at = clock_timestamp()
WHERE singleton;

SELECT set_config(
  'request.jwt.claim.sub',
  '41000000-0000-0000-0000-000000000003',
  true
);
SELECT is(
  commercial.start_trial()->>'state',
  'trialing',
  'a non-founder begins trial only after billing is enabled'
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.trials
   WHERE user_id = '41000000-0000-0000-0000-000000000003'),
  1,
  'billing activation creates one server-timed trial'
);

SELECT set_config(
  'request.jwt.claim.sub',
  '41000000-0000-0000-0000-000000000001',
  true
);
SELECT is(
  commercial.start_trial()->>'state',
  'founder',
  'billing activation never revokes a founder license'
);

SELECT * FROM finish();
ROLLBACK;
