# Taranis Console

## What this app is

The Taranis console is Taranis's private fundraising web app. It finds allocators (pension funds, endowments,
foundations, family offices, wealth managers, funds of hedge funds) who are likely to invest in a
**long-biased long/short equity hedge fund with a technology focus**. It also gives the team one place to
review those investors, approve them, contact them and track the follow-up.

It is a signed-in web page (hosted on GitHub Pages, installable on a phone) over a Supabase database. A set
of n8n workflows does the reading and scoring in the background. It replaces the old Telegram bots.

## Goal

Turn a daily flood of investor news into a short, ranked list of the allocators worth calling:

- **Find** every allocator that is looking for hedge funds, from With Intelligence alerts, Hedge Fund Alert,
  Family Office Confidential, iConnections, Preqin and Grok's research.
- **Score** each one against the same written rules, so the same evidence always gets the same verdict.
- **Show why** each investor got its verdict, with the source quote and link, so a person can check it.
- **Let people decide.** A person's verdict or Tech choice is never overwritten by the machine.
- **Keep the data clean:** no duplicates, no guessed values, every change logged and reversible.

## Key points

**Where investors come from**
- *With Intelligence* daily alerts, read by workflow WI 01. Profiles are then enriched by WI 01b as alerts
  arrive and by the daily WI 01c backfill (blanks only).
- *Hedge Fund Alert / Family Office Confidential* PDFs, each filed with a written summary.
- *iConnections* and *Preqin* allocator lists, matched to the same investors. A link into iConnections' External
  Allocators list shows Preqin data and is labelled "External Allocators (Preqin data)", never as an iConnections
  profile (see "Platform links and icons" below).
- *Grok*: research and enriched files sent through a secured gateway (dry run first, then write). Questions asked in
  the console go to Grok Bot (see "Grok Bot" below).

**How an investor is scored**

The checks are: long/short or quant (L), technology (T), space (S) and open to emerging managers (E).

Each confirmed check adds its weight: L 40%, T 45%, E 10%, S 5% (2 Dec 2026).

| Evidence | Score | Verdict |
|---|---|---|
| L + T + E + S | 100% | Matched |
| L + T + E | 95% | Matched |
| L + T + S | 90% | Matched |
| L + T | 85% | Matched |
| T + E + S, L + E + S, T + E, L + E, T + S, T, L + S, L | 40–60% | Review |
| E + S, E, S | 5–15% | Low fit |
| Only CTA, macro or market-neutral, and nothing else | 0% | Low fit |
| Nothing stated | — | No signals (a With Intelligence check is pending) |
| Not an allocator, or no hedge funds | 0% | Rejected |

- Matched is 85% and up, Review 40% to 84%, Low fit above 0% and below 40%.
- Technology from the alert text or a With Intelligence intention counts in full (no cap).
- A checked strategy mismatch only removes the 40% for L; the other checks score as usual.
- "Equity hedge" in the With Intelligence profile or an intention counts as L.
- An "equity" tag alone (also beside other asset classes or a long-only tag) counts as full L, 40%: tag + Technology = 85% Matched, tag alone = 40% Review (2 Dec 2026).
- A match whose hedge-fund investing is not yet confirmed stays Matched (with a note) from 85%.
- The same rule lives in four places that must change together: the console, WI 01, the database guards and Central Bot.
  Tests cover each.

**What you see (main tabs)**

| Tab | What it shows |
|---|---|
| Opportunities | The live pipeline: Matched, Review, Low fit and No signals, best match first |
| Approved | The ones a person has approved (a subset of Opportunities) |
| iConnections | The enriched file's allocators with an iConnections link (89 on 10 Dec 2026): white cards with a purple edge, the With Intelligence and Preqin match marks, and the enriched-file upload. The count line and the "iConnections link" filter split the links into native iConnections pages (company profile or person page) and External Allocators (Preqin data) links (85) |
| Preqin | The enriched file's allocators with an External Allocators (Preqin data) link (109), green cards with the Preqin profile text (read from `allocators_view`, not `preqin_import_rows`) |
| Allocators | Every allocator in the enriched file (353 on 10 Dec 2026), read only, filterable by tier, Tech, Emerging and long/short |
| Rejected | What was screened out, and why |
| Taranis's Peers | Hedge funds that compete with Taranis (schema-46 to 49): table, profiles, **Compare with Taranis** (any peers, up to 6, kept in the page address: a side-by-side table with the difference to Taranis in points, grouped bars, and where each stands among the filtered peers), charts (Taranis's monthly returns with the compounded line, Taranis's rank on each measure, ranking and distribution for any measure and group, the peer set), review queue, link check; an **Overview** (classification, Taranis's rank against the peer median, YTD best and worst, AuM bands, data coverage), **Classification** (High / Medium / Low definitions, funds to check, Grok Bot suggestions with reasoning and sources, each change previewed, logged and undoable; schema-50), **Data quality** (issues by kind, each a filter of the Funds table) and **Import** (Excel or CSV: preview, database check, then confirm; a stored figure is never silently replaced). Record standard: `docs/peers-standard.md` |
| Hedge funds | Managers in the news (they raise money, so they are kept out of Opportunities) |
| HFA & FOC | Hedge Fund Alert and Family Office Confidential, with summaries |
| To validate | Investors read from reports, waiting for a person to confirm them |
| Meetings, Documents, Weekly report, Network | Booking, the deck library, the Friday dashboard, LinkedIn reach |
| Search, Find an investor, Ask | Search everything, filter every mandate, or ask in plain English |

