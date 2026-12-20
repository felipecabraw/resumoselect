-- ResumoSelect Privacy-First Telemetry & SaaS Metrics schema.
-- Collects strictly anonymous product telemetry (random install_id UUID, app version,
-- active heartbeats, and allowlisted feature/conversion events) without PII, document
-- content, or IP addresses. Dashboard reads are restricted to explicit admin accounts.

create schema if not exists telemetry;

revoke all on schema telemetry from public;
grant usage on schema telemetry to anon, authenticated, service_role;

-- Keep PostgREST exposed schemas synchronized.
alter role authenticator
  set pgrst.db_schemas = 'public, storage, graphql_public, commercial, cloud_sync, telemetry';
notify pgrst, 'reload config';

alter default privileges for role postgres in schema telemetry
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema telemetry
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema telemetry
  revoke execute on functions from public, anon, authenticated;

-- 1. Explicit dashboard administrators (referenced by auth.users email, case-insensitive)
create table if not exists telemetry.admins (
  email text primary key,
  created_at timestamptz not null default clock_timestamp(),
  constraint telemetry_admins_email_lowercase check (email = lower(btrim(email)) and length(email) between 5 and 254)
);

insert into telemetry.admins (email)
values ('felipecabraw@gmail.com')
on conflict (email) do nothing;

-- 2. Anonymous desktop installations (one row per local random install_id UUID)
create table if not exists telemetry.installations (
  install_id uuid primary key,
  app_version text not null,
  platform text not null default 'windows',
  is_cloud_linked boolean not null default false,
  first_seen_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  heartbeat_count bigint not null default 1,
  total_session_seconds bigint not null default 0,
  constraint telemetry_installations_version_len check (length(btrim(app_version)) between 1 and 32),
  constraint telemetry_installations_platform_valid check (platform in ('windows', 'macos', 'linux', 'web')),
  constraint telemetry_installations_heartbeats_pos check (heartbeat_count >= 1),
  constraint telemetry_installations_session_nonneg check (total_session_seconds >= 0)
);

create index if not exists telemetry_installations_last_seen_idx
  on telemetry.installations (last_seen_at desc);

create index if not exists telemetry_installations_first_seen_idx
  on telemetry.installations (first_seen_at desc);

-- 3. Deduplicated daily active installation ledger (fast DAU / WAU / MAU / D1 / D7 retention)
create table if not exists telemetry.daily_activity (
  activity_date date not null,
  install_id uuid not null references telemetry.installations (install_id) on delete cascade,
  app_version text not null,
  is_cloud_linked boolean not null default false,
  primary key (activity_date, install_id),
  constraint telemetry_daily_activity_version_len check (length(btrim(app_version)) between 1 and 32)
);

create index if not exists telemetry_daily_activity_install_date_idx
  on telemetry.daily_activity (install_id, activity_date desc);

-- 4. Allowlisted anonymous product & conversion events (desktop + landing page)
create table if not exists telemetry.events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default clock_timestamp(),
  event_name text not null,
  source text not null,
  install_id uuid,
  app_version text,
  metadata jsonb not null default '{}'::jsonb,
  constraint telemetry_events_source_valid check (source in ('desktop', 'web')),
  constraint telemetry_events_name_valid check (
    event_name in (
      'app_open',
      'pix_button_click',
      'pix_key_copy',
      'pix_brcode_copy',
      'capture_text',
      'capture_image',
      'capture_topic',
      'ocr_used',
      'export_docx',
      'export_pdf',
      'export_portable',
      'backup_restore',
      'cloud_login_success',
      'support_ticket_click',
      'support_email_click',
      'update_installed',
      'web_page_view',
      'web_download_click',
      'web_pix_key_copy',
      'web_pix_brcode_copy',
      'web_video_play'
    )
  ),
  constraint telemetry_events_version_len check (
    app_version is null or length(btrim(app_version)) between 1 and 32
  ),
  constraint telemetry_events_metadata_object check (
    jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 512
  )
);

create index if not exists telemetry_events_created_idx
  on telemetry.events (created_at desc);

create index if not exists telemetry_events_name_created_idx
  on telemetry.events (event_name, created_at desc);

create index if not exists telemetry_events_install_idx
  on telemetry.events (install_id, created_at desc)
  where install_id is not null;

