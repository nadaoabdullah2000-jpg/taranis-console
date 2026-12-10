-- schema-45 (10 Dec 2026): Search also covers the enriched allocator file (public.allocators).
--
-- Before this, console_search_suggest and console_search_company read only wi_mandates (alert records) and the contact
-- book, so an allocator that exists only in the allocator file (no With Intelligence alert yet) could not be found.
-- This adds the allocator file as its own source:
--   console_search_suggest: a name from allocators is a suggestion of kind 'allocator' (kinds stay separate, e.g.
--     'allocator,mandate' when the same name is both).
--   console_search_company: a new 'allocators' key (id, name, WI id and link, tier, Tech / Emerging, intention,
--     iConnections and Preqin links), apart from 'mandates'. Soft-deleted allocators (deleted_at) are left out.
-- Function code only: no data changes, no score or verdict changes. Both functions stay LANGUAGE sql STABLE and run with
-- the caller's rights; allocators already has the console_read policy, so console users see the same rows as in the
-- Allocators tab. UNDO: re-run the definitions in schema-14-search-dedupe.sql / the copy saved before this change.

create or replace function public.console_search_suggest(p_q text, p_limit integer default 10)
 returns table(name text, kind text, count bigint)
 language sql
 stable
 set search_path to 'public'
as $function$
  with q as (
    select btrim(coalesce(p_q, ''))                                        as q,
           lower(btrim(coalesce(p_q, '')))                                 as lq,
           replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_') as esc,
           least(greatest(coalesce(p_limit, 10), 1), 25)                   as lim
  ),
  src as (
    select btrim(m.investor_name) as nm, 'mandate' as kind
      from wi_mandates m
     where coalesce(m.validation_status, '') not in ('pending', 'merged')
       and btrim(coalesce(m.investor_name, '')) <> ''
    union all
    select btrim(m.organization_name), 'mandate'
      from wi_mandates m
     where coalesce(m.validation_status, '') not in ('pending', 'merged')
       and btrim(coalesce(m.organization_name, '')) <> ''
       and lower(btrim(m.organization_name)) <> lower(btrim(coalesce(m.investor_name, '')))
    union all
    select btrim(c.company), 'contact'
      from contacts_app c
     where btrim(coalesce(c.company, '')) <> ''
    union all
    -- 10 Dec 2026 (schema-45): the enriched allocator file.
    select btrim(a.name), 'allocator'
      from allocators a
     where a.deleted_at is null
       and btrim(coalesce(a.name, '')) <> ''
  ),
  hit as (
    select s.nm, s.kind,
           case when lower(s.nm) = q.lq                     then 0
                when lower(s.nm) like q.lq || '%'           then 1
                when lower(s.nm) like '% ' || q.lq || '%'   then 2
                when strpos(lower(s.nm), q.lq) > 0          then 3
                else 4 end                                  as rank,
           word_similarity(q.q, s.nm)                       as sim
      from src s, q
     where length(q.q) >= 2
       and (s.nm ilike '%' || q.esc || '%' or q.q <% s.nm)
  )
  select mode() within group (order by h.nm)        as name,
         string_agg(distinct h.kind, ',')           as kind,
         count(*)                                   as count
    from hit h
   group by lower(h.nm)
   order by min(h.rank), max(h.sim) desc, count(*) desc, lower(h.nm)
   limit (select lim from q)
$function$;

create or replace function public.console_search_company(p_name text)
 returns jsonb
 language sql
 stable
 set search_path to 'public'