Each investor card shows: name, type, location, AUM, the With Intelligence profile, tickets, fit score,
strategies, intentions, contact persons (email, LinkedIn, phone) and the source of every value. Every link
can be clicked.

**With Intelligence mark on iConnections cards (10 Dec 2026).** The mark has three states:
- **Tick:** the linked Opportunities record's With Intelligence match was checked and is `Correct` or `Fixed`
  (a checked link that was corrected).
- **Dashed "?":** the card has a With Intelligence link (from the allocator file) that no check has confirmed yet,
  labelled "With Intelligence profile linked, not checked yet".
- **Empty:** no With Intelligence link.

**Search covers the allocator file (10 Dec 2026, schema-45).** Search reads alert records (`wi_mandates`), the contact
book and, since schema-45, the enriched allocator file (`allocators`). A name that is only in the allocator file is
suggested as "Allocator file", and the result page lists it in its own "Allocator file" section (tier, Tech / Emerging,
With Intelligence, iConnections and Preqin links, Open), apart from the alert records. Nothing about its score or verdict
changes in Search.

**Allocator cards when only a news alert was rejected (10 Dec 2026).** An allocator from the file is kept out of
Opportunities when its investor was rejected at investor level: by a person (`verdict_source = 'manual'`), as not an
allocator / not an investor, or with hedge-fund evidence "no". A rejected *alert* about it (staff or CIO news, or an
alert rejected on that alert's asset class) no longer hides the allocator: it is scored from the file like an allocator
without a record and gets its own card, with the note "from the file (its alert #N was rejected ...)". The rejected
alert itself is unchanged.

**With Intelligence intention versus the file's summary (10 Dec 2026).** The enriched allocator file's intention text
is an AI-written summary. The console shows it labelled as such ("Summary from the enriched file (AI-written)") and
never as the investor's intention. When a With Intelligence intention is known for the allocator (stored on the
allocator in `field_sources.wi_latest_intention`, read from the live profile, or from its alert record with the same
With Intelligence id), it is shown first, verbatim, with its date. Display only: the allocator's score still comes from
the file columns.

**Network tab: people first (10 Dec 2026).** The Network tab lists one card per person whose LinkedIn profile we hold
and who is tied to an opportunity (an Opportunities record or allocator-file card; rejected ones left out): the person's
name first, then title, the opportunity (with "Open opportunity"), mutual connections from `linkedin_mutual`, the source
(alert record, allocator file or contact book) and the LinkedIn link. Search, verdict, connection and sort controls sit
above the cards; "Look up in the connection list" keeps the old lookup.

**Platform links and icons (9 Dec 2026).** One component in `app.js` draws every link to an outside platform:
`platformKind(url)` decides what a URL is, and `sourceIcon()` / `platformLink()` draw the platform's own icon and
standard label. The icons are the platforms' official site icons, kept in `assets/` (their sources are noted in
`deploy.yml`):

| Kind | Label | Icon |
|---|---|---|
| `withintelligence.com` | With Intelligence profile | `assets/src-wi.png` |
| `iconnections.io/allocators/company/N` | iConnections profile | `assets/src-iconnections.png` |
| `iconnections.io/user/N` | iConnections person page | `assets/src-iconnections.png` |
| `iconnections.io/list/external/...` | External Allocators (Preqin data) | `assets/src-preqin.png` |
| `grok.com` | Grok Bot | `assets/src-grok.svg` |

