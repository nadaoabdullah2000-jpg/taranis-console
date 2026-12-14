-- schema-46: Taranis's Peers module (14 Dec 2026). Replaces the never-applied schema-44-peer-funds.sql (peer_funds was
-- never created; nothing depends on it). Tables of their own: nothing here reads or writes wi_mandates (the alerts) and the
-- alerts never read these tables. No sample data: rows come only from the user's files (seed / Excel) or the n8n workflow.
-- Returns are decimals (0.0412 = +4.12%); AUM in millions; null = no figure (shown "n/a", never 0).
-- Every write goes through peers_fn.ingest (matching, no-null-overwrite, conflicts, review queue, dedupe log, run log);
-- console users read through RLS; nobody writes through the public API.
-- UNDO (tables are new and hold only loaded data; rename, never drop data):
--   alter table public.peers rename to peers_retired_20261214;  (and likewise for each peer_* table, tms_profile, peer_settings)
--   drop schema peers_fn cascade;  drop function public.peers_ingest(jsonb, boolean, text);  drop function public.peers_export(jsonb);

create schema if not exists peers_fn;

create table if not exists public.peers (
  id text primary key,                                   -- from the file (wi-<WI Fund ID>, tms-<slug>) or the sender
  src text,                                              -- WI / TMS / both / n8n
  status text not null default 'active',                 -- active / check / inactive / excluded_by_decision
  name text not null, manager text,
  wi_id text, wi_url text, wi_grp smallint,
  bucket text, style text, veh text, geo text, liquidity text, liquidity_note text,
  aum_wi numeric, aum_wi_as_of date, strategy_aum_wi numeric,
  aum_tms numeric, aum_tms_note text, aum_tms_level text, aum_as_of date, aum_source_type text,
  nov numeric, sep_nov numeric, ytd numeric, ytd_as_of text, ytd_basis text,
  r2025 numeric, ann3y numeric, max_dd numeric, since_inception numeric, return_1y numeric, vol_ann numeric,
  as_of date, identifier text, url text,
  source_name text, source_note text, data_quality text, tms_status text, similarity text, peer_model text,
  strategy_blurb text, gross_net text, benchmark text, share_classes_text text, ticker_id text, run_id text,
  last_reviewed date, related_from text, related_vehicle text,
  strategy_primary text, strategy_secondary text, approach text, industries text, tech_basis text,
  inception date, domicile text, location text, notes text,
  source_file text, last_source text check (last_source in ('seed', 'excel', 'n8n')),
  merged_into text references public.peers(id),                 -- set by a person's merge in the review queue (schema-47)
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create unique index if not exists peers_wi_id_uq on public.peers (wi_id) where wi_id is not null and deleted_at is null;
create index if not exists peers_bucket_idx on public.peers (bucket);
create index if not exists peers_wi_grp_idx on public.peers (wi_grp);
create index if not exists peers_src_idx on public.peers (src);
create index if not exists peers_status_idx on public.peers (status);
create index if not exists peers_style_idx on public.peers (style);
create index if not exists peers_geo_idx on public.peers (geo);
create index if not exists peers_veh_idx on public.peers (veh);

create table if not exists public.peer_identifiers (
  peer_id text not null references public.peers(id), id_type text not null, id_value text not null,
  primary key (peer_id, id_type, id_value)
);
create index if not exists peer_identifiers_lookup on public.peer_identifiers (id_type, id_value);

create table if not exists public.peer_share_classes (
  id bigint generated always as identity primary key, peer_id text not null references public.peers(id),
  wi_id text, name text not null, wi_url text, nov numeric, sep_nov numeric, ytd numeric, aum_wi numeric, inception date, notes text,
  source text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (peer_id, wi_id, name)
);

create table if not exists public.peer_metrics_history (
  id bigint generated always as identity primary key, peer_id text not null references public.peers(id),
  period text, metric text not null, value numeric, value_text text, basis text, source text, run_id bigint, ingested_at timestamptz not null default now()
);
create index if not exists peer_metrics_history_peer on public.peer_metrics_history (peer_id, metric, period);

create table if not exists public.peer_benchmark (
  period text primary key, data jsonb not null, source text, run_id bigint, updated_at timestamptz not null default now()
);
create table if not exists public.peer_groups (
  kind text not null check (kind in ('wi_group', 'tms_bucket')), key text not null, data jsonb not null, source text,
  updated_at timestamptz not null default now(), primary key (kind, key)
);
create table if not exists public.peer_flagship_profiles (
  id bigint generated always as identity primary key, name text not null unique, peer_id text references public.peers(id),
  peer_candidates text[] not null default '{}',
  manager_origin text, style text, strategy text, watch_points text, universe text, exposure text,
  aum_m numeric, aum_basis text, ytd numeric, ytd_basis text, y2023 numeric, y2024 numeric, y2025 numeric, cum_3y numeric,
  perf_notes text, worst_loss text, original jsonb, source text, run_id bigint,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.peer_sources (
  id bigint generated always as identity primary key, subject text not null, url text, text text, subject_original text,
  link_status text, link_checked_at timestamptz, source text, unique (subject, url)
);
create table if not exists public.peer_excluded (
  id bigint generated always as identity primary key, name text, manager text, source text, reason text not null, status text,
  url text, detail text, unique (name, source, reason)
);
create table if not exists public.peer_import_runs (
  id bigint generated always as identity primary key, source text not null check (source in ('seed', 'excel', 'n8n')),
  run_name text not null, file_name text, plan_id text, dry_run boolean not null,
  started_at timestamptz not null default now(), finished_at timestamptz,
  inserted int not null default 0, updated int not null default 0, unchanged int not null default 0, skipped int not null default 0,
  queued int not null default 0, flagged_conflicts int not null default 0, status text not null default 'running',
  result jsonb, error_log jsonb, by_whom text
);
create unique index if not exists peer_import_runs_once on public.peer_import_runs (source, run_name) where not dry_run and status = 'done';
create table if not exists public.peer_dedupe_log (
  id bigint generated always as identity primary key, run_id bigint references public.peer_import_runs(id),
  action text not null, status text not null, by_rule text, peer_id text, other_ids text[], detail jsonb, created_at timestamptz not null default now()
);
create table if not exists public.peer_review_queue (
  id bigint generated always as identity primary key, run_id bigint references public.peer_import_runs(id),
  kind text not null, incoming jsonb not null, reason text not null, candidates text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'approved', 'merged', 'rejected')),
  decided_by text, decided_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.tms_profile (
  id smallint primary key default 1 check (id = 1),
  mandate text, approach text, typical_exposure text, universe text, vehicle_liquidity text, track_record text,
  updated_at timestamptz, updated_by text
);
insert into public.tms_profile (id) values (1) on conflict do nothing;      -- one empty row, as specified
create table if not exists public.peer_settings (key text primary key, value jsonb, updated_at timestamptz not null default now());

-- RLS: console users read everything; tms_profile is the one table they edit directly; everything else via peers_fn.
do $$ declare t text; begin
  foreach t in array array['peers', 'peer_identifiers', 'peer_share_classes', 'peer_metrics_history', 'peer_benchmark', 'peer_groups',
    'peer_flagship_profiles', 'peer_sources', 'peer_excluded', 'peer_import_runs', 'peer_dedupe_log', 'peer_review_queue', 'tms_profile', 'peer_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists console_read on public.%I', t);
    execute format('create policy console_read on public.%I for select to authenticated using (public.is_console_user())', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant update (mandate, approach, typical_exposure, universe, vehicle_liquidity, track_record, updated_at, updated_by) on public.tms_profile to authenticated;
drop policy if exists console_edit on public.tms_profile;
create policy console_edit on public.tms_profile for update to authenticated using (public.is_console_user()) with check (public.is_console_user());

-- ---------------------------------------------------------------------------------------------------------------------
-- Identifiers and names, the same rules as peers-core.js (parseIdentifiers / normName).
create or replace function peers_fn.identifiers(cell text) returns table (id_type text, id_value text)
language plpgsql immutable as $$
declare s text := upper(coalesce(cell, '')); m text[]; rest text;
begin
  rest := s;
  for m in select regexp_matches(rest, '(?:IAPD\s+)?CRD\s*(?:#|NO\.?|:)?\s*(\d{3,8})', 'g') loop id_type := 'CRD'; id_value := m[1]; return next; end loop;
  rest := regexp_replace(rest, '(?:IAPD\s+)?CRD\s*(?:#|NO\.?|:)?\s*\d{3,8}', ' ', 'g');
  for m in select regexp_matches(rest, 'SFC(?:\s+CE)?\s*(?:#|NO\.?|:)?\s*([A-Z]{3}\s?\d{3})', 'g') loop id_type := 'SFC_CE'; id_value := replace(m[1], ' ', ''); return next; end loop;
  rest := regexp_replace(rest, 'SFC(?:\s+CE)?\s*(?:#|NO\.?|:)?\s*[A-Z]{3}\s?\d{3}', ' ', 'g');
  for m in select regexp_matches(rest, 'CIK\s*(?:#|NO\.?|:)?\s*(\d{4,10})', 'g') loop id_type := 'CIK'; id_value := m[1]; return next; end loop;
  rest := regexp_replace(rest, 'CIK\s*(?:#|NO\.?|:)?\s*\d{4,10}', ' ', 'g');
  for m in select regexp_matches(rest, '(?:MAS\s+)?UEN\s*(?:#|NO\.?|:)?\s*([0-9]{8,9}[A-Z]|[STR]\d{2}[A-Z]{2}\d{4}[A-Z])', 'g') loop id_type := 'MAS_UEN'; id_value := m[1]; return next; end loop;
  rest := regexp_replace(rest, '(?:MAS\s+)?UEN\s*(?:#|NO\.?|:)?\s*([0-9]{8,9}[A-Z]|[STR]\d{2}[A-Z]{2}\d{4}[A-Z])', ' ', 'g');
  for m in select regexp_matches(rest, 'LEI\s*(?:#|NO\.?|:)?\s*([A-Z0-9]{20})', 'g') loop id_type := 'LEI'; id_value := m[1]; return next; end loop;
  rest := regexp_replace(rest, 'LEI\s*(?:#|NO\.?|:)?\s*[A-Z0-9]{20}', ' ', 'g');
  for m in select regexp_matches(rest, '\m([A-Z]{2}[A-Z0-9]{9}\d)\M', 'g') loop
    if m[1] ~ '^[A-Z]{2}' and substr(m[1], 3) ~ '\d' then id_type := 'ISIN'; id_value := m[1]; return next; end if;
  end loop;
  for m in select regexp_matches(rest, '\m([A-Z0-9]{18}\d{2})\M', 'g') loop id_type := 'LEI'; id_value := m[1]; return next; end loop;
end $$;

create or replace function peers_fn.norm_name(s text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(s, '')), '\(.*?\)', ' ', 'g'),
    '&', ' and ', 'g'), '\m(l\.?l\.?c|l\.?l\.?p|l\.?p|ltd|limited|inc|incorporated|plc|s\.?a|s\.?a\.?r\.?l|ag|gmbh|co|corp|corporation|company|pte|bv|nv|sicav|icav)\M\.?', ' ', 'g'),
    '[^a-z0-9]+', ' ', 'g'), '\s+', ' ', 'g'))
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- The one writer. p = { source: seed|excel|n8n, run_name, file_name?, as_of?, peers[], share_classes[], profiles[],
--   benchmark?{period,...}, groups?{wi_groups[], tms_buckets[]}, sources[], excluded[], settings?{key: value}, proposals[] }.
-- Dry run (default): nothing is written; returns the plan_id. A write needs that plan_id for exactly the same payload.
create or replace function peers_fn.ingest(p jsonb, p_dry_run boolean default true, p_plan text default null, p_by text default 'system')
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
#variable_conflict use_variable
declare
  plan text := md5('peers|' || coalesce(p::text, ''));
  src text := p ->> 'source';
  run_id bigint; r jsonb; k text; v jsonb; cur jsonb; matched text; by_rule text; cands text[]; ids text[];
  ins jsonb := '[]'; upd jsonb := '[]'; same int := 0; queued jsonb := '[]'; rejected jsonb := '[]'; conflicts jsonb := '[]';
  sets text[]; notes_add text; old_asof text; new_asof text; nk text; prev jsonb; changed boolean;
  cols text[] := array(select column_name::text from information_schema.columns where table_schema = 'public' and table_name = 'peers'
                       and column_name not in ('id', 'created_at', 'updated_at', 'deleted_at', 'source_file', 'last_source'));
  n_extra jsonb := '{}';
  new_ids text[] := '{}';   -- peers inserted by this run: never matched against, so the dry run and the write agree
  via_merge boolean := false;   -- the match was a row a person merged into another (schema-47)
