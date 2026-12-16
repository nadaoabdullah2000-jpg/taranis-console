-- schema-53: allocator country, type and AUM from the With Intelligence profile (prepared 16 Dec 2026; NOT APPLIED).
--
-- Why: allocators_view takes investor_country / investor_city / investor_type / aum_usd from the pipeline row with the
-- same With Intelligence id. An allocator with no pipeline row had none, so its Opportunities card said "Country not
-- stated" and the Geography filter (investor_country, exact match) left it out.
--
-- What changes: the view only. No table, column, policy or grant changes.
--   * The facts live in allocators.field_sources.wi_profile (jsonb, written only by an approved repair, fill blanks only):
--       { "country": "<ISO-2>", "city": "<city>", "type": "<investor type>", "aum_usd": <full dollars>,
--         "aum_as_of": "<YYYY-MM-DD>", "aum_level": "firm" | "fund", "aum_text": "<as the profile words it>",
--         "profile_updated": "<YYYY-MM-DD>", "source_url": "https://platform.withintelligence.com/explore/investors/<id>",
--         "read_at": "<ISO timestamp>" }
--   * investor_country / investor_city / investor_type / aum_usd: the pipeline row's value when it has one (unchanged),
--     else the profile's. A row without field_sources.wi_profile gets exactly what it gets today.
--   * Four new columns at the end: aum_as_of (date), aum_level ('firm' | 'fund'), wi_profile_read_at (timestamptz),
--     wi_profile_fields (text[]: which of 'country', 'type', 'AUM' came from the profile).
--   * Malformed values are ignored, never cast: country must be two capital letters, aum_usd digits, dates ISO.
-- RLS / grants: the view keeps security_invoker = true (RLS of allocators and wi_mandates applies to the caller, as
-- today); CREATE OR REPLACE keeps its grants. The console (app.js allocWithProfile) reads the same object itself, so
-- the cards work before and after this view change.
--
-- ROLLBACK: run the "current" definition kept in the private review folder (allocators_view-current-2026-12-16.sql).
-- New columns cannot be removed by CREATE OR REPLACE: the rollback is
--   begin; drop view allocators_view; <current definition>; grant select on allocators_view to authenticated; commit;
-- (dropping and recreating a view removes no data).

