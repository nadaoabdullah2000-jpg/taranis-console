-- schema-48: link checks for Taranis's Peers (14 Dec 2026).
-- The peers Edge Function (route /check-links) fetches public links server-side (supabase/functions/peers/linkcheck.js)
-- and records one row per link here. Called from the console's "Check links" button (a signed-in console user) or by n8n
-- weekly (the ingest token). With Intelligence links are never fetched: the site needs a sign-in.
-- Writes: this table, and peer_sources.link_status / link_checked_at (columns made for this in schema-46). No other data changes.

create table if not exists public.peer_link_checks (
  url text primary key,
  status text not null check (status in ('ok', 'redirected', 'broken', 'blocked', 'error', 'skipped')),
  http_code int, final_url text, note text,
  checked_at timestamptz not null default now(),
  fail_count int not null default 0,          -- consecutive broken/error results; 0 after a good one
  first_failed_at timestamptz                  -- when the current run of failures began
);
alter table public.peer_link_checks enable row level security;
drop policy if exists console_read on public.peer_link_checks;
create policy console_read on public.peer_link_checks for select to authenticated using (public.is_console_user());
revoke insert, update, delete, truncate on public.peer_link_checks from anon, authenticated;

-- The links to check next: every public link used by a live peer or a source, never-checked first, then the oldest.
-- With p_since, only links not checked since then (so one full pass checks each link once).
create or replace function public.peers_link_targets(p_limit int default 60, p_only_failed boolean default false, p_since timestamptz default null)
returns table (url text, checked_at timestamptz)
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  with u as (
    select distinct btrim(p.url) as url from peers p where p.deleted_at is null and p.url ~* '^https?://'
    union select distinct btrim(s.url) from peer_sources s where s.url ~* '^https?://'
  )
  select u.url, c.checked_at from u left join peer_link_checks c on c.url = u.url
   where u.url !~* '^https?://([a-z0-9-]+\.)*withintelligence\.com([/:?#]|$)'
     and (not p_only_failed or c.status in ('broken', 'error', 'blocked', 'redirected'))
     and (p_since is null or c.checked_at is null or c.checked_at < p_since)
   order by c.checked_at nulls first, u.url
   limit greatest(1, least(coalesce(p_limit, 60), 200));
$$;

-- How many links are due: never checked, or not checked since p_since.
create or replace function public.peers_link_due(p_since timestamptz)
returns jsonb language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  with u as (
    select distinct btrim(p.url) as url from peers p where p.deleted_at is null and p.url ~* '^https?://'
    union select distinct btrim(s.url) from peer_sources s where s.url ~* '^https?://'
  ), pub as (select url from u where url !~* '^https?://([a-z0-9-]+\.)*withintelligence\.com([/:?#]|$)')
  select jsonb_build_object('links', (select count(*) from pub),
    'due', (select count(*) from pub left join peer_link_checks c using (url) where c.checked_at is null or c.checked_at < p_since));
$$;

-- Record results: p = [{url, status, http_code, final_url, note}]. Returns the number of rows recorded.
create or replace function public.peers_link_record(p jsonb)
returns int language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare n int;
begin
  insert into peer_link_checks as c (url, status, http_code, final_url, note, checked_at, fail_count, first_failed_at)
  select x ->> 'url', x ->> 'status', (x ->> 'http_code')::int, x ->> 'final_url', x ->> 'note', now(),
         case when x ->> 'status' in ('broken', 'error') then 1 else 0 end,
         case when x ->> 'status' in ('broken', 'error') then now() end
    from jsonb_array_elements(coalesce(p, '[]')) x
   where coalesce(x ->> 'url', '') <> '' and x ->> 'status' in ('ok', 'redirected', 'broken', 'blocked', 'error', 'skipped')
  on conflict (url) do update set status = excluded.status, http_code = excluded.http_code, final_url = excluded.final_url,
    note = excluded.note, checked_at = now(),
    fail_count = case when excluded.status in ('broken', 'error') then c.fail_count + 1 else 0 end,
    first_failed_at = case when excluded.status in ('broken', 'error') then coalesce(c.first_failed_at, now()) end;
  get diagnostics n = row_count;
  update peer_sources s set link_status = c.status, link_checked_at = c.checked_at
    from peer_link_checks c, jsonb_array_elements(coalesce(p, '[]')) x
   where c.url = x ->> 'url' and btrim(s.url) = c.url;
  return n;
end $$;

revoke all on function public.peers_link_targets(int, boolean, timestamptz), public.peers_link_due(timestamptz), public.peers_link_record(jsonb) from public, anon, authenticated;
grant execute on function public.peers_link_targets(int, boolean, timestamptz), public.peers_link_due(timestamptz), public.peers_link_record(jsonb) to service_role;
