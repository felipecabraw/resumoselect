alter table commercial.profiles
  add column if not exists full_name text;

alter table commercial.profiles
  drop constraint if exists profiles_full_name_valid;
alter table commercial.profiles
  add constraint profiles_full_name_valid check (
    full_name is null
    or (
      full_name = btrim(full_name)
      and length(full_name) between 2 and 100
    )
  );

create or replace function commercial.sync_auth_user_profile()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, commercial
as $$
declare
  v_full_name text := nullif(
    btrim(
      pg_catalog.regexp_replace(
        coalesce(new.raw_user_meta_data ->> 'full_name', ''),
        '\s+',
        ' ',
        'g'
      )
    ),
    ''
  );
begin
  if v_full_name is not null and length(v_full_name) not between 2 and 100 then
    raise exception 'invalid_full_name' using errcode = '22023';
  end if;

  insert into commercial.profiles (user_id, full_name)
  values (new.id, v_full_name)
  on conflict (user_id) do update
    set full_name = coalesce(excluded.full_name, commercial.profiles.full_name),
        updated_at = clock_timestamp();

  return new;
end
$$;

revoke all on function commercial.sync_auth_user_profile() from public, anon, authenticated;

drop trigger if exists sync_commercial_profile_from_auth_user on auth.users;
create trigger sync_commercial_profile_from_auth_user
after insert or update of raw_user_meta_data on auth.users
for each row execute function commercial.sync_auth_user_profile();

update commercial.profiles as profile
set full_name = nullif(
      btrim(
        pg_catalog.regexp_replace(
          coalesce(auth_user.raw_user_meta_data ->> 'full_name', ''),
          '\s+',
          ' ',
          'g'
        )
      ),
      ''
    ),
    updated_at = clock_timestamp()
from auth.users as auth_user
where auth_user.id = profile.user_id
  and profile.full_name is null
  and length(
    btrim(
      pg_catalog.regexp_replace(
        coalesce(auth_user.raw_user_meta_data ->> 'full_name', ''),
        '\s+',
        ' ',
        'g'
      )
    )
  ) between 2 and 100;
