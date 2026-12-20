BEGIN;
SELECT plan(14);

SELECT has_schema('cloud_sync', 'cloud_sync schema exists');
SELECT has_table('cloud_sync', 'folders', 'cloud_sync.folders table exists');
SELECT has_table('cloud_sync', 'documents', 'cloud_sync.documents table exists');
SELECT has_table('cloud_sync', 'document_revisions', 'cloud_sync.document_revisions table exists');
SELECT has_table('cloud_sync', 'assets', 'cloud_sync.assets table exists');

SELECT ok(
  (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'cloud_sync.folders'::regclass),
  'cloud_sync.folders enforces RLS'
);
SELECT ok(
  (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'cloud_sync.documents'::regclass),
  'cloud_sync.documents enforces RLS'
);
SELECT ok(
  (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'cloud_sync.document_revisions'::regclass),
  'cloud_sync.document_revisions enforces RLS'
);
SELECT ok(
  (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'cloud_sync.assets'::regclass),
  'cloud_sync.assets enforces RLS'
);

SELECT ok(
  has_table_privilege('authenticated', 'cloud_sync.assets', 'SELECT')
  AND has_table_privilege('authenticated', 'cloud_sync.assets', 'INSERT')
  AND has_table_privilege('authenticated', 'cloud_sync.assets', 'UPDATE')
  AND has_table_privilege('authenticated', 'cloud_sync.assets', 'DELETE'),
  'authenticated can SELECT, INSERT, UPDATE, and DELETE on cloud_sync.assets'
);

SELECT ok(
  NOT has_schema_privilege('anon', 'cloud_sync', 'USAGE'),
  'anon has no USAGE privilege on cloud_sync schema'
);

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (
  '20000000-0000-0000-0000-000000000001',
  'cloud-sync-test@example.invalid',
  clock_timestamp()
);

SELECT set_config(
  'request.jwt.claim.sub',
  '20000000-0000-0000-0000-000000000001',
  true
);

SELECT is(
  cloud_sync.upsert_folder(
    'folder-1',
    'Direito Constitucional',
    clock_timestamp(),
    NULL,
    0
  )->>'status',
  'ok',
  'upsert_folder inserts a new folder for the signed-in user'
);

SELECT is(
  cloud_sync.upsert_document(
    'doc-1',
    'Resumo de Teste',
    'folder-1',
    '[]'::jsonb,
    clock_timestamp(),
    clock_timestamp(),
    NULL,
    0
  )->>'status',
  'ok',
  'upsert_document inserts revision 1 for the signed-in user'
);

SELECT is(
  cloud_sync.upsert_document(
    'doc-1',
    'Resumo Conflitante',
    'folder-1',
    '[]'::jsonb,
    clock_timestamp(),
    clock_timestamp(),
    NULL,
    0
  )->>'status',
  'conflict',
  'upsert_document detects optimistic revision conflict instead of silently overwriting'
);

SELECT * FROM finish();
ROLLBACK;
