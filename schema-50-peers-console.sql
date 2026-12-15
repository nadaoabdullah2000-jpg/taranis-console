-- schema-50: the Peers module, operated from the console (15 Dec 2026). Peers objects only: public.peers, public.peer_* and
-- peers_fn. Nothing here reads or writes the allocator tables, WI 01, the Grok Bot question queue (grok.ask_requests) or n8n.
-- Needs schema-46 to 49 (field_sources comes from schema-49).
--
-- 1. Classification (High / Medium / Low) decided by a person in the console:
--    public.peers_bucket_decide: a preview first (nothing written, returns plan_id), then the write with that plan_id.
--      set      a person sets a bucket, with a reason (required);
--      confirm  a person keeps the current bucket and records that it was reviewed (clears "Bucket to check");
--      approve  a person accepts Grok Bot's suggestion (its bucket, reasoning and sources go with it);
--      reject   a person turns a suggestion down: the bucket stays.
--    Each write logs one peer_dedupe_log line (action bucket_<action>) with the bucket and field_sources as they were;
--    public.peers_bucket_undo restores them, and refuses if the fund's bucket changed since.
-- 2. Grok Bot's bucket suggestions (a Peers-only queue, apart from the Ask Grok Bot questions):
--    public.peers_classify_request (console): ask for a suggestion on funds; one open request per fund.
--    public.peers_classify_todo / public.peers_classify_answer (service_role, through the peers Edge Function's
--      /classify-todo and /classify-answer, token as for /ingest): Grok Bot reads the open requests and answers.
--      An answer with no bucket, low confidence, no reasoning or no source is stored as 'uncertain', never as a suggestion.
--      An answer never changes a fund: only a person's approve does.
-- 3. The Excel import from the console: public.peers_console_import, a preview then the write with its plan_id. It runs the
--    same peers_fn.ingest as the seed and n8n (source 'excel'; blanks are filled, a differing value is a listed conflict),
--    plus monthly returns of peers (peer_metrics_history, metric 'month'; an existing different figure is never replaced:
--    it is listed as a conflict) and Taranis's monthly returns (peer_benchmark: only period, monthly and monthly_basis).
--
-- UNDO (one transaction; the suggestions table keeps its rows, rename it rather than drop data):
--   revoke execute on function public.peers_bucket_decide(text, text, text, text, bigint, boolean, text), public.peers_bucket_undo(bigint),
--     public.peers_classify_request(text[], text), public.peers_classify_withdraw(bigint), public.peers_console_import(jsonb, boolean, text) from authenticated;
--   revoke execute on function public.peers_classify_todo(int), public.peers_classify_answer(jsonb) from service_role;
--   Decisions already written are undone one by one with public.peers_bucket_undo(log id) before that.

begin;

create table if not exists public.peer_bucket_suggestions (
  id bigint generated always as identity primary key,
  peer_id text not null references public.peers(id),
  status text not null default 'requested' check (status in ('requested', 'suggested', 'uncertain', 'approved', 'rejected', 'withdrawn')),
  bucket text check (bucket in ('High', 'Medium', 'Low')),
  confidence text check (confidence in ('high', 'medium', 'low')),
  reasoning text,
  evidence jsonb not null default '[]' check (jsonb_typeof(evidence) = 'array'),
  missing text,                                  -- what Grok Bot could not find (it said so rather than guess)
  requested_by text, requested_at timestamptz not null default now(), request_note text,
  answered_by text, answered_at timestamptz,
  decided_by text, decided_at timestamptz, decision_note text
);
create unique index if not exists peer_bucket_suggestions_open on public.peer_bucket_suggestions (peer_id) where status in ('requested', 'suggested', 'uncertain');
alter table public.peer_bucket_suggestions enable row level security;
revoke all on public.peer_bucket_suggestions from anon, authenticated;
grant select on public.peer_bucket_suggestions to authenticated;
drop policy if exists console_read on public.peer_bucket_suggestions;
create policy console_read on public.peer_bucket_suggestions for select to authenticated using (public.is_console_user());

