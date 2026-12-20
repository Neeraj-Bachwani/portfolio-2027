-- THE_UNBUILT // 02 — anonymous idea archive.
--
-- Visitors never talk to Supabase directly. The site's server route
-- (src/app/api/unbuilt/route.ts) writes with the secret key; every public role
-- is denied everything. THE_ARCHIVE (a future private dashboard) will read
-- through Supabase Auth with its own narrowly scoped policy.

-- ---------------------------------------------------------------- submissions
create table public.unbuilt_submissions (
  id              uuid primary key default gen_random_uuid(),
  number          bigint generated always as identity unique,      -- the "No. 0042" on the stamp
  created_at      timestamptz not null default now(),
  body            text check (body is null or char_length(body) between 1 and 1000),
  sketch_path     text unique check (sketch_path is null or sketch_path ~ '^[0-9a-f-]{36}\.webp$'),
  sketch_width    integer check (sketch_width is null or sketch_width between 1 and 2000),
  sketch_height   integer check (sketch_height is null or sketch_height between 1 and 3000),
  prompt          text check (prompt is null or char_length(prompt) <= 200),  -- the inspiration question shown
  idempotency_key uuid not null unique,                             -- one draft, one row, however many retries
  status          text not null default 'new' check (status in ('new', 'reviewed', 'hidden')),  -- for THE_ARCHIVE
  constraint unbuilt_has_content check (body is not null or sketch_path is not null),
  constraint unbuilt_sketch_dims check ((sketch_path is null) = (sketch_width is null) and (sketch_path is null) = (sketch_height is null))
);

comment on table public.unbuilt_submissions is
  'THE_UNBUILT anonymous ideas. No personal data. Written only by the site server (secret key).';

create index unbuilt_submissions_created_at_idx on public.unbuilt_submissions (created_at desc);

alter table public.unbuilt_submissions enable row level security;
alter table public.unbuilt_submissions force row level security;
-- No policies: anon and authenticated get nothing. Belt and braces: no grants either.
revoke all on table public.unbuilt_submissions from anon, authenticated;
revoke all on sequence public.unbuilt_submissions_number_seq from anon, authenticated;

-- ---------------------------------------------------------------- rate limiting
-- Fixed windows keyed by an HMAC of the visitor's IP (never the IP itself).
-- Rows are short-lived; the take function prunes expired windows as it goes.
create table public.unbuilt_throttle (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (key, window_start)
);

alter table public.unbuilt_throttle enable row level security;
alter table public.unbuilt_throttle force row level security;
revoke all on table public.unbuilt_throttle from anon, authenticated;

-- Atomically counts one hit for the key and today's global total.
-- Returns 'ok', 'rate_limited' or 'full'. Only the server may call it.
create or replace function public.unbuilt_take(p_key text, p_limit integer, p_window_seconds integer, p_daily_cap integer)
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
  if p_key !~ '^[0-9a-f]{32,64}$' then
    raise exception 'invalid throttle key';
  end if;

  delete from public.unbuilt_throttle where window_start < now() - interval '2 days';

  insert into public.unbuilt_throttle as t (key, window_start, hits) values (p_key, w, 1)
    on conflict (key, window_start) do update set hits = t.hits + 1
    returning hits into mine;

  insert into public.unbuilt_throttle as t (key, window_start, hits) values ('day', d, 1)
    on conflict (key, window_start) do update set hits = t.hits + 1
    returning hits into today;

  if mine > p_limit then return 'rate_limited'; end if;
  if today > p_daily_cap then return 'full'; end if;
  return 'ok';
end;
$$;

revoke all on function public.unbuilt_take(text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.unbuilt_take(text, integer, integer, integer) to service_role;

-- ---------------------------------------------------------------- sketches
-- Private bucket: lossless WebP only, small files. No storage policies, so only
-- the secret key can read or write; THE_ARCHIVE will use short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('unbuilt-sketches', 'unbuilt-sketches', false, 524288, array['image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
