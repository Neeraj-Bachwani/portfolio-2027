-- THE_ARCHIVE — private admin access to THE_UNBUILT submissions.
--
-- Being signed in grants nothing: only users listed in public.archive_admins
-- (provisioned by hand, by user id) pass public.is_archivist(), and every policy
-- below requires it. The archive reads and writes as the signed-in user, so RLS
-- is the final gate even if application code were wrong. The secret key stays
-- confined to the public submit route.

-- ---------------------------------------------------------------- admins
create table public.archive_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.archive_admins enable row level security;
alter table public.archive_admins force row level security;
revoke all on table public.archive_admins from anon, authenticated;

create or replace function public.is_archivist()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.archive_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function public.is_archivist() from public, anon;
grant execute on function public.is_archivist() to authenticated, service_role;

-- ---------------------------------------------------------------- admin metadata
-- Lives on the row, so a purge removes notes and flags with the submission.
alter table public.unbuilt_submissions drop column status;
alter table public.unbuilt_submissions
  add column is_read      boolean not null default false,
  add column is_favourite boolean not null default false,
  add column note         text check (note is null or char_length(note) <= 4000),
  add column updated_at   timestamptz not null default now();

create or replace function public.unbuilt_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger unbuilt_submissions_touch before update on public.unbuilt_submissions
  for each row execute function public.unbuilt_touch();

-- The archivist may read, annotate (only these columns) and purge. Nothing else.
grant select, delete on table public.unbuilt_submissions to authenticated;
grant update (is_read, is_favourite, note) on table public.unbuilt_submissions to authenticated;

create policy archive_read on public.unbuilt_submissions
  for select to authenticated using ((select public.is_archivist()));
create policy archive_annotate on public.unbuilt_submissions
  for update to authenticated using ((select public.is_archivist())) with check ((select public.is_archivist()));
create policy archive_purge on public.unbuilt_submissions
  for delete to authenticated using ((select public.is_archivist()));

-- ---------------------------------------------------------------- search + counts
create extension if not exists pg_trgm with schema extensions;
create index unbuilt_submissions_body_trgm_idx on public.unbuilt_submissions
  using gin (body extensions.gin_trgm_ops);

-- Invoker rights: under RLS a non-archivist simply counts nothing.
create or replace function public.archive_stats()
returns table (total bigint, written bigint, sketches bigint, unread bigint, favourites bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*),
         count(*) filter (where body is not null),
         count(*) filter (where sketch_path is not null),
         count(*) filter (where not is_read),
         count(*) filter (where is_favourite)
  from public.unbuilt_submissions;
$$;
revoke all on function public.archive_stats() from public, anon;
grant execute on function public.archive_stats() to authenticated;

-- ---------------------------------------------------------------- sketches
-- The bucket stays private. The archivist may read (for short-lived signed URLs)
-- and delete; nobody may upload except the submit route's secret key.
create policy archive_sketch_read on storage.objects
  for select to authenticated using (bucket_id = 'unbuilt-sketches' and (select public.is_archivist()));
create policy archive_sketch_purge on storage.objects
  for delete to authenticated using (bucket_id = 'unbuilt-sketches' and (select public.is_archivist()));

-- ---------------------------------------------------------------- throttle scopes
-- Separate counters for submissions and archive sign-in attempts.
drop function public.unbuilt_take(text, integer, integer, integer);
create or replace function public.unbuilt_take(
  p_key text, p_limit integer, p_window_seconds integer, p_daily_cap integer, p_scope text default 'submit'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  d timestamptz := date_trunc('day', now(), 'UTC');
  mine integer;
  today integer;
begin
  if p_key !~ '^[0-9a-f]{32,64}$' or p_scope not in ('submit', 'login') then
    raise exception 'invalid throttle key';
  end if;

  delete from public.unbuilt_throttle where window_start < now() - interval '2 days';

  insert into public.unbuilt_throttle as t (key, window_start, hits) values (p_scope || ':' || p_key, w, 1)
    on conflict (key, window_start) do update set hits = t.hits + 1
    returning hits into mine;

  insert into public.unbuilt_throttle as t (key, window_start, hits) values ('day:' || p_scope, d, 1)
    on conflict (key, window_start) do update set hits = t.hits + 1
    returning hits into today;

  if mine > p_limit then return 'rate_limited'; end if;
  if today > p_daily_cap then return 'full'; end if;
  return 'ok';
end;
$$;
revoke all on function public.unbuilt_take(text, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public.unbuilt_take(text, integer, integer, integer, text) to service_role;

-- ---------------------------------------------------------------- keep the check off the public API
-- (applied as a follow-up: the advisor flagged public.is_archivist() as callable via /rest/v1/rpc)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create or replace function private.is_archivist()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.archive_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function private.is_archivist() from public, anon;
grant execute on function private.is_archivist() to authenticated, service_role;

alter policy archive_read on public.unbuilt_submissions using ((select private.is_archivist()));
alter policy archive_annotate on public.unbuilt_submissions using ((select private.is_archivist())) with check ((select private.is_archivist()));
alter policy archive_purge on public.unbuilt_submissions using ((select private.is_archivist()));
alter policy archive_sketch_read on storage.objects using (bucket_id = 'unbuilt-sketches' and (select private.is_archivist()));
alter policy archive_sketch_purge on storage.objects using (bucket_id = 'unbuilt-sketches' and (select private.is_archivist()));

drop function public.is_archivist();

-- ---------------------------------------------------------------- self check
-- A signed-in user may see only their own allowlist row, so the app can ask
-- "am I an archivist?" without any elevated key. Nobody can list the others.
grant select on table public.archive_admins to authenticated;
create policy archive_admins_self on public.archive_admins
  for select to authenticated using (user_id = (select auth.uid()));
