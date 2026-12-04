-- Schema 35 (2 Dec 2026, approved by the user): the additive Taranis score.
-- The score itself is set by the rule that writes the verdict (console rescore() in app.js, WI 01 "Apply Taranis
-- Hard Criteria" + "Build Mandate SQL"): L/S 0.40 + Technology 0.45 + emerging managers 0.10 + Space 0.05;
-- Matched 0.85 and up, Review 0.40 to 0.84, Low fit above 0 and below 0.40, no signals = needs_data (no score).
-- These two guards change to match it:
--   hf_hard_rule: a match whose hedge-fund investing is not yet confirmed stays matched (with the note) from 0.85,
--     not 0.90; below that it is held as before (hf_held_* restore path unchanged). A manual row returns at once
--     (before, a missing hf_evidence was filled on a manual row too).
--   Asset classes: no guard here rejects on asset classes; a confirmed hf_evidence or hedge-fund wording in the alert
--     makes a row eligible in the console and WI 01 (2 Dec 2026).
--   match_rule: technology from the alert text counts in full: no 0.89 cap and no "Low match" note any more. It only
--     removes the old "Low match: ..." / "Technology not backed ..." notes from a matched row.
--   evidence_scored: the list rows' evidence, still without the profile summary, now carries
--     wi_summary_equity_hedge = true when the With Intelligence profile summary says "equity hedge" (long/short for
--     the score, 2 Dec 2026), so the console's list and the full row score the same.
-- A verdict a person set (verdict_source = 'manual') is never touched; merged rows are skipped.
-- Undo: re-run hf_hard_rule() from the current definitions (schema-29 match_rule and the 0.90 line in hf_hard_rule),
-- kept outside this repository with the 2 Dec 2026 repair files.

CREATE OR REPLACE FUNCTION public.hf_hard_rule()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare inherited record;
begin
  if coalesce(new.validation_status, '') = 'merged' then return new; end if;
  -- 2 Dec 2026: a row whose verdict a person set is never altered by this guard, not even to fill a missing
  -- hf_evidence (that fill used to run before the manual check).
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
      if new.new_fit_score > 0.74 then new.new_fit_score := 0.74; end if;
      new.approved_at := null; new.approved_by := null;
    end if;
  end if;
  return new;
end $function$;

create or replace function public.match_rule()
returns trigger language plpgsql as $function$
begin
  if coalesce(new.validation_status, '') = 'merged' or coalesce(new.verdict_source, '') = 'manual'
     or new.new_qualification is distinct from 'matched' then
    return new;
  end if;
  -- 2 Dec 2026: no cap, no "low match"; clear the notes the 11 Nov rule wrote.
  -- (after the hedge-fund note hf_hard_rule may put first)
  new.fit_reason := regexp_replace(coalesce(new.fit_reason, ''), '^((Hedge fund investing not confirmed[.:] )*)(Low match: [^.]*\. )+', '\1');
  new.fit_reason := regexp_replace(new.fit_reason, '^((Hedge fund investing not confirmed[.:] )*)(Technology not backed by a With Intelligence quote[^.]*\. )+', '\1');
  return new;
end $function$;

create or replace function public.evidence_scored(w wi_mandates)
returns jsonb language sql stable as $function$
  select case when jsonb_typeof(w.evidence) = 'object'
              then (w.evidence - 'passage' - 'from_report' - 'page' - 'wi_summary')
                   || case when coalesce(w.evidence ->> 'wi_summary', '') ~* '\mequity hedge\M'
                           then jsonb_build_object('wi_summary_equity_hedge', true) else '{}'::jsonb end
              else w.evidence end
$function$;