-- ---------------------------------------------------------------------------------------------------- classification
create or replace function public.peers_bucket_decide(p_peer_id text, p_action text, p_bucket text default null, p_reason text default null,
                                                      p_suggestion_id bigint default null, p_dry_run boolean default true, p_plan text default null)
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
#variable_conflict use_variable
declare
  who text := coalesce(auth.jwt() ->> 'email', 'console');
  p peers; s peer_bucket_suggestions; to_bucket text; plan jsonb; plan_id text; fs_new jsonb; ev jsonb := '[]'; log_id bigint; reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_console_user() then raise exception 'Only console users can classify peers.'; end if;
  if p_action not in ('set', 'confirm', 'approve', 'reject') then raise exception 'Action must be set, confirm, approve or reject.'; end if;
  select * into p from peers where id = p_peer_id and deleted_at is null for update;
  if p.id is null then raise exception 'Fund % not found.', p_peer_id; end if;
  if p_action in ('approve', 'reject') then
    select * into s from peer_bucket_suggestions where id = p_suggestion_id and peer_id = p_peer_id for update;
    if s.id is null then raise exception 'Suggestion % for this fund not found.', p_suggestion_id; end if;
    if s.status not in ('suggested', 'uncertain') then raise exception 'This suggestion is % and cannot be decided.', s.status; end if;
    if p_action = 'approve' and s.bucket is null then raise exception 'Grok Bot gave no bucket here: set one yourself, with a reason.'; end if;
    ev := s.evidence;
  end if;
  to_bucket := case p_action when 'set' then p_bucket when 'approve' then s.bucket else p.bucket end;
  if p_action = 'set' then
    if p_bucket is null or p_bucket not in ('High', 'Medium', 'Low') then raise exception 'Choose High, Medium or Low.'; end if;
    if reason is null then raise exception 'Give the reason for this bucket.'; end if;
  end if;
  if p_action = 'confirm' and p.bucket is null then raise exception 'This fund has no bucket to confirm: set one.'; end if;
  fs_new := case when p_action = 'reject' then coalesce(p.field_sources, '{}') else coalesce(p.field_sources, '{}') || jsonb_build_object('bucket', jsonb_strip_nulls(jsonb_build_object(
    'source_name', case p_action when 'approve' then 'Grok Bot suggestion, approved in the console' when 'confirm' then 'Reviewed in the console' else 'Set in the console' end,
    'url', ev -> 0 ->> 'url', 'as_of', to_char(now(), 'YYYY-MM-DD'), 'decided_by', who,
    'reason', coalesce(reason, case when p_action = 'approve' then s.reasoning end),
    'evidence', case when jsonb_array_length(ev) > 0 then ev end,
    'data_quality', case when p_action = 'approve' and jsonb_array_length(ev) > 0 then 'Verified public' end))) end;
  plan := jsonb_build_object('action', p_action, 'peer_id', p.id, 'name', p.name, 'from', p.bucket, 'to', to_bucket, 'reason', coalesce(reason, s.reasoning),
    'suggestion_id', s.id, 'evidence', ev, 'field_sources_bucket', fs_new -> 'bucket');
  plan_id := md5('bucket|' || plan::text);
  if p_dry_run then return jsonb_build_object('dry_run', true, 'plan_id', plan_id, 'plan', plan); end if;
  if p_plan is distinct from plan_id then raise exception 'The fund or the suggestion changed since the preview. Preview again.'; end if;

  insert into peer_dedupe_log (action, status, by_rule, peer_id, detail)
    values ('bucket_' || p_action, 'applied', 'console', p.id, plan || jsonb_build_object('by', who, 'field_sources_before', p.field_sources, 'field_sources_after', fs_new,
      'suggestion_status_before', s.status))
    returning id into log_id;
  if p_action <> 'reject' then update peers set bucket = to_bucket, field_sources = fs_new, updated_at = now() where id = p.id; end if;
  if s.id is not null then
    update peer_bucket_suggestions set status = case p_action when 'approve' then 'approved' else 'rejected' end, decided_by = who, decided_at = now(),
      decision_note = reason where id = s.id;
  end if;
  -- an open request or suggestion on a fund a person just classified is closed with it
  if p_action in ('set', 'confirm') then
    update peer_bucket_suggestions set status = 'withdrawn', decided_by = who, decided_at = now(), decision_note = 'Classified by a person (log ' || log_id || ').'
      where peer_id = p.id and status in ('requested', 'suggested', 'uncertain');
  end if;
  return jsonb_build_object('dry_run', false, 'done', true, 'log_id', log_id, 'plan', plan);