begin
  if src is null or src not in ('seed', 'excel', 'n8n') then raise exception 'source must be seed, excel or n8n'; end if;
  if coalesce(p ->> 'run_name', '') = '' then raise exception 'run_name is required'; end if;
  if not p_dry_run and p_plan is distinct from plan then raise exception 'Run a dry run of this exact payload first and send its plan_id.'; end if;
  -- idempotent: a run already written returns its stored result
  select result into prev from peer_import_runs where source = src and run_name = p ->> 'run_name' and not dry_run and status = 'done';
  if prev is not null then return prev || jsonb_build_object('repeat', true, 'note', 'This run was already written; nothing changed.'); end if;
  if not p_dry_run then
    insert into peer_import_runs (source, run_name, file_name, plan_id, dry_run, by_whom) values (src, p ->> 'run_name', p ->> 'file_name', plan, false, p_by) returning id into run_id;
  end if;

  for r in select value from jsonb_array_elements(coalesce(p -> 'peers', '[]')) loop
    if jsonb_typeof(r) <> 'object' or coalesce(btrim(r ->> 'name'), '') = '' then
      rejected := rejected || jsonb_build_object('id', r -> 'id', 'reason', 'No name.'); continue; end if;
    -- unknown keys are rejected per field, not silently stored
    for k in select jsonb_object_keys(r) loop
      if k <> 'id' and not (k = any(cols)) then rejected := rejected || jsonb_build_object('id', r -> 'id', 'field', k, 'reason', 'Unknown field, ignored.'); end if;
    end loop;
    matched := null; by_rule := null; cands := '{}';
    -- 0. the same id (a re-seed or a re-send of a known peer)
    if r ? 'id' and exists (select 1 from peers where id = r ->> 'id' and deleted_at is null) then matched := r ->> 'id'; by_rule := 'id'; end if;
    -- 1. wi_id
    if matched is null and nullif(r ->> 'wi_id', '') is not null then
      select id into matched from peers where wi_id = r ->> 'wi_id' and deleted_at is null and not (id = any(new_ids)); if matched is not null then by_rule := 'wi_id'; end if;
    end if;
    -- 2. identifiers: one peer -> update; several -> review
    if matched is null and nullif(r ->> 'identifier', '') is not null then
      select coalesce(array_agg(distinct coalesce(pp.merged_into, i.peer_id)), '{}') into ids from peers_fn.identifiers(r ->> 'identifier') x
        join peer_identifiers i on i.id_type = x.id_type and i.id_value = x.id_value join peers pp on pp.id = i.peer_id and pp.deleted_at is null and not (pp.id = any(new_ids));
      if cardinality(ids) = 1 then matched := ids[1]; by_rule := 'identifier';
      elsif cardinality(ids) > 1 then cands := ids; by_rule := 'identifier'; end if;
    end if;
    -- 3. name: never merged; to the review queue
    if matched is null and cardinality(cands) = 0 then
      nk := peers_fn.norm_name(coalesce(nullif(r ->> 'manager', ''), r ->> 'name'));
      if nk <> '' then
        select coalesce(array_agg(id), '{}') into cands from peers where deleted_at is null and peers_fn.norm_name(coalesce(manager, name)) = nk
          and (not (r ? 'id') or id <> r ->> 'id') and not (id = any(new_ids)) and merged_into is null;
        if cardinality(cands) > 0 then by_rule := 'name'; end if;
      end if;
    end if;
    -- a row a person merged into another: the update goes to the row that stays
    --   and fills only its blanks, as the merge did (the values the merge kept are not flipped by a later send)
    via_merge := false;
    if matched is not null then
      select coalesce(merged_into, id), merged_into is not null into matched, via_merge from peers where id = matched;
    end if;
    if matched is null and cardinality(cands) > 0 then
      queued := queued || jsonb_build_object('id', r -> 'id', 'name', r ->> 'name', 'by', by_rule, 'candidates', to_jsonb(cands));
      if not p_dry_run then
        insert into peer_review_queue (run_id, kind, incoming, reason, candidates)
        values (run_id, 'peer', r, case when by_rule = 'name' then 'Matched on manager name only: a person decides.' else 'Identifiers point at several peers.' end, cands);
      end if;
      continue;
    end if;
    if matched is null then
      -- insert
      ins := ins || jsonb_build_object('id', coalesce(r ->> 'id', src || '-' || md5(r::text)), 'name', r ->> 'name');
      new_ids := new_ids || coalesce(r ->> 'id', src || '-' || md5(r::text));
      if not p_dry_run then
        insert into peers select * from jsonb_populate_record(null::peers, r || jsonb_build_object(
          'id', coalesce(r ->> 'id', src || '-' || md5(r::text)), 'source_file', p ->> 'file_name', 'last_source', src,
          'created_at', now(), 'updated_at', now(), 'status', coalesce(r ->> 'status', 'active')));
        insert into peer_identifiers select coalesce(r ->> 'id', src || '-' || md5(r::text)), x.id_type, x.id_value from peers_fn.identifiers(r ->> 'identifier') x on conflict do nothing;
      end if;
      continue;
    end if;
    -- update: never null over a value; a differing value keeps the newer dated one; the other goes to history
    select to_jsonb(pp) into cur from peers pp where id = matched;
    sets := '{}'; notes_add := ''; changed := false;
    old_asof := cur ->> 'as_of'; new_asof := coalesce(r ->> 'as_of', p ->> 'as_of');
    for k, v in select key, value from jsonb_each(r) loop
      if k = 'id' or not (k = any(cols)) or v = 'null'::jsonb or v = '""'::jsonb then continue; end if;
      if cur -> k is null or cur -> k = 'null'::jsonb then
        sets := sets || format('%I = (jsonb_populate_record(null::peers, %L::jsonb)).%I', k, jsonb_build_object(k, v)::text, k); changed := true;
      elsif (cur -> k) = v or (jsonb_typeof(v) = 'number' and jsonb_typeof(cur -> k) = 'number' and (cur ->> k)::numeric = (v #>> '{}')::numeric) then
        continue;
      elsif via_merge then
        continue;   -- reached through a person's merge: blanks only
      elsif k in ('notes', 'status', 'src') then
        if k = 'src' and (cur ->> 'src') <> (v #>> '{}') and (cur ->> 'src') <> 'both' then sets := sets || format('src = %L', 'both'); changed := true; end if;
        continue;
      elsif k = 'name' then
        continue;   -- the stored name stays; the other spelling is kept in peer_dedupe_log (incoming_name)
      elsif k = 'identifier' then
        -- identifiers add up, never replace: append only those not already held
        if exists (select 1 from peers_fn.identifiers(v #>> '{}') x where (x.id_type, x.id_value) not in (select * from peers_fn.identifiers(cur ->> 'identifier'))) then
          sets := sets || format('identifier = %L', (cur ->> 'identifier') || '; ' || (v #>> '{}')); changed := true;
        end if;
        continue;
      elsif k in ('as_of', 'aum_wi_as_of', 'aum_as_of', 'last_reviewed') then
        -- dates that mark the period: a newer one applies, an older one is ignored; neither is a conflict
        if (v #>> '{}') > (cur ->> k) then sets := sets || format('%I = %L', k, v #>> '{}'); changed := true; end if;
        continue;
      else
        conflicts := conflicts || jsonb_build_object('peer', matched, 'field', k, 'old', cur -> k, 'new', v,
          'kept', case when old_asof is null or (new_asof is not null and new_asof >= old_asof) then 'new' else 'old' end);
        if old_asof is null or (new_asof is not null and new_asof >= old_asof) then
          sets := sets || format('%I = (jsonb_populate_record(null::peers, %L::jsonb)).%I', k, jsonb_build_object(k, v)::text, k); changed := true;
          if not p_dry_run then insert into peer_metrics_history (peer_id, period, metric, value, value_text, basis, source, run_id)
            values (matched, old_asof, k, case when jsonb_typeof(cur -> k) = 'number' then (cur ->> k)::numeric end, case when jsonb_typeof(cur -> k) <> 'number' then cur ->> k end, 'replaced', cur ->> 'last_source', run_id); end if;
        elsif not p_dry_run then insert into peer_metrics_history (peer_id, period, metric, value, value_text, basis, source, run_id)
            values (matched, new_asof, k, case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric end, case when jsonb_typeof(v) <> 'number' then v #>> '{}' end, 'older value not applied', src, run_id);
        end if;
        notes_add := notes_add || ' Conflict ' || to_char(now(), 'YYYY-MM-DD') || ': ' || k || ' ' || coalesce(cur ->> k, '') || ' vs ' || coalesce(v #>> '{}', '') || '.';
      end if;
    end loop;
    if notes_add <> '' then sets := sets || format('notes = btrim(coalesce(notes, %L) || %L)', '', notes_add); end if;
    if cardinality(sets) = 0 then same := same + 1; continue; end if;
    upd := upd || jsonb_build_object('id', matched, 'by', by_rule, 'name', r ->> 'name');
    if not p_dry_run then
      execute format('update peers set %s, updated_at = now(), last_source = %L, source_file = coalesce(%L, source_file) where id = %L',
                     array_to_string(sets, ', '), src, p ->> 'file_name', matched);
      insert into peer_identifiers select matched, x.id_type, x.id_value from peers_fn.identifiers(r ->> 'identifier') x on conflict do nothing;
      if by_rule <> 'id' then insert into peer_dedupe_log (run_id, action, status, by_rule, peer_id, detail)
        values (run_id, 'merged', 'applied', by_rule, matched, jsonb_build_object('incoming_id', r -> 'id', 'incoming_name', r ->> 'name')); end if;
    end if;
  end loop;

  -- the other sections (written only on a real run; counted in the dry run)
  if not p_dry_run then
    insert into peer_share_classes (peer_id, wi_id, name, wi_url, nov, sep_nov, ytd, aum_wi, inception, notes, source)
      select s ->> 'parent_id', s ->> 'wi_id', s ->> 'name', s ->> 'wi_url', (s ->> 'nov')::numeric, (s ->> 'sep_nov')::numeric, (s ->> 'ytd')::numeric,
             (s ->> 'aum_wi')::numeric, (s ->> 'inception')::date, s ->> 'notes', src
        from jsonb_array_elements(coalesce(p -> 'share_classes', '[]')) s where exists (select 1 from peers where id = s ->> 'parent_id')
      on conflict (peer_id, wi_id, name) do nothing;
    insert into peer_flagship_profiles (name, peer_id, peer_candidates, manager_origin, style, strategy, watch_points, universe, exposure, aum_m, aum_basis,
                                        ytd, ytd_basis, y2023, y2024, y2025, cum_3y, perf_notes, worst_loss, original, source, run_id)
      select f ->> 'name', case when exists (select 1 from peers where id = f ->> 'peer_id') then f ->> 'peer_id' end,
             coalesce(array(select jsonb_array_elements_text(f -> 'peer_candidates')), '{}'),
             f ->> 'manager_origin', f ->> 'style', f ->> 'strategy', f ->> 'watch_points', f ->> 'universe', f ->> 'exposure', (f ->> 'aum_m')::numeric, f ->> 'aum_basis',
             (f ->> 'ytd')::numeric, f ->> 'ytd_basis', (f ->> 'y2023')::numeric, (f ->> 'y2024')::numeric, (f ->> 'y2025')::numeric, (f ->> 'cum_3y')::numeric,
             f ->> 'perf_notes', f ->> 'worst_loss', f -> 'original_fr', src, run_id
        from jsonb_array_elements(coalesce(p -> 'profiles', '[]')) f
      on conflict (name) do update set   -- fill blanks only; a profile a person or an earlier run filled keeps its text
        manager_origin = coalesce(peer_flagship_profiles.manager_origin, excluded.manager_origin), style = coalesce(peer_flagship_profiles.style, excluded.style),
        strategy = coalesce(peer_flagship_profiles.strategy, excluded.strategy), watch_points = coalesce(peer_flagship_profiles.watch_points, excluded.watch_points),
        universe = coalesce(peer_flagship_profiles.universe, excluded.universe), exposure = coalesce(peer_flagship_profiles.exposure, excluded.exposure),
        aum_m = coalesce(peer_flagship_profiles.aum_m, excluded.aum_m), ytd = coalesce(peer_flagship_profiles.ytd, excluded.ytd), updated_at = now();
    insert into peer_sources (subject, url, text, subject_original, source)
      select s ->> 'subject', s ->> 'url', s ->> 'text', s ->> 'subject_fr', src from jsonb_array_elements(coalesce(p -> 'sources', '[]')) s
      on conflict (subject, url) do nothing;
    insert into peer_excluded (name, manager, source, reason, status, url, detail)
      select e ->> 'name', e ->> 'manager', e ->> 'source', e ->> 'reason', e ->> 'status', e ->> 'url', e ->> 'detail'
        from jsonb_array_elements(coalesce(p -> 'excluded', '[]')) e on conflict (name, source, reason) do nothing;
    if p ? 'benchmark' and coalesce(p #>> '{benchmark,period}', '') <> '' then
      insert into peer_benchmark (period, data, source, run_id) values (p #>> '{benchmark,period}', p -> 'benchmark', src, run_id)
      on conflict (period) do update set data = peer_benchmark.data || jsonb_strip_nulls(excluded.data), source = excluded.source, run_id = excluded.run_id, updated_at = now();
    end if;
    insert into peer_groups (kind, key, data, source)
      select 'wi_group', coalesce(g ->> 'wi_grp', g ->> 'label'), g, src from jsonb_array_elements(coalesce(p #> '{groups,wi_groups}', '[]')) g
      union all select 'tms_bucket', b ->> 'bucket', b, src from jsonb_array_elements(coalesce(p #> '{groups,tms_buckets}', '[]')) b
      on conflict (kind, key) do update set data = excluded.data, source = excluded.source, updated_at = now();
    insert into peer_settings (key, value) select key, value from jsonb_each(coalesce(p -> 'settings', '{}'))
      on conflict (key) do update set value = coalesce(excluded.value, peer_settings.value), updated_at = now();
    insert into peer_review_queue (run_id, kind, incoming, reason, candidates)
      select run_id, 'proposed_merge', d, 'Proposed WI/TMS pair found by manager name only: a person decides.',
             array(select c ->> 'id' from jsonb_array_elements(d -> 'tms_candidates') c)
        from jsonb_array_elements(coalesce(p -> 'proposals', '[]')) d;
    update peer_import_runs set finished_at = now(), status = 'done', inserted = jsonb_array_length(ins), updated = jsonb_array_length(upd), unchanged = same,
      skipped = jsonb_array_length(rejected), queued = jsonb_array_length(queued) + jsonb_array_length(coalesce(p -> 'proposals', '[]')),
      flagged_conflicts = jsonb_array_length(conflicts) where id = run_id;
  end if;
  n_extra := jsonb_build_object('share_classes', jsonb_array_length(coalesce(p -> 'share_classes', '[]')), 'profiles', jsonb_array_length(coalesce(p -> 'profiles', '[]')),
    'sources', jsonb_array_length(coalesce(p -> 'sources', '[]')), 'excluded', jsonb_array_length(coalesce(p -> 'excluded', '[]')),
    'proposals_to_review', jsonb_array_length(coalesce(p -> 'proposals', '[]')), 'benchmark_period', p #>> '{benchmark,period}');
  prev := jsonb_build_object('dry_run', p_dry_run, 'plan_id', plan, 'run_id', run_id, 'source', src, 'run_name', p ->> 'run_name',
    'summary', jsonb_build_object('inserted', jsonb_array_length(ins), 'updated', jsonb_array_length(upd), 'unchanged', same,
      'queued', jsonb_array_length(queued), 'rejected', jsonb_array_length(rejected), 'conflicts', jsonb_array_length(conflicts)) || n_extra,
    'updated', upd, 'queued', queued, 'rejected', rejected, 'conflicts', conflicts,
    'note', case when p_dry_run then 'Dry run: nothing was written. To write exactly this, send the same payload with dry_run false and this plan_id.'
                 else 'Written as import run ' || run_id || '.' end);
  if not p_dry_run then update peer_import_runs set result = prev where id = run_id; end if;
  return prev;
end $$;

-- Entry points: the Edge Function (service role) calls these; nobody else may.
create or replace function public.peers_ingest(p jsonb, p_dry_run boolean default true, p_plan text default null)
returns jsonb language sql security definer set search_path to 'public', 'pg_temp' as $$ select peers_fn.ingest(p, p_dry_run, p_plan, 'api') $$;
create or replace function public.peers_export(f jsonb default '{}')
returns jsonb language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select coalesce(jsonb_agg(to_jsonb(x) - 'deleted_at' order by x.name), '[]') from peers x
   where x.deleted_at is null
     and (f ->> 'status' is null or x.status = f ->> 'status') and (f ->> 'bucket' is null or x.bucket = f ->> 'bucket')
     and (f ->> 'wi_grp' is null or x.wi_grp::text = f ->> 'wi_grp') and (f ->> 'src' is null or x.src = f ->> 'src')
     and (f ->> 'q' is null or concat_ws(' ', x.name, x.manager, x.identifier, x.notes) ilike '%' || (f ->> 'q') || '%')
$$;
revoke all on function public.peers_ingest(jsonb, boolean, text), public.peers_export(jsonb) from public, anon, authenticated;
grant execute on function public.peers_ingest(jsonb, boolean, text), public.peers_export(jsonb) to service_role;
revoke all on schema peers_fn from public, anon, authenticated;
