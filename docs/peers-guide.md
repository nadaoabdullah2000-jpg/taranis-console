# Taranis's Peers: user guide

How the Peers section of the Taranis Console gets its data, what each tab shows, and how to do the everyday tasks.
This guide describes how the section works. The data itself (funds, figures, classifications) is only in the
console, never in this repository.

Related documents: [the record standard](peers-standard.md) · [the API contract for the peers workflow](peers-n8n-contract.md) ·
[Grok Bot's classification prompt](grok-prompt-peers.md)

---

## Contents

1. [What the section is for](#1-what-the-section-is-for)
2. [Where the data comes from](#2-where-the-data-comes-from)
3. [The rules every change follows](#3-the-rules-every-change-follows)
4. [Reported and calculated figures](#4-reported-and-calculated-figures)
5. [The tabs](#5-the-tabs)
6. [Everyday tasks](#6-everyday-tasks)
7. [Preparing an Excel or CSV file](#7-preparing-an-excel-or-csv-file)
8. [What is not there yet](#8-what-is-not-there-yet)
9. [Glossary](#9-glossary)

---

## 1. What the section is for

Taranis's Peers holds the hedge funds that compete with Taranis: their strategy, size, performance and risk. It answers
three questions:

- **Who are the peers?** Every fund, with its manager, strategy, vehicle, geography, YTD and links.
- **How close is each one to Taranis?** The TMS bucket: **High**, **Medium** or **Low** (see the [Glossary](#9-glossary)).
- **How does Taranis compare?** Rankings, percentiles, risk and return, drawdowns, and side-by-side comparisons.

It is kept apart from the allocator side of the console (WI 01, Opportunities, scoring) and from the allocator Grok Bot.

---

## 2. Where the data comes from

### The first load (seed file)

The section was filled once from a seed file that brought together:

| Source | What it gave |
|---|---|
| **With Intelligence** fund export | The funds marked **WI**: name, manager, WI ID and profile link, strategy, geography, AUM, and the November, Sep–Nov and YTD returns where published. These came **without** a TMS bucket, so they start as "Not classified". |
| **TMS Marketing** tech peer list | The funds marked **TMS**, with their **High / Medium / Low** bucket and the figures the list had (YTD, 2025, 3-year annualised, max drawdown, AUM). |
| Research notes | The **research profiles**: written notes on flagship funds (strategy, exposure, figures, watch points). |
| Source list | The documents and pages the figures come from. |
| Workbook decisions | The funds a person **left out** of the peer set, with the reason; and a saved **shortlist**. |
| Taranis | Taranis's own figures: its benchmark row (November, Sep–Nov, official YTD, AUM) and its monthly returns. In the top card, **AuM** opens and closes: it starts closed, and your choice is kept until you close the browser tab. |

The load is listed as the first run in **Import → Import history**.

### What adds or changes data afterwards

| Route | What it can do |
|---|---|
| **Import tab** (Excel or CSV) | Add funds, fill blanks, update figures, add monthly returns (also Taranis's). Preview first; nothing is written until you confirm. |
| **The peers workflow** (n8n, through the peers API) | The same as an import, through the same database rules. |
| **Grok Bot** | Only answers classification requests, as **suggestions**. It never changes, rejects or removes a fund. |
| **A person in the console** | Sets or confirms buckets, approves or rejects Grok Bot's suggestions, merges or separates possible duplicates. Every decision is logged and can be undone. |

---

## 3. The rules every change follows

**Missing stays missing.** A blank cell, "n/a" or "-" is stored as missing, never as 0. A 0% is a real figure.

**Percent formats are recognised.** `0.041`, `4.1` and `4.1%` all mean 4.1%. A column that mixes styles is not guessed:
the import asks you how to read it.

**Matching a row to a stored fund**, in this order:

1. With Intelligence ID
2. Identifier (ISIN, CRD, ticker)
3. The exact fund name (with the manager, when both are given)

When a match is uncertain, the row goes to **Match review** for a person. It is never merged automatically.

**Duplicates inside one file.** These rows are the same fund:

- the same WI ID or the same identifier;
- the same fund name with the same manager, or with no manager on one of the rows.

The first row is used. The others are listed as duplicates and not imported. Two rows that match the same stored fund
are also duplicates: only the first updates it.

**Nothing is silently overwritten.**

- A figure that differs from the stored one is a **conflict**. The figure with the newer date wins, and the other goes to
  the fund's history.
- A stored monthly return is never replaced.
- A bucket that is already set is never changed by an import. A blank one can be filled.

**Nothing is decided automatically about classification.** Grok Bot and the bucket definitions only *propose*. When the
information is not enough, the fund stays "Not classified" or the suggestion is marked **uncertain**, and it waits for a
person. No fund is rejected or left out by the system.

**Every write is checked twice.** The console previews the change, the database checks it again with its own rules and
says exactly what it would write, and only then can you confirm.

---

## 4. Reported and calculated figures

Every figure in Analytics and Compare carries a small tag:

| Tag | Meaning |
|---|---|
| **R**: reported | The figure as the source gives it (With Intelligence, the fund's documents), with its date and basis. Hover to see them. |
| **C**: calculated | Worked out by the console, **only** from stored monthly returns. |
| **N/A** | Not available. Hover to see why (no figure, not enough months, a gap in the months, or a different period). |

How the calculated figures are worked out:

| Figure | How | Needs |
|---|---|---|
| Return over a period | Compounded: (1 + r₁) × (1 + r₂) × … − 1. Returns are never added. | Every month of the period |
| Annualised return | (1 + total) ^ (12 ÷ months) − 1 | 12 months or more |
| Volatility | Standard deviation of the monthly returns × √12 | 6 months or more (6 to 11 flagged "short history") |
| Sharpe ratio | (average monthly return × 12 − risk-free rate) ÷ volatility. The risk-free rate is set in Compare (0% unless changed). | 12 months or more |
| Drawdown | The fall of the compounded value from its highest point so far | Every month of the period |
| Duration / recovery | Months from the peak to the low / from the low back to the peak | |
| Percentile | Position among the peers. 100 = best (highest return, smallest drawdown, lowest volatility). Quartile 1 = top quarter. | 2 peers or more |

**Comparing like with like.** Funds are compared over the **same months**. Reported YTD figures run to different months
for different funds, so the Distribution view can keep only those to the same month as Taranis. Reported drawdowns and
3-year figures cover each fund's own period and are labelled that way.

**Taranis's official YTD** is shown as stated. Its monthly returns are shown as given and are never adjusted to match it;
compounded, they can differ slightly from the official figure through rounding.

**Gross or net of fees** is not stored for the peers. The "Gross / net" field describes exposure, not fees.

---

## 5. The tabs

The seven main tabs are always visible. The others are in the **More** menu at the right of the tab bar, each with a
line saying what it holds.

### Main tabs

**Overview**
A one-page summary: how the funds split across the buckets, where Taranis ranks, the best and worst YTD, the YTD spread,
data coverage and the last updates. Start here.

**Funds**
Every fund in one table.

- Search by fund, manager, identifier or notes.
- Filter by source, TMS bucket, WI group, status, style, vehicle, geography, liquidity, data quality,
  November and YTD ranges.
- Sort by any column (blanks always last), choose columns, export the view to CSV.
- Click a fund to open its **profile panel**:
  - its links and the source of each figure;
  - its classification (where you can change or confirm the bucket);
  - its performance next to Taranis's;
  - the history of changes;
  - a button to add it to the comparison.

**Classification**
Where buckets are reviewed and decided.

- Views: *To check* (the bucket contradicts the fund's own style or strategy text), *Not classified*,
  *Grok Bot suggestions*, *Waiting for Grok Bot*, each bucket, and all funds.
- Each row shows the bucket now and who set it ("Decided by a person", "From the source list" or "Not decided yet"),
  plus any proposal ("Suggestion by …, not applied"), with the reason and sources.
- Actions: ask Grok Bot to classify selected funds; approve or reject a suggestion; set or keep a bucket yourself with
  a reason. Each one is previewed, logged and can be undone.

**Compare with Taranis**
Taranis next to up to six funds you choose.

- **Reported figures**: November, Sep–Nov, YTD, 2025, 3-year, max drawdown, size, terms and profile, with the
  difference to Taranis in percentage points.
- **Calculated from monthly returns**, over the same months for every fund:
  - period return, annualised return, volatility, Sharpe, drawdown, best and worst month;
  - cumulative and drawdown charts and a monthly heatmap;
  - you choose the period and the risk-free rate.

The choice of funds is kept in the page address, so a comparison can be shared.

**Analytics**
Taranis against a peer universe you choose, over a period you choose.

- **Peer universe** (top of the tab): combine High, Medium, Low and Not classified (or All peers), each with its count.
  "Choose funds" lists every fund in those categories: search, tick or untick single funds, or select and deselect all
  that are shown. The line below says exactly what is analysed, for example "High + Medium: 270 funds (2 left out by you)".
  Taranis is the benchmark and is never counted as a peer.
- **Measurement period** (top of each section): 1 month, 3 months, 6 months, YTD, 1 year, 2 years, 3 years, 5 years,
  since the first stored month, or a custom period. One choice for the whole tab: changing it recalculates every chart,
  ranking, percentile and comparison. The box under it says how many funds have every month of the period.
- For each fund and period: calculated from its monthly returns when it has every month (C); otherwise a reported figure
  only if it covers exactly that period (R): November for 1 month and Sep–Nov for 3 months when the period ends in
  November, YTD to the same month as Taranis, a 1-year or 3-year figure to the same month. Otherwise N/A with the reason.
  A 3-year annualised figure is never used as a 3-year total.

| Section | What it shows |
|---|---|
| Taranis vs peers | Cumulative return lines for Taranis, the chosen funds and the peer median (funds with every month only); a table of reported and calculated figures with the difference to Taranis in points (only for the same period); a bar chart of reported returns. Add or remove funds here. |
| Distribution | For the chosen period and for the reported fixed-period figures: the 5th, 25th, median, 75th and 95th percentiles, how many funds count and how many are left out, Taranis's percentile and quartile, and a plain summary. |
| Risk & return | Annualised volatility against return over the period, one dot per fund, Taranis as a larger amber mark; hover for the fund, bucket, return, volatility and drawdown, click to open it. Falls back to the reported 3-year return against reported maximum drawdown when there are not enough months. |
| Drawdowns | Drawdown paths over the period (from monthly returns only) and a table of maximum and current drawdown, duration and recovery. |
| Monthly returns | A heatmap: one row per fund, one column per month, missing months hatched. Choose the period or a calendar year, search a fund, sort by the return over the months shown. |
| Leaderboard | Return, annualised return, volatility, maximum drawdown and Sharpe over the chosen period, and reported YTD, 1 year, 3 years and since inception. Ranks are given only among figures for the same period; the others are listed after them without a rank. |
| Peer universe | Counts by TMS bucket, vehicle, strategy and geography, the YTD bands, YTD against Taranis, and what is stored for each fund (data coverage, where AUM is one of the fields). |

**Data quality**
Problems grouped by type: no AUM, AUM without its date, no performance date, a broken link, a bucket to check, a
missing source, and others. Each opens the list of affected funds, which can be exported or shown in the Funds table.

**Import**
Add or update funds and monthly returns from Excel or CSV (see [Everyday tasks](#import-a-file) and
[Preparing a file](#7-preparing-an-excel-or-csv-file)). The **Import history** at the bottom lists every load:
the seed file, the Excel imports and the workflow runs.

### The More menu

| Item | What it holds |
|---|---|
| **Research profiles** | Written notes on flagship funds: strategy, exposure, figures and watch points. They are separate from the fund records; a card says when it is not yet linked to one and lists possible matches. |
| **Match review** | Imported rows that may be a fund already stored. A person merges them or keeps them apart. |
| **Link check** | Tests the public links of funds and sources (With Intelligence links are not tested: that site needs a sign-in). Shows "Not run" until the first check. |
| **Left out** | Funds a person left out of the peer set, with the reason. Nothing is left out automatically. |
| **Seed shortlist** | A saved list of funds from the seed file. It was named "iConnections shortlist" there; no iConnections connection exists for funds, and its iConnections column shows a link only where one is stored. |
| **Sources** | The documents and pages the figures come from. |
| **TMS strategy** | Taranis's own strategy profile and the prompt used to analyse the peers. |

---

## 6. Everyday tasks

### Import a file

1. Open **Import** and choose or drop an `.xlsx` or `.csv` file.
2. Optional: set **Figures as of** if the file has no "As of" column. It decides which value wins when a stored figure differs.
3. Check the preview:
   - **Column mapping**: what each column is read as. Answer any question in red (for example, how to read a percent column).
   - **What happens to the rows**: the bar shows new funds, updates, unchanged rows, rows to review, duplicates and skipped rows.
   - **Needs attention**: duplicates, uncertain matches, unreadable values, differing values, bucket changes. Each has a "Show rows" link.
   - **Preview by row**: what each row does and what changes.
4. Click **Check with the database**. The database repeats the check and says exactly what it would write. Still nothing is written.
5. Read the confirmation line (added, updated, unchanged, to Match review, duplicates, skipped, monthly returns), then click **Import**.
6. Open **Match review** from the result if rows were sent there.

Importing the same file twice changes nothing: the second run is recognised as a repeat.

### Classify funds

1. Open **Classification** → *Not classified* or *To check*.
2. Either tick funds and click **Ask Grok Bot to classify the selected**, or click **Review** on a row to decide yourself.
3. When Grok Bot answers, open *Grok Bot suggestions*, read its reasoning and sources, then **approve** or **reject**.
   A suggestion without a source cannot be approved as verified.
4. Every decision asks for a reason, shows a preview, and can be undone.

### Compare Taranis with chosen funds

1. Add funds from a fund's profile panel ("Compare with Taranis"), from the Leaderboard ("+ Compare"), or with the
   search box in **Compare with Taranis**.
2. Read the reported table, then the calculated part below it. Choose the period (the common period of all funds by
   default) and the risk-free rate.

### Check the links

Open **More → Link check** and click **Check links now**. It checks a batch at a time until every public link is done,
then lists the broken, moved and unreachable ones.

### Find and fix data gaps

Open **Data quality**, choose a problem type, then export the list or open it in the Funds table. Fix the data in a
file and import it: blanks are filled, and differing values are shown as conflicts before anything is written.

---

## 7. Preparing an Excel or CSV file

**Required**

- One row per fund.
- A header row (within the first 10 rows) with a fund-name column: `Fund`, `Fund name` or `Name`.

**Recommended:** `Manager`, and `WI ID` or `Identifier` (ISIN, CRD, ticker). They make matching exact.

**Figures** (decimals or percents; blanks stay missing):

| Header | Field |
|---|---|
| `Nov` / `November` | November return |
| `Sep-Nov` | September to November return |
| `YTD`, `YTD as of` | Year-to-date return and its month |
| `2025` | Calendar 2025 return |
| `3Y annualised` | 3-year annualised return |
| `Max drawdown` | Maximum drawdown |
| `AUM`, `AUM as of` | AUM in millions (a header with "bn" is read as billions) and its date |

**Monthly returns:** one column per month, named like `2026-11` or `Nov 2026`.

- A row named `Taranis` carries Taranis's own months.
- Monthly returns of a fund that is new in the file are stored by a second import of the same file, once the fund exists.

**Other columns read:** TMS bucket, Style, Vehicle, Geography, Liquidity, Website, LinkedIn, iConnections link,
Source, Notes, As of, Strategy. Other columns are shown as "Not imported".

**Tips**

- Keep one sheet per file where possible; with several, the sheet with a fund-name column is chosen, and you can pick another.
- Do not put two rows for the same fund (for example two share classes under the same name). The second is treated as a
  duplicate and not imported.
- Leave unknown values blank rather than typing 0.

---

## 8. What is not there yet

- **No monthly returns for the peers.** Until they are imported, the calculated figures for peers (volatility, Sharpe,
  drawdown curves, the heatmap, risk and return) show N/A with the reason. Reported figures work now.
- **Some reported figures are rare or absent**, for example volatility, 1-year return and since inception.
- **YTD figures run to different months** for different funds. Use "same reporting month as Taranis" in Distribution.
- **Fee basis (gross or net) is not stored** for the peers.
- **The research profiles are not yet linked** to fund records; each lists possible matches.
- **The link check has not been run yet.**

---

## 9. Glossary

| Term | Meaning |
|---|---|
| **TMS bucket** | How close a fund is to Taranis. **High**: a dedicated tech or TMT long/short fund whose book is mostly technology. **Medium**: long/short broader than pure tech but with a real tech sleeve; also systematic, quantitative or market-neutral funds (kept as process peers). **Low**: a generalist or value long/short fund where tech is incidental. **Not classified**: no bucket yet. |
| **WI / TMS** (source) | Where the fund record came from: the With Intelligence export or the TMS Marketing list. |
| **WI group** | The With Intelligence peer group used for the November ranking (1: long/short with a technology focus; 2: other long/short; 3: other quantemental). |
| **Bucket to check** | The bucket contradicts the fund's own style or strategy text. A flag for a person, never changed automatically. |
| **Stale** | A figure older than the latest data in the section. |
| **Conflict** | A file value that differs from the stored one. The newer dated figure wins; the other goes to history. |
| **Match review** | Where possible duplicates between a file and the stored funds wait for a person. |
| **Seed file** | The first load that filled the section. |
| **R / C / N/A** | Reported / calculated / not available (with the reason on hover). |