end $$;

create or replace function public.peers_bucket_undo(p_log_id bigint)
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
#variable_conflict use_variable
declare who text := coalesce(auth.jwt() ->> 'email', 'console'); l peer_dedupe_log; p peers;
begin
  if not public.is_console_user() then raise exception 'Only console users can undo.'; end if;
  select * into l from peer_dedupe_log where id = p_log_id and action like 'bucket\_%' and action <> 'bucket_undo' for update;
  if l.id is null then raise exception 'Decision % not found.', p_log_id; end if;
  if l.status <> 'applied' then raise exception 'Decision % was already undone.', p_log_id; end if;
  select * into p from peers where id = l.peer_id for update;
  if l.action <> 'bucket_reject' and (p.bucket is distinct from l.detail ->> 'to' or (p.field_sources -> 'bucket') is distinct from (l.detail -> 'field_sources_after' -> 'bucket')) then
    raise exception 'The bucket of this fund changed after this decision; undo the later decision first.';
  end if;
  if l.action <> 'bucket_reject' then
    update peers set bucket = l.detail ->> 'from', field_sources = l.detail -> 'field_sources_before', updated_at = now() where id = p.id;
  end if;
  if (l.detail ->> 'suggestion_id') is not null then
    update peer_bucket_suggestions set status = coalesce(l.detail ->> 'suggestion_status_before', status), decided_by = null, decided_at = null, decision_note = null
      where id = (l.detail ->> 'suggestion_id')::bigint;
  end if;
  update peer_dedupe_log set status = 'undone' where id = l.id;
  insert into peer_dedupe_log (action, status, by_rule, peer_id, detail) values ('bucket_undo', 'applied', 'console', p.id, jsonb_build_object('undid', l.id, 'by', who));
  return jsonb_build_object('undone', l.id, 'bucket', l.detail ->> 'from');
end $$;

