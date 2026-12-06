-- schema-42 (6 Dec 2026): what each platform says about an allocator, kept per source.
--
-- With Intelligence data stays on wi_mandates (the pipeline record). What a person verified on iConnections (native
-- profile) or on the Preqin data shown in iConnections' "External Allocators" view, and Taranis's own research notes,
-- go here, one row per platform and field, with the date and who entered it. Nothing here overwrites a
-- With Intelligence value; the record page shows the platforms side by side and flags where they disagree.
-- Rows are entered only by an approved, logged load (ingest_log); the app reads them (console users only).
--
-- UNDO: drop function if exists public.console_platform_facts(text);  (the table is kept: no data is dropped)

begin;

create table if not exists public.allocator_platform_facts (
  id             bigint generated always as identity primary key,
  wi_investor_id text not null,
  platform       text not null check (platform in ('With Intelligence', 'iConnections', 'Preqin', 'Taranis research')),
  field          text not null,
  value          text not null,
  as_of          date,
  note           text,
  entered_by     text not null,
  entered_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create index if not exists allocator_platform_facts_wi_idx on public.allocator_platform_facts (wi_investor_id) where deleted_at is null;
alter table public.allocator_platform_facts enable row level security;
revoke all on public.allocator_platform_facts from public, anon, authenticated;

create or replace function public.console_platform_facts(p_wi text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_console_user() then raise exception 'Console users only.' using errcode = 'insufficient_privilege'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('platform', platform, 'field', field, 'value', value, 'as_of', as_of,
            'note', note, 'entered_at', entered_at) order by platform, id)
     from allocator_platform_facts where wi_investor_id = p_wi and deleted_at is null), '[]'::jsonb);
end $$;
revoke all on function public.console_platform_facts(text) from public, anon;
grant execute on function public.console_platform_facts(text) to authenticated;

commit;
