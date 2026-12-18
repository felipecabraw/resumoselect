-- ResumoSelect Cloud Sync foundation.
-- Stores user-owned folders, documents, revision history, and private image asset metadata
-- in an isolated `cloud_sync` schema with strict per-user RLS and optimistic concurrency.

create schema if not exists cloud_sync;

revoke all on schema cloud_sync from public, anon;
grant usage on schema cloud_sync to authenticated, service_role;

-- Keep PostgREST exposed schemas synchronized with commercial + cloud_sync.
alter role authenticator
  set pgrst.db_schemas = 'public, storage, graphql_public, commercial, cloud_sync';
notify pgrst, 'reload config';

alter default privileges for role postgres in schema cloud_sync
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema cloud_sync
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema cloud_sync
  revoke execute on functions from public, anon, authenticated;

-- 1. Folders
create table if not exists cloud_sync.folders (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  primary key (user_id, id),
  constraint cloud_sync_folders_id_len check (length(btrim(id)) between 1 and 128),
  constraint cloud_sync_folders_name_len check (length(btrim(name)) between 1 and 80),
  constraint cloud_sync_folders_revision_positive check (revision >= 1)
);

create index if not exists cloud_sync_folders_user_updated_idx
  on cloud_sync.folders (user_id, updated_at desc);

-- 2. Documents (includes synced trash via deleted_at)
create table if not exists cloud_sync.documents (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  folder_id text,
  content jsonb not null default '[]'::jsonb,
  revision bigint not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  primary key (user_id, id),
  constraint cloud_sync_documents_id_len check (length(btrim(id)) between 1 and 128),
  constraint cloud_sync_documents_title_len check (length(btrim(title)) between 1 and 240),
  constraint cloud_sync_documents_folder_id_len check (
    folder_id is null or length(btrim(folder_id)) between 1 and 128
  ),
  constraint cloud_sync_documents_content_array check (jsonb_typeof(content) = 'array'),
  constraint cloud_sync_documents_revision_positive check (revision >= 1)
);

create index if not exists cloud_sync_documents_user_updated_idx
  on cloud_sync.documents (user_id, updated_at desc);

-- 3. Recoverable revision history per document
create table if not exists cloud_sync.document_revisions (
  user_id uuid not null references auth.users(id) on delete cascade,
  document_id text not null,
  revision bigint not null,
  title text not null,
  folder_id text,
  content jsonb not null,
  saved_at timestamptz not null default clock_timestamp(),
  primary key (user_id, document_id, revision),
  foreign key (user_id, document_id)
    references cloud_sync.documents (user_id, id)
    on delete cascade,
  constraint cloud_sync_doc_revisions_content_array check (jsonb_typeof(content) = 'array'),
  constraint cloud_sync_doc_revisions_revision_positive check (revision >= 1)
);

create index if not exists cloud_sync_doc_revisions_lookup_idx
  on cloud_sync.document_revisions (user_id, document_id, revision desc);

-- 4. Private image/attachment metadata (content stored in private Storage bucket)
create table if not exists cloud_sync.assets (
  user_id uuid not null references auth.users(id) on delete cascade,
  hash text not null,
  storage_path text not null,
  mime_type text not null,
  byte_size integer not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, hash),
  constraint cloud_sync_assets_hash_sha256 check (hash ~ '^[0-9a-f]{64}$'),
  constraint cloud_sync_assets_mime_valid check (
    mime_type in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')
  ),
  constraint cloud_sync_assets_size_valid check (byte_size > 0 and byte_size <= 20971520),
  constraint cloud_sync_assets_path_len check (length(btrim(storage_path)) between 1 and 256)
);

-- Explicit table grants for authenticated users (RLS still enforces row ownership)
grant select, insert, update, delete on table cloud_sync.folders to authenticated;
grant select, insert, update, delete on table cloud_sync.documents to authenticated;
grant select, insert, delete on table cloud_sync.document_revisions to authenticated;
grant select, insert, delete on table cloud_sync.assets to authenticated;

-- Enable & force RLS on every table
alter table cloud_sync.folders enable row level security;
alter table cloud_sync.documents enable row level security;
alter table cloud_sync.document_revisions enable row level security;
alter table cloud_sync.assets enable row level security;

alter table cloud_sync.folders force row level security;
alter table cloud_sync.documents force row level security;
alter table cloud_sync.document_revisions force row level security;
alter table cloud_sync.assets force row level security;

-- Per-user RLS policies using (select auth.uid()) for optimal query planning
drop policy if exists "folders_owner_all" on cloud_sync.folders;
create policy "folders_owner_all"
  on cloud_sync.folders
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "documents_owner_all" on cloud_sync.documents;
create policy "documents_owner_all"
  on cloud_sync.documents
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "document_revisions_owner_select" on cloud_sync.document_revisions;
create policy "document_revisions_owner_select"
  on cloud_sync.document_revisions
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "document_revisions_owner_insert" on cloud_sync.document_revisions;
create policy "document_revisions_owner_insert"
  on cloud_sync.document_revisions
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "document_revisions_owner_delete" on cloud_sync.document_revisions;
create policy "document_revisions_owner_delete"
  on cloud_sync.document_revisions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "assets_owner_all" on cloud_sync.assets;
