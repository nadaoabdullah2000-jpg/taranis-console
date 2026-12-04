-- schema-40 (4 Dec 2026): a person's verdict and score are a permanent manual override.
--
-- Before: wi_keep_manual_verdict kept a manual row's verdict and score unless the write also changed
-- verdict_set_at, so any writer (a workflow, a repair, an enrichment) could release the lock by setting that column.
-- Now a manual row's qualification, score and their bookkeeping change only when
--   (a) a signed-in console user writes it (JWT role 'authenticated' and is_console_user()), with a new
--       verdict_set_at: the Qualification control or the Score field in the app; or
--   (b) a batch the user approved sets  set local taranis.manual_override = '<approval reference>'  first.
-- Everything else (WI 01 / HFN 02 upserts, WI 01b/01c enrichment, Grok and Central Bot loads, hf_hard_rule /
-- match_rule, re-scores) keeps the stored values, verdict_set_at included. The same holds for making a row manual.
-- Every accepted manual decision is logged in wi_manual_override_log (who, when, previous and new verdict and score),
-- append-only. Existing manual decisions are not changed: they are locked as they stand.
--
-- UNDO:
--   create or replace function public.wi_keep_manual_verdict() ... (the schema-37 body: restore the fields unless
--   verdict_set_at changed; kept in n8n/README.md and below as wi_keep_manual_verdict_v1);
--   the log table stays (data is never dropped).

begin;

create table if not exists public.wi_manual_override_log (
  id bigint generated always as identity primary key,
  mandate_id bigint not null,
  changed_at timestamptz not null default now(),
  changed_by text,
  via text not null,
  old_qualification text, new_qualification text,
  old_fit_score numeric, new_fit_score numeric,
  old_verdict_source text, new_verdict_source text
);
alter table public.wi_manual_override_log enable row level security;
revoke all on public.wi_manual_override_log from public, anon, authenticated;
grant select on public.wi_manual_override_log to authenticated;
drop policy if exists wi_manual_override_log_read on public.wi_manual_override_log;
create policy wi_manual_override_log_read on public.wi_manual_override_log for select to authenticated using (public.is_console_user());

-- The schema-37 body, kept for the UNDO.
create or replace function public.wi_keep_manual_verdict_v1() returns trigger language plpgsql as $$
begin
  if old.verdict_source = 'manual' and new.verdict_set_at is not distinct from old.verdict_set_at then
    new.qualification := old.qualification; new.new_qualification := old.new_qualification;
    new.new_fit_score := old.new_fit_score; new.fit_score := old.fit_score; new.fit_reason := old.fit_reason;
    new.hard_fail_reasons := old.hard_fail_reasons; new.matched := old.matched;
    new.verdict_source := old.verdict_source; new.verdict_set_by := old.verdict_set_by;
  end if;
  return new;
end $$;

create or replace function public.wi_keep_manual_verdict()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  by_person boolean := coalesce(auth.jwt() ->> 'role', '') = 'authenticated' and public.is_console_user();
  approved  text    := nullif(current_setting('taranis.manual_override', true), '');
  allowed   boolean := (by_person or approved is not null) and new.verdict_set_at is distinct from old.verdict_set_at;
begin
  -- A person's decision, and Andrew Carnegie (1358, protected by the user), keep their verdict and score exactly.
  if (old.verdict_source = 'manual' or new.verdict_source = 'manual' or old.id = 1358) and not allowed then
    -- Locked: whatever the writer sent, the stored decision stays exactly as it was.
    new.qualification := old.qualification; new.new_qualification := old.new_qualification;
    new.new_fit_score := old.new_fit_score; new.fit_score := old.fit_score; new.fit_reason := old.fit_reason;
    new.hard_fail_reasons := old.hard_fail_reasons; new.matched := old.matched;
    new.verdict_source := old.verdict_source; new.verdict_set_by := old.verdict_set_by; new.verdict_set_at := old.verdict_set_at;
    return new;
  end if;
  if allowed and new.verdict_source = 'manual' then
    if by_person then new.verdict_set_by := coalesce(auth.jwt() ->> 'email', new.verdict_set_by); end if;
    insert into public.wi_manual_override_log (mandate_id, changed_by, via, old_qualification, new_qualification,
      old_fit_score, new_fit_score, old_verdict_source, new_verdict_source)
    values (new.id, coalesce(new.verdict_set_by, current_user), case when by_person then 'console' else 'approved batch: ' || approved end,
      old.new_qualification, new.new_qualification, old.new_fit_score, new.new_fit_score, old.verdict_source, new.verdict_source);
  end if;
  return new;
end $$;

commit;
