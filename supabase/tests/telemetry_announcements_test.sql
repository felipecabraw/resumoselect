BEGIN;
SELECT plan(13);

SELECT has_table('telemetry', 'announcements', 'telemetry.announcements table exists');

SELECT ok(
  (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'telemetry.announcements'::regclass),
  'telemetry.announcements enforces RLS'
);

SELECT ok(
  NOT has_table_privilege('anon', 'telemetry.announcements', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'telemetry.announcements', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'telemetry.announcements', 'INSERT'),
  'anon and authenticated cannot access telemetry.announcements directly'
);

SELECT ok(
  has_function_privilege('anon', 'telemetry.list_published_announcements(integer)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'telemetry.admin_create_announcement(text, text, text, text, boolean, boolean)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'telemetry.admin_list_announcements(integer)', 'EXECUTE'),
  'only list_published_announcements is executable by anon'
);

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES
  ('40000000-0000-0000-0000-000000000010', 'aluno-comum@example.invalid', clock_timestamp()),
  ('40000000-0000-0000-0000-000000000011', 'felipecabraw@gmail.com', clock_timestamp())
ON CONFLICT (id) DO NOTHING;

SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000010', true);
SELECT is(telemetry.check_is_admin(), false, 'regular student is not admin');
SELECT throws_ok(
  $$SELECT telemetry.admin_create_announcement('Teste', 'Corpo do aviso', 'aviso', null, false, true)$$,
  '42501',
  'Acesso restrito ao administrador do ResumoSelect.',
  'regular student cannot create announcements'
);
SELECT throws_ok(
  $$SELECT telemetry.admin_list_announcements(50)$$,
  '42501',
  'Acesso restrito ao administrador do ResumoSelect.',
  'regular student cannot list admin announcements'
);

SELECT set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000011', true);
SELECT is(telemetry.check_is_admin(), true, 'creator email is verified as admin');

SELECT ok(
  (telemetry.admin_create_announcement(
    'Atualização v0.6.4',
    'Sincronização protegida contra perda de capturas.',
    'atualizacao',
    '0.6.4',
    true,
    true
  )->>'title') = 'Atualização v0.6.4',
  'admin can create a published announcement'
);

SELECT ok(
  (telemetry.admin_create_announcement(
    'Rascunho interno',
    'Aviso ainda não publicado.',
    'aviso',
    null,
    false,
    false
  )->>'published') = 'false',
  'admin can create a draft announcement'
);

SELECT is(
  jsonb_array_length(telemetry.admin_list_announcements(50)),
  2,
  'admin_list_announcements returns both published and draft announcements'
);

SET LOCAL ROLE anon;
SELECT is(
  jsonb_array_length(telemetry.list_published_announcements(30)),
  1,
  'anon list_published_announcements returns only published announcements'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000011', true);
SELECT is(
  telemetry.admin_delete_announcement(
    ((telemetry.admin_list_announcements(50)->0)->>'id')::uuid
  ),
  true,
  'admin can delete an announcement'
);

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
