# Taranis's Peers: the peer record standard (14 Dec 2026)

One structure for every peer record, whoever writes it: the seed, the Excel import, Grok Bot (through n8n) and a person. The
peer-performance reports and the Peers page read the same fields. The standard is enforced in two places that a test keeps
equal: `peers-core.js` (`ENUMS`, `standardize`, `checkPeer`, used by the console, the seed and the importer) and
`schema-49-peers-standard.sql` (the database writer `peers_fn.ingest` and the checks on `public.peers`).

## Fields

| Topic | Field(s) | Rule |
|---|---|---|
| Fund | `name` (required), `id` | `id` = `wi-<WI Fund ID>` or `tms-<short-name>`. Always send it |
| Manager | `manager` | The management firm |
| With Intelligence | `wi_id`, `wi_url` | The profile ID, and the URL **exactly as shown on With Intelligence**. Never build the URL from the ID |
| Reporting date | `as_of` | `YYYY-MM-DD`. When figures differ, the most recent reporting date wins (the older value is kept in history) |
| Style | `style` | `Growth L/S`, `Tech L/S`, `TMT L/S`, `Quant Tech`, `Other` |
| Bucket | `bucket` | Similarity to Taranis: `High` (dedicated tech or TMT long/short, book mostly tech), `Medium` (broader long/short with a real tech sleeve; every systematic or market-neutral fund), `Low` (generalist or value, tech incidental). `bucketCheck` in `peers-core.js` flags a bucket the fund's own style or text contradicts; it never changes one |
| Vehicle | `veh` | `HF / LP`, `UCITS`, `Mutual Fund`, `SMA / Separate`, `ETF`, `Other` |
| Geography | `geo`, `location`, `domicile` | Markets covered; manager's office; fund registration country |
| Liquidity | `liquidity` | `Daily`, `Monthly`, `Quarterly`, `n/a` |
| AUM, With Intelligence | `aum_wi`, `aum_wi_as_of` (and `strategy_aum_wi`) | Millions of USD; its date |
| AUM, TMS | `aum_tms`, `aum_as_of`, `aum_tms_level`, `aum_tms_note` | Millions of USD; its date; `Fund`, `Firm` or the level stated |
| Performance | `nov`, `sep_nov`, `ytd`, `r2025`, `ann3y`, `max_dd` | Decimals: `0.0412` = +4.12%. November; Sep–Nov cumulative; YTD; full-year 2025; 3-year annualised; maximum drawdown |
| YTD basis | `ytd_basis` | The source and the period of the YTD figure, e.g. "Factsheet, Jan–Nov 2026" |
| iConnections | `iconn_url`, `iconn_comment` | The iConnections profile link when there is one; Grok Bot's comment on it. An External Allocators (Preqin data) link is not an iConnections profile and is refused |
| Web | `website_url`, `linkedin_url` | The manager's website; its LinkedIn company page |
| Sources | `url`, `source_name`, `data_quality` | The record's main source; `data_quality` is `Verified public`, `Estimate / partial` or `Unverified` |
| Per-figure source | `field_sources` | `{ "<field>": { "url", "source_name", "as_of", "data_quality" } }`, e.g. `{ "ytd": { "url": "https://…", "source_name": "Monthly factsheet", "as_of": "2026-11-30", "data_quality": "Verified public" } }`. A figure's own entry overrides the record's source for that figure |

Other columns in `schema-46-peers.sql` (`strategy_primary`, `approach`, `industries`, `identifier`, `inception`, …) stay
available; they are not required by the standard.

## Formatting rules

- Performance figures are decimals (`0.0412` = +4.12%). A value above 10 is refused as a likely percent.
- AUM is in millions of USD, above 0.
- Dates are `YYYY-MM-DD`.
- Missing information is left out or sent as `null`, never 0. A null never overwrites a stored value.
- Every figure has a traceable source and reporting date: its own entry in `field_sources`, or the record's `url` /
  `source_name` and its date field (`as_of`; `aum_wi_as_of` for WI AUM; `aum_as_of` for TMS AUM). A With Intelligence AUM
  has the `wi_url` profile as its source.
- Nothing is estimated or made up. A figure that cannot be sourced stays blank.

## What happens to a value that breaks the standard

| Case | Result |
|---|---|
| A standard value in another case or spacing (`quant tech`, `SMA/separate`) | Written in the standard spelling |
| Any other value for style, bucket, vehicle, liquidity or data quality | That field is left out and listed in `rejected`; the rest of the record loads |
| AUM of 0 or below; a link on the wrong site (`wi_url` not on withintelligence.com, `iconn_url` not on iconnections.io, `linkedin_url` not on linkedin.com); a link that is not http(s) | Same: left out, listed in `rejected` |
| A return above 10, a non-number figure, a date not `YYYY-MM-DD` | The whole request is refused (422) before it reaches the database |

**Gaps** are allowed but reported by `checkPeer` and the file report: a figure without a date or source, YTD without its
basis, TMS AUM without its level, a WI ID without its link, figures without a data-quality class, a missing manager, style,
bucket, vehicle, liquidity or website. The Peers page shows them as badges so a person can fill them from a source.

## Checking a file

```
node scripts/peers-standard-report.mjs <master.json> <out-dir outside this repository>
```
Writes the counts (`.standard-report.md`), every problem and gap per peer (`.standard-report.json`), and a copy with the
spelling made standard (`.standard.json`). It sends nothing. The reports name funds: keep them in `taranis-private` or on
local disk.

## Roadmap (15 Dec 2026)

Built:

- **Excel / CSV import in the console** (Peers → Import): column mapping, percent or decimal per column, a preview by
  row (new, changed, duplicate, refused), a database check, then confirm. Monthly returns go to the history one month at a
  time; a stored month is never replaced.
- **Classification management** (Peers → Classification): definitions, the funds whose bucket contradicts their own style,
  the unclassified funds, Grok Bot suggestions with reasoning and evidence; preview, reason, log and undo for every decision.
- **Data quality** (Peers → Data quality): missing AuM dates, performance dates not YYYY-MM-DD, missing sources, missing
  profile fields, links, review flags; each a filter of the Funds table.

Next:

1. **Link checker on production.** `/check-links` exists; it has not been run against the live list yet.
2. **Missing With Intelligence fields.** Fill strategy text, vehicle, liquidity and AuM dates from With Intelligence through
   `/ingest`, which only fills blanks or records a dated conflict.
3. **Coverage.** Monthly returns for the High bucket first, then Medium; YTD with a YYYY-MM-DD date and its basis.
