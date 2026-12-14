-- schema-47: decisions on the Peers review queue (approve / merge / reject), with a preview and an undo.
--
-- A person decides from the console. Every decision is previewed first (p_dry_run true returns the plan and a plan_id);
-- the write needs that plan_id, so what is written is exactly what was shown. Nothing is overwritten:
--   * merge fills only the blanks of the row that stays; a value that differs is kept and listed (never replaced);
--     the YTD figure is filled only together with its basis, and not at all if the bases disagree;
--     notes are appended ("TMS note: ..."), never replaced;
--   * the absorbed row is not deleted: it gets status 'merged' and merged_into = the row that stays;
--   * approve inserts a queued incoming peer as a new peer;
--   * reject only closes the queue item.
-- Each decision writes one peer_dedupe_log line with the rows as they were before, which is what the undo restores.
-- The undo refuses when either row changed after the decision.
-- Also: ingest now follows merged_into, and a merged row is never offered again as a name candidate. That change is in
-- peers_fn.ingest in schema-46-peers.sql (edited 14 Dec 2026): apply that function block again together with this file.

alter table public.peers add column if not exists merged_into text references public.peers(id);

-- What a merge of `other` into `survivor` would do. Reads only the column list of peers; writes nothing.
create or replace function peers_fn.fill_plan(survivor jsonb, other jsonb)
returns jsonb language plpgsql stable set search_path to 'public', 'peers_fn', 'pg_temp' as $$
declare
  k text; v jsonb; fills jsonb := '{}'; kept jsonb := '{}'; flags jsonb := '[]'; note_add text;
  skip text[] := array['id', 'created_at', 'updated_at', 'deleted_at', 'source_file', 'last_source', 'name', 'src',
                       'status', 'merged_into', 'as_of', 'notes', 'ytd', 'ytd_basis', 'ytd_as_of'];
  blank_s boolean;
