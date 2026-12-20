BEGIN;
SELECT plan(14);

SELECT has_schema('telemetry', 'telemetry schema exists');
SELECT has_table('telemetry', 'admins', 'telemetry.admins table exists');
SELECT has_table('telemetry', 'installations', 'telemetry.installations table exists');
SELECT has_table('telemetry', 'daily_activity', 'telemetry.daily_activity table exists');
SELECT has_table('telemetry', 'events', 'telemetry.events table exists');

SELECT ok(
  (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'telemetry.installations'::regclass)
  AND (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'telemetry.events'::regclass)
  AND (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'telemetry.daily_activity'::regclass)
  AND (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'telemetry.admins'::regclass),
  'all telemetry tables enforce RLS'
);

SELECT ok(
  NOT has_table_privilege('anon', 'telemetry.installations', 'SELECT')
  AND NOT has_table_privilege('anon', 'telemetry.events', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'telemetry.installations', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'telemetry.events', 'SELECT'),
  'anon and authenticated cannot read telemetry tables directly'
);

SELECT ok(
  NOT has_function_privilege('anon', 'telemetry.get_dashboard_metrics(integer)', 'EXECUTE'),
  'anon cannot execute telemetry.get_dashboard_metrics'
);

SELECT lives_ok(
  $$SELECT telemetry.record_heartbeat('30000000-0000-0000-0000-000000000001'::uuid, '0.6.3', 'windows', true, 120)$$,
  'record_heartbeat upserts anonymous installation and daily activity'
);

SELECT lives_ok(
  $$SELECT telemetry.record_event('pix_button_click', 'desktop', '30000000-0000-0000-0000-000000000001'::uuid, '0.6.3', '{"origin":"sidebar"}'::jsonb)$$,
  'record_event inserts allowlisted desktop pix_button_click event'
);

SELECT throws_ok(
  $$SELECT telemetry.record_event('unknown_event', 'desktop', '30000000-0000-0000-0000-000000000001'::uuid, '0.6.3', '{}'::jsonb)$$,
  '23514',
  NULL,
  'record_event rejects non-allowlisted event names'
);

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES
  ('30000000-0000-0000-0000-000000000010', 'regular-user@example.invalid', clock_timestamp()),
  ('30000000-0000-0000-0000-000000000011', 'felipecabraw@gmail.com', clock_timestamp())
ON CONFLICT (id) DO NOTHING;

SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000010', true);
SELECT throws_ok(
  $$SELECT telemetry.get_dashboard_metrics(30)$$,
  '42501',
  'Acesso restrito ao administrador do ResumoSelect.',
  'non-admin authenticated users are rejected from get_dashboard_metrics'
);

SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000011', true);
SELECT is(
  (telemetry.get_dashboard_metrics(30)->'overview'->>'online_now')::integer >= 1,
  true,
  'admin user receives online_now count from get_dashboard_metrics'
);
SELECT is(
  (telemetry.get_dashboard_metrics(30)->'overview'->>'pix_app_clicks_total')::integer >= 1,
  true,
  'admin user receives pix_app_clicks_total from get_dashboard_metrics'
);

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
