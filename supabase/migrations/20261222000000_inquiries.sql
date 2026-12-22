-- THE_OTHER_END // 04 — order slips (project, job, collaboration and general inquiries).
--
-- Same rules as THE_UNBUILT: visitors never talk to Supabase. The site's server
-- route (src/app/api/inquiry/route.ts) inserts with the secret key; anon is
-- denied everything; only an allowlisted archivist, signed in, may read,
-- annotate or delete. Unlike the notebook, these rows hold personal data (a
-- name, an address to answer to), so they live in a table of their own.
--
-- Additive: no existing table, row or policy is changed. One existing function,
-- unbuilt_take, is replaced by an identical copy that also accepts the scope 'inquiry'.

create table public.inquiries (
  id              uuid primary key default gen_random_uuid(),
  number          bigint generated always as identity unique,       -- the "No. 0007" on the stamp
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  idempotency_key uuid not null unique,                              -- one slip, one row, however many retries
  kind            text not null check (kind in ('project', 'job', 'collab', 'message')),
  name            text not null check (char_length(name) between 1 and 100),
  email           text not null check (char_length(email) between 5 and 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  company         text check (char_length(company) between 1 and 120),
  role            text check (char_length(role) between 1 and 140),
  project_type    text check (char_length(project_type) between 1 and 80),
  message         text not null check (char_length(message) between 1 and 4000),
  budget          text check (char_length(budget) between 1 and 40),
  timeline        text check (char_length(timeline) between 1 and 40),
  links           text check (char_length(links) between 1 and 1000),
  -- the archivist's side. "Read" and "archived" are facts of their own, so archiving a slip doesn't forget it was answered.
  is_read         boolean not null default false,
  is_archived     boolean not null default false,
  status          text not null default 'new' check (status in ('new', 'in_progress', 'replied', 'completed')),
  note            text check (char_length(note) <= 4000),
  -- when the email alert was accepted for delivery; null while it hasn't been
  notified_at     timestamptz,
  -- what the archive searches: everything the sender wrote, and the number on the stamp
  haystack        text generated always as (
    lpad(number::text, greatest(4, length(number::text)), '0') || ' ' || name || ' ' || email || ' ' || coalesce(company, '') || ' ' || coalesce(role, '') || ' ' ||
    coalesce(project_type, '') || ' ' || message || ' ' || coalesce(links, '')
  ) stored
);

comment on table public.inquiries is
  'Order slips from the contact form. Contains personal data. Inserted only by the site server (secret key).';

create index inquiries_open_idx on public.inquiries (is_archived, created_at desc);
create index inquiries_haystack_trgm_idx on public.inquiries using gin (haystack extensions.gin_trgm_ops);

create trigger inquiries_touch before update on public.inquiries
  for each row execute function public.unbuilt_touch();

-- ---------------------------------------------------------------- access
alter table public.inquiries enable row level security;
alter table public.inquiries force row level security;
revoke all on table public.inquiries from anon, authenticated, service_role;
revoke all on sequence public.inquiries_number_seq from anon, authenticated;

-- The site server can add a slip, look one up and record that its alert went out. It can't rewrite or delete one.
grant select, insert on table public.inquiries to service_role;
grant update (notified_at) on table public.inquiries to service_role;
grant select, delete on table public.inquiries to authenticated;
grant update (is_read, is_archived, status, note) on table public.inquiries to authenticated;

create policy inquiries_read on public.inquiries
  for select to authenticated using ((select private.is_archivist()));
create policy inquiries_annotate on public.inquiries
  for update to authenticated using ((select private.is_archivist())) with check ((select private.is_archivist()));
create policy inquiries_purge on public.inquiries
  for delete to authenticated using ((select private.is_archivist()));

-- ---------------------------------------------------------------- counts
-- Invoker rights: under RLS a non-archivist simply counts nothing.
create or replace function public.inquiry_stats()
returns table (total bigint, unread bigint, open bigint, replied bigint, archived bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*) filter (where not is_archived),
         count(*) filter (where not is_archived and not is_read),
         count(*) filter (where not is_archived and status in ('new', 'in_progress')),
         count(*) filter (where not is_archived and status = 'replied'),
         count(*) filter (where is_archived)
  from public.inquiries;
$$;
revoke all on function public.inquiry_stats() from public, anon;
grant execute on function public.inquiry_stats() to authenticated;

-- ---------------------------------------------------------------- throttle scope
-- Identical to the version in 20261220010000_the_archive.sql, plus 'inquiry'.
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
  if p_key !~ '^[0-9a-f]{32,64}$' or p_scope not in ('submit', 'login', 'inquiry') then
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