**Other sites (14 Dec 2026).** `siteKind(url)` / `siteLink()` give every other outside link an icon too, without changing
`platformKind` or any count of platform links: `linkedin.com` (LinkedIn page, `assets/src-linkedin.png`), `sec.gov` (SEC
adviser record, `assets/src-sec.png`), a document link ending .pdf / .docx / .xlsx / .pptx (Source document,
`assets/src-doc.svg`) and any other website (Website, `assets/src-web.svg`). The Peers page draws all its links this way.

URLs and data are never changed, only labelled. An External Allocators link is never counted or labelled as an
iConnections profile.

**Grok Bot.** The Ask bar and the Grok pop-up send a question to Grok Bot. The question is queued in
`grok.ask_requests` and answered by the existing n8n workflow; the answer, its sources and the time are stored on
the same row and shown in the console. Facts taken from an answer go to the review queue `grok.ask_facts`
(schema-44): a person verifies each one, and only verified With Intelligence link, city and country facts can be
applied, through `grok_fn.ask_facts_apply` (dry run by default, at most 20 at a time, every value logged).
When an answer arrives (tested in Chrome on Windows, 10 Dec 2026):
- **In the console:** the Ask Grok Bot button shows an unread count and the tab title starts with it, e.g. "(1) Taranis
  CRM". If the answer is not already on screen, a pop-up opens bottom right ("Grok Bot answered", the question and a short
  preview, "Open answer"). It closes by itself after 20 seconds when the page is in front; when the person is away
  (tab hidden or window not focused) it stays until it is opened or dismissed.
- **System notification:** when Taranis is in the background (another tab or window in front) and system notifications
  are on in the Ask Grok Bot panel ("System notifications are on. Turn off"), the browser shows an operating-system
  notification through the service worker ("Grok Bot answered ... Click to open it in Taranis"), once per answer. It needs
  the browser's notification permission for the Taranis site; with permission blocked or an unsupported browser the panel
  says so and answers still show in the console. Whether the notification appears on screen also depends on the
  computer's own notification settings (e.g. Windows Focus / Do not disturb).
- Taranis must be open in a tab (it checks for answers while running). There is no push service, so a closed tab, or
  another device, gets no notification; the answer waits in the console.

**How a Grok Bot answer is shown** (14 Dec 2026). The stored answer is never changed; only its display is:
- Research-process remarks in Grok Bot's "Caveats" ("fewer than 5 clearly qualify", "the full list was not reviewed, so
  others may exist", "opening lines are suggestions only and have not been sent", "checked by hand") are left out. What
  is left of the caveats, a real limitation, is shown as a short **Verification note**. A remark that an investor's With
  Intelligence ID was not re-verified becomes a "WI ID to confirm" flag next to that investor's With Intelligence link.
- Each investor card has titled sections, shown only when there is something in them: Investor overview, Investor
  details (AUM, location, type, ticket size), Investment preferences (hedge-fund intention, emerging managers, technology
  focus, strategies), Research and evidence, Platform profiles, Suggested opening line. A missing field reads "Not stated".
- **Platform profiles:** a profile link means the profile is available ("With Intelligence profile available",
  "iConnections profile available"), whatever that profile discloses. "I-Connections" is read as iConnections. An External
  Allocators (Preqin data) record is never shown as an iConnections profile.
- **Suggested opening line** is labelled as outreach wording written by Grok Bot, not verified investor information and
  not sent to anyone.
- Sources are links named by their title, with their date. The full answer as received stays available, folded, at the
  end of a research answer.
- On a phone the cards stack to one column, links become full-width buttons, and the Ask box uses a 16 px font (no zoom
  on focus). Tested in `tests/grok-answer-layout.test.mjs` at 1280 px and 390 px.

**Framing.** The console must not be shown inside another site's frame. GitHub Pages cannot send a
`frame-ancestors` header and the browser ignores that directive in a `<meta>` tag, so `frame-guard.js` (loaded
first) hides the page when it is framed and tries to open it at the top level instead.

**Working rules (see `CLAUDE.md`)**
- Dry run first. Nothing is written until the change has been shown and approved.
- Every data change has a backup table, a log line per value (`wi_fill_log`) and an undo file (`repair-*.sql`).
  Those files hold investor data, so they are kept in the private `taranis-private` Supabase bucket or on local disk,
  never in this public repository.
- Nothing is hard-deleted. Rows are hidden or soft-deleted instead.
- Live workflows are changed only after the user approves, and the old version is kept.
- Secrets never appear in code, commits or logs.

