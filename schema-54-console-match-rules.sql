-- Schema 54 (17 Dec 2026, v44): private matching-rule entries.
-- Entries of the console's matching rules that name non-public firms are not in the public code. They are rows of
-- public.console_match_rules, which only signed-in console users can read (row-level security, is_console_user()).
-- The console reads the rows whose used_by contains 'console' once after sign-in and keeps them in memory only.
--   rule_set 'known_manager', match_kind 'regex_alt': one alternative of the manager regex (app.js KNOWN_MANAGERS,
--            WI 01 RAISES_CAPITAL).
--   rule_set 'legal_name',    match_kind 'exact_key': pattern = lower-case key, value = the full name (app.js
--            LEGAL_NAMES / legalName(), WI 01 ALIAS).
-- Applied 17 Dec 2026 with the owner's approval. The rows themselves are private: they are not in this repository
-- (the owner's private repair file holds them, with the undo).

begin;

create table public.console_match_rules (
  id          bigint generated always as identity primary key,
  rule_set    text not null check (rule_set in ('known_manager', 'legal_name')),
  match_kind  text not null check (match_kind in ('regex_alt', 'exact_key')),
  pattern     text not null check (length(btrim(pattern)) > 0),
  value       text,
  used_by     text[] not null check (cardinality(used_by) > 0),
  note        text,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  text not null,
  unique (rule_set, pattern),
  check ((rule_set = 'known_manager' and match_kind = 'regex_alt' and value is null)
      or (rule_set = 'legal_name' and match_kind = 'exact_key' and value is not null and pattern = lower(btrim(pattern))))
);

-- Console users read; nobody else (no anon, no PUBLIC, no automation role, no view, no RPC).
alter table public.console_match_rules enable row level security;
revoke all on table public.console_match_rules from public, anon, authenticated, taranis_bot;
grant select on table public.console_match_rules to authenticated;
create policy console_read on public.console_match_rules
  for select to authenticated using (public.is_console_user());

-- Rows: inserted from the private repair file, each logged in ingest_log (run_tag console-match-rules-2026-12-17).

commit;
