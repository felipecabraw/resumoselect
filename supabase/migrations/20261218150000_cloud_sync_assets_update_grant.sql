-- Grant UPDATE on cloud_sync.assets to authenticated so upsert (INSERT ... ON CONFLICT DO UPDATE)
-- succeeds while RLS ("assets_owner_all") continues enforcing strict per-user ownership.
grant select, insert, update, delete on table cloud_sync.assets to authenticated;
