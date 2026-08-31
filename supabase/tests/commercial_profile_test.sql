BEGIN;
SELECT plan(9);

SELECT has_column('commercial', 'profiles', 'full_name', 'profiles stores the full name');
SELECT col_type_is('commercial', 'profiles', 'full_name', 'text', 'full name uses text');

INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
VALUES
  (
    '10000000-0000-0000-0000-000000000011',
    'profile-owner@example.invalid',
    clock_timestamp(),
    '{"full_name":"  Maria   da Silva  "}'::jsonb
  ),
  (
    '10000000-0000-0000-0000-000000000012',
    'profile-other@example.invalid',
    clock_timestamp(),
    '{"full_name":"Outro Usuário"}'::jsonb
  );

SELECT is(
  (SELECT full_name FROM commercial.profiles
   WHERE user_id = '10000000-0000-0000-0000-000000000011'),
  'Maria da Silva',
  'auth metadata is normalized and persisted'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class
   WHERE oid = 'commercial.profiles'::regclass),
  'profiles has RLS'
);
SELECT ok(
  (SELECT relforcerowsecurity FROM pg_class
   WHERE oid = 'commercial.profiles'::regclass),
  'profiles forces RLS'
);
SELECT ok(
  has_table_privilege('authenticated', 'commercial.profiles', 'SELECT'),
  'authenticated users may select profiles subject to RLS'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'commercial.profiles', 'UPDATE'),
  'authenticated users cannot update profiles directly'
);

SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000011',
  true
);
SELECT is(
  (SELECT count(*)::integer FROM commercial.profiles),
  1,
  'RLS exposes only the authenticated user profile'
);
SELECT is(
  (SELECT full_name FROM commercial.profiles),
  'Maria da Silva',
  'authenticated user can read their own full name'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
