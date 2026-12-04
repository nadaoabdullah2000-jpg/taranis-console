-- schema-39 (4 Dec 2026): the one write path for a Central Bot verified technology quote.
--
-- Why: the 28 quotes of the stage-3 load (approved t37u) were stored without the "With Intelligence profile
-- (Central Bot)" prefix, so the console read them as alert text (fixed by hand the same day, log 14828-14855).
-- Central Bot results arrive as approved SQL batches, not through a workflow, so nothing enforced the prefix.
-- From now on a Central Bot technology quote is written only through central_bot_set_tech(), which:
--   * stores tech_signal as  With Intelligence profile (Central Bot): "<quote>"  and is_tech_investor = true
--     (the exact form TECH_QUOTE in app.js, techQuoted / techTierOfRow, and WI 01 count as profile-confirmed);
--   * refuses a person's decision (verdict_source = 'manual'), a person's Tech choice ("Set by a person"),
--     Andrew Carnegie (1358), merged rows and empty / too-short quotes;
--   * is idempotent (the same quote again changes nothing) and logs each changed value in wi_fill_log with the
--     approval named;
--   * does not re-score: verdicts change only through the approved, logged re-score (see the enrichment
--     re-score dry run, rescore-candidates in the private reconciliation folder).
-- Only the service role may call it (Central Bot batches); the console cannot.
--
-- UNDO: drop function if exists public.central_bot_set_tech(bigint, text, text);

begin;

create or replace function public.central_bot_set_tech(p_mandate bigint, p_quote text, p_approval text)
returns text language plpgsql security definer set search_path = public as $$
declare
  w wi_mandates;
  q text;
  v text;
begin
  if coalesce(btrim(p_approval), '') = '' then raise exception 'central_bot_set_tech: an approval reference is required'; end if;
  select * into w from wi_mandates where id = p_mandate for update;
  if not found then raise exception 'central_bot_set_tech: no record %', p_mandate; end if;
  if w.id = 1358 then raise exception 'central_bot_set_tech: record 1358 is protected'; end if;
  if coalesce(w.verdict_source, '') = 'manual' then raise exception 'central_bot_set_tech: record % has a person''s decision; not changed', p_mandate; end if;
  if coalesce(w.tech_signal, '') ~ '^Set by a person' then raise exception 'central_bot_set_tech: record % has a person''s Tech choice; not changed', p_mandate; end if;
  if coalesce(w.validation_status, '') = 'merged' then raise exception 'central_bot_set_tech: record % is merged', p_mandate; end if;
  -- The quote itself: any prefix or surrounding quotation marks the caller left on are removed first.
  q := btrim(regexp_replace(regexp_replace(coalesce(p_quote, ''),
         '^With Intelligence profile \((Grok|theme line|Central Bot)\): "', ''), '^["“]|["”]$', '', 'g'));
  if length(q) < 10 then raise exception 'central_bot_set_tech: the quote is empty or too short'; end if;
  v := 'With Intelligence profile (Central Bot): "' || q || '"';
  if w.tech_signal is not distinct from v and w.is_tech_investor is true then return 'unchanged'; end if;
  if w.tech_signal is distinct from v then
    insert into wi_fill_log (mandate_id, investor_name, field, old_value, new_value, source, wi_investor_id)
    values (w.id, w.investor_name, 'tech_signal', w.tech_signal, v,
            'Central Bot verified profile quote (central_bot_set_tech); ' || p_approval, w.evidence ->> 'wi_investor_id');
  end if;
  if w.is_tech_investor is distinct from true then
    insert into wi_fill_log (mandate_id, investor_name, field, old_value, new_value, source, wi_investor_id)
    values (w.id, w.investor_name, 'is_tech_investor', w.is_tech_investor::text, 'true',
            'Central Bot verified profile quote (central_bot_set_tech); ' || p_approval, w.evidence ->> 'wi_investor_id');
  end if;
  update wi_mandates set tech_signal = v, is_tech_investor = true where id = w.id;
  return 'set';
end $$;
revoke all on function public.central_bot_set_tech(bigint, text, text) from public, anon, authenticated;
grant execute on function public.central_bot_set_tech(bigint, text, text) to service_role;

commit;
