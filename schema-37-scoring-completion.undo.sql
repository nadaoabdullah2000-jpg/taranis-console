-- Undo for schema-37 (4 Dec 2026): back to the schema-35 definitions. Changes no stored row.
begin;
create or replace function public.evidence_scored(w wi_mandates)
returns jsonb language sql stable as $function$
  select case when jsonb_typeof(w.evidence) = 'object'
              then (w.evidence - 'passage' - 'from_report' - 'page' - 'wi_summary')
                   || case when coalesce(w.evidence ->> 'wi_summary', '') ~* '\mequity hedge\M'
                           then jsonb_build_object('wi_summary_equity_hedge', true) else '{}'::jsonb end
              else w.evidence end
$function$;
drop function if exists public.wi_profile_tech(wi_mandates);
-- link_labels: drop only after the console build that reads source_links:link_labels is rolled back too.
drop function if exists public.link_labels(wi_mandates);
-- hf_hard_rule: re-run the CREATE OR REPLACE FUNCTION public.hf_hard_rule() block of schema-35-additive-score.sql
-- (the 0.74 hold line).
commit;