as $function$
  with p as (
    select btrim(coalesce(p_name, ''))         as n,
           lower(btrim(coalesce(p_name, '')))  as ln,
           replace(replace(replace(btrim(coalesce(p_name, '')), '\', '\\'), '%', '\%'), '_', '\_') as esc,
           length(btrim(coalesce(p_name, ''))) >= 4 as partial_ok
  ),
  mand_all as (
    select m.id, m.investor_name, m.organization_name, m.investor_country, m.investor_type,
           m.investor_tag, m.alert_date, m.new_qualification, m.new_fit_score,
           m.intention_summary, m.published_at, m.is_tech_investor, m.open_to_emerging_markets,
           m.linkedin_url, m.view_intention_url, m.view_investor_url, m.view_article_url,
           m.source_email_date,
           case when lower(btrim(coalesce(m.investor_name, ''))) = p.ln
                  or lower(btrim(coalesce(m.organization_name, ''))) = p.ln
                then 'exact' else 'partial' end as match,
           lower(coalesce(m.organization_name, m.investor_name)) as sig_name,
           coalesce(m.intention_summary, '')  as sig_summary,
           coalesce(m.alert_type, '')         as sig_type,
           coalesce(m.alert_date::text, '')   as sig_date,
           coalesce(m.source_subject, '')     as sig_subject
      from wi_mandates m, p
     where length(p.n) >= 2
       and coalesce(m.validation_status, '') not in ('pending', 'merged')
       and (   lower(btrim(coalesce(m.investor_name, ''))) = p.ln
            or lower(btrim(coalesce(m.organization_name, ''))) = p.ln
            or (p.partial_ok and (m.investor_name ilike '%' || p.esc || '%'
                               or m.organization_name ilike '%' || p.esc || '%')))
  ),
  mand_ranked as (
    select a.*,
           row_number() over w_order                       as copy_rank,
           count(*) over w                                 as source_count,
           bool_or(a.is_tech_investor) over w              as group_tech,
           bool_or(a.open_to_emerging_markets) over w      as group_em,
           bool_or(a.match = 'exact') over w               as group_exact
      from mand_all a
    window w       as (partition by a.sig_name, a.sig_summary, a.sig_type, a.sig_date, a.sig_subject),
           w_order as (partition by a.sig_name, a.sig_summary, a.sig_type, a.sig_date, a.sig_subject
                       order by a.source_email_date desc nulls last, a.id desc)
  ),
  mand as (
    select r.id, r.investor_name, r.organization_name, r.investor_country, r.investor_type,
           r.investor_tag, r.alert_date, r.new_qualification, r.new_fit_score,
           r.intention_summary, r.published_at,
           r.group_tech as is_tech_investor, r.group_em as open_to_emerging_markets,
           r.linkedin_url, r.view_intention_url, r.view_investor_url, r.view_article_url,
           case when r.group_exact then 'exact' else 'partial' end as match,
           r.source_count
      from mand_ranked r
     where r.copy_rank = 1
     order by (case when r.group_exact then 0 else 1 end),
              r.alert_date desc nulls last, r.id desc
     limit 50
  ),
  cont as (
    select a.id, a.name, a.role, a.title, a.company, a.email, a.country, a.city,
           a.relationship, a.knows_us, a.last_contact_at, c.linkedin_url,
           case when lower(btrim(a.company)) = p.ln then 'exact' else 'partial' end as match
      from contacts_app a join contacts c on c.id = a.id, p
     where length(p.n) >= 2
       and (lower(btrim(coalesce(a.company, ''))) = p.ln
            or (p.partial_ok and a.company ilike '%' || p.esc || '%'))
     order by (case when lower(btrim(a.company)) = p.ln then 0 else 1 end),
              a.last_contact_at desc nulls last, a.name
     limit 50
  ),
  -- 10 Dec 2026 (schema-45): the enriched allocator file, as its own list (never mixed into the alert records).
  alloc as (
    select a.id, a.name, a.wi_id, a.wi_url, a.tier, a.tier_label, a.fit_status, a.tech, a.emerging,
           a.intention, a.iconn_url, a.preqin_url,
           case when lower(btrim(a.name)) = p.ln then 'exact' else 'partial' end as match
      from allocators a, p
     where length(p.n) >= 2
       and a.deleted_at is null
       and (lower(btrim(coalesce(a.name, ''))) = p.ln
            or (p.partial_ok and a.name ilike '%' || p.esc || '%'))
     order by (case when lower(btrim(a.name)) = p.ln then 0 else 1 end), a.tier nulls last, a.name
     limit 20
  ),
  docs as (
    select d.id, d.doc_key, d.title, d.version_label, d.period_date, d.public_url, d.uploaded_at
      from document_latest d, p
     where p.partial_ok
       and (d.title ilike '%' || p.esc || '%' or d.notes ilike '%' || p.esc || '%'
            or d.file_name ilike '%' || p.esc || '%')
     order by d.uploaded_at desc
     limit 20
  ),
  people as (
    select lower(substring(c.linkedin_url from 'linkedin\.com/in/([^/?#[:space:]]+)')) as slug,
           c.name as known_as, c.linkedin_url as url, 'contact' as via
      from cont c where c.linkedin_url is not null
    union
    select lower(substring(m.linkedin_url from 'linkedin\.com/in/([^/?#[:space:]]+)')),
           m.investor_name, m.linkedin_url, 'mandate'
      from mand_all m where m.linkedin_url is not null
  ),
  net as (
    select coalesce(lm.full_name, pe.known_as) as full_name,
           coalesce(lm.profile_url, pe.url)    as profile_url,
           pe.via,
           coalesce(lm.mutual_to, '{}')        as mutual_to,
           coalesce(lm.mutual_count, 0)        as mutual_count
      from people pe
      left join linkedin_mutual lm on lower(lm.slug) = pe.slug
     where pe.slug is not null
     order by coalesce(lm.mutual_count, 0) desc, 1
     limit 50
  )
  select jsonb_build_object(
    'name',       (select n from p),
    'mandates',   coalesce((select jsonb_agg(to_jsonb(x)) from mand x), '[]'::jsonb),
    'allocators', coalesce((select jsonb_agg(to_jsonb(x)) from alloc x), '[]'::jsonb),
    'contacts',   coalesce((select jsonb_agg(to_jsonb(x)) from cont x), '[]'::jsonb),
    'documents',  coalesce((select jsonb_agg(to_jsonb(x)) from docs x), '[]'::jsonb),
    'network',    coalesce((select jsonb_agg(to_jsonb(x)) from net  x), '[]'::jsonb)
  )
$function$;
