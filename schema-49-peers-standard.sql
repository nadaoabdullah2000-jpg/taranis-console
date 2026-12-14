-- schema-49: the peer record standard (14 Dec 2026). docs/peers-standard.md is the written standard; peers-core.js
-- (ENUMS, checkPeer, standardize) holds the same lists for the console, the seed and the Excel importer, and
-- tests/peers-standard.test.mjs keeps the two equal.
-- Applies on top of schema-46 (its writer as edited for schema-47) and schema-48. One transaction.
-- Existing rows: a known value in another spelling ("Quant tech", "Mutual fund", "SMA / separate") is rewritten in the standard
-- spelling, after a backup (peers_backup_20261214_standard) and with one peer_dedupe_log line per value (action 'standardized').
-- A value that is not a known spelling is left alone; the checks then refuse the whole file, so nothing half-applies.
-- What it adds:
--   * columns: iconn_url (iConnections profile), iconn_comment (Grok Bot's iConnections comment), website_url, linkedin_url,
--     field_sources (per-figure source and date: { "<field>": { "url", "source_name", "as_of", "data_quality" } }).
--   * peers_fn.enum_values / fold_enum / canon / standardize, used by peers_fn.ingest before matching.
--   * checks on public.peers: standard values only, AUM above 0, returns as decimals, links on the right sites.
--   * peers_fn.ingest: the live schema-46 function plus the standard step and the field_sources merge (nothing else changes).
-- UNDO (one transaction): alter table public.peers drop constraint peers_std_enums, drop constraint peers_std_money, drop constraint peers_std_returns,
--         drop constraint peers_std_links;  then run the peers_fn.ingest section of schema-46-peers.sql again;
--       update public.peers p set style = b.style, bucket = b.bucket, veh = b.veh, liquidity = b.liquidity, data_quality = b.data_quality
--         from public.peers_backup_20261214_standard b where b.id = p.id;
--       The new columns stay (they hold only loaded data; rename, never drop data).

begin;

alter table public.peers add column if not exists iconn_url text, add column if not exists iconn_comment text,
  add column if not exists website_url text, add column if not exists linkedin_url text, add column if not exists field_sources jsonb;

create or replace function peers_fn.enum_values(field text) returns text[] language sql immutable as $$
  select case field
    when 'style' then array['Growth L/S', 'Tech L/S', 'TMT L/S', 'Quant Tech', 'Other']
    when 'bucket' then array['High', 'Medium', 'Low']
    when 'veh' then array['HF / LP', 'UCITS', 'Mutual Fund', 'SMA / Separate', 'ETF', 'Other']
    when 'liquidity' then array['Daily', 'Monthly', 'Quarterly', 'n/a']
    when 'data_quality' then array['Verified public', 'Estimate / partial', 'Unverified']
  end
$$;
create or replace function peers_fn.fold_enum(s text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(lower(coalesce(s, '')), '\s+', ' ', 'g'), '\s*/\s*', ' / ', 'g'))
$$;
-- "quant tech" -> "Quant Tech"; a value that is not in the list -> null (never guessed)
create or replace function peers_fn.canon(field text, val text) returns text language sql immutable as $$
  select x from unnest(peers_fn.enum_values(field)) x where peers_fn.fold_enum(x) = peers_fn.fold_enum(val) limit 1
$$;
create or replace function peers_fn.link_ok(u text, site text) returns boolean language sql immutable as $$
  select u is null or (u ~* '^https?://[^/\s]+' and (site is null
    or lower(substring(u from '^[a-zA-Z]+://([^/:?#]+)')) ~ ('(^|\.)' || replace(site, '.', '\.') || '$')))
$$;

-- one peer row in, { row, rejected[] } out: text trimmed, "" left out, standard spelling, field-level refusals
create or replace function peers_fn.standardize(r jsonb) returns jsonb language plpgsql immutable as $$
declare o jsonb := r; rej jsonb := '[]'; k text; t text; c text; site text;
begin
  for k, t in select key, value #>> '{}' from jsonb_each(r) where jsonb_typeof(value) = 'string' loop
    if btrim(t) = '' then o := o - k; elsif btrim(t) <> t then o := jsonb_set(o, array[k], to_jsonb(btrim(t))); end if;
  end loop;
  foreach k in array array['style', 'bucket', 'veh', 'liquidity', 'data_quality'] loop
    if jsonb_typeof(o -> k) = 'string' then
      c := peers_fn.canon(k, o ->> k);
      if c is null then
        rej := rej || jsonb_build_object('field', k, 'value', o -> k, 'reason', 'Not one of: ' || array_to_string(peers_fn.enum_values(k), ', ') || '. Ignored.');
        o := o - k;
      else o := jsonb_set(o, array[k], to_jsonb(c)); end if;
    end if;
  end loop;
  foreach k in array array['aum_wi', 'strategy_aum_wi', 'aum_tms'] loop
    if jsonb_typeof(o -> k) = 'number' and (o ->> k)::numeric <= 0 then
      rej := rej || jsonb_build_object('field', k, 'value', o -> k, 'reason', 'AUM must be above 0 (millions of USD); send null when unknown. Ignored.');
      o := o - k;
    end if;
  end loop;
  for k, site in select * from (values ('wi_url', 'withintelligence.com'), ('iconn_url', 'iconnections.io'), ('linkedin_url', 'linkedin.com'),
                                       ('website_url', null), ('url', null)) l(f, s) loop
    if jsonb_typeof(o -> k) = 'string' then
      if not peers_fn.link_ok(o ->> k, site) then
        rej := rej || jsonb_build_object('field', k, 'value', o -> k, 'reason', coalesce('Must be a link on ' || site, 'Not an http(s) link') || '. Ignored.');
        o := o - k;
      elsif k = 'iconn_url' and (o ->> k) ~* '/list/external' then
        rej := rej || jsonb_build_object('field', k, 'value', o -> k, 'reason', 'An External Allocators (Preqin data) link, not an iConnections profile. Ignored.');
        o := o - k;
      end if;
    end if;
  end loop;
  if o ? 'field_sources' and jsonb_typeof(o -> 'field_sources') not in ('object', 'null') then
    rej := rej || jsonb_build_object('field', 'field_sources', 'reason', 'Must be an object keyed by field name. Ignored.');
    o := o - 'field_sources';
  end if;
  return jsonb_build_object('row', o, 'rejected', rej);
