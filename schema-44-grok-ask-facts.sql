-- schema-44 (8 Dec 2026, approved by the user): Grok Bot findings staging table and review queue.
--
-- One row per fact taken from a Grok Bot answer (grok.ask_requests). Nothing here changes an investor record, a score or
-- a qualification: a fact is only a proposal until a person reviews it, and even a verified fact reaches wi_mandates only
-- through grok_fn.ask_facts_apply, called by hand with the fact ids, which goes through the existing safe writer
-- grok_fn.save (fills blanks only, logs every value in wi_fill_log, refuses a different WI id, keeps manual verdicts)
-- and only for identity fields (WI link, city, country). Everything else (AUM by source, intentions, criteria,
-- emerging-manager views, platform links) stays a fact, side by side with conflicting facts, never overwriting.
--
-- No data in this file. Undo: see the end.

create table if not exists grok.ask_facts (
  id                   bigserial primary key,
  ask_request_id       bigint references grok.ask_requests(id),
  investor_name        text not null,                        -- as the answer names the investor
  wi_investor_id       text,                                 -- the WI id the answer gives, if any
  mandate_id           bigint references public.wi_mandates(id),  -- only when identity is confirmed
  candidate_mandate_ids bigint[],                            -- possible records while identity is uncertain
  identity             text not null default 'uncertain' check (identity in ('confirmed', 'uncertain', 'unmatched')),
  platform             text not null check (platform in ('With Intelligence', 'Preqin', 'iConnections', 'Article', 'Grok Bot')),
  field                text not null,                        -- e.g. 'AUM', 'Assets under administration', 'Emerging managers'
  value_text           text not null,                        -- the fact as stated
  value_num            numeric,                              -- full units (dollars), when the fact is an amount
  currency             text,
  measure              text,                                 -- what an amount is: 'AUM', 'AuA', 'AUM (whole university)' ...
  approximate          boolean not null default false,
  source_label         text,
  source_url           text check (source_url is null or source_url ~ '^https://'),
  source_date          date,
  source_date_note     text,                                 -- 'unavailable', 'month only', ...
  extracted_at         timestamptz not null default now(),
  extracted_by         text not null,
  confidence           text not null default 'low' check (confidence in ('high', 'medium', 'low')),
  status               text not null default 'unverified' check (status in ('unverified', 'verified', 'conflicting', 'rejected')),
  conflict_group       text,                                 -- facts that disagree with each other share this
  reviewed_by          text,
  reviewed_at          timestamptz,
  reviewer_decision    text,
  review_note          text,
  applied_at           timestamptz,
  applied_run          text,                                 -- grok_fn.save run tag (wi_fill_log source), for save_undo
  deleted_at           timestamptz
);
comment on table grok.ask_facts is 'Facts from Grok Bot answers, for review. Never changes scores or verdicts. schema-44.';

-- The same fact from the same answer is stored once (an n8n retry or a second load cannot duplicate it).
create unique index if not exists ask_facts_once on grok.ask_facts
  (coalesce(ask_request_id, 0), coalesce(wi_investor_id, lower(investor_name)), platform, field, value_text) where deleted_at is null;
create index if not exists ask_facts_wi on grok.ask_facts (wi_investor_id) where deleted_at is null;
create index if not exists ask_facts_mandate on grok.ask_facts (mandate_id) where deleted_at is null;

alter table grok.ask_facts enable row level security;   -- no policies: reached only through the functions below

-- Audit trail: every change to a fact, old and new row.
create table if not exists grok.ask_facts_log (
  id        bigserial primary key,
  fact_id   bigint not null,
  action    text not null,
  old_row   jsonb,
  new_row   jsonb,
  by_whom   text,
  at        timestamptz not null default now()
);
alter table grok.ask_facts_log enable row level security;

create or replace function grok.ask_facts_audit() returns trigger language plpgsql as $$
begin
  insert into grok.ask_facts_log (fact_id, action, old_row, new_row, by_whom)
  values (coalesce(new.id, old.id), lower(tg_op), case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end,
          coalesce(case when tg_op <> 'DELETE' then coalesce(new.reviewed_by, new.extracted_by) end, current_user));
  return coalesce(new, old);
end $$;
drop trigger if exists ask_facts_audit on grok.ask_facts;
create trigger ask_facts_audit after insert or update or delete on grok.ask_facts for each row execute function grok.ask_facts_audit();

-- The review queue: what a person still has to look at.
create or replace view grok.ask_facts_review as
select f.*,
       (select count(*) from grok.ask_facts g where g.deleted_at is null and g.conflict_group is not null
          and g.conflict_group = f.conflict_group) as facts_in_conflict
from grok.ask_facts f
where f.deleted_at is null
  and (f.status in ('unverified', 'conflicting') or f.identity <> 'confirmed')
order by f.identity <> 'confirmed' desc, f.status = 'conflicting' desc, f.investor_name, f.field;