**Where things live in this repository**

| Path | What it holds |
|---|---|
| `index.html`, `app.js` | The console |
| `enriched.js`, `iconnections.js` | File readers for uploads (the enriched allocator file, iConnections exports) |
| `n8n/` | Copies of the workflow code, with `before-<date>` versions |
| `schema-*.sql` | Database changes (tables, views, functions, triggers) |
| `tests/` | The test suite; run `npm install` once, then `npm test` before every commit (the browser tests use Playwright with Chrome or Edge) |
| `screenshots/` | Not committed (v44): UI screenshots for review before a merge are kept outside this public repository |

Merging to `main` deploys the console (GitHub Pages). The deploy publishes **only the app**: an allowlist of
34 files in `.github/workflows/deploy.yml` (the app, `frame-guard.js`, the Peers scripts and the nine link icons in `assets/`) plus the generated `config.js` and `build.txt`, and it stops if
anything else would be uploaded. A new app file must be added to that list on purpose.

**This repository is public.** It holds no data files: no spreadsheets, no repair SQL with investor names, no
webhook URLs, no newsletters. Its history was rewritten on 1 Dec 2026 to remove the ones it had; their copies are
in the private `taranis-private` bucket.

**Enriched allocators (30 Nov 2026)**

The enriched allocator file (`allocators_enriched_<date>.xlsm`, tab "Enriched") is read in the browser by
`enriched.js` and loaded through `grok_fn.ingest_allocators` (the console calls it as
`console_ingest_allocators`): a dry run returns the plan and a `plan_id`, and the write only runs with that
`plan_id`. Rows land in `allocators` (one per file row, logged in `ingest_log`) and are read through
`allocators_view`, which joins each allocator to its best `wi_mandates` row by With Intelligence investor id
(one pass over `wi_mandates`, 30 Nov 2026; the earlier per-allocator join timed out). The Allocators,
iConnections and Preqin tabs read that view. Loading the file does not create Opportunities.

## Manual verdict protection

**What `verdict_source = 'manual'` means.** A person decided this row's verdict. The console stamps it, together with
`verdict_set_by` (their email) and `verdict_set_at` (when), whenever someone chooses a verdict: the Qualification control
on an opportunity card (Rejected included), approving a rejected row, marking a mandate matched or moving it back for a
decision, "Not an allocator" in To validate, and a Tech "Yes" that raises the verdict (`manualVerdict()` in `app.js`; the
Telegram "accept" does the same, schema-11). Rows the rules
scored have `verdict_source` null (or any other value); only the exact text `manual` protects a row.

**The six protected fields.** On a manual row these are never written by an automatic run:

| Field | Meaning |
|---|---|
| `qualification` | the legacy verdict (matched / uncertain / rejected) |
| `fit_score` | the legacy score |
| `new_qualification` | the verdict the console shows (Matched, Review, Low fit, No signals, Rejected) |
| `new_fit_score` | the score the console shows |
| `fit_reason` | the reason text |
| `hard_fail_reasons` | the rejection reasons |

Nothing an automatic run does changes them: a WI 01 re-run, a re-delivered digest, the console's rescore and field edits
(they say "the verdict stays as it was set by hand"), the hedge-fund and match guards. The protection is in two layers, so
either one alone is enough:

1. **WI 01 "Build Mandate SQL"** (`n8n/wi01-build-mandate-sql.js`): in the `ON CONFLICT (record_key) DO UPDATE SET` each of the six
   is `CASE WHEN wi_mandates.verdict_source = 'manual' THEN wi_mandates.<field> ELSE EXCLUDED.<field> END`. The upsert never names
   `verdict_source`, `verdict_set_by`, `verdict_set_at`, `matched` or the approval columns.
2. **Database triggers.** `wi_keep_manual_verdict` (schema-11, BEFORE UPDATE) puts the six fields (and `matched`, `verdict_source`,
   `verdict_set_by`) back to their old values unless the update sets a new `verdict_set_at`, i.e. is itself a new decision. It is
   named so it fires before `zz_hf_hard_rule` and `zz_match_rule`. Those two (schema-35, `hf_hard_rule` and `match_rule`) return at
   once for a manual row, before their first write; `evidence_scored` writes nothing. Schema-36 is comments only.

