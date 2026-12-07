-- schema-44: Taranis's Peers (7 Dec 2026). PROPOSED, NOT APPLIED: apply only after the user approves it.
-- One row per peer fund, sent by the peers workflow the user is building. A table of its own: nothing here reads or writes
-- wi_mandates (the hedge-fund alerts) and nothing in the alerts reads or writes this table, so the two cannot mix.
-- Contract: docs/peer-funds-contract.md. Every column but fund_name, source and source_record_id is optional; the console leaves
-- a missing value out and never shows it as 0. Returns and risk figures are fractions (0.052 = 5.2 %). Money in full US dollars.
-- No hard deletes: a peer that drops out gets deleted_at.

create table if not exists public.peer_funds (
  id                bigint generated always as identity primary key,
  source            text not null,                         -- where the figures come from (e.g. a database, a manager letter)
  source_record_id  text not null,                         -- the source's own id for this fund: the workflow's upsert key
  fund_name         text not null,
  manager_name      text,
  strategy          text,                                  -- e.g. Equity long/short
  sub_strategy      text,                                  -- e.g. Technology
  geography         text,                                  -- investment focus, e.g. Global, US, Europe
  domicile_country  text check (domicile_country is null or domicile_country ~ '^[A-Z]{2}$'),   -- ISO 3166 alpha-2
  aum_usd           numeric check (aum_usd is null or aum_usd >= 0),
  aum_as_of         date,
  return_mtd        numeric,
  return_qtd        numeric,
  return_ytd        numeric,
  return_1y         numeric,
  return_3y_ann     numeric,
  return_5y_ann     numeric,
  return_itd_ann    numeric,
  perf_as_of        date,
  volatility_ann    numeric check (volatility_ann is null or volatility_ann >= 0),
  max_drawdown      numeric check (max_drawdown is null or max_drawdown <= 0),
  sharpe            numeric,
  sortino           numeric,
  beta              numeric,
  correlation_sp500 numeric check (correlation_sp500 is null or correlation_sp500 between -1 and 1),
  risk_as_of        date,
  peer_group        text,                                  -- e.g. Tech L/S, Space
  classification    text,                                  -- e.g. Direct peer, Adjacent
  source_url        text,
  source_date       date,
  notes             text,
  workflow_run_id   text,                                  -- the run that last wrote the row
  received_at       timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  unique (source, source_record_id)
);
create index if not exists peer_funds_live_idx on public.peer_funds (fund_name) where deleted_at is null;

alter table public.peer_funds enable row level security;
-- Console users read; nobody writes through the public API. The workflow writes with the service role (which bypasses RLS),
-- upserting on (source, source_record_id), and logs each load in ingest_log.
drop policy if exists peer_funds_read on public.peer_funds;
create policy peer_funds_read on public.peer_funds for select to authenticated using (public.is_console_user());
revoke insert, update, delete on public.peer_funds from anon, authenticated;

-- UNDO (the table is new and holds only what the workflow sent): alter table public.peer_funds rename to peer_funds_retired_<date>;
