-- schema-41 (5 Dec 2026): "Ask Grok Bot" - the app asks Grok Bot a question and gets its research back.
--
-- Grok Bot is the outside research agent (its own computer, browser and research logins) that already talks to Taranis
-- through the "Grok Bot -> Data Gateway" webhook with its own key (x-api-key). That gateway only let Grok Bot pull work
-- and save field values. This adds a question channel on the same gateway, with no new agent:
--   app (signed-in console user)  --console_grok_ask-->  grok.ask_requests  <--ask_todo / ask_answer--  Grok Bot (gateway)
--   app  <--console_grok_answers--  grok.ask_requests
-- The app always answers from the database first and sends that answer with the question, so Grok Bot researches only
-- what the database does not cover. Grok Bot can write only its answer into grok.ask_requests: never a score, verdict,
-- manual decision or record. Anything it finds that should go into a record goes through the existing save path
-- (fill blanks only, dry run first, logged) or a person.
-- No key, URL or credential is in the app: the app reaches this through Supabase with the person's sign-in; Grok Bot
-- reaches it through the gateway with its own key, kept in n8n.
--
-- UNDO: drop function if exists public.console_grok_ask(text, text, text, bigint); drop function if exists
--       public.console_grok_answers(bigint[]); drop function if exists grok_fn.ask_todo(int);
--       drop function if exists grok_fn.ask_answer(jsonb, text);  (the table is kept: no data is dropped)

begin;

create table if not exists grok.ask_requests (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  asked_by     text not null,
  question     text not null check (length(question) between 3 and 2000),
  db_answer    text,                         -- what the Taranis database already said (shown to Grok Bot)
  gaps         text,                         -- what is missing / what to research
  mandate_id   bigint,                       -- the record the question is about, when there is one
  status       text not null default 'queued' check (status in ('queued', 'taken', 'answered', 'failed', 'expired')),
  taken_at     timestamptz,
  answered_at  timestamptz,
  answer       text check (answer is null or length(answer) <= 20000),
  sources      jsonb not null default '[]'::jsonb,   -- [{ url, title, retrieved_at }]
  error        text,
  qhash        text not null
);
create index if not exists ask_requests_status_idx on grok.ask_requests (status, created_at);
create index if not exists ask_requests_dupe_idx on grok.ask_requests (asked_by, qhash, created_at desc);
alter table grok.ask_requests enable row level security;   -- no policies: reached only through the functions below
revoke all on grok.ask_requests from public, anon, authenticated;

-- The app: ask. Console users only. The same question from the same person within 30 minutes returns the open request
-- instead of a second one; at most 10 open requests per person.
create or replace function public.console_grok_ask(p_question text, p_db_answer text default null, p_gaps text default null,
                                                   p_mandate bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := lower(coalesce(auth.jwt() ->> 'email', '')); q text := btrim(coalesce(p_question, '')); h text; r grok.ask_requests;
begin
  if not is_console_user() then raise exception 'Console users only.' using errcode = 'insufficient_privilege'; end if;
  if length(q) < 3 then raise exception 'Ask a question of at least three characters.'; end if;
  q := left(q, 2000);
  h := md5(lower(regexp_replace(q, '\s+', ' ', 'g')) || '|' || coalesce(p_mandate::text, ''));
  select * into r from grok.ask_requests
   where asked_by = who and qhash = h and created_at > now() - interval '30 minutes' and status in ('queued', 'taken', 'answered')
   order by created_at desc limit 1;
  if found then return jsonb_build_object('id', r.id, 'status', r.status, 'duplicate', true); end if;
  if (select count(*) from grok.ask_requests where asked_by = who and status in ('queued', 'taken')) >= 10 then
    raise exception 'You already have 10 questions waiting for Grok Bot. Wait for those first.';
  end if;
  insert into grok.ask_requests (asked_by, question, db_answer, gaps, mandate_id, qhash)
  values (who, q, left(p_db_answer, 6000), left(p_gaps, 2000), p_mandate, h) returning * into r;
  return jsonb_build_object('id', r.id, 'status', r.status, 'duplicate', false);
end $$;
revoke all on function public.console_grok_ask(text, text, text, bigint) from public, anon;
grant execute on function public.console_grok_ask(text, text, text, bigint) to authenticated;

-- The app: read its answers (only the person's own requests). A request nobody took within 24 hours is marked expired.
create or replace function public.console_grok_answers(p_ids bigint[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not is_console_user() then raise exception 'Console users only.' using errcode = 'insufficient_privilege'; end if;
  update grok.ask_requests set status = 'expired', error = 'Grok Bot did not pick this up within 24 hours.'
   where id = any(p_ids) and asked_by = who and status = 'queued' and created_at < now() - interval '24 hours';
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'status', status, 'created_at', created_at, 'taken_at', taken_at,
            'answered_at', answered_at, 'answer', answer, 'sources', sources, 'error', error) order by id)
     from grok.ask_requests where id = any(p_ids) and asked_by = who), '[]'::jsonb);