**What still updates on a manual row.** A manual verdict does not freeze the investor. The same upsert rules apply as for any
row: country, city and type (a newer value replaces, an empty one never erases), AUM and band, ticket sizes, strategies and asset
classes (an empty list keeps the old one), allocation timing, intention summary, "open to emerging managers", the WI links
(investor, article, intention, `source_links`), LinkedIn, the missing-fields / positive-signals / risks lists, the Space result
and `updated_at`. A person's Tech choice and a checked `hf_evidence` are never overwritten, manual or not. `contact_name`,
`organization_name` and `evidence` are not refreshed by the upsert for any row; they change through the console's edit form
and the enrichment workflows.

**How an authorized person changes a manual verdict.**
- *Console (the normal way).* Choose a new verdict on the card (Qualification, Approve, Reject, Not an allocator). That writes a new
  `verdict_set_at`, which the trigger accepts; the row stays manual with the new verdict, and your email in `verdict_set_by`.
- *Hand the row back to the rules.* The console has no control for this (no code sets `verdict_source` to null). It takes an
  explicit SQL update by someone with database access, and the trigger only lets it through when `verdict_set_at` is changed in
  the same statement. Take a backup first, log each row in `wi_fill_log`, and keep the undo, in one transaction:

```sql
begin;
create table wi_mandates_backup_YYYYMMDD_manual_release as
  select * from wi_mandates where id in (/* the ids */) and verdict_source = 'manual';
with u as (
  update wi_mandates set verdict_source = null, verdict_set_by = null, verdict_set_at = now()
   where id in (/* the ids */) and verdict_source = 'manual'
  returning id, investor_name)
insert into wi_fill_log (mandate_id, investor_name, field, old_value, new_value, source)
select id, investor_name, 'verdict_source', 'manual', NULL, 'Released from manual by <name>, <date>: <reason>' from u;
commit;
-- UNDO (one transaction): restore the person's decision from the backup.
-- begin; update wi_mandates w set verdict_source = b.verdict_source, verdict_set_by = b.verdict_set_by, verdict_set_at = now(),
--   qualification = b.qualification, fit_score = b.fit_score, new_qualification = b.new_qualification,
--   new_fit_score = b.new_fit_score, fit_reason = b.fit_reason, hard_fail_reasons = b.hard_fail_reasons, matched = b.matched
--   from wi_mandates_backup_YYYYMMDD_manual_release b where b.id = w.id; commit;
```

  After the release the row is an ordinary row: the next WI 01 run or console rescore scores it, and the guards may adjust it
  at once. Never change a manual verdict by updating the six fields directly: the trigger puts them back.

Tests: `tests/wi01-manual-verdict-protection.test.mjs` (six fields kept on a manual row, rescored on any other `verdict_source`,
investor data still refreshed; it runs the generated upsert through `tests/helpers/wi01-upsert-emulator.mjs`) and
`tests/manual-verdict-sql-guard.test.mjs` (static check that every trigger path writes only after the manual guard).

---

## Technical notes: the original migration from Telegram

Replaces the Telegram bots with a signed-in web console over the same
eighteen n8n workflows and the same Supabase database.

---

## What the eighteen workflows actually are

Reading them changed the shape of the job. Only **three** take input from
Telegram. The other fifteen only *send* to it.

**Telegram is the front door (3)** — these are what the app replaces:

| Workflow | What you type into it |
|---|---|
| `ishH4fg2k9KHjCvS` Taranis Contact bot v4 | Free questions, add/remove contacts, file uploads. 76 nodes, 3 AI agents, pgvector notes search |
| `P7WV6Yt6NT2USMiF` WI approval | `Approve` · `Reject` · `Edit <id> field=…` · `Fill <id> <field> <value>` · `Accept <id>` |
| `PYx8P27QopOme17N` CRM 02+03 Email drafting & send | `Draft email to <name>` then `Approve <draft_id>` |

**Telegram is only the output (15)** — these keep running untouched; they
just write to `app_notifications` as well:

`WI 01` intake/qualify · `CRM 00` backfill · `CRM 01` inbox+sent sync ·
`CRM 04` new contacts · `CRM 05` follow-up reminders · `CRM 06` Excel export ·
`CRM 07` refresh last contact · `CRM 08` summarise · `CRM 09` group queue ·
`LI 01`/`LI 02` LinkedIn · `OPS` health · `OPS 02` weekly dashboard ·
`OPS` schema · `Execute SQL query`

So the migration is much smaller than it looks: **three entry points to
rebuild, fifteen output taps to duplicate.**

---

## Architecture