create or replace view public.allocators_view with (security_invoker = true) as
 with m as (
         select distinct on ((w.evidence ->> 'wi_investor_id'::text)) w.evidence ->> 'wi_investor_id'::text as wi_investor_id,
            w.*
           from wi_mandates w
          where jsonb_typeof(w.evidence) = 'object'::text and (w.evidence ->> 'wi_investor_id'::text) is not null
            and (coalesce(w.validation_status, ''::text) <> all (array['pending'::text, 'merged'::text]))
          order by (w.evidence ->> 'wi_investor_id'::text), (coalesce(nullif(w.new_qualification, ''::text), w.qualification) = 'rejected'::text),
                   (coalesce(w.new_fit_score, w.fit_score)) desc nulls last, w.id
        )
 select a.id, a.name, a.name_key, a.wi_id, a.wi_url, a.intention, a.tech, a.emerging, a.contacts, a.contacts_raw, a.iconn_url,
    a.iconn_contacts, a.iconn_contacts_raw, a.iconn_notes, a.fit_status, a.preqin_url, a.iconn_bot_data, a.tier, a.tier_label,
    a.source_file, a.source_row, a.field_sources, a.first_run, a.last_run, a.created_at, a.updated_at, a.deleted_at,
    m.id as mandate_id,
    m.investor_name as mandate_name,
    case when nullif(btrim(m.investor_type), '') is null and p.type is not null then p.type else m.investor_type end as investor_type,
    case when nullif(btrim(m.investor_country), '') is null and p.country is not null then p.country else m.investor_country end as investor_country,
    case when nullif(btrim(m.investor_country), '') is null and p.country is not null then coalesce(nullif(btrim(m.investor_city), ''), p.city)
         else m.investor_city end as investor_city,
    case when m.aum_usd is null and nullif(btrim(m.aum_band), '') is null and p.aum_usd is not null then p.aum_usd else m.aum_usd end as aum_usd,
    m.aum_band,
    m.ticket_min_usd,
    m.ticket_max_usd,
    m.ticket_currency,
    m.min_manager_aum_usd,
    coalesce(m.new_fit_score, m.fit_score) as fit_score,
    coalesce(nullif(m.new_qualification, ''::text), m.qualification) as verdict,
    m.verdict_source,
    m.strategies,
    m.source_kind,
    case when jsonb_typeof(m.evidence) = 'object'::text then m.evidence ->> 'wi_summary'::text else null::text end as wi_summary,
    m.wi_match_status,
    m.wi_match_note,
    m.wi_match_checked_at,
    m.hf_evidence,
    m.hf_evidence_note,
    m.hf_evidence_source,
    m.hf_checked_at,
    m.is_tech_investor,
    m.tech_signal,
    m.is_space,
    m.space_signal,
    m.intention_summary,
    m.wi_match_status is distinct from 'Correct'::text or a.preqin_url is null as needs_review,
    array_remove(array[
        case when m.id is null then 'Not in Opportunities: With Intelligence match not checked'::text
             when m.wi_match_status is distinct from 'Correct'::text then 'With Intelligence match: '::text || coalesce(m.wi_match_status, 'not checked'::text)
             else null::text end,
        case when a.preqin_url is null then 'Preqin not confirmed'::text else null::text end], null::text) as review_reasons,
    -- new (schema-53)
    case when m.aum_usd is null and nullif(btrim(m.aum_band), '') is null and p.aum_usd is not null then p.aum_as_of end as aum_as_of,
    case when m.aum_usd is null and nullif(btrim(m.aum_band), '') is null and p.aum_usd is not null then p.aum_level end as aum_level,
    p.read_at as wi_profile_read_at,
    array_remove(array[
        case when nullif(btrim(m.investor_country), '') is null and p.country is not null then 'country' end,
        case when nullif(btrim(m.investor_type), '') is null and p.type is not null then 'type' end,
        case when m.aum_usd is null and nullif(btrim(m.aum_band), '') is null and p.aum_usd is not null then 'AUM' end], null::text) as wi_profile_fields
   from allocators a
     left join m on a.wi_id is not null and m.wi_investor_id = a.wi_id
     left join lateral (
        select case when (a.field_sources -> 'wi_profile' ->> 'country') ~ '^[A-Z]{2}$' then a.field_sources -> 'wi_profile' ->> 'country' end as country,
               nullif(btrim(a.field_sources -> 'wi_profile' ->> 'city'), '') as city,
               nullif(btrim(a.field_sources -> 'wi_profile' ->> 'type'), '') as type,
               case when (a.field_sources -> 'wi_profile' ->> 'aum_usd') ~ '^[0-9]{1,16}(\.[0-9]+)?$'
                    then (a.field_sources -> 'wi_profile' ->> 'aum_usd')::numeric end as aum_usd,
               case when (a.field_sources -> 'wi_profile' ->> 'aum_as_of') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                    then (a.field_sources -> 'wi_profile' ->> 'aum_as_of')::date end as aum_as_of,
               case when (a.field_sources -> 'wi_profile' ->> 'aum_level') in ('firm', 'fund')
                    then a.field_sources -> 'wi_profile' ->> 'aum_level' end as aum_level,
               case when (a.field_sources -> 'wi_profile' ->> 'read_at') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T ][0-9:.]+(Z|[+-][0-9:]+)?)?$'
                    then (a.field_sources -> 'wi_profile' ->> 'read_at')::timestamptz end as read_at
         where jsonb_typeof(a.field_sources) = 'object' and jsonb_typeof(a.field_sources -> 'wi_profile') = 'object'
     ) p on true
  where a.deleted_at is null;

grant select on public.allocators_view to authenticated;