end $$;

-- Existing rows: backup, log every value, then the standard spelling (known spellings only).
create table if not exists public.peers_backup_20261214_standard as select * from public.peers;
alter table public.peers_backup_20261214_standard enable row level security;
revoke all on public.peers_backup_20261214_standard from anon, authenticated;
insert into public.peer_dedupe_log (action, status, by_rule, peer_id, detail)
  select 'standardized', 'applied', 'schema-49', p.id, jsonb_build_object('field', v.f, 'old', v.old, 'new', peers_fn.canon(v.f, v.old))
    from public.peers p, lateral (values ('style', p.style), ('bucket', p.bucket), ('veh', p.veh), ('liquidity', p.liquidity), ('data_quality', p.data_quality)) v(f, old)
   where v.old is not null and peers_fn.canon(v.f, v.old) is not null and peers_fn.canon(v.f, v.old) <> v.old;
update public.peers set style = coalesce(peers_fn.canon('style', style), style), bucket = coalesce(peers_fn.canon('bucket', bucket), bucket),
  veh = coalesce(peers_fn.canon('veh', veh), veh), liquidity = coalesce(peers_fn.canon('liquidity', liquidity), liquidity),
  data_quality = coalesce(peers_fn.canon('data_quality', data_quality), data_quality)
 where (style, bucket, veh, liquidity, data_quality) is distinct from (coalesce(peers_fn.canon('style', style), style), coalesce(peers_fn.canon('bucket', bucket), bucket),
  coalesce(peers_fn.canon('veh', veh), veh), coalesce(peers_fn.canon('liquidity', liquidity), liquidity), coalesce(peers_fn.canon('data_quality', data_quality), data_quality));

alter table public.peers drop constraint if exists peers_std_enums, drop constraint if exists peers_std_money,
  drop constraint if exists peers_std_returns, drop constraint if exists peers_std_links;
alter table public.peers
  add constraint peers_std_enums check (
    (style is null or style = any(peers_fn.enum_values('style'))) and (bucket is null or bucket = any(peers_fn.enum_values('bucket')))
    and (veh is null or veh = any(peers_fn.enum_values('veh'))) and (liquidity is null or liquidity = any(peers_fn.enum_values('liquidity')))
    and (data_quality is null or data_quality = any(peers_fn.enum_values('data_quality')))),
  add constraint peers_std_money check ((aum_wi is null or aum_wi > 0) and (strategy_aum_wi is null or strategy_aum_wi > 0) and (aum_tms is null or aum_tms > 0)),
  add constraint peers_std_returns check (greatest(abs(coalesce(nov, 0)), abs(coalesce(sep_nov, 0)), abs(coalesce(ytd, 0)), abs(coalesce(r2025, 0)),
    abs(coalesce(ann3y, 0)), abs(coalesce(max_dd, 0)), abs(coalesce(since_inception, 0)), abs(coalesce(return_1y, 0))) <= 10),
  add constraint peers_std_links check (peers_fn.link_ok(wi_url, 'withintelligence.com') and peers_fn.link_ok(iconn_url, 'iconnections.io')
    and peers_fn.link_ok(linkedin_url, 'linkedin.com') and peers_fn.link_ok(website_url, null));

-- ---------------------------------------------------------------------------------------------------------------------
-- The one writer, as in schema-46, with the standard step and the field_sources merge.
create or replace function peers_fn.ingest(p jsonb, p_dry_run boolean default true, p_plan text default null, p_by text default 'system')
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
#variable_conflict use_variable
declare
  plan text := md5('peers|' || coalesce(p::text, ''));
  src text := p ->> 'source';
  run_id bigint; r jsonb; std jsonb; k text; v jsonb; cur jsonb; matched text; by_rule text; cands text[]; ids text[];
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
    -- the peer standard (schema-47): spelling made standard, values that break it are reported and left out, never guessed
    std := peers_fn.standardize(r);
    r := std -> 'row';
    rejected := rejected || coalesce((select jsonb_agg(x || jsonb_build_object('id', r -> 'id')) from jsonb_array_elements(std -> 'rejected') x), '[]');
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
      elsif k = 'field_sources' then
        -- per-figure sources add up: a field's new source and date replace that field's entry only
        if not ((cur -> k) @> v) then sets := sets || format('field_sources = coalesce(field_sources, %L::jsonb) || %L::jsonb', '{}', v::text); changed := true; end if;
        continue;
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

revoke all on schema peers_fn from public, anon, authenticated;

commit;
