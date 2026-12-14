// Link checker for Taranis's Peers (14 Dec 2026). Plain JS so the Edge Function (Deno) and the node tests share it.
// Rules:
//   - only public http(s) links; private, local and bare-IP hosts are never fetched;
//   - With Intelligence links are never fetched (the site needs a sign-in; live WI reads follow the token rule);
//   - HEAD first, GET when a site refuses HEAD; redirects followed; 12 s per link;
//   - one request at a time per site, with a pause between them; a few sites in parallel; stop starting new links at the deadline;
//   - a site that refuses automated checks (401/403/429) is "blocked", not "broken": open it by hand.
export const UA = 'Mozilla/5.0 (compatible; TaranisLinkCheck/1.0)';
export const SIGN_IN_HOSTS = /(^|\.)withintelligence\.com$/i;

export function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}

// Can this link be fetched? { ok: true } or { ok: false, status, note }.
export function checkable(url) {
  let u;
  try { u = new URL(String(url || '').trim()); } catch { return { ok: false, status: 'broken', note: 'Not a valid link.' }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, status: 'broken', note: 'Only http and https links are checked.' };
  const h = u.hostname.toLowerCase();
  if (SIGN_IN_HOSTS.test(h)) return { ok: false, status: 'skipped', note: 'Not checked: With Intelligence needs a sign-in.' };
  if (!h.includes('.') || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost')) {
    return { ok: false, status: 'skipped', note: 'Not checked: not a public site.' };
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.startsWith('[')) return { ok: false, status: 'skipped', note: 'Not checked: a bare IP address.' };
  if (u.username || u.password) return { ok: false, status: 'skipped', note: 'Not checked: the link carries a user name.' };
  return { ok: true };
}

// One result -> { status, note }. status: ok | redirected | broken | blocked | error.
export function classify({ url, code, finalUrl, error }) {
  if (error) return { status: 'error', note: /abort|timeout/i.test(String(error)) ? 'No answer within 12 s.' : 'Could not connect: ' + String(error).slice(0, 120) };
  if (code >= 200 && code < 400) {
    const a = hostOf(url).replace(/^www\./, ''), b = hostOf(finalUrl || url).replace(/^www\./, '');
    if (b && a !== b) return { status: 'redirected', note: 'Now goes to ' + b + '.' };
    if (/(^|\.)adviserinfo\.sec\.gov$/.test(hostOf(url))) return { status: 'ok', note: 'Page loads; this site does not confirm the CRD from here.' };
    return { status: 'ok', note: null };
  }
  if ([401, 403, 429, 999].includes(code)) return { status: 'blocked', note: 'The site refuses automated checks (' + code + '); open it by hand.' };
  if (code === 404 || code === 410) return { status: 'broken', note: code === 404 ? 'Page not found (404).' : 'Page removed (410).' };
  if (code >= 500) return { status: 'error', note: 'The site answered with an error (' + code + '); try again later.' };
  return { status: 'broken', note: 'The site answered ' + code + '.' };
}

async function once(fetchImpl, url, method, timeoutMs) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(new Error('timeout')), timeoutMs);
  try {
    const r = await fetchImpl(url, { method, redirect: 'follow', signal: ac.signal, headers: { 'User-Agent': UA, Accept: 'text/html,application/pdf,*/*' } });
    try { if (r.body && typeof r.body.cancel === 'function') await r.body.cancel(); } catch { /* nothing to read */ }
    return { code: r.status, finalUrl: r.url || url };
  } finally { clearTimeout(t); }
}

export async function checkOne(url, fetchImpl, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 12000;
  const can = checkable(url);
  if (!can.ok) return { url, status: can.status, note: can.note, http_code: null, final_url: null };
  let res;
  try {
    res = await once(fetchImpl, url, 'HEAD', timeoutMs);
    // many sites answer HEAD badly: ask again with GET before judging
    if ([403, 404, 405, 429, 501].includes(res.code) || res.code >= 500) res = await once(fetchImpl, url, 'GET', timeoutMs);
  } catch (e) {
    try { res = await once(fetchImpl, url, 'GET', timeoutMs); } catch (e2) { res = { error: (e2 && e2.message) || String(e2) }; }
  }
  const c = classify({ url, ...res });
  return { url, status: c.status, note: c.note, http_code: res.code ?? null, final_url: res.finalUrl && res.finalUrl !== url ? res.finalUrl : null };
}

// Check a list: sites in parallel (at most `concurrency`), one link at a time per site with `gapMs` between them.
// Links not started before `deadlineMs` are left for the next call (returned in `left`).
export async function checkBatch(urls, fetchImpl, opts = {}) {
  const gapMs = opts.gapMs ?? 1500, concurrency = opts.concurrency ?? 4, deadline = Date.now() + (opts.deadlineMs ?? 90000);
  const sleep = opts.sleep ?? ((ms) => new Promise(r => setTimeout(r, ms)));
  const byHost = new Map();
  for (const u of [...new Set(urls)]) { const h = hostOf(u) || '?'; if (!byHost.has(h)) byHost.set(h, []); byHost.get(h).push(u); }
  const queues = [...byHost.values()], results = [], left = [];
  async function worker() {
    for (;;) {
      const q = queues.shift(); if (!q) return;
      for (let i = 0; i < q.length; i++) {
        if (Date.now() > deadline) { left.push(...q.slice(i)); break; }
        if (i > 0) await sleep(gapMs);
        results.push(await checkOne(q[i], fetchImpl, opts));
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return { results, left };
}
