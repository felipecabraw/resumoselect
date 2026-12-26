-- ResumoSelect Announcements & Release Notices (Admin-published + public read)
-- Uses the existing telemetry schema and telemetry.is_current_user_admin() guard
-- so published notices are readable by both desktop app users and web students,
-- while creation, editing, and deletion are strictly restricted to verified admins.

create table if not exists telemetry.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  category text not null default 'aviso',
  version text,
  pinned boolean not null default false,
  published boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint telemetry_announcements_title_len check (length(btrim(title)) between 2 and 160),
  constraint telemetry_announcements_body_len check (length(btrim(body)) between 4 and 4000),
  constraint telemetry_announcements_category_valid check (
    category in ('atualizacao', 'aviso', 'novidade', 'manutencao')
  ),
  constraint telemetry_announcements_version_len check (
    version is null or length(btrim(version)) between 1 and 32
  )
);

create index if not exists telemetry_announcements_published_idx
  on telemetry.announcements (pinned desc, created_at desc)
  where published = true;

create index if not exists telemetry_announcements_created_by_idx
  on telemetry.announcements (created_by)
  where created_by is not null;

revoke all on table telemetry.announcements from public, anon, authenticated;
grant all on table telemetry.announcements to service_role;

alter table telemetry.announcements enable row level security;
alter table telemetry.announcements force row level security;

drop policy if exists telemetry_announcements_service_all on telemetry.announcements;
create policy telemetry_announcements_service_all on telemetry.announcements
  for all to service_role using (true) with check (true);

-- 1. Public RPC: check if the currently signed-in user is an administrator
create or replace function telemetry.check_is_admin()
returns boolean
language sql
stable
security definer
set search_path = telemetry, pg_temp
as $$
  select telemetry.is_current_user_admin();
$$;

revoke all on function telemetry.check_is_admin() from public, anon;
grant execute on function telemetry.check_is_admin() to authenticated, service_role;

-- 2. Public RPC: list published announcements for desktop app & web portal
create or replace function telemetry.list_published_announcements(p_limit integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = telemetry, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
begin
  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'title', a.title,
          'body', a.body,
          'category', a.category,
          'version', a.version,
          'pinned', a.pinned,
          'published', a.published,
          'created_at', a.created_at,
          'updated_at', a.updated_at
        )
        order by a.pinned desc, a.created_at desc
      )
      from (
        select id, title, body, category, version, pinned, published, created_at, updated_at
        from telemetry.announcements
        where published = true
        order by pinned desc, created_at desc
        limit v_limit
      ) a
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function telemetry.list_published_announcements(integer) from public;
grant execute on function telemetry.list_published_announcements(integer) to anon, authenticated, service_role;

-- 3. Admin RPC: list all announcements (published and drafts)
create or replace function telemetry.admin_list_announcements(p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = telemetry, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  if not telemetry.is_current_user_admin() then
    raise exception 'Acesso restrito ao administrador do ResumoSelect.' using errcode = '42501';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'title', a.title,
          'body', a.body,
          'category', a.category,
          'version', a.version,
          'pinned', a.pinned,
          'published', a.published,
          'created_at', a.created_at,
          'updated_at', a.updated_at
        )
        order by a.pinned desc, a.created_at desc
      )
      from (
        select id, title, body, category, version, pinned, published, created_at, updated_at
        from telemetry.announcements
        order by pinned desc, created_at desc
        limit v_limit
      ) a
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function telemetry.admin_list_announcements(integer) from public, anon;
grant execute on function telemetry.admin_list_announcements(integer) to authenticated, service_role;

-- 4. Admin RPC: create announcement
create or replace function telemetry.admin_create_announcement(
  p_title text,
  p_body text,
  p_category text default 'aviso',
  p_version text default null,
  p_pinned boolean default false,
  p_published boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = telemetry, pg_temp
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_category text := lower(btrim(coalesce(p_category, 'aviso')));
  v_version text := nullif(btrim(coalesce(p_version, '')), '');
  v_now timestamptz := clock_timestamp();
  v_row telemetry.announcements%rowtype;
begin
  if not telemetry.is_current_user_admin() then
    raise exception 'Acesso restrito ao administrador do ResumoSelect.' using errcode = '42501';
  end if;

  insert into telemetry.announcements (
    title,
    body,
    category,
    version,
    pinned,
    published,
    created_by,
    created_at,
    updated_at
  )
  values (
    v_title,
    v_body,
    v_category,
    v_version,
    coalesce(p_pinned, false),
    coalesce(p_published, true),
    auth.uid(),
    v_now,
    v_now
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'title', v_row.title,
    'body', v_row.body,
    'category', v_row.category,
    'version', v_row.version,
    'pinned', v_row.pinned,
    'published', v_row.published,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
end;
$$;

revoke all on function telemetry.admin_create_announcement(text, text, text, text, boolean, boolean) from public, anon;
grant execute on function telemetry.admin_create_announcement(text, text, text, text, boolean, boolean) to authenticated, service_role;

-- 5. Admin RPC: update announcement
create or replace function telemetry.admin_update_announcement(
  p_id uuid,
  p_title text,
  p_body text,
  p_category text default 'aviso',
  p_version text default null,
  p_pinned boolean default false,
  p_published boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = telemetry, pg_temp
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_category text := lower(btrim(coalesce(p_category, 'aviso')));
  v_version text := nullif(btrim(coalesce(p_version, '')), '');
  v_row telemetry.announcements%rowtype;
begin
  if not telemetry.is_current_user_admin() then
    raise exception 'Acesso restrito ao administrador do ResumoSelect.' using errcode = '42501';
  end if;

  update telemetry.announcements
     set title = v_title,
         body = v_body,
         category = v_category,
         version = v_version,
         pinned = coalesce(p_pinned, false),
         published = coalesce(p_published, true),
         updated_at = clock_timestamp()
   where id = p_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'Aviso não encontrado.' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'title', v_row.title,
    'body', v_row.body,
    'category', v_row.category,
    'version', v_row.version,
    'pinned', v_row.pinned,
    'published', v_row.published,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
end;
$$;

revoke all on function telemetry.admin_update_announcement(uuid, text, text, text, text, boolean, boolean) from public, anon;
grant execute on function telemetry.admin_update_announcement(uuid, text, text, text, text, boolean, boolean) to authenticated, service_role;

-- 6. Admin RPC: delete announcement
create or replace function telemetry.admin_delete_announcement(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = telemetry, pg_temp
as $$
declare
  v_deleted integer := 0;
begin
  if not telemetry.is_current_user_admin() then
    raise exception 'Acesso restrito ao administrador do ResumoSelect.' using errcode = '42501';
  end if;

  delete from telemetry.announcements where id = p_id;
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

revoke all on function telemetry.admin_delete_announcement(uuid) from public, anon;
grant execute on function telemetry.admin_delete_announcement(uuid) to authenticated, service_role;
