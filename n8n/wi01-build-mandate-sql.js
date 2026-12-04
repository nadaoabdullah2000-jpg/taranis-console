const m = $json;

// Nothing without a record_key or an investor name may reach the database.
// The hallucination guard clears investor_name on fragments the model invented
// against; if such an item somehow reaches this node, emit a query that matches
// nothing rather than a broken INSERT.
const nm = String(m.investor_name || '').trim();
if (!nm || !m.record_key) {
  return { json: { ...m, _query: 'SELECT NULL::bigint AS id WHERE false;', _skipped: true } };
}

const e = (v) => {
  if (v === null || v === undefined || v === '') return 'NULL';
  return "'" + String(v).replace(/'/g, "''") + "'";
};
const n = (v) => {
  if (v === null || v === undefined || v === '') return 'NULL';
  return String(v);
};
const b = (v) => {
  if (v === null || v === undefined) return 'NULL';
  return String(v);
};
const j = (v) => {
  if (v === null || v === undefined || v === '' || v === '[]' || v === '{}') {
    if (v === '{}') return "'{}'::jsonb";
    return "'[]'::jsonb";
  }
  return "'" + String(v).replace(/'/g, "''") + "'::jsonb";
};

// ---------- THE RE-SCORE VERDICT ----------
// new_qualification / new_fit_score are what the console reads. The Taranis score (2 Dec 2026), the same rule
// as the console (taranisScore / rescore in app.js). Additive: L = long/short or quant 0.40, T = technology 0.45,
// E = invests in emerging managers 0.10 (true; unknown counts as no), S = space 0.05.
//   Matched 0.85 and up (L+T 0.85, L+T+S 0.90, L+T+E 0.95, all four 1.00); Review 0.40 to 0.84;
//   Low fit above 0 and below 0.40 (or a checked strategy mismatch with nothing else, at 0);
//   no signal at all -> needs_data ("No signals", no score; a With Intelligence check is pending).
// Technology from the alert text counts in full (no cap). An "equity" tag beside other asset classes
// (sig_ls_review_only) counts as full long/short, 0.40 (2 Dec 2026): equity tag + T = 0.85 Matched; tag alone = 0.40 Review.
const SCORE_W = { L: 0.40, T: 0.45, E: 0.10, S: 0.05 };
function taranisScore(L, T, S, E) {
  return Math.round(((L ? SCORE_W.L : 0) + (T ? SCORE_W.T : 0) + (E ? SCORE_W.E : 0) + (S ? SCORE_W.S : 0)) * 100) / 100;
}
function qualOfScore(s, mismatch) {
  if (s >= 0.85) return 'matched';
  if (s >= 0.40) return 'uncertain';
  if (s > 0 || mismatch) return 'low';
  return 'needs_data';
}
let newQ, newS;
if (String(m.hard_status || '').toLowerCase() === 'fail' || m.qualification === 'rejected') {
  newQ = 'rejected'; newS = 0;
} else {
  const L = m.sig_strong === true, T = m.sig_tech === true, S = m.sig_space === true, E = m.open_to_emerging_managers === true;
  newS = taranisScore(L, T, S, E);
  newQ = qualOfScore(newS, m.sig_mismatch === true);
  if (newQ === 'needs_data') newS = null;
}

// A row rejected because its asset classes leave hedge funds out (and nothing else qualifies it) stores the same
// one-sentence reason the console shows (2 Dec 2026); "Set Rejected Fields" wrote "Hard criteria failure" before.
const REJ_ASSET = 'Asset classes do not include hedge funds and no qualifying evidence of hedge-fund investing was found.';
if (newQ === 'rejected' && String(m.hard_fail_reasons || '').indexOf(REJ_ASSET) >= 0) m.fit_reason = REJ_ASSET;

const q = 'INSERT INTO wi_mandates (record_key,raw_email_id,block_index,investor_name,organization_name,contact_name,investor_country,investor_city,investor_type,investor_tag,asset_classes,strategies,ticket_min_usd,ticket_max_usd,aum_usd,aum_band,open_to_emerging_managers,open_to_new_relationships,open_to_emerging_markets,alert_type,alert_date,allocation_timing,intention_summary,requirements_raw,appetite_raw,evidence,qualification,fit_score,fit_reason,hard_fail_reasons,missing_hard_fields,positive_signals,risks,missing_information,view_article_url,view_intention_url,view_investor_url,source_links,linkedin_url,source_message_id,source_email_date,new_qualification,new_fit_score,is_space,space_signal,wi_enriched_at,is_tech_investor,tech_signal,hf_evidence) VALUES ('
  + [e(m.record_key), n(m.raw_email_id), n(m.block_index),
     e(m.investor_name), e(m.organization_name), e(m.contact_name),
     e(m.investor_country), e(m.investor_city), e(m.investor_type), e(m.investor_tag),
     j(m.asset_classes), j(m.strategies),
     n(m.ticket_min_usd), n(m.ticket_max_usd), n(m.aum_usd), e(m.aum_band),
     b(m.open_to_emerging_managers), b(m.open_to_new_relationships), b(m.open_to_emerging_markets),
     e(m.alert_type), m.alert_date ? e(m.alert_date) : 'NULL', e(m.allocation_timing),
     e(m.intention_summary), e(m.requirements_raw), e(m.appetite_raw),
     j(m.evidence), e(m.qualification), n(m.fit_score), e(m.fit_reason),
     j(m.hard_fail_reasons), j(m.missing_hard_fields), j(m.positive_signals), j(m.risks), j(m.missing_information),
     e(m.view_article_url), e(m.view_intention_url), e(m.view_investor_url), j(m.source_links), e(m.linkedin_url),
     e(m.source_message_id), m.source_email_date ? e(m.source_email_date) : 'NULL',
     e(newQ), n(newS), b(m.is_space), e(m.space_signal),
     // Enriched only when WI 01b actually read the profile (12 Nov 2026): the backfill picks up the rest.
     m._wi_enriched === true ? 'NOW()' : 'NULL',
     // Inherited from the investor's stored evidence (node "Load Investor Evidence", 13 Nov 2026), blanks only.
     b(typeof m.is_tech_investor === 'boolean' ? m.is_tech_investor : null), e(m.tech_signal), e(m.hf_evidence)
  ].join(',')
  // Reprocessing must refresh the VERDICT AND THE REASONS FOR IT. Updating the
  // qualification while leaving hard_fail_reasons untouched left records showing
  // why an older rule rejected them, so a corrected run still reported the old
  // grounds in the weekly summary.
  + ') ON CONFLICT (record_key) DO UPDATE SET '
  // A verdict a person set (verdict_source = 'manual') is never written over (2 Dec 2026): its verdict, score,
  // reason and reasons are kept as they are here, not restored afterwards by the wi_keep_manual_verdict trigger.
  + 'qualification=CASE WHEN wi_mandates.verdict_source = \'manual\' THEN wi_mandates.qualification ELSE EXCLUDED.qualification END,'
  + 'fit_score=CASE WHEN wi_mandates.verdict_source = \'manual\' THEN wi_mandates.fit_score ELSE EXCLUDED.fit_score END,'
  + 'new_qualification=CASE WHEN wi_mandates.verdict_source = \'manual\' THEN wi_mandates.new_qualification ELSE EXCLUDED.new_qualification END,'
  + 'new_fit_score=CASE WHEN wi_mandates.verdict_source = \'manual\' THEN wi_mandates.new_fit_score ELSE EXCLUDED.new_fit_score END,'
  + 'fit_reason=CASE WHEN wi_mandates.verdict_source = \'manual\' THEN wi_mandates.fit_reason ELSE EXCLUDED.fit_reason END,'
  + 'hard_fail_reasons=CASE WHEN wi_mandates.verdict_source = \'manual\' THEN wi_mandates.hard_fail_reasons ELSE EXCLUDED.hard_fail_reasons END,'
  + 'missing_hard_fields=EXCLUDED.missing_hard_fields,'
  + 'positive_signals=EXCLUDED.positive_signals,'
  + 'risks=EXCLUDED.risks,'
  + 'missing_information=EXCLUDED.missing_information,'
  // Extraction improves too, so the facts the verdict rests on are refreshed -
  // but never overwritten with nothing, since a later run reading less than an
  // earlier one should not erase what is already known.
  + 'investor_type=COALESCE(EXCLUDED.investor_type,wi_mandates.investor_type),'
  + 'investor_country=COALESCE(EXCLUDED.investor_country,wi_mandates.investor_country),'
  // Without this line a replay could never backfill the WI category onto rows
  // that already exist: the INSERT carries investor_tag, but a conflicting row
  // keeps whatever it had, which for everything written before today is null.
  + 'investor_tag=COALESCE(EXCLUDED.investor_tag,wi_mandates.investor_tag),'
  + 'investor_city=COALESCE(EXCLUDED.investor_city,wi_mandates.investor_city),'
  + 'asset_classes=CASE WHEN EXCLUDED.asset_classes = \'[]\'::jsonb THEN wi_mandates.asset_classes ELSE EXCLUDED.asset_classes END,'
  + 'strategies=CASE WHEN EXCLUDED.strategies = \'[]\'::jsonb THEN wi_mandates.strategies ELSE EXCLUDED.strategies END,'
  + 'ticket_min_usd=COALESCE(EXCLUDED.ticket_min_usd,wi_mandates.ticket_min_usd),'
  + 'ticket_max_usd=COALESCE(EXCLUDED.ticket_max_usd,wi_mandates.ticket_max_usd),'
  + 'aum_usd=COALESCE(EXCLUDED.aum_usd,wi_mandates.aum_usd),'
  + 'aum_band=COALESCE(EXCLUDED.aum_band,wi_mandates.aum_band),'
  + 'open_to_emerging_managers=COALESCE(EXCLUDED.open_to_emerging_managers,wi_mandates.open_to_emerging_managers),'
  // Space: a "yes" from the alert wins; otherwise keep what the With
  // Intelligence profile check set (its Aerospace industry), if anything.
  + 'is_space=CASE WHEN EXCLUDED.is_space THEN true ELSE COALESCE(wi_mandates.is_space,EXCLUDED.is_space) END,'
  + 'space_signal=CASE WHEN EXCLUDED.is_space THEN EXCLUDED.space_signal ELSE COALESCE(wi_mandates.space_signal,EXCLUDED.space_signal) END,'
  + 'allocation_timing=COALESCE(EXCLUDED.allocation_timing,wi_mandates.allocation_timing),'
  + 'intention_summary=COALESCE(EXCLUDED.intention_summary,wi_mandates.intention_summary),'
  + 'linkedin_url=COALESCE(EXCLUDED.linkedin_url,wi_mandates.linkedin_url),'
  + 'view_article_url=COALESCE(EXCLUDED.view_article_url,wi_mandates.view_article_url),'
  + 'view_investor_url=COALESCE(EXCLUDED.view_investor_url,wi_mandates.view_investor_url),'
  + 'view_intention_url=COALESCE(EXCLUDED.view_intention_url,wi_mandates.view_intention_url),'
  + 'source_links=COALESCE(EXCLUDED.source_links,wi_mandates.source_links),'
  + 'wi_enriched_at=COALESCE(EXCLUDED.wi_enriched_at,wi_mandates.wi_enriched_at),'
  // Never over a value already on the row (a person's Tech choice, a checked hf_evidence).
  + 'is_tech_investor=COALESCE(wi_mandates.is_tech_investor,EXCLUDED.is_tech_investor),'
  + 'tech_signal=CASE WHEN wi_mandates.is_tech_investor IS NULL THEN EXCLUDED.tech_signal ELSE wi_mandates.tech_signal END,'
  + 'hf_evidence=COALESCE(wi_mandates.hf_evidence,EXCLUDED.hf_evidence),'
  + 'updated_at=NOW()'
  + ' RETURNING id,record_key,qualification,new_qualification,new_fit_score,investor_name,organization_name,contact_name,investor_country,investor_city,investor_type,investor_tag,strategies,ticket_min_usd,ticket_max_usd,aum_usd,aum_band,allocation_timing,fit_score,fit_reason,intention_summary,view_article_url,view_intention_url,view_investor_url,linkedin_url;';

// A name WI 01b corrected from the With Intelligence profile is logged with the alert's name
// (12 Nov 2026), in the same statement, so the change can be seen and undone.
let query = q;
const wiId = m._wi_investor_id ? e(String(m._wi_investor_id)) : 'NULL';
const logs = [];
if (m._wi_name_corrected === true && String(m._wi_name_from_alert || '').trim()) {
  logs.push("SELECT up.id, up.investor_name, 'investor_name', " + e(m._wi_name_from_alert) + ", up.investor_name, "
    + "'WI 01b name correction from the With Intelligence profile', " + wiId + ' FROM up');
}
// Evidence inherited from the investor's best stored row (13 Nov 2026): one log line per field, naming the row.
if (Array.isArray(m._inherited) && m._inherited.length && m._inherited_from) {
  let ev = m.evidence; for (let i = 0; i < 2 && typeof ev === 'string'; i++) { try { ev = JSON.parse(ev); } catch (x) { ev = {}; } }
  ev = ev && typeof ev === 'object' ? ev : {};
  for (const f of m._inherited) {
    const v = f.indexOf('evidence.') === 0 ? ev[f.slice(9)] : f === 'is_tech_investor' ? m.is_tech_investor + ' (' + (m.tech_signal || '') + ')'
      : f === 'is_space' ? 'true (' + (m.space_signal || '') + ')' : m[f];
    logs.push("SELECT up.id, up.investor_name, " + e(f) + ", NULL, " + e(typeof v === 'string' ? v : JSON.stringify(v)) + ", "
      + e('Inherited at intake from row ' + m._inherited_from + ' (the investor\'s stored evidence)') + ", " + wiId + ' FROM up');
  }
}
if (logs.length) {
  query = 'WITH up AS (' + q.replace(/;\s*$/, '') + '), lg AS (INSERT INTO wi_fill_log (mandate_id, investor_name, field, old_value, new_value, source, wi_investor_id) '
    + logs.join(' UNION ALL ') + ') SELECT * FROM up;';
}
return { json: { ...m, _query: query, _skipped: false } };