-- ---------------------------------------------------------------------------------------------------- Grok Bot suggestions
create or replace function public.peers_classify_request(p_ids text[], p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
#variable_conflict use_variable
declare who text := coalesce(auth.jwt() ->> 'email', 'console'); n int := 0; open_n int; missing int;
begin
  if not public.is_console_user() then raise exception 'Only console users can ask for classifications.'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Choose at least one fund.'; end if;
  if cardinality(p_ids) > 200 then raise exception 'At most 200 funds per request.'; end if;
  select count(*) into missing from unnest(p_ids) i where not exists (select 1 from peers where id = i and deleted_at is null);
  select count(*) into open_n from peer_bucket_suggestions where peer_id = any(p_ids) and status in ('requested', 'suggested', 'uncertain');
  insert into peer_bucket_suggestions (peer_id, requested_by, request_note)
    select i, who, nullif(btrim(coalesce(p_note, '')), '') from (select distinct unnest(p_ids) i) x
     where exists (select 1 from peers where id = x.i and deleted_at is null)
       and not exists (select 1 from peer_bucket_suggestions s where s.peer_id = x.i and s.status in ('requested', 'suggested', 'uncertain'));
  get diagnostics n = row_count;
  return jsonb_build_object('requested', n, 'already_open', open_n, 'not_found', missing);
end $$;

create or replace function public.peers_classify_withdraw(p_id bigint)
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
declare who text := coalesce(auth.jwt() ->> 'email', 'console'); n int;
begin
  if not public.is_console_user() then raise exception 'Only console users can withdraw requests.'; end if;
  update peer_bucket_suggestions set status = 'withdrawn', decided_by = who, decided_at = now(), decision_note = 'Request withdrawn.'
   where id = p_id and status = 'requested';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Only a request Grok Bot has not answered yet can be withdrawn.'; end if;
  return jsonb_build_object('withdrawn', p_id);
end $$;

-- Grok Bot's side (service_role only): the open requests, with what the console knows of each fund and the definitions.
create or replace function public.peers_classify_todo(p_limit int default 10)
returns jsonb language sql stable security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
  select jsonb_build_object(
    'definitions', jsonb_build_object(
      'High', 'Dedicated tech or TMT long/short fund whose book is mostly technology.',
      'Medium', 'Long/short broader than pure tech but with a real tech sleeve (multi-sector, Asia or Europe generalists); also every systematic, quantitative or market-neutral fund, even a tech one (kept as a process peer).',
      'Low', 'Generalist or value long/short fund where tech is incidental.'),
    'rules', 'Answer with bucket High, Medium or Low only when a source you cite supports it; quote the words. If the sources do not settle it, send bucket null and say what is missing. Never guess. Your answer is a suggestion: a person approves it.',
    'requests', coalesce((select jsonb_agg(x order by x ->> 'requested_at') from (
      select jsonb_strip_nulls(jsonb_build_object('id', s.id, 'requested_at', s.requested_at, 'note', s.request_note, 'peer_id', p.id, 'name', p.name, 'manager', p.manager,
        'current_bucket', p.bucket, 'style', p.style, 'peer_model', p.peer_model, 'strategy', p.strategy_blurb, 'strategy_primary', p.strategy_primary,
        'strategy_secondary', p.strategy_secondary, 'industries', p.industries, 'geo', p.geo, 'veh', p.veh, 'wi_url', p.wi_url, 'website_url', p.website_url,
        'linkedin_url', p.linkedin_url, 'url', p.url)) x
        from peer_bucket_suggestions s join peers p on p.id = s.peer_id where s.status = 'requested' order by s.requested_at limit greatest(1, least(coalesce(p_limit, 10), 50))) q), '[]'))
$$;

create or replace function public.peers_classify_answer(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
#variable_conflict use_variable
declare a jsonb; s peer_bucket_suggestions; ev jsonb; e jsonb; st text; out jsonb := '[]'; b text; conf text; why text;
begin
  for a in select value from jsonb_array_elements(case jsonb_typeof(p -> 'answers') when 'array' then p -> 'answers' else jsonb_build_array(p) end) loop
    select * into s from peer_bucket_suggestions where id = (a ->> 'id')::bigint for update;
    if s.id is null then out := out || jsonb_build_object('id', a -> 'id', 'error', 'No such request.'); continue; end if;
    if s.status <> 'requested' then out := out || jsonb_build_object('id', s.id, 'error', 'Already ' || s.status || '.'); continue; end if;
    b := nullif(btrim(coalesce(a ->> 'bucket', '')), '');
    if b is not null then b := (select x from unnest(array['High', 'Medium', 'Low']) x where lower(x) = lower(b)); end if;
    if nullif(btrim(coalesce(a ->> 'bucket', '')), '') is not null and b is null then
      out := out || jsonb_build_object('id', s.id, 'error', 'bucket must be High, Medium, Low or null.'); continue; end if;
    conf := lower(nullif(btrim(coalesce(a ->> 'confidence', '')), ''));
    if conf is not null and conf not in ('high', 'medium', 'low') then conf := null; end if;
    ev := '[]';
    for e in select value from jsonb_array_elements(case jsonb_typeof(a -> 'evidence') when 'array' then a -> 'evidence' else '[]' end) loop
      if jsonb_typeof(e) = 'object' and coalesce(e ->> 'url', '') ~* '^https?://[^/\s]+' then
        ev := ev || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('url', e ->> 'url', 'source_name', e ->> 'source_name', 'quote', left(e ->> 'quote', 600),
          'as_of', e ->> 'as_of')));
      end if;
    end loop;
    why := nullif(btrim(coalesce(a ->> 'reasoning', '')), '');
    -- uncertain unless there is a bucket, a reason, at least one source, and confidence is not low
    st := case when b is null or why is null or jsonb_array_length(ev) = 0 or coalesce(conf, 'low') = 'low' then 'uncertain' else 'suggested' end;
    update peer_bucket_suggestions set status = st, bucket = b, confidence = conf, reasoning = left(why, 4000), evidence = ev,
      missing = left(nullif(btrim(coalesce(a ->> 'missing', '')), ''), 2000), answered_by = coalesce(p ->> 'by', a ->> 'by', 'Grok Bot'), answered_at = now()
     where id = s.id;
    out := out || jsonb_build_object('id', s.id, 'status', st);
  end loop;
  return jsonb_build_object('answers', out);
