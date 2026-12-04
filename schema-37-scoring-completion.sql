-- Schema 37 (prepared 4 Dec 2026; NOT applied: waits for the user's approval, together with the console and WI 01).
-- Completes the 2 Dec scoring table (schema-35) in the database guards:
--   hf_hard_rule: the hold for a row whose hedge-fund investing is not confirmed no longer caps the score at 0.74.
--     Matched starts at 0.85; a held or non-matched row is kept just below the line, at most 0.84, so it can never
--     outrank or pass for a match. No re-check of hedge-fund evidence is needed for this (the spec: "without
--     rechecking"); the hf_held_* restore path is unchanged.
--   evidence_scored: the list rows' evidence also carries wi_profile_tech = true when technology is confirmed on the
--     With Intelligence profile itself (the fourth step of the console's techOf(), techFromProfile, and WI 01):
--       a technology industry on the profile (wi_industries), or
--       is_tech_investor true and the stored tech quote (first 60 characters, prefix stripped) found word for word in
--       the stored profile summary, themes line or intentions.
--     (The Central Bot's 28 verified quotes are not matched here: they carry the standard prefix instead, below.)
--     The 28 Central Bot quotes themselves are corrected to the standard prefix
--     'With Intelligence profile (Central Bot): "…"' (repair-central-bot-tech-prefix-2026-12-04.sql, logged), which the
--     console (TECH_QUOTE) and WI 01 read as profile-confirmed. A later Central Bot quote must be written with the same
--     prefix to count as profile-confirmed (otherwise it shows as alert text only, still scored at 45%).
-- A verdict a person set (verdict_source = 'manual') and merged rows are never touched. Andrew Carnegie (1358) is not
-- touched by this file. It changes no stored row: only the functions.
-- Undo: schema-37-scoring-completion.undo.sql (the schema-35 definitions).

begin;

create or replace function public.hf_hard_rule()
 returns trigger
 language plpgsql
as $function$
declare inherited record;
begin
  if coalesce(new.validation_status, '') = 'merged' then return new; end if;
  if coalesce(new.verdict_source, '') = 'manual' then return new; end if;
  if new.hf_evidence is null then
    select hf_evidence, hf_evidence_note into inherited from wi_mandates
     where new.evidence ->> 'wi_investor_id' is not null and evidence ->> 'wi_investor_id' = new.evidence ->> 'wi_investor_id'
       and hf_evidence is not null and id is distinct from new.id
     order by (hf_evidence = 'confirmed') desc, hf_checked_at desc nulls last limit 1;
    if found then
      new.hf_evidence := inherited.hf_evidence; new.hf_evidence_note := inherited.hf_evidence_note;
      new.hf_evidence_source := 'inherited'; new.hf_checked_at := now();
    else
      new.hf_evidence := case when coalesce(new.investor_type, '') ~* '^(startup )?hedge fund( manager)?$|^hedge funds?$'
                              then 'not_allocator' else 'unconfirmed' end;
      new.hf_evidence_source := 'auto';
      new.hf_evidence_note := coalesce(new.hf_evidence_note, 'Not yet checked against With Intelligence');
    end if;
  end if;
  if new.hf_evidence = 'confirmed' and new.hf_held_verdict = 'matched'
     and coalesce(new.new_qualification, '') <> 'rejected' then
    new.new_qualification := 'matched'; new.qualification := 'matched';
    new.new_fit_score := coalesce(new.hf_held_score, new.new_fit_score);
    new.fit_reason := regexp_replace(coalesce(new.fit_reason, ''), '^(Hedge fund investing not confirmed[.:] )+', '');
    new.hf_held_verdict := null; new.hf_held_score := null;
  end if;
  if new.hf_evidence in ('no', 'not_allocator') then
    new.new_qualification := 'rejected'; new.qualification := 'rejected'; new.new_fit_score := 0;
    new.approved_at := null; new.approved_by := null;
  elsif new.hf_evidence <> 'confirmed' and coalesce(new.hf_evidence_source, '') not like 'person:%' then
    if new.new_qualification = 'matched' and coalesce(new.new_fit_score, 0) >= 0.85 then
      new.fit_reason := 'Hedge fund investing not confirmed. '
                        || regexp_replace(coalesce(new.fit_reason, ''), '^(Hedge fund investing not confirmed[.:] )+', '');
      new.hf_held_verdict := null; new.hf_held_score := null;
    else
      if new.new_qualification = 'matched' then
        new.hf_held_verdict := 'matched'; new.hf_held_score := new.new_fit_score;
        new.new_qualification := 'uncertain'; new.qualification := 'uncertain';
        new.fit_reason := 'Hedge fund investing not confirmed. '
                          || regexp_replace(coalesce(new.fit_reason, ''), '^(Hedge fund investing not confirmed[.:] )+', '');
      end if;
      -- 4 Dec 2026: held just below the Matched line (0.85), not at 0.74.
      if new.new_fit_score >= 0.85 then new.new_fit_score := 0.84; end if;
      new.approved_at := null; new.approved_by := null;
    end if;
  end if;
  return new;
end $function$;

create or replace function public.wi_profile_tech(w wi_mandates)
returns boolean language sql stable as $function$
  select jsonb_typeof(w.evidence) = 'object' and (
    exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(w.evidence -> 'wi_industries') = 'array'
                                                         then w.evidence -> 'wi_industries' else '[]'::jsonb end) i
             where btrim(i) ~* '^(technology|information technology|software|artificial intelligence|internet|telecommunications? ?(and|&)? ?technology|semiconductors?|fintech|cyber ?security)$')
    or (w.is_tech_investor is true and coalesce(w.tech_signal, '') !~ '^Set by a person' and (
      with q as (
        select btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(w.tech_signal, ''),
                 '^With Intelligence profile \((Grok|theme line|Central Bot)\): "', ''), '^\([^)]*\)\s*\|?\s*', ''), '["“”]$', '')) as quote),
      p as (
        select regexp_replace(lower(translate(concat_ws(' ', w.evidence ->> 'wi_summary', w.evidence ->> 'wi_themes_line',
                 (w.evidence -> 'wi_intentions')::text), '‘’', '''''')), '\s+', ' ', 'g') as prof)
      select length(q.quote) >= 25 and p.prof <> ''
         and strpos(p.prof, regexp_replace(lower(translate(left(q.quote, 60), '‘’', '''''')), '\s+', ' ', 'g')) > 0
        from q, p))
  )
$function$;

-- The list rows' link labels (no URLs), for the console's manager-news rule (managerNewsByLinks, the same rule as
-- WI 01's "manager news by its links and headline"). Read as source_links:link_labels.
create or replace function public.link_labels(w wi_mandates)
returns jsonb language sql stable as $function$
  select coalesce((select jsonb_agg(jsonb_build_object('label', l ->> 'label'))
                     from jsonb_array_elements(case when jsonb_typeof(w.source_links) = 'array' then w.source_links else '[]'::jsonb end) l), '[]'::jsonb)
$function$;

create or replace function public.evidence_scored(w wi_mandates)
returns jsonb language sql stable as $function$
  select case when jsonb_typeof(w.evidence) = 'object'
              then (w.evidence - 'passage' - 'from_report' - 'page' - 'wi_summary')
                   || case when coalesce(w.evidence ->> 'wi_summary', '') ~* '\mequity hedge\M'
                           then jsonb_build_object('wi_summary_equity_hedge', true) else '{}'::jsonb end
                   || case when public.wi_profile_tech(w) then jsonb_build_object('wi_profile_tech', true) else '{}'::jsonb end
              else w.evidence end
$function$;

commit;