-- A person's decision on one fact. Changes no investor record.
create or replace function grok_fn.ask_facts_review(p_id bigint, p_decision text, p_by text, p_note text default null,
                                                     p_mandate_id bigint default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare f grok.ask_facts; m_wi text;
begin
  if p_decision not in ('verify', 'reject', 'conflicting', 'reopen', 'confirm_identity') then
    raise exception 'decision is verify, reject, conflicting, reopen or confirm_identity.';
  end if;
  if coalesce(btrim(p_by), '') = '' then raise exception 'Say who decided (p_by).'; end if;
  select * into f from grok.ask_facts where id = p_id and deleted_at is null for update;
  if not found then raise exception 'No fact %.', p_id; end if;
  if p_decision = 'confirm_identity' then
    if p_mandate_id is null then raise exception 'confirm_identity needs p_mandate_id.'; end if;
    select evidence ->> 'wi_investor_id' into m_wi from wi_mandates where id = p_mandate_id;
    if not found then raise exception 'No mandate %.', p_mandate_id; end if;
    if m_wi is not null and f.wi_investor_id is not null and m_wi <> f.wi_investor_id then
      raise exception 'Mandate % carries WI id %, the fact %: not the same investor.', p_mandate_id, m_wi, f.wi_investor_id;
    end if;
    update grok.ask_facts set mandate_id = p_mandate_id, identity = 'confirmed', reviewed_by = p_by, reviewed_at = now(),
      reviewer_decision = p_decision, review_note = coalesce(p_note, review_note) where id = p_id;
  else
    update grok.ask_facts set status = case p_decision when 'verify' then 'verified' when 'reject' then 'rejected'
                                                       when 'conflicting' then 'conflicting' else 'unverified' end,
      reviewed_by = p_by, reviewed_at = now(), reviewer_decision = p_decision, review_note = coalesce(p_note, review_note)
    where id = p_id;
  end if;
  return (select to_jsonb(x) from grok.ask_facts x where id = p_id);
end $$;

-- Apply verified identity facts to the investor record through grok_fn.save. Dry run unless p_dry_run is false.
-- Only: verified, identity confirmed, a mandate, and a field in the identity list. Never strategies, Tech, emerging
-- managers, AUM, type or anything else that the console's score reads.
create or replace function grok_fn.ask_facts_apply(p_ids bigint[], p_by text, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare f grok.ask_facts; items jsonb := '[]'; refused jsonb := '[]'; res jsonb; it jsonb;
begin
  if coalesce(btrim(p_by), '') = '' then raise exception 'Say who approved it (p_by).'; end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 20 then raise exception 'Give 1 to 20 fact ids.'; end if;
  for f in select * from grok.ask_facts where id = any(p_ids) and deleted_at is null loop
    if f.status <> 'verified' or f.identity <> 'confirmed' or f.mandate_id is null or f.applied_at is not null then
      refused := refused || jsonb_build_object('id', f.id, 'reason', 'Needs status verified, identity confirmed, a mandate, and not applied before.');
      continue;
    end if;
    it := case f.field
      when 'With Intelligence profile' then jsonb_build_object('id', f.mandate_id, 'wi_id', f.wi_investor_id, 'wi_url', f.source_url)
      when 'City' then jsonb_build_object('id', f.mandate_id, 'fields', jsonb_build_object('investor_city', f.value_text))
      when 'Country (ISO-2)' then jsonb_build_object('id', f.mandate_id, 'fields', jsonb_build_object('investor_country', upper(f.value_text)))
      else null end;
    if it is null then
      refused := refused || jsonb_build_object('id', f.id, 'reason', 'Field "' || f.field || '" stays a fact: it is not applied to the record.');
    else items := items || jsonb_build_array(it || jsonb_build_object('fact_id', f.id)); end if;
  end loop;
  if jsonb_array_length(items) = 0 then return jsonb_build_object('dry_run', p_dry_run, 'applied', '[]'::jsonb, 'refused', refused); end if;
  res := grok_fn.save('mandates', items, p_dry_run, p_by || ' (Grok fact review)');
  if not p_dry_run then
    -- Only the facts whose own item was saved (grok_fn.save answers item by item, in the order sent).
    update grok.ask_facts set applied_at = now(), applied_run = res ->> 'run', reviewed_by = coalesce(reviewed_by, p_by)
    where id in (select (i.x ->> 'fact_id')::bigint
                 from jsonb_array_elements(items) with ordinality i(x, n)
                 join jsonb_array_elements(res -> 'items') with ordinality o(y, n) using (n)
                 where o.y ->> 'status' = 'saved');
  end if;
  return jsonb_build_object('dry_run', p_dry_run, 'save', res, 'refused', refused);
end $$;

revoke all on grok.ask_facts, grok.ask_facts_log from public, anon, authenticated;
revoke all on grok.ask_facts_review from public, anon, authenticated;
revoke all on function grok_fn.ask_facts_review(bigint, text, text, text, bigint) from public, anon, authenticated;
revoke all on function grok_fn.ask_facts_apply(bigint[], text, boolean) from public, anon, authenticated;
revoke all on function grok.ask_facts_audit() from public, anon, authenticated;

-- UNDO (removes only what this file created; no other object or row is touched):
--   select grok_fn.save_undo('<applied_run>', true);   -- then false, for any fact applied with ask_facts_apply
--   update grok.ask_facts set deleted_at = now() where ask_request_id = <id>;   -- hide a load (soft)
--   drop view grok.ask_facts_review; drop function grok_fn.ask_facts_apply(bigint[], text, boolean);
--   drop function grok_fn.ask_facts_review(bigint, text, text, text, bigint);
--   drop trigger ask_facts_audit on grok.ask_facts; drop function grok.ask_facts_audit();
--   drop table grok.ask_facts_log; drop table grok.ask_facts;   -- only if asked: the facts and their log go with it
