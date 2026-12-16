-- schema-51: monthly returns of share classes (16 Dec 2026). Peers objects only. Needs schema-46 (peer_share_classes).
-- A share class keeps its own monthly returns, apart from its fund's (peer_metrics_history, metric 'month'): one figure per
-- class and month, as a decimal (0.012 = +1.2%), with where it came from. A month that already has a figure is never
-- replaced by a load: a different figure is listed for a person instead. Console users read; only the service role and
-- database owner write (loads run as approved SQL, logged in peer_import_runs through run_id).
--
-- UNDO (one transaction; keeps the rows, hides the table from the console):
--   revoke select on public.peer_share_class_months from authenticated;
--   alter table public.peer_share_class_months rename to peer_share_class_months_retired_<date>;

begin;

create table if not exists public.peer_share_class_months (
  id bigint generated always as identity primary key,
  share_class_id bigint not null references public.peer_share_classes (id),
  period text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  value numeric not null check (abs(value) <= 1.5),
  basis text,
  source text,
  run_id bigint references public.peer_import_runs (id),
  ingested_at timestamptz not null default now(),
  unique (share_class_id, period)
);

alter table public.peer_share_class_months enable row level security;
drop policy if exists console_read on public.peer_share_class_months;
create policy console_read on public.peer_share_class_months for select to authenticated using (public.is_console_user());
revoke all on public.peer_share_class_months from public, anon, authenticated;
grant select on public.peer_share_class_months to authenticated;
grant all on public.peer_share_class_months to service_role;

commit;
