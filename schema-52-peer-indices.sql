-- schema-52 (drafted as schema-51; renumbered because schema-51 is peer_share_class_months): With Intelligence index figures
-- for the Peers Overview "Index benchmarking" card (16 Dec 2026).
-- APPLIED 16 Dec 2026 with the user's approval. Additive only: one new table, no change to any existing table or row.
-- The app reads this table when it exists (peers.js loadAll, optional) and shows "Awaiting setup" until then, "Awaiting data"
-- while it is empty. Figures are entered as published by the index provider; nothing is estimated.
-- Returns are decimal fractions (0.0123 = 1.23%), the same convention as peers.nov / peers.ytd.

create table if not exists public.peer_indices (
  id          bigint generated always as identity primary key,
  name        text not null check (btrim(name) <> ''),                       -- e.g. the index name as With Intelligence publishes it
  provider    text not null default 'With Intelligence',
  period      text not null check (period ~ '^\d{4}-\d{2}$'),               -- reporting month, YYYY-MM
  as_of       date,                                                          -- the provider's as-at date
  nov         numeric check (nov is null or nov between -1 and 10),         -- the month's return (named nov for parity with peers)
  ytd         numeric check (ytd is null or ytd between -1 and 10),         -- year to date, to the end of period
  source      text,                                                          -- document or page the figures come from
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  text default coalesce(auth.jwt() ->> 'email', 'console'),
  unique (name, period)                                                      -- one row per index and month: no duplicates
);

alter table public.peer_indices enable row level security;
revoke all on public.peer_indices from anon, authenticated;
grant select on public.peer_indices to authenticated;
drop policy if exists console_read on public.peer_indices;
create policy console_read on public.peer_indices for select to authenticated using (public.is_console_user());
-- Writes: through the SQL editor or a reviewed import only (no write policy for the console in this draft).
