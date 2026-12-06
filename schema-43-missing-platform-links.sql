-- schema-43 (6 Dec 2026): Matched and Under review allocators with a With Intelligence profile but no iConnections or
-- no Preqin profile link, for the iConnections tab (read only, console users only). One row per With Intelligence
-- investor (its best open record). A link counts from: the allocator record (iconn_url / preqin_url), Grok's verified
-- iConnections read (wi_investor_contacts firm, status found), or a certain iConnections export match (iconn_wi_links).
-- Nothing is inferred from similar names.
-- UNDO: drop function if exists public.console_missing_platform_links();

create or replace function public.console_missing_platform_links()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_console_user() then raise exception 'Console users only.' using errcode = 'insufficient_privilege'; end if;
  return coalesce((
    with open_alloc as (
      select distinct on (w.evidence->>'wi_investor_id') w.evidence->>'wi_investor_id' wi, w.id, w.investor_name, w.new_qualification q,
             w.new_fit_score s, w.investor_country c, w.strategies, w.ticket_min_usd, w.ticket_max_usd, w.view_investor_url
        from wi_mandates w
       where coalesce(w.validation_status, '') not in ('merged', 'pending') and w.new_qualification in ('matched', 'uncertain')
         and coalesce(w.evidence->>'wi_investor_id', '') <> ''
       order by w.evidence->>'wi_investor_id', w.new_fit_score desc nulls last, w.id),
    links as (
      select o.*,
        exists (select 1 from allocators a where a.deleted_at is null and a.wi_id = o.wi and coalesce(a.iconn_url, '') <> '')
        or exists (select 1 from wi_investor_contacts k where k.deleted_at is null and k.kind = 'firm' and k.wi_investor_id = o.wi
                     and k.iconn_status = 'found' and coalesce(k.iconn_profile_url, '') <> '')
        or exists (select 1 from iconn_wi_links l where l.wi_investor_id = o.wi and l.certain) has_iconn,
        exists (select 1 from allocators a where a.deleted_at is null and a.wi_id = o.wi and coalesce(a.preqin_url, '') <> '') has_preqin
      from open_alloc o)
    select jsonb_agg(jsonb_build_object('mandate_id', id, 'name', investor_name, 'wi_id', wi,
             'wi_url', 'https://platform.withintelligence.com/explore/investors/' || wi, 'qualification', q, 'score', s,
             'country', c, 'strategies', strategies, 'ticket_min_usd', ticket_min_usd, 'ticket_max_usd', ticket_max_usd,
             'missing_iconn', not has_iconn, 'missing_preqin', not has_preqin) order by q, s desc nulls last, investor_name)
      from links where not has_iconn or not has_preqin), '[]'::jsonb);
end $$;
revoke all on function public.console_missing_platform_links() from public, anon;
grant execute on function public.console_missing_platform_links() to authenticated;
