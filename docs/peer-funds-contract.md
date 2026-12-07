# Taranis's Peers: incoming data contract (proposed, 7 Dec 2026)

The **Taranis's Peers** tab (under Hedge funds) shows hedge funds that compete with Taranis. Its data will come from a workflow
that is not built yet. This file says what that workflow should send. The fields are a proposal, not an assumption about what the
source can provide: anything optional can be left out.

## Where it goes

- Table `public.peer_funds` (`schema-44-peer-funds.sql`, **not applied yet**). It is separate from `wi_mandates`, the hedge-fund
  alerts: the alerts page never reads it and the peers page never reads the alerts, so one cannot overwrite or mix with the other.
- The workflow upserts on **(`source`, `source_record_id`)** with the service role, so sending the same fund again updates its row
  instead of adding a second one.
- Each load is logged in `ingest_log` (rows received, inserted, updated, run id).
- No hard deletes: a fund that leaves the peer group gets `deleted_at`.

## Fields

| Field | Type | Required | Notes |
|---|---|---|---|
| `source` | text | yes | Where the figures come from |
| `source_record_id` | text | yes | The source's own id for the fund; the upsert key with `source` |
| `fund_name` | text | yes | |
| `manager_name` | text | no | Shown under the fund name when it differs |
| `strategy`, `sub_strategy` | text | no | e.g. "Equity long/short", "Technology" |
| `geography` | text | no | Investment focus, e.g. "Global" |
| `domicile_country` | text | no | ISO 3166 alpha-2 (CH, GB, US) |
| `aum_usd` | number | no | Full US dollars (1250000000, not 1.25 or "1.25bn") |
| `aum_as_of` | date | no | |
| `return_mtd`, `return_qtd`, `return_ytd`, `return_1y` | number | no | Fractions: 0.052 = 5.2 % |
| `return_3y_ann`, `return_5y_ann`, `return_itd_ann` | number | no | Annualised fractions |
| `perf_as_of` | date | no | The date the returns refer to |
| `volatility_ann` | number | no | Annualised, fraction, 0 or more |
| `max_drawdown` | number | no | Fraction, 0 or less (-0.083 = -8.3 %) |
| `sharpe`, `sortino`, `beta` | number | no | |
| `correlation_sp500` | number | no | -1 to 1 |
| `risk_as_of` | date | no | |
| `peer_group` | text | no | e.g. "Tech L/S", "Space"; becomes a filter when there are two or more |
| `classification` | text | no | e.g. "Direct peer", "Adjacent" |
| `source_url` | text | no | Shown as a "Source" link |
| `source_date` | date | no | Shown as "As of" |
| `notes` | text | no | Not shown on the card |
| `workflow_run_id` | text | no | The run that last wrote the row |

## How missing values are shown

- **Missing or null:** the line, figure or tile is left out. It is never shown as 0, "n/a" or "null".
- **A real zero:** a value of 0 that was sent is shown as 0.0 %.
- **Units:** returns carry a sign (+12.3 %, -4.2 %); volatility does not (11.0 %).
- **Empty table:** until the workflow sends rows, or while the table does not exist yet, the tab says "No peer data yet". It shows
  no sample or placeholder funds.

## Example record (illustrative only, not a real fund)

```json
{
  "source": "Example source",
  "source_record_id": "ex-001",
  "fund_name": "Example Fund",
  "strategy": "Equity long/short",
  "sub_strategy": "Technology",
  "aum_usd": 1250000000,
  "aum_as_of": "2026-11-30",
  "return_ytd": 0.123,
  "return_1y": -0.042,
  "perf_as_of": "2026-11-30",
  "peer_group": "Tech L/S",
  "source_date": "2026-12-01"
}
```
