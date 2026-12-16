# Taranis's Peers: data contract for n8n, the Grok bot, the seed and the Excel importer (14 Dec 2026)

Replaces `docs/peer-funds-contract.md` (the `peer_funds` table it described was never created). One model, `public.peers`
(`schema-46-peers.sql`), fed by three routes that share one writer, `peers_fn.ingest`: the seed script, the Excel importer and
n8n. Nothing here reads or writes the hedge-fund alerts (`wi_mandates`).

## Endpoints

Base: `<SUPABASE_URL>/functions/v1/peers` (the Supabase project URL; it is not written in this repository).

| Method | Path | Purpose |
|---|---|---|
| POST | `/ingest` | Send peers (and profiles, benchmark, sources). Dry run unless `dry_run: false` and the dry run's `plan_id` are sent |
| GET | `/export` | Read the current peers. Query parameters: `status`, `bucket`, `wi_grp`, `src`, `q` (search in name, manager, identifier, notes) |
| GET | `/classify-todo?limit=50` | The classification requests the console sent (schema-50): the bucket definitions, the rules and, for each request, the fund's stored facts |
| POST | `/classify-answer` | Grok Bot's answers to those requests: `{ "answers": [ … ] }`. Stored as suggestions; a fund's bucket never changes until a person approves it in the console |

**Auth:** header `x-peers-ingest-token: <PEERS_INGEST_TOKEN>`. The token is an Edge Function secret set in the Supabase dashboard
and, for n8n, a Header Auth credential. Requests without it, or with a wrong one, get 401. It is never put in a workflow's
node code, a repository or a log.

## Request body (POST /ingest)

```json
{
  "run_id": "grok-2026-12-15-0547",
  "source": "grok_bot",
  "as_of": "2026-11-30",
  "dry_run": true,
  "plan_id": null,
  "peers": [ { "id": "wi-00000", "name": "...", "wi_id": "00000", "nov": 0.0123, "ytd": null, "as_of": "2026-11-30" } ],
  "profiles": [ { "name": "...", "strategy": "...", "exposure": "...", "watch_points": "..." } ],
  "benchmark": { "period": "2026-11", "nov": -0.0123, "sep_nov": -0.0456, "ytd": -0.0789 },
  "sources": [ { "subject": "...", "url": "https://..." } ]
}
```

- `run_id` (required): unique per run. Sending the same `run_id` again after a write returns the stored result and changes
  nothing.
- `source` (required): `grok_bot` for n8n; `seed` and `excel` are used by the seed script and the console importer.
- `peers[]`: one object per fund in the **peer record standard** (`docs/peers-standard.md`, 14 Dec 2026): `id`, `name`
  (required), `manager`, `wi_id`, `wi_url`, `as_of`, `style`, `bucket`, `veh`, `geo`, `location`, `domicile`, `liquidity`,
  `aum_wi`, `aum_wi_as_of`, `aum_tms`, `aum_as_of`, `aum_tms_level`, `nov`, `sep_nov`, `ytd`, `r2025`, `ann3y`, `max_dd`,
  `ytd_basis`, `iconn_url`, `iconn_comment`, `website_url`, `linkedin_url`, `url`, `source_name`, `data_quality`,
  `field_sources`, and the other columns in `schema-46-peers.sql`. An unknown field is reported back and ignored. Grok Bot's
  prompt section is `docs/grok-prompt-peers.md`; the n8n Code node removes its `notes_for_reviewer` before sending and puts
  it in the review message.
- Standard values (schema-49): a known value in another spelling is written in the standard spelling; any other value for
  `style`, `bucket`, `veh`, `liquidity` or `data_quality`, an AUM of 0 or below, or a link on the wrong site is left out and
  listed in `rejected` (the rest of the record loads).
- Don't send `src`, `status` or `notes`: the database keeps those.
- **Units:** returns and drawdowns are decimals (`0.0412` = +4.12%); a value above 10 in a return field is refused as a likely
  percent. AUM in millions. Dates `YYYY-MM-DD`.
- **Missing values:** send `null` or leave the field out. A null never overwrites a stored value. Never send 0 for "unknown".
- `wi_url`: only a link read from With Intelligence itself. Never build it from the WI ID.
- `iconn_url`: an iConnections profile only; an External Allocators (`/list/external/`) link is Preqin data and is refused.
- `field_sources`: per-figure source and date; a new entry for a field replaces that field's entry only (the others stay).

## What happens to each peer

1. Same `id` as a stored peer, or the same `wi_id`, or exactly one stored peer sharing an identifier (ISIN, CRD, SFC CE, CIK,
   MAS UEN, LEI): **updated**.
2. A match on the manager's name only, or identifiers that point at several peers: **queued** in `peer_review_queue` for a
   person. Never merged automatically.
3. No match: **inserted**.

On an update: an empty incoming value is ignored; a new value fills a blank; a different value is a **conflict**. The newer dated
value is kept, the other goes to `peer_metrics_history`, and a "Conflict" note is added to the peer. The stored name stays (other
spellings are logged in `peer_dedupe_log`); identifiers are added, never replaced; a newer as-of date simply applies.

## Response

```json
{ "dry_run": true, "plan_id": "…", "run_id": null,
  "summary": { "inserted": 3, "updated": 10, "unchanged": 80, "queued": 2, "rejected": 1, "conflicts": 4, "profiles": 1, "sources": 2 },
  "updated": [...], "queued": [...], "rejected": [...], "conflicts": [...], "note": "Dry run: nothing was written…" }
```

| HTTP | `error` | Meaning |
|---|---|---|
| 200 | | Dry run or write done; see `summary` |
| 400 | `invalid_json` / `ingest_failed` | Body is not JSON, or the database refused it (`message` says why) |
| 401 | `unauthorized` | Missing or wrong token |
| 404 | `not_found` | Unknown route |
| 409 | `ingest_failed` | A write without the `plan_id` of a dry run of exactly this body |
| 422 | `schema` | Shape problems, listed in `problems` |
| 503 | `not_configured` | `PEERS_INGEST_TOKEN` is not set on the function |

## Suggested n8n flow (to be built later, unpublished until approved)

Schedule (or Webhook) trigger → Grok bot node → Code node that maps Grok's output to the body above (decimals, ISO dates, nulls
for unknowns) → HTTP Request `POST /ingest` with `dry_run: true` → IF the summary has no `rejected` and no unexpected
`conflicts` → HTTP Request `POST /ingest` again with `dry_run: false` and the returned `plan_id` → IF on errors → notify.

## Seed from a terminal

```
PEERS_API_URL=<SUPABASE_URL>/functions/v1/peers PEERS_INGEST_TOKEN=<token> node scripts/peers-seed.mjs <master.json>
… --write --plan <plan_id from the dry run>
```
`--check` builds and checks the request offline without sending anything. The master JSON is data: keep it out of the
repository (the private `taranis-private` bucket or local disk).
