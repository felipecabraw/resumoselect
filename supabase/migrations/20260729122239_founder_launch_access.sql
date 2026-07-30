-- Access states are added in a dedicated migration because PostgreSQL only
-- permits newly-added enum values to be used after the ALTER TYPE transaction
-- has committed.

alter type commercial.access_state add value if not exists 'founder';
alter type commercial.access_state add value if not exists 'launch_free';