```
Browser (GitHub Pages, static, no secrets)
   │  Authorization: Bearer <Supabase JWT>
   ▼
n8n Gateway workflow  ── verifies JWT, checks console_users, logs to console_audit
   │
   ├─ wi.review.* ──────► P7WV6Yt6NT2USMiF   (existing logic, Telegram nodes bypassed)
   ├─ crm.email.* ──────► PYx8P27QopOme17N
   ├─ assistant.ask ────► ishH4fg2k9KHjCvS   (the agent, minus the Telegram wrapper)
   ├─ contacts / opps / docs / li ─► direct Postgres reads
   └─ zoom.* ───────────► new workflow, to build
   ▼
Supabase Postgres — contacts, crm_emails, wi_mandates, documents,
                    linkedin_connections + the new console tables
```

One webhook, an `action` field, a `switch` node. Structurally identical to
the `Route CRM Action` and `Route WI Review Command` switches you already
have — the router moves from Telegram text prefixes to JSON actions.

---

## Three things you asked for that need correcting

**1. "Make the HTML completely secured."** A static page on GitHub cannot
hold a secret. Anyone can read its source. So the security is not *in* the
HTML — the HTML holds nothing worth stealing, and the gateway does the
checking. What is in place:

- No bot token, no database password, no n8n API key, no `service_role` key
  in any file that ships. The only key present is the Supabase **anon** key,
  which is meant to be public and is governed by RLS.
- Every request carries a signed JWT. n8n verifies it and looks the email up
  in `console_users` before doing anything. Today's check is
  `message.from.id === '<owner Telegram id>'` — a Telegram user id, which is not a
  credential and cannot be revoked.
- Content-Security-Policy restricts the app to your two origins.
- Nothing from the database or the assistant is written with `innerHTML`.
  The assistant's Telegram HTML goes through an explicit allow-list
  (`<b> <i> <code> <a>`), and `href` must be `http(s)` — no `javascript:`.
- The deploy step greps for service keys, private keys and Telegram bot
  tokens and **fails the build** rather than publish one.
- `console_audit` replaces the Telegram thread as the record of who did what.

**2. "Put the HTML in GitHub so workflow updates reflect in it."** This is
backwards, and worth saying plainly: GitHub deploys the *app*. What keeps
the app current with the workflows is that both read the same Supabase
tables and call the same workflows. Change a query in n8n and the console
shows the new result on next load — no redeploy. Push to `main` and Pages
redeploys the app itself in about a minute.

**3. "A tab for Zoom meetings."** None of the eighteen workflows touch Zoom.
The tab is built and the `meetings` table is in the schema, but there is no
workflow behind it yet — that is new work, not a migration. The tab says so
on screen rather than pretending.

---

## Setup

1. **Database** — run `schema.sql` in the Supabase SQL editor. Change the
   seeded admin email first.
2. **Auth** — Supabase → Authentication → enable Email, turn *off* public
   sign-ups, add your redirect URL (the Pages URL).
3. **Gateway** — one n8n workflow, Webhook trigger at `/webhook/console`,
   JWT verify → `console_users` lookup → switch on `action` →
   Execute Sub-workflow → Respond to Webhook.
4. **Deploy** — push to GitHub, set repo secrets `GATEWAY_URL`,
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, enable Pages (source: Actions).

Open `index.html` and click **Open the sample console** to see the whole
interface working on sample data before any of this exists.

---

## Migration order — do not deactivate anything yet

Turning off eighteen live workflows before the replacement is proven is how
a fundraise loses a week of alerts. Run both for a fortnight.

1. **Duplicate, don't move.** Add one `notify_console(...)` call beside each
   existing Telegram send node. Both fire. Nothing breaks.
2. **Build the gateway** and point the console at it. Read-only tabs first —
   Contacts, Opportunities, Documents, Network. No writes, no risk.
3. **Move the three input bots.** For each, add a Webhook trigger *alongside*
   the Telegram trigger into the same router. Both doors, one room.
4. **Watch for two weeks.** Every approval done in the console should show up
   in `console_audit` and produce the same database change as the bot did.
5. **Then unpublish the Telegram triggers** — one workflow at a time, in this
   order: WI approval → email drafting → contact bot. Keep the group
   announcement queue (`1GQeceKJidmcUyHj`) on Telegram until last; the team
   group is a separate audience from you.

---

## Gateway action contract

