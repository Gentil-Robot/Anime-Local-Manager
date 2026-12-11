-- REVIEW / PGLITE FIXTURE ONLY. Not an applied Supabase migration.
-- Create a dedicated login and review its privileges separately before any
-- deployment. No credentials, auth schema access or Data API exposure here.
create role alm_bff_runtime nologin noinherit nobypassrls;
create schema alm_bff_private;
revoke all on schema alm_bff_private from public, anon, authenticated, service_role;
grant usage on schema alm_bff_private to alm_bff_runtime;

create table alm_bff_private.session_records (
  session_hash text primary key check (session_hash ~ '^[a-f0-9]{64}$'),
  sealed text not null check (length(sealed) between 40 and 65536 and sealed ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  absolute_until bigint not null check (absolute_until > 0),
  idle_until bigint not null check (idle_until > 0 and idle_until <= absolute_until),
  revision integer not null default 0 check (revision >= 0),
  lease_id uuid,
  lease_until bigint,
  check ((lease_id is null and lease_until is null) or (lease_id is not null and lease_until is not null and lease_until > 0))
);
create index alm_bff_session_expiry on alm_bff_private.session_records (absolute_until);
create index alm_bff_session_idle on alm_bff_private.session_records (idle_until);
create index alm_bff_session_lease on alm_bff_private.session_records (lease_until) where lease_until is not null;
revoke all on table alm_bff_private.session_records from public, anon, authenticated, service_role;
alter table alm_bff_private.session_records enable row level security;
alter table alm_bff_private.session_records force row level security;
create policy alm_bff_runtime_only on alm_bff_private.session_records
  for all to alm_bff_runtime using (true) with check (true);
grant select,insert,update,delete on alm_bff_private.session_records to alm_bff_runtime;
