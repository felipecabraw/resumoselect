-- Use STABLE now() instead of VOLATILE clock_timestamp() inside STABLE telemetry.get_dashboard_metrics.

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
  v_now timestamptz := now();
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