-- Lock down direct table access: only service_role (and SECURITY DEFINER RPCs) touch tables.
revoke all on table telemetry.admins from public, anon, authenticated;
revoke all on table telemetry.installations from public, anon, authenticated;
revoke all on table telemetry.daily_activity from public, anon, authenticated;
revoke all on table telemetry.events from public, anon, authenticated;
revoke all on sequence telemetry.events_id_seq from public, anon, authenticated;

grant all on table telemetry.admins to service_role;
grant all on table telemetry.installations to service_role;
grant all on table telemetry.daily_activity to service_role;
grant all on table telemetry.events to service_role;
grant usage, select on sequence telemetry.events_id_seq to service_role;

alter table telemetry.admins enable row level security;
alter table telemetry.admins force row level security;
alter table telemetry.installations enable row level security;
alter table telemetry.installations force row level security;
alter table telemetry.daily_activity enable row level security;
alter table telemetry.daily_activity force row level security;
alter table telemetry.events enable row level security;
alter table telemetry.events force row level security;

drop policy if exists telemetry_admins_service_all on telemetry.admins;
create policy telemetry_admins_service_all on telemetry.admins
  for all to service_role using (true) with check (true);

drop policy if exists telemetry_installations_service_all on telemetry.installations;
create policy telemetry_installations_service_all on telemetry.installations
  for all to service_role using (true) with check (true);

drop policy if exists telemetry_daily_activity_service_all on telemetry.daily_activity;
create policy telemetry_daily_activity_service_all on telemetry.daily_activity
  for all to service_role using (true) with check (true);

drop policy if exists telemetry_events_service_all on telemetry.events;
create policy telemetry_events_service_all on telemetry.events
  for all to service_role using (true) with check (true);

-- 5. RPC: Record anonymous desktop heartbeat (updates online presence & daily activity)
create or replace function telemetry.record_heartbeat(
  p_install_id uuid,
  p_app_version text,
  p_platform text default 'windows',
  p_is_cloud_linked boolean default false,
  p_session_delta_seconds integer default 0
)
returns void
language plpgsql
security definer
set search_path = telemetry, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_today date := (v_now at time zone 'America/Sao_Paulo')::date;
  v_version text := left(btrim(coalesce(p_app_version, 'unknown')), 32);
  v_platform text := case
    when lower(btrim(coalesce(p_platform, 'windows'))) in ('windows', 'macos', 'linux', 'web')
      then lower(btrim(coalesce(p_platform, 'windows')))
    else 'windows'
  end;
  v_delta integer := greatest(0, least(coalesce(p_session_delta_seconds, 0), 600));
begin
  if p_install_id is null then
    raise exception 'install_id_required' using errcode = '22023';
  end if;

  if length(v_version) = 0 then
    v_version := 'unknown';
  end if;

  insert into telemetry.installations (
    install_id,
    app_version,
    platform,
    is_cloud_linked,
    first_seen_at,
    last_seen_at,
    heartbeat_count,
    total_session_seconds
  )
  values (
    p_install_id,
    v_version,
    v_platform,
    coalesce(p_is_cloud_linked, false),
    v_now,
    v_now,
    1,
    v_delta
  )
  on conflict (install_id) do update
  set
    app_version = excluded.app_version,
    platform = excluded.platform,
    is_cloud_linked = excluded.is_cloud_linked,
    last_seen_at = v_now,
    heartbeat_count = telemetry.installations.heartbeat_count + 1,
    total_session_seconds = telemetry.installations.total_session_seconds + v_delta;

  insert into telemetry.daily_activity (
    activity_date,
    install_id,
    app_version,
    is_cloud_linked
  )
  values (
    v_today,
    p_install_id,
    v_version,
    coalesce(p_is_cloud_linked, false)
  )
  on conflict (activity_date, install_id) do update
  set
    app_version = excluded.app_version,
    is_cloud_linked = telemetry.daily_activity.is_cloud_linked or excluded.is_cloud_linked;
end;
$$;

revoke all on function telemetry.record_heartbeat(uuid, text, text, boolean, integer) from public;
grant execute on function telemetry.record_heartbeat(uuid, text, text, boolean, integer) to anon, authenticated, service_role;

