# Taranis console scoring update + manual verdict protection — files to commit

> Historical (3 Dec 2026), kept for the record. Since v44 the bundle and the 0001-0009 patch files it names are no
> longer in this repository; the package was merged long ago and copies are in the owner's private backup.

Repo: nadaoabdullah2000-jpg/taranis-console, branch main
Base: main must still be at a19e04c (it was on 3 Dec 2026). Fast-forward, no force.
Package rev. 5 (3 Dec 2026): 9th commit is docs only (n8n/README.md, the WI 01 draft ID). The previous package is kept as taranis-upload-2026-12-03.v4.zip (and v3.zip, v2.zip, v1.zip before that).
Branch head: b7c9edb. Tests: `npm test` = 295 tests, 294 pass, 0 fail, 1 skipped.

## Option A (simplest, keeps all 9 commits and their order)
  git fetch /path/to/scoring-additive-2026-12-02.bundle scoring-additive-2026-12-02:scoring-additive-2026-12-02
  git checkout main && git merge --ff-only scoring-additive-2026-12-02 && git push origin main

## Option B (patches)  git checkout main && git am patches/*.patch && git push origin main
  (patches 0001-0009; the commit hashes differ after `am`, the files are identical)

## Option C (by hand / web upload, one commit)
Copy each file in files/ to the same path in the repo (18 files, all modifications or additions, nothing deleted):
M	README.md
M	app.js
M	n8n/README.md
A	n8n/wi01-apply-hard-criteria.before-2026-12-02.js
M	n8n/wi01-apply-hard-criteria.js
A	n8n/wi01-build-mandate-sql.before-2026-12-02.js
M	n8n/wi01-build-mandate-sql.js
A	schema-35-additive-score.sql
A	schema-36-equity-tag-full-ls.sql
M	tests/console-fixes.test.mjs
A	tests/helpers/wi01-upsert-emulator.mjs
M	tests/macro-rule.test.mjs
A	tests/manual-verdict-sql-guard.test.mjs
M	tests/verdict-reason.test.mjs
M	tests/wi01-build-mandate.test.mjs
M	tests/wi01-console-parity.test.mjs
M	tests/wi01-manager-news.test.mjs
A	tests/wi01-manual-verdict-protection.test.mjs

New in rev. 5 (vs rev. 4): only n8n/README.md, in the 2 Dec 2026 WI 01 section. The draft to publish is now the verified unpublished version 963a7ebc-d907-4614-8519-074452ba5eb4 (it replaced e48981ac). The live version remains 7e204dd6-c51a-4b49-86f8-ed479139b1c3; rollback is still "publish 7e204dd6 again". Schema-35 and schema-36 were already applied on 2 December 2026; the remaining steps are to deploy app.js and publish this WI 01 draft together. No code, SQL, test or scoring file changed in this revision.

Status of the two schema files (both are already on the live database as of 2 Dec 2026):
  schema-35-additive-score.sql  applied (function bodies of hf_hard_rule, match_rule, evidence_scored).
  schema-36-equity-tag-full-ls.sql  applied (comments only on those three functions; no function, trigger or data change). Confirmed read-only: the live comments match the file exactly.
Do not reapply either migration. The remaining work is to deploy app.js and publish WI 01 draft 963a7ebc-d907-4614-8519-074452ba5eb4 together. The live workflow stays 7e204dd6 until that publish.

Suggested single-commit message (Option C):
  Additive Taranis score (2 Dec 2026): L 0.40 + T 0.45 + E 0.10 + S 0.05; manual verdict protection tested and documented

  Matched 0.85+, Review 0.40-0.84, Low fit above 0, No signals (WI check pending).
  Tech from alert/intention text counts in full (no cap). Strategy mismatch drops only L.
  Equity hedge in WI profile counts as L; an equity tag alone counts as full L/S (0.40).
  One standard hedge-fund rejection sentence; manual verdicts kept on WI 01 upsert.
  Same rules in app.js, WI 01 nodes (n8n/), schema-35 (live) and schema-36 comments (live, applied 2 Dec 2026).
  Regression tests and README section for verdict_source = 'manual' (six protected fields).

## The 9 commits (Options A/B), in order. The first eight are unchanged.
  c1a0768  Additive Taranis score (2 Dec 2026): L 0.40 + T 0.45 + E 0.10 + S 0.05
  614ec01  Hedge-fund evidence exception, one rejection sentence, equity hedge shown as L, manual verdicts kept on upsert (2 Dec 2026)
  0daafa9  Reason names an audited hedge-fund record when the asset classes leave hedge funds out
  ad579d6  An equity tag alone contributes 0 for long/short (2 Dec 2026)
  30da110  An equity tag alone counts as full long/short, 0.40 (2 Dec 2026, replaces 'contributes 0')
  46457f0  Manual verdict protection: regression tests and docs (3 Dec 2026)
  cfe657f  Schema-36 header: applied to the live database on 2 Dec 2026 (comment only)
  c17045d  n8n README: schema-35 and schema-36 already live since 2 Dec 2026; remaining steps are app.js and WI 01 together (docs only)
  b7c9edb  n8n README: WI 01 draft to publish is 963a7ebc (docs only)   <- new

## What the 6th commit contains (46457f0)
  tests/wi01-manual-verdict-protection.test.mjs  21 tests: six fields kept on a manual row (JS output + generated ON CONFLICT SQL), rescored for any other verdict_source, investor data still refreshed
  tests/manual-verdict-sql-guard.test.mjs        12 tests: static check of schema-35/36 and schema-11 trigger paths
  tests/helpers/wi01-upsert-emulator.mjs         strict evaluator for the generated upsert (rejects expressions it does not know)
  README.md, n8n/README.md                       "Manual verdict protection" documentation

## What the 7th commit contains (cfe657f)
  schema-36-equity-tag-full-ls.sql  header only: "prepared, NOT applied" replaced with "applied to the live database 2 Dec 2026". SQL and comment-on strings unchanged.

## What the 8th commit contains (c17045d)
  n8n/README.md  docs only: remaining deployment steps are app.js and the WI 01 publish, together. Schema-35 and schema-36 are already live (2 Dec 2026).

## What the 9th commit contains (b7c9edb)
  n8n/README.md  docs only: the unpublished draft to publish is 963a7ebc-d907-4614-8519-074452ba5eb4 (verified in n8n; it replaced e48981ac). Live version unchanged: 7e204dd6-c51a-4b49-86f8-ed479139b1c3.

## Not in the commits (kept outside GitHub, contain investor data)
  The rescore repair SQL, rescore plan CSV, snapshots, backups and undo files stay in /workspace/taranis-audit/. Nothing was pushed or applied in this revision (schema-35 and schema-36 were already live from 2 Dec 2026). WI 01 was not published.