create policy "assets_owner_all"
  on cloud_sync.assets
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Optimistic concurrency RPC for documents: never silently overwrites newer server revisions.
create or replace function cloud_sync.upsert_document(
  p_id text,
  p_title text,
  p_folder_id text,
  p_content jsonb,
  p_created_at timestamptz,
  p_updated_at timestamptz,
  p_deleted_at timestamptz,
  p_expected_revision bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing cloud_sync.documents%rowtype;
  v_next_revision bigint;
  v_now timestamptz := clock_timestamp();
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  if p_expected_revision < 0 then
    raise exception 'invalid_expected_revision' using errcode = '22023';
  end if;

  select *
    into v_existing
    from cloud_sync.documents
   where user_id = v_user_id
     and id = p_id
   for update;

  if not found then
    if p_expected_revision <> 0 then
      return jsonb_build_object(
        'status', 'conflict',
        'reason', 'missing_on_server',
        'server_revision', 0
      );
    end if;

    v_next_revision := 1;
    insert into cloud_sync.documents (
      user_id, id, title, folder_id, content, revision, created_at, updated_at, deleted_at
    ) values (
      v_user_id,
      p_id,
      p_title,
      p_folder_id,
      p_content,
      v_next_revision,
      coalesce(p_created_at, v_now),
      coalesce(p_updated_at, v_now),
      p_deleted_at
    );

    insert into cloud_sync.document_revisions (
      user_id, document_id, revision, title, folder_id, content, saved_at
    ) values (
      v_user_id, p_id, v_next_revision, p_title, p_folder_id, p_content, v_now
    );

    return jsonb_build_object(
      'status', 'ok',
      'revision', v_next_revision,
      'updated_at', coalesce(p_updated_at, v_now)
    );
  end if;

  if v_existing.revision <> p_expected_revision then
    return jsonb_build_object(
      'status', 'conflict',
      'reason', 'revision_mismatch',
      'server_revision', v_existing.revision,
      'server_document', jsonb_build_object(
        'id', v_existing.id,
        'title', v_existing.title,
        'folder_id', v_existing.folder_id,
        'content', v_existing.content,
        'revision', v_existing.revision,
        'created_at', v_existing.created_at,
        'updated_at', v_existing.updated_at,
        'deleted_at', v_existing.deleted_at
      )
    );
  end if;

  v_next_revision := v_existing.revision + 1;

  update cloud_sync.documents
     set title = p_title,
         folder_id = p_folder_id,
         content = p_content,
         revision = v_next_revision,
         updated_at = greatest(coalesce(p_updated_at, v_now), v_existing.updated_at),
         deleted_at = p_deleted_at
   where user_id = v_user_id
     and id = p_id;

  insert into cloud_sync.document_revisions (
    user_id, document_id, revision, title, folder_id, content, saved_at
  ) values (
    v_user_id, p_id, v_next_revision, p_title, p_folder_id, p_content, v_now
  );

  -- Keep the latest 30 revisions per document to bound database storage.
  delete from cloud_sync.document_revisions
   where user_id = v_user_id
     and document_id = p_id
     and revision <= v_next_revision - 30;

  return jsonb_build_object(
    'status', 'ok',
    'revision', v_next_revision,
    'updated_at', greatest(coalesce(p_updated_at, v_now), v_existing.updated_at)
  );
end;
$$;

grant execute on function cloud_sync.upsert_document(
  text, text, text, jsonb, timestamptz, timestamptz, timestamptz, bigint
) to authenticated;

-- Optimistic concurrency RPC for folders.
create or replace function cloud_sync.upsert_folder(
  p_id text,
  p_name text,
  p_updated_at timestamptz,
  p_deleted_at timestamptz,
  p_expected_revision bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing cloud_sync.folders%rowtype;
  v_next_revision bigint;
  v_now timestamptz := clock_timestamp();
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select *
    into v_existing
    from cloud_sync.folders
   where user_id = v_user_id
     and id = p_id
   for update;

  if not found then
    v_next_revision := 1;
    insert into cloud_sync.folders (
      user_id, id, name, revision, updated_at, deleted_at
    ) values (
      v_user_id, p_id, p_name, v_next_revision, coalesce(p_updated_at, v_now), p_deleted_at
    );
    return jsonb_build_object('status', 'ok', 'revision', v_next_revision);
  end if;

  v_next_revision := v_existing.revision + 1;
  update cloud_sync.folders
     set name = p_name,
         revision = v_next_revision,
         updated_at = greatest(coalesce(p_updated_at, v_now), v_existing.updated_at),
         deleted_at = p_deleted_at
   where user_id = v_user_id
     and id = p_id;

  return jsonb_build_object('status', 'ok', 'revision', v_next_revision);
end;
$$;

grant execute on function cloud_sync.upsert_folder(
  text, text, timestamptz, timestamptz, bigint
) to authenticated;

-- 5. Private Storage bucket for document image assets
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'document-assets',
  'document-assets',
  false,
  20971520,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "document_assets_owner_select" on storage.objects;
create policy "document_assets_owner_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'document-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "document_assets_owner_insert" on storage.objects;
create policy "document_assets_owner_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'document-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "document_assets_owner_update" on storage.objects;
create policy "document_assets_owner_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'document-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'document-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "document_assets_owner_delete" on storage.objects;
create policy "document_assets_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'document-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