-- 6. RPC: Record allowlisted anonymous product or landing event
create or replace function telemetry.record_event(
  p_event_name text,
  p_source text,
  p_install_id uuid default null,
  p_app_version text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = telemetry, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_today date := (v_now at time zone 'America/Sao_Paulo')::date;
  v_event text := btrim(coalesce(p_event_name, ''));
  v_source text := lower(btrim(coalesce(p_source, '')));
  v_version text := nullif(left(btrim(coalesce(p_app_version, '')), 32), '');
  v_meta jsonb := case
    when p_metadata is not null and jsonb_typeof(p_metadata) = 'object' and octet_length(p_metadata::text) <= 512
      then p_metadata
    else '{}'::jsonb
  end;
begin
  if v_source not in ('desktop', 'web') then
    raise exception 'invalid_telemetry_source' using errcode = '22023';
  end if;

  if v_source = 'desktop' and p_install_id is not null then
    insert into telemetry.installations (
      install_id,
      app_version,
      platform,
      first_seen_at,
      last_seen_at
    )
    values (
      p_install_id,
      coalesce(v_version, 'unknown'),
      'windows',
      v_now,
      v_now
    )
    on conflict (install_id) do update
    set
      app_version = coalesce(v_version, telemetry.installations.app_version),
      last_seen_at = v_now;

    insert into telemetry.daily_activity (
      activity_date,
      install_id,
      app_version
    )
    values (
      v_today,
      p_install_id,
      coalesce(v_version, 'unknown')
    )
    on conflict (activity_date, install_id) do update
    set app_version = excluded.app_version;
  end if;

  insert into telemetry.events (
    created_at,
    event_name,
    source,
    install_id,
    app_version,
    metadata
  )
  values (
    v_now,
    v_event,
    v_source,
    p_install_id,
    v_version,
    v_meta
  );
end;
$$;

revoke all on function telemetry.record_event(text, text, uuid, text, jsonb) from public;
grant execute on function telemetry.record_event(text, text, uuid, text, jsonb) to anon, authenticated, service_role;

-- 7. Helper: verify whether the signed-in user is a telemetry admin
create or replace function telemetry.is_current_user_admin()
returns boolean
language plpgsql
stable
security definer
set search_path = telemetry, auth, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    return false;
  end if;

  select lower(btrim(u.email))
    into v_email
    from auth.users u
   where u.id = v_uid
     and u.email_confirmed_at is not null;

  if v_email is null then
    return false;
  end if;

  return exists (
    select 1 from telemetry.admins a where a.email = v_email
  );
end;
$$;

revoke all on function telemetry.is_current_user_admin() from public, anon;
grant execute on function telemetry.is_current_user_admin() to authenticated, service_role;

-- 8. Admin-only RPC: aggregated SaaS / Open-Source / Freemium dashboard snapshot
create or replace function telemetry.get_dashboard_metrics(
  p_days integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = telemetry, cloud_sync, auth, pg_temp
as $$
declare
  v_days integer := greatest(7, least(coalesce(p_days, 30), 90));
  v_now timestamptz := clock_timestamp();
  v_today date := (v_now at time zone 'America/Sao_Paulo')::date;
  v_start_date date := v_today - (v_days - 1);
  v_online_now bigint;
  v_online_15m bigint;
  v_total_installs bigint;
  v_dau bigint;
  v_wau bigint;
  v_mau bigint;
  v_new_24h bigint;
  v_new_7d bigint;
  v_new_30d bigint;
  v_cloud_linked_installs bigint;
  v_cloud_accounts_total bigint;
  v_synced_documents_total bigint;
  v_avg_session_minutes numeric;
  v_pix_app_clicks_total bigint;
  v_pix_app_clicks_window bigint;
  v_pix_app_unique_window bigint;
  v_pix_copies_total bigint;
  v_pix_copies_window bigint;
  v_web_visits_window bigint;
  v_web_download_clicks_total bigint;
  v_web_download_clicks_window bigint;
  v_activated_window bigint;
  v_d1_eligible bigint;
  v_d1_retained bigint;
  v_d7_eligible bigint;
  v_d7_retained bigint;
  v_daily_series jsonb;
  v_versions jsonb;
  v_features jsonb;
  v_recent_events jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not telemetry.is_current_user_admin() then
    raise exception 'Acesso restrito ao administrador do ResumoSelect.'
      using errcode = '42501';
  end if;

  select
    count(*) filter (where last_seen_at >= v_now - interval '5 minutes'),
    count(*) filter (where last_seen_at >= v_now - interval '15 minutes'),
    count(*),
    count(*) filter (where first_seen_at >= v_now - interval '24 hours'),
    count(*) filter (where first_seen_at >= v_now - interval '7 days'),
    count(*) filter (where first_seen_at >= v_now - interval '30 days'),
    count(*) filter (where is_cloud_linked),
    coalesce(round(avg(nullif(total_session_seconds, 0)) / 60.0, 1), 0)
  into
    v_online_now,
    v_online_15m,
    v_total_installs,
    v_new_24h,
    v_new_7d,
    v_new_30d,
    v_cloud_linked_installs,
    v_avg_session_minutes
  from telemetry.installations;

  select
    count(distinct install_id) filter (where activity_date = v_today),
    count(distinct install_id) filter (where activity_date >= v_today - 6),
    count(distinct install_id) filter (where activity_date >= v_today - 29)
  into v_dau, v_wau, v_mau
  from telemetry.daily_activity
  where activity_date >= v_today - 29;

  select count(*) into v_cloud_accounts_total
  from auth.users
  where email_confirmed_at is not null;

  select count(*) into v_synced_documents_total
  from cloud_sync.documents
  where deleted_at is null;

  select
    count(*) filter (where event_name = 'pix_button_click' and source = 'desktop'),
    count(*) filter (where event_name = 'pix_button_click' and source = 'desktop' and created_at >= v_now - make_interval(days => v_days)),
    count(distinct install_id) filter (where event_name = 'pix_button_click' and source = 'desktop' and created_at >= v_now - make_interval(days => v_days)),
    count(*) filter (where event_name in ('pix_key_copy', 'pix_brcode_copy', 'web_pix_key_copy', 'web_pix_brcode_copy')),
    count(*) filter (where event_name in ('pix_key_copy', 'pix_brcode_copy', 'web_pix_key_copy', 'web_pix_brcode_copy') and created_at >= v_now - make_interval(days => v_days)),
    count(*) filter (where event_name = 'web_page_view' and created_at >= v_now - make_interval(days => v_days)),
    count(*) filter (where event_name = 'web_download_click'),
    count(*) filter (where event_name = 'web_download_click' and created_at >= v_now - make_interval(days => v_days)),
    count(distinct install_id) filter (
      where source = 'desktop'
        and install_id is not null
        and created_at >= v_now - make_interval(days => v_days)
        and event_name in ('capture_text', 'capture_image', 'capture_topic', 'ocr_used', 'export_docx', 'export_pdf', 'export_portable')
    )
  into
    v_pix_app_clicks_total,
    v_pix_app_clicks_window,
    v_pix_app_unique_window,
    v_pix_copies_total,
    v_pix_copies_window,
    v_web_visits_window,
    v_web_download_clicks_total,
    v_web_download_clicks_window,
    v_activated_window
  from telemetry.events;

  -- D1 & D7 retention cohorts (installs whose first_seen_at is old enough to be measured)
  with cohorts as (
    select
      i.install_id,
      (i.first_seen_at at time zone 'America/Sao_Paulo')::date as cohort_date
    from telemetry.installations i
    where i.first_seen_at >= v_now - interval '60 days'
  )
  select
    count(*) filter (where c.cohort_date <= v_today - 1),
    count(*) filter (
      where c.cohort_date <= v_today - 1
        and exists (
          select 1 from telemetry.daily_activity da
          where da.install_id = c.install_id
            and da.activity_date >= c.cohort_date + 1
        )
    ),
    count(*) filter (where c.cohort_date <= v_today - 7),
    count(*) filter (
      where c.cohort_date <= v_today - 7
        and exists (
          select 1 from telemetry.daily_activity da
          where da.install_id = c.install_id
            and da.activity_date >= c.cohort_date + 7
        )
    )
  into v_d1_eligible, v_d1_retained, v_d7_eligible, v_d7_retained
  from cohorts c;

  -- Daily time series
  select coalesce(jsonb_agg(row_to_json(day_row) order by day_row.date), '[]'::jsonb)
  into v_daily_series
  from (
    select
      gs.d::date as date,
      coalesce((select count(distinct da.install_id) from telemetry.daily_activity da where da.activity_date = gs.d::date), 0) as dau,
      coalesce((select count(*) from telemetry.installations i where (i.first_seen_at at time zone 'America/Sao_Paulo')::date = gs.d::date), 0) as new_installs,
      coalesce((select count(*) from telemetry.events e where e.event_name = 'pix_button_click' and (e.created_at at time zone 'America/Sao_Paulo')::date = gs.d::date), 0) as pix_clicks,
      coalesce((select count(*) from telemetry.events e where e.event_name = 'web_download_click' and (e.created_at at time zone 'America/Sao_Paulo')::date = gs.d::date), 0) as web_downloads
    from generate_series(v_start_date, v_today, interval '1 day') as gs(d)
  ) as day_row;

  -- Installed version distribution
  select coalesce(jsonb_agg(row_to_json(ver_row) order by ver_row.active_30d desc, ver_row.installations desc), '[]'::jsonb)
  into v_versions
  from (
    select
      i.app_version as version,
      count(*) as installations,
      count(*) filter (where i.last_seen_at >= v_now - interval '30 days') as active_30d,
      coalesce(round(count(*) * 100.0 / nullif(v_total_installs, 0), 1), 0) as share_pct
    from telemetry.installations i
    group by i.app_version
    limit 12
  ) as ver_row;

  -- Feature adoption (crucial for future Freemium packaging)
  select coalesce(jsonb_agg(row_to_json(feat_row) order by feat_row.total_events desc), '[]'::jsonb)
  into v_features
  from (
    select
      e.event_name,
      count(*) as total_events,
      count(distinct e.install_id) as unique_installs,
      coalesce(round(count(distinct e.install_id) * 100.0 / nullif(v_mau, 0), 1), 0) as adoption_pct
    from telemetry.events e
    where e.source = 'desktop'
      and e.created_at >= v_now - make_interval(days => v_days)
      and e.event_name in (
        'capture_text',
        'capture_image',
        'capture_topic',
        'ocr_used',
        'export_docx',
        'export_pdf',
        'export_portable',
        'backup_restore',
        'cloud_login_success',
        'pix_button_click',
        'support_ticket_click'
      )
    group by e.event_name
  ) as feat_row;

  -- Recent anonymized activity stream
  select coalesce(jsonb_agg(row_to_json(ev_row)), '[]'::jsonb)
  into v_recent_events
  from (
    select
      e.event_name,
      e.source,
      e.app_version,
      e.created_at
    from telemetry.events e
    order by e.created_at desc
    limit 25
  ) as ev_row;

  return jsonb_build_object(
    'generated_at', v_now,
    'window_days', v_days,
    'overview', jsonb_build_object(
      'online_now', v_online_now,
      'online_15m', v_online_15m,
      'total_installations', v_total_installs,
      'dau', v_dau,
      'wau', v_wau,
      'mau', v_mau,
      'stickiness_pct', coalesce(round(v_dau * 100.0 / nullif(v_mau, 0), 1), 0),
      'new_installs_24h', v_new_24h,
      'new_installs_7d', v_new_7d,
      'new_installs_30d', v_new_30d,
      'cloud_linked_installations', v_cloud_linked_installs,
      'cloud_adoption_pct', coalesce(round(v_cloud_linked_installs * 100.0 / nullif(v_total_installs, 0), 1), 0),
      'cloud_accounts_total', v_cloud_accounts_total,
      'synced_documents_total', v_synced_documents_total,
      'avg_session_minutes', v_avg_session_minutes,
      'pix_app_clicks_total', v_pix_app_clicks_total,
      'pix_app_clicks_window', v_pix_app_clicks_window,
      'pix_app_unique_window', v_pix_app_unique_window,
      'pix_copies_total', v_pix_copies_total,
      'pix_copies_window', v_pix_copies_window,
      'pix_intent_rate_pct', coalesce(round(v_pix_app_unique_window * 100.0 / nullif(v_mau, 0), 1), 0),
      'web_visits_window', v_web_visits_window,
      'web_download_clicks_total', v_web_download_clicks_total,
      'web_download_clicks_window', v_web_download_clicks_window
    ),
    'retention', jsonb_build_object(
      'd1_eligible', v_d1_eligible,
      'd1_retained', v_d1_retained,
      'd1_pct', coalesce(round(v_d1_retained * 100.0 / nullif(v_d1_eligible, 0), 1), 0),
      'd7_eligible', v_d7_eligible,
      'd7_retained', v_d7_retained,
      'd7_pct', coalesce(round(v_d7_retained * 100.0 / nullif(v_d7_eligible, 0), 1), 0)
    ),
    'funnel', jsonb_build_object(
      'web_visits', v_web_visits_window,
      'web_download_clicks', v_web_download_clicks_window,
      'new_installations', v_new_30d,
      'activated_installations', v_activated_window,
      'cloud_linked', v_cloud_linked_installs,
      'pix_clicked', v_pix_app_unique_window
    ),
    'daily_series', v_daily_series,
    'versions', v_versions,
    'features', v_features,
    'recent_events', v_recent_events
  );
end;
$$;

revoke all on function telemetry.get_dashboard_metrics(integer) from public, anon;
grant execute on function telemetry.get_dashboard_metrics(integer) to authenticated, service_role;
