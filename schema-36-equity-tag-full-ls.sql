-- Schema 36 (2 Dec 2026, evening; applied to the live database 2 Dec 2026): an "equity" strategy tag alone counts as full long/short (0.40).
-- This replaces the earlier decision that an equity tag alone contributes 0 (schema-35 notes, WI 01 draft e48981ac).
-- No database function computes the score: the console's rescore() in app.js and WI 01 ("Apply Taranis Hard Criteria",
-- "Build Mandate SQL") write it, and the guards (hf_hard_rule, match_rule) only act on the verdict and score they are given.
-- The schema-35 definitions therefore stay exactly as they are; this migration only records the rule on the functions,
-- so the four places (console, WI 01, database, Central Bot) document the same rule.
-- Equity tag + Technology = 0.85 Matched; equity tag alone = 0.40 Review; equity tag + emerging = 0.50 Review;
-- an equity-tag row is never a strategy mismatch (it has long/short).
-- Undo (kept outside this repository): undo_schema36.sql = comments back to null + the live schema-35 definitions.
begin;
comment on function public.hf_hard_rule() is
  'Schema-35 guard (2 Dec 2026). Score written by the console/WI 01: L 0.40 (an equity tag alone counts in full), T 0.45, E 0.10, S 0.05; Matched >= 0.85. Manual and merged rows untouched.';
comment on function public.match_rule() is
  'Schema-35 (2 Dec 2026): no technology cap; clears old Low match notes on matched rows. An equity tag alone counts as full long/short (schema-36 note).';
comment on function public.evidence_scored(wi_mandates) is
  'Schema-35 (2 Dec 2026): list evidence without the profile summary, plus wi_summary_equity_hedge.';
commit;