end $$;

-- ---------------------------------------------------------------------------------------------------- Excel import
create or replace function public.peers_console_import(p jsonb, p_dry_run boolean default true, p_plan text default null)
returns jsonb language plpgsql security definer set search_path to 'public', 'peers_fn', 'pg_temp' as $$
#variable_conflict use_variable
declare
  who text := coalesce(auth.jwt() ->> 'email', 'console');
  plan_id text := md5('console-import|' || coalesce(p::text, ''));
  q jsonb; res jsonb; m jsonb; cur numeric; adds jsonb := '[]'; same int := 0; conflicts jsonb := '[]'; rejected jsonb := '[]'; run_id bigint; k text;
  bench jsonb; stored jsonb; merged jsonb; b_add int := 0; b_same int := 0; b_conf jsonb := '[]'; mv jsonb;
begin
  if not public.is_console_user() then raise exception 'Only console users can import.'; end if;
  if coalesce(p ->> 'run_name', '') = '' then raise exception 'run_name is required'; end if;
  if jsonb_array_length(coalesce(p -> 'peers', '[]')) > 2000 or jsonb_array_length(coalesce(p -> 'monthly', '[]')) > 20000 then raise exception 'The file is too large for one import.'; end if;
  if p ? 'benchmark' then
    for k in select jsonb_object_keys(p -> 'benchmark') loop
      if k not in ('period', 'monthly', 'monthly_basis') then raise exception 'From the console, Taranis''s row takes only its monthly returns (period, monthly, monthly_basis); % stays as stored.', k; end if;
    end loop;
  end if;
  -- Taranis's months: merged month by month into what is stored; a stored month with another figure is kept and listed
  if p ? 'benchmark' then
    if coalesce(p #>> '{benchmark,period}', '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'Taranis''s period must be YYYY-MM.'; end if;
    select data -> 'monthly' into stored from peer_benchmark where period = p #>> '{benchmark,period}';
    merged := coalesce(stored, '{}');
    for k, mv in select key, value from jsonb_each(coalesce(p #> '{benchmark,monthly}', '{}')) loop
      if k !~ '^\d{4}-(0[1-9]|1[0-2])$' or jsonb_typeof(mv) <> 'number' or abs((mv #>> '{}')::numeric) > 1.5 then
        rejected := rejected || jsonb_build_object('peer_id', 'taranis', 'period', k, 'reason', 'Month must be YYYY-MM and the return a decimal (0.012 = +1.2%).');
      elsif merged -> k is null then merged := merged || jsonb_build_object(k, mv); b_add := b_add + 1;
      elsif (merged ->> k)::numeric = (mv #>> '{}')::numeric then b_same := b_same + 1;
      else b_conf := b_conf || jsonb_build_object('peer_id', 'taranis', 'period', k, 'stored', merged -> k, 'file', mv, 'kept', 'stored');
      end if;
    end loop;
    bench := case when b_add > 0 then jsonb_strip_nulls(jsonb_build_object('period', p #>> '{benchmark,period}', 'monthly', merged, 'monthly_basis', p #>> '{benchmark,monthly_basis}')) end;
  end if;
  q := jsonb_strip_nulls(jsonb_build_object('source', 'excel', 'run_name', p ->> 'run_name', 'file_name', p ->> 'file_name', 'as_of', p ->> 'as_of',
    'peers', coalesce(p -> 'peers', '[]'), 'benchmark', bench));
  -- peers' monthly returns: added when new; the same figure is unchanged; a different stored figure is kept and listed
  for m in select value from jsonb_array_elements(coalesce(p -> 'monthly', '[]')) loop
    if not exists (select 1 from peers where id = m ->> 'peer_id' and deleted_at is null) then
      rejected := rejected || jsonb_build_object('peer_id', m -> 'peer_id', 'period', m -> 'period', 'reason', 'Fund not found.'); continue; end if;
    if coalesce(m ->> 'period', '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then
      rejected := rejected || jsonb_build_object('peer_id', m -> 'peer_id', 'period', m -> 'period', 'reason', 'Month must be YYYY-MM.'); continue; end if;
    if jsonb_typeof(m -> 'value') <> 'number' or abs((m ->> 'value')::numeric) > 1.5 then
      rejected := rejected || jsonb_build_object('peer_id', m -> 'peer_id', 'period', m -> 'period', 'reason', 'Return must be a decimal (0.012 = +1.2%).'); continue; end if;
    select value into cur from peer_metrics_history where peer_id = m ->> 'peer_id' and metric = 'month' and period = m ->> 'period' and basis is distinct from 'replaced'
      order by ingested_at desc limit 1;
    if cur is null then adds := adds || m;
    elsif cur = (m ->> 'value')::numeric then same := same + 1;
    else conflicts := conflicts || jsonb_build_object('peer_id', m -> 'peer_id', 'period', m -> 'period', 'stored', cur, 'file', m -> 'value', 'kept', 'stored');
    end if;
  end loop;
  if p_dry_run then
    res := peers_fn.ingest(q, true, null, who);
    return jsonb_build_object('dry_run', true, 'plan_id', plan_id, 'ingest', res,
      'monthly', jsonb_build_object('add', jsonb_array_length(adds), 'unchanged', same, 'conflicts', conflicts, 'rejected', rejected),
      'taranis_months', jsonb_build_object('add', b_add, 'unchanged', b_same, 'conflicts', b_conf));
  end if;
  if p_plan is distinct from plan_id then raise exception 'Preview this exact file first and confirm that preview.'; end if;
  res := peers_fn.ingest(q, false, md5('peers|' || q::text), who);
  run_id := nullif(res ->> 'run_id', '')::bigint;
  if not coalesce((res ->> 'repeat')::boolean, false) then
    insert into peer_metrics_history (peer_id, period, metric, value, basis, source, run_id)
      select a ->> 'peer_id', a ->> 'period', 'month', (a ->> 'value')::numeric, coalesce(a ->> 'basis', 'Excel import'), coalesce(a ->> 'source', 'excel'), run_id
        from jsonb_array_elements(adds) a;
  end if;
  return jsonb_build_object('dry_run', false, 'plan_id', plan_id, 'ingest', res,
    'monthly', jsonb_build_object('added', case when coalesce((res ->> 'repeat')::boolean, false) then 0 else jsonb_array_length(adds) end, 'unchanged', same, 'conflicts', conflicts, 'rejected', rejected),
    'taranis_months', jsonb_build_object('added', case when coalesce((res ->> 'repeat')::boolean, false) then 0 else b_add end, 'unchanged', b_same, 'conflicts', b_conf));
end $$;

revoke all on function public.peers_bucket_decide(text, text, text, text, bigint, boolean, text), public.peers_bucket_undo(bigint),
  public.peers_classify_request(text[], text), public.peers_classify_withdraw(bigint), public.peers_console_import(jsonb, boolean, text),
  public.peers_classify_todo(int), public.peers_classify_answer(jsonb) from public, anon;
grant execute on function public.peers_bucket_decide(text, text, text, text, bigint, boolean, text), public.peers_bucket_undo(bigint),
  public.peers_classify_request(text[], text), public.peers_classify_withdraw(bigint), public.peers_console_import(jsonb, boolean, text) to authenticated;
-- Grok Bot's side is for the Edge Function (service_role) only, not for signed-in users (Supabase grants new functions to authenticated by default)
revoke all on function public.peers_classify_todo(int), public.peers_classify_answer(jsonb) from authenticated;
grant execute on function public.peers_classify_todo(int), public.peers_classify_answer(jsonb) to service_role;

commit;