begin
  for k, v in select key, value from jsonb_each(other) loop
    if k = any(skip) or v = 'null'::jsonb or v = '""'::jsonb then continue; end if;
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'peers' and column_name = k) then continue; end if;
    if survivor -> k is null or survivor -> k in ('null'::jsonb, '""'::jsonb) then
      fills := fills || jsonb_build_object(k, v);
    elsif (survivor ->> k) is distinct from (other ->> k)
          and not (jsonb_typeof(v) = 'number' and jsonb_typeof(survivor -> k) = 'number' and (v #>> '{}')::numeric = (survivor ->> k)::numeric) then
      kept := kept || jsonb_build_object(k, jsonb_build_object('kept', survivor -> k, 'other', v));
    end if;
  end loop;
  -- YTD and its basis travel together
  blank_s := survivor -> 'ytd' is null or survivor -> 'ytd' = 'null'::jsonb;
  if blank_s and other -> 'ytd' is not null and other -> 'ytd' <> 'null'::jsonb then
    if coalesce(survivor ->> 'ytd_basis', '') in ('', coalesce(other ->> 'ytd_basis', '')) then
      fills := fills || jsonb_strip_nulls(jsonb_build_object('ytd', other -> 'ytd', 'ytd_basis', other -> 'ytd_basis', 'ytd_as_of', other -> 'ytd_as_of'));
    else
      flags := flags || jsonb_build_object('field', 'ytd', 'reason', 'YTD not filled: the two rows give different YTD bases. A person decides.',
                                           'other', other -> 'ytd', 'other_basis', other -> 'ytd_basis', 'kept_basis', survivor -> 'ytd_basis');
    end if;
  else
    foreach k in array array['ytd', 'ytd_basis', 'ytd_as_of'] loop
      if other -> k is not null and other -> k <> 'null'::jsonb and (survivor ->> k) is distinct from (other ->> k) then
        if survivor -> k is null or survivor -> k = 'null'::jsonb then
          if k <> 'ytd' and not blank_s then continue; end if;   -- a basis with no figure behind it is not copied
          fills := fills || jsonb_build_object(k, other -> k);
        else
          kept := kept || jsonb_build_object(k, jsonb_build_object('kept', survivor -> k, 'other', other -> k));
        end if;
      end if;
    end loop;
  end if;
  -- notes are appended, never replaced
  if coalesce(other ->> 'notes', '') <> '' and position(other ->> 'notes' in coalesce(survivor ->> 'notes', '')) = 0 then
    note_add := 'TMS note: ' || (other ->> 'notes');
  end if;
  return jsonb_build_object('fills', fills, 'kept', kept, 'flags', flags, 'notes_append', note_add,
                            'src_both', coalesce(survivor ->> 'src', '') <> coalesce(other ->> 'src', '') and other ->> 'src' is not null);
end $$;

create or replace function public.peers_review_decide(p_queue_id bigint, p_action text, p_target text default null,
                                                      p_dry_run boolean default true, p_plan text default null)
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
#variable_conflict use_variable
declare
  who text := coalesce(auth.jwt() ->> 'email', 'console');
  q peer_review_queue; s jsonb; o jsonb; survivor_id text; other_id text; fp jsonb; plan text; sets text[] := '{}';
  k text; v jsonb; new_id text; run_src text; ids_added jsonb := '[]'; res jsonb; log_id bigint;
begin
  if not public.is_console_user() then raise exception 'Only console users can decide review items.'; end if;
  if p_action not in ('merge', 'approve', 'reject') then raise exception 'Action must be merge, approve or reject.'; end if;
  select * into q from peer_review_queue where id = p_queue_id for update;
  if q.id is null then raise exception 'Review item % not found.', p_queue_id; end if;
  if q.status <> 'pending' then raise exception 'Review item % was already decided (%).', p_queue_id, q.status; end if;

  if p_action = 'merge' then
    if p_target is null or not (p_target = any(q.candidates)) then raise exception 'Choose one of the candidates to merge with.'; end if;
    if q.kind = 'proposed_merge' then
      survivor_id := q.incoming ->> 'wi_id'; other_id := p_target;            -- the WI row stays; the TMS row is absorbed
      select to_jsonb(p) into o from peers p where id = other_id and deleted_at is null;
    else
      survivor_id := p_target; other_id := null; o := q.incoming;              -- an incoming row fills the chosen peer
    end if;
    select to_jsonb(p) into s from peers p where id = survivor_id and deleted_at is null;
    if s is null then raise exception 'Peer % no longer exists.', survivor_id; end if;
    if o is null then raise exception 'Peer % no longer exists.', other_id; end if;
    if s ->> 'merged_into' is not null then raise exception 'Peer % was itself merged into %.', survivor_id, s ->> 'merged_into'; end if;
    fp := peers_fn.fill_plan(s, o);
    fp := fp || jsonb_build_object('stays', survivor_id, 'absorbed', other_id,
              'absorbed_already_merged_into', case when o ->> 'merged_into' is not null and o ->> 'merged_into' <> survivor_id then o ->> 'merged_into' end,
              'identifiers_added', (select coalesce(jsonb_agg(jsonb_build_object('id_type', i.id_type, 'id_value', i.id_value)), '[]')
                                      from (select id_type, id_value from peer_identifiers where peer_id = other_id
                                            union select x.id_type, x.id_value from peers_fn.identifiers(o ->> 'identifier') x) i
                                     where not exists (select 1 from peer_identifiers e where e.peer_id = survivor_id and e.id_type = i.id_type and e.id_value = i.id_value)));
  elsif p_action = 'approve' then
    if q.kind <> 'peer' then raise exception 'A proposed pair is merged or rejected, not approved.'; end if;
    new_id := coalesce(nullif(q.incoming ->> 'id', ''), 'review-' || p_queue_id);
    if exists (select 1 from peers where id = new_id) then raise exception 'A peer with id % already exists: merge instead.', new_id; end if;
    fp := jsonb_build_object('insert', new_id, 'name', q.incoming ->> 'name');
  else
    fp := jsonb_build_object('reject', p_queue_id);
  end if;

  plan := md5('review|' || p_queue_id || '|' || p_action || '|' || coalesce(p_target, '') || '|' || coalesce(s ->> 'updated_at', '') || '|'
              || coalesce(o ->> 'updated_at', '') || '|' || fp::text);
  res := jsonb_build_object('queue_id', p_queue_id, 'action', p_action, 'target', p_target, 'dry_run', p_dry_run, 'plan_id', plan, 'plan', fp);
  if p_dry_run then return res || jsonb_build_object('note', 'Preview only: nothing was written.'); end if;
  if p_plan is distinct from plan then raise exception 'The rows changed since the preview (or no preview was sent). Preview again.'; end if;

  if p_action = 'merge' then
    for k, v in select key, value from jsonb_each(fp -> 'fills') loop
      sets := sets || format('%I = (jsonb_populate_record(null::peers, %L::jsonb)).%I', k, jsonb_build_object(k, v)::text, k);
    end loop;
    if fp ->> 'notes_append' is not null then sets := sets || format('notes = btrim(coalesce(notes, %L) || %L)', '', ' ' || (fp ->> 'notes_append')); end if;
    if (fp ->> 'src_both')::boolean then sets := sets || format('src = %L', 'both'); end if;
    if cardinality(sets) > 0 then
      execute format('update peers set %s, updated_at = now() where id = %L', array_to_string(sets, ', '), survivor_id);
    end if;
    insert into peer_identifiers (peer_id, id_type, id_value)
      select survivor_id, i ->> 'id_type', i ->> 'id_value' from jsonb_array_elements(fp -> 'identifiers_added') i on conflict do nothing;
    if other_id is not null and o ->> 'merged_into' is null then
      update peers set status = 'merged', merged_into = survivor_id, updated_at = now() where id = other_id;
    end if;
    update peer_review_queue set status = 'merged', decided_by = who, decided_at = now() where id = p_queue_id;
  elsif p_action = 'approve' then
    select ir.source into run_src from peer_import_runs ir where ir.id = q.run_id;
    insert into peers select * from jsonb_populate_record(null::peers, q.incoming || jsonb_build_object(
      'id', new_id, 'last_source', coalesce(run_src, 'n8n'), 'created_at', now(), 'updated_at', now(),
      'status', coalesce(q.incoming ->> 'status', 'active'), 'deleted_at', null, 'merged_into', null));
    insert into peer_identifiers select new_id, x.id_type, x.id_value from peers_fn.identifiers(q.incoming ->> 'identifier') x on conflict do nothing;
    update peer_review_queue set status = 'approved', decided_by = who, decided_at = now() where id = p_queue_id;
  else
    update peer_review_queue set status = 'rejected', decided_by = who, decided_at = now() where id = p_queue_id;
  end if;

  insert into peer_dedupe_log (run_id, action, status, by_rule, peer_id, other_ids, detail)
  values (q.run_id, 'review_' || p_action, 'applied', 'person', coalesce(survivor_id, new_id), case when other_id is not null then array[other_id] end,
          jsonb_build_object('queue_id', p_queue_id, 'by', who, 'plan_id', plan, 'plan', fp,
                             'before', jsonb_build_object('stays', s, 'absorbed', case when other_id is not null then o end),
                             'after_updated_at', jsonb_build_object('stays', (select updated_at from peers where id = survivor_id),
                                                                    'absorbed', (select updated_at from peers where id = other_id))))
  returning id into log_id;
  return res || jsonb_build_object('log_id', log_id, 'note', 'Written. Undo is available from the review queue.');
end $$;

-- Undo the latest decision on one queue item: restores the rows as they were and puts the item back to pending.
create or replace function public.peers_review_undo(p_queue_id bigint)
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
#variable_conflict use_variable
declare
  who text := coalesce(auth.jwt() ->> 'email', 'console');
  q peer_review_queue; l peer_dedupe_log; cols text; b jsonb; k text;
begin
  if not public.is_console_user() then raise exception 'Only console users can undo review decisions.'; end if;
  select * into q from peer_review_queue where id = p_queue_id for update;
  if q.id is null or q.status = 'pending' then raise exception 'Review item % has no decision to undo.', p_queue_id; end if;
  select * into l from peer_dedupe_log where (detail ->> 'queue_id')::bigint = p_queue_id and action like 'review_%' and action <> 'review_undo'
     and status = 'applied' order by id desc limit 1;
  if l.id is null then raise exception 'No logged decision found for review item %.', p_queue_id; end if;
  select string_agg(quote_ident(column_name::text), ', ' order by ordinal_position) into cols
    from information_schema.columns where table_schema = 'public' and table_name = 'peers' and column_name <> 'id';

  if l.action = 'review_merge' then
    foreach k in array array['stays', 'absorbed'] loop
      b := l.detail #> array['before', k];
      if b is null or b = 'null'::jsonb then continue; end if;
      if (select updated_at from peers where id = b ->> 'id') is distinct from (l.detail #>> array['after_updated_at', k])::timestamptz then
        raise exception 'Peer % changed after this decision; undo it by hand.', b ->> 'id';
      end if;
      execute format('update peers set (%s) = (select %s from jsonb_populate_record(null::peers, $1)) where id = $2', cols, cols) using b, b ->> 'id';
    end loop;
    -- the identifier links this decision added (and only those)
    delete from peer_identifiers i using jsonb_array_elements(l.detail #> '{plan,identifiers_added}') a
     where i.peer_id = l.peer_id and i.id_type = a ->> 'id_type' and i.id_value = a ->> 'id_value';
  elsif l.action = 'review_approve' then
    update peers set deleted_at = now(), updated_at = now() where id = l.peer_id;   -- soft delete of the inserted peer
  end if;
  update peer_dedupe_log set status = 'undone' where id = l.id;
  update peer_review_queue set status = 'pending', decided_by = null, decided_at = null where id = p_queue_id;
  insert into peer_dedupe_log (run_id, action, status, by_rule, peer_id, detail)
    values (q.run_id, 'review_undo', 'applied', 'person', l.peer_id, jsonb_build_object('queue_id', p_queue_id, 'by', who, 'undid_log_id', l.id));
  return jsonb_build_object('queue_id', p_queue_id, 'undone', l.action, 'note', 'Undone: the rows are back as they were and the item is pending again.');
end $$;

revoke all on function public.peers_review_decide(bigint, text, text, boolean, text), public.peers_review_undo(bigint) from public, anon;
grant execute on function public.peers_review_decide(bigint, text, text, boolean, text), public.peers_review_undo(bigint) to authenticated;
revoke all on function peers_fn.fill_plan(jsonb, jsonb) from public, anon, authenticated;