| Action | Payload | Returns |
|---|---|---|
| `today.counts` | — | `{unread, pending_reviews}` |
| `today.feed` | — | `{items:[…]}` |
| `wi.reviews.pending` | — | `{rows:[…]}` |
| `wi.review.approve` | `{review_id}` | `{ok}` |
| `wi.review.reject` | `{review_id}` | `{ok}` |
| `wi.review.edit` | `{review_id, field, value}` | `{ok}` |
| `wi.mandates.list` | `{limit}` | `{rows:[…]}` |
| `wi.mandate.fill` | `{id, field, value}` | `{ok}` |
| `wi.mandate.accept` | `{id}` | `{ok}` |
| `contacts.search` | `{q, filter}` | `{rows:[…]}` |
| `crm.email.draft` | `{to, brief}` | `{draft_id, to_addr, subject, body}` |
| `crm.email.send` | `{draft_id, body}` | `{ok}` |
| `assistant.ask` | `{question}` | `{answer, sources:[…]}` |
| `docs.list` | — | `{rows:[…]}` |
| `li.search` | `{q}` | `{rows:[…]}` |
| `search.suggest` | `{q, limit?}` | `{suggestions:[{name, kind, count}]}` |
| `search.company` | `{name}` | `{mandates:[…], contacts:[…], documents:[…], network:[…]}` |
| `zoom.create` / `zoom.upcoming` | `{contact,start,minutes}` | `{join_url,…}` |

`search.suggest` / `search.company` are thin wrappers over two database
functions, `console_search_suggest($1, $2)` and `console_search_company($1)`
(schema-13). The console calls the same functions directly through
`/rest/v1/rpc/…` and uses the gateway only when it has no Supabase session.
The typed text is a bound parameter on both paths, never SQL text. Node setup:
[docs/gateway-search-actions.md](docs/gateway-search-actions.md).

### Tech: a person's answer, and the Technology filter

Every card in Opportunities and Rejected has a **Tech** dropdown (Not set /
Yes / No) beside Qualification. The answer is stored on the row
(`is_tech_investor`, with `tech_signal` = "Set by a person: <email>, <date>")
and the row is re-scored at once by the console's rule (`rescore`, which now
reads technology through `techOf`: a person's answer first, then the text,
then the enrichment's evidence-based `is_tech_investor = true`):

- **Yes** counts technology. The verdict and score only go up (needs data
  becomes review 0.60-0.65; long/short becomes 1.00); a row the rule rejects
  outright (a manager, no hedge funds) stays rejected and the toast says why.
  The new verdict is recorded as a person's.
- **No** re-scores without technology, unless a person already set the
  verdict, which is kept.
- **Not set** clears the person's answer.

**Technology** is also an option in the Strategy filter of Opportunities and
Find, and a chip in Rejected; it filters on the same `techOf` signal. Ask
agent's "technology" topic (the `wi_mandates` tool in CONSOLE 01) reads the
same signal in SQL: a person's answer, then the enrichment flag, then the
scored text with the same exclusion rule; its long/short topic ignores
"long-only" and "quantitative easing" as the console does.

### Hedge funds in the alerts

With Intelligence → **Hedge funds** lists the managers the alerts write
about: launches and new firms, hires, performance, closures. These raise
money rather than place it, so the screen keeps them out of Opportunities
(WI 01's *Apply Taranis Hard Criteria* and the console's `isManagerNews`:
Shutter, Manager information, untyped People items, anything typed as a
hedge fund, and **Hedge Fund Alert** items unless they carry an investor
type or speak of placing money). The tab reads those rows, names the fund
from `evidence.other_firm_named` where the intake took a headline as the
name, lists each story once, and groups them by kind. Read-only.
`repair-hfa-manager-news-2026-10-30.sql` records the 11 rows re-screened
when the Hedge Fund Alert rule was added (with its undo).

### Matching an iConnections export (schema-15)

Opportunities → **Match an iConnections export**. Read-only against
Opportunities: it compares, it does not import. (**Import an investor list**
is the one that writes.) Database only, no gateway action:

1. The browser reads the .xlsx itself (`iconnections.js`, no library, loaded on
   demand). It skips a cover sheet, finds the header row, maps the columns
   (allocator name required; website, AUM, type and country if present) and
   lets you change the mapping. A legacy .xls, an encrypted file or an unknown
   cell type stops the import with the reason and the cell, never a partial read.
2. Rows go to `console_iconnections_match` 250 at a time. A run is keyed on the
   file's SHA-256, so the same file again reuses its run (`import_no` + 1)
   instead of adding rows. Staged in `iconnections_import_runs` / `_rows`.