end $$;
revoke all on function public.console_grok_answers(bigint[]) from public, anon;
grant execute on function public.console_grok_answers(bigint[]) to authenticated;

-- Grok Bot (gateway action ask_todo): the open questions, oldest first, each with the database answer and what to
-- research. Taking a question marks it taken; one taken more than 20 minutes ago without an answer is offered again.
create or replace function grok_fn.ask_todo(p_limit int default 5)
returns jsonb language plpgsql security definer set search_path = public, grok as $$
declare out jsonb;
begin
  with pick as (
    select id from grok.ask_requests
     where status = 'queued' or (status = 'taken' and taken_at < now() - interval '20 minutes')
     order by created_at limit greatest(1, least(coalesce(p_limit, 5), 20)) for update skip locked),
  upd as (update grok.ask_requests a set status = 'taken', taken_at = now() from pick where a.id = pick.id returning a.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'asked_at', u.created_at, 'question', u.question,
           'taranis_database_answer', u.db_answer, 'research_this', u.gaps,
           'record', case when u.mandate_id is null then null else (select jsonb_build_object('mandate_id', w.id, 'investor', w.investor_name,
                'country', w.investor_country, 'wi_profile', w.view_investor_url) from wi_mandates w where w.id = u.mandate_id) end,
           'reply_with', 'action ask_answer: { "items": [ { "id": ' || u.id || ', "answer": "...", "sources": [ { "url": "https://...", "title": "...", "retrieved_at": "YYYY-MM-DD" } ] } ] }')
         order by u.created_at), '[]'::jsonb) into out from upd u;
  return jsonb_build_object('questions', out, 'rules', 'Research only what the Taranis database answer does not cover. '
    || 'Give a source link and the date you read it for every new fact; say plainly what you could not verify. '
    || 'Do not change any Taranis record from here: send record values with save (fill blanks only, dry run first).');
end $$;
revoke all on function grok_fn.ask_todo(int) from public;

-- Grok Bot (gateway action ask_answer): its answer and sources. Only for a question that is open; https sources only.
create or replace function grok_fn.ask_answer(p_items jsonb, p_by text default 'Grok')
returns jsonb language plpgsql security definer set search_path = public, grok as $$
declare it jsonb; n int := 0; bad jsonb := '[]'::jsonb; srcs jsonb; rid bigint; ans text;
begin
  if jsonb_typeof(p_items) <> 'array' then raise exception 'items must be a list'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    rid := nullif(it ->> 'id', '')::bigint;
    ans := btrim(coalesce(it ->> 'answer', ''));
    if rid is null or (length(ans) < 2 and coalesce(it ->> 'error', '') = '') then
      bad := bad || jsonb_build_object('id', it -> 'id', 'reason', 'Give id and answer (or error).'); continue; end if;
    select coalesce(jsonb_agg(jsonb_build_object('url', s ->> 'url', 'title', left(coalesce(s ->> 'title', ''), 300),
             'retrieved_at', left(coalesce(s ->> 'retrieved_at', ''), 30))), '[]'::jsonb)
      into srcs
      from (select s from jsonb_array_elements(case when jsonb_typeof(it -> 'sources') = 'array' then it -> 'sources' else '[]'::jsonb end) s
             where (s ->> 'url') ~* '^https://[^\s<>"]+$' limit 30) x;
    update grok.ask_requests set
        status = case when length(ans) >= 2 then 'answered' else 'failed' end,
        answer = case when length(ans) >= 2 then left(ans, 20000) else null end,
        error = nullif(left(coalesce(it ->> 'error', ''), 1000), ''), sources = srcs, answered_at = now()
     where id = rid and status in ('queued', 'taken');
    if found then n := n + 1; else bad := bad || jsonb_build_object('id', rid, 'reason', 'Not an open question (already answered, expired or unknown).'); end if;
  end loop;
  return jsonb_build_object('saved', n, 'not_saved', bad);
end $$;
revoke all on function grok_fn.ask_answer(jsonb, text) from public;

commit;