3. Matching, in order: exact normalised name → alias (`investor_aliases`, or a
   bracketed acronym) → trigram score. Thresholds are in `iconn_thresholds()`:
   0.75 and up is a match, 0.45 to 0.75 is Needs review, below is No match.
4. `console_iconnections_run` returns one entry per firm. A contacts export
   (Name + Firm, one row per person) is folded to one row per firm with a
   contact count: in the browser on exact text, then on the normalised name.
   People's names go with their firm's row and are stored with the run
   (`iconnections_import_rows.people`, schema-18), nowhere else.
   A duplicate is several opportunity rows behind one firm, or several firms
   landing on one opportunity. A conflict is a disagreement on AUM (more than
   2× apart), type group, country, or a website whose contacts work elsewhere.
   Columns the file does not have are not compared, so they never create or
   remove a match or a conflict.
5. The results are a table: Firm (contacts) · Intelligence profile (the Search
   view of the firm) · Opportunity (name and status) · Match rank (score and
   method, sortable). A row is red when every opportunity behind the match is
   rejected: `new_qualification = 'rejected'`, or `qualification` where
   `new_qualification` is empty, the same test as the Rejected tab. Amber is
   Needs review, grey is No match. The last column is the **Taranis fit**
   (schema-16): `coalesce(new_fit_score, fit_score)` of the same opportunity
   row the Opportunity column shows, with `fit_reason` (the AI's intake note)
   on hover. A firm in review shows its top candidate's fit, marked as not
   confirmed, and sorts below every confirmed match. How the name matched
   stays under the opportunity, worded as the iConnections side
   ("iConnections match: exact 100%"), apart from the Taranis status.
   One representative row per firm (`iconnRep`): the row the matcher chose
   behind the match (most in play, newest first). The Opportunity status,
   the fit and the verdict chips all read that row, as loaded with
   `MANDATE_LIST_COLS`, else as staged; a run staged before schema-16 has
   no stored fit, and the same row fills it.
   Chips: Everything; **Taranis verdict** of that row for matched firms, one
   chip per verdict present (Matched, Uncertain, Low fit, Needs data,
   Rejected); then the name-match state, **iConnections — matched / review /
   no match**; Duplicates; Conflicts.
   Where that opportunity's verdict is `needs_data`, the cell shows the same
   "NEEDS DATA · x/3" meter as its Opportunities card instead of a number:
   x = `critOf()`, how many of the three criteria (buys hedge funds,
   long/short or quant, technology focus) the record shows. Those rows sort
   after the scored ones. Clicking the cell shows the stored score
   (re-score and intake score), the status, the three criteria and the AI
   note. The rows are read client-side with `MANDATE_LIST_COLS`, so no
   extra backend field is needed. Earlier matches are listed at the top of
   the page, and hidden when there are none.
   Right of Firm, **Investors** lists the people from the file's name column
   (Name / Contact / Full name, or First + Last) for that firm, deduped, the
   first four then "+N more". The browser reads them from the file
   (`peopleByRow`) and sends each firm's names with its row; schema-18
   stores them on the staged row and `console_iconnections_run` returns them
   per firm, each name once, in sheet order, so a run reopened from Earlier
   matches shows them too. They live only in the iConnections staging
   tables (not Opportunities or contacts) and are replaced when the file is
   matched again. With no name column, or for a run staged before
   schema-18, the column is hidden.
   A **Company profile** box at the top opens
   the same Search view for any company typed, in the file or not, with Back
   returning to the results. Nothing on this page links to With Intelligence.

**Earlier matches** lists one row per file name: runs are keyed on the
file's SHA-256, so a re-saved copy is another run, and the list shows the
newest and counts the rest. **Remove** (schema-17) stamps `hidden_at` on
that name's runs in `iconnections_import_runs`, by id, through the update
console users already have on it. Nothing is deleted and nothing outside
that staging table changes; matching the file again clears the stamp on its
run. Before schema-17 the list still collapses, without Remove.

`investor_aliases` can be edited from the Supabase table editor by console
users, or from a Needs-review row (**Same firm — remember**).
`node tests/helpers/make-iconnections-sample.mjs` writes `tests/fixtures/iconnections-sample.xlsx`, a sample
export with one row for each case (invented and pseudonymised names; the file itself is not committed).

`wi.mandate.fill` must keep the allow-list from `Parse WI Fill` — the current
node builds SQL by string concatenation, which is safe only because that list
exists. Behind a web form it needs parameterised queries instead.
