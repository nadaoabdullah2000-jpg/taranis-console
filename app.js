/* =========================================================================
   Taranis CRM
   -------------------------------------------------------------------------
   Replaces the Telegram bots with a signed-in web console.

   SECURITY MODEL — read before changing anything here.

   1. This file ships to a public CDN. It therefore contains NO secrets.
      No Telegram bot token, no Postgres password, no n8n API key, no
      Supabase service_role key. The only key present is the Supabase
      ANON key, which is safe to publish because Row Level Security
      decides what it can read.

   2. Every call to n8n carries the signed-in user's Supabase JWT in the
      Authorization header. The n8n gateway verifies that JWT before it
      does anything. A caller without a valid token gets 401 — the old
      "is this the owner's Telegram user id?" check becomes a real one.

   3. Nothing from the database or the assistant is ever written with
      innerHTML. Text goes in through textContent. See el() and text().
      A contact name containing a script tag renders as characters.

   4. Config is injected at build time by GitHub Actions from repository
      secrets (see .github/workflows/deploy.yml). config.js is gitignored.
   ========================================================================= */

'use strict';

/* ---------------------------------------------------------------- config */

const CFG = Object.assign({
  gatewayUrl: '',        // https://YOUR-N8N-HOST/webhook/YOUR-GATEWAY-PATH (GATEWAY_URL secret)
  supabaseUrl: '',       // https://xxxx.supabase.co
  supabaseAnonKey: '',
  pollSeconds: 120,
  build: ''            // commit hash stamped in by GitHub Actions
}, window.TARANIS_CONFIG || {});

function ensureBrandFonts() {
  if (document.getElementById('taranis-fonts')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600'
            + '&family=Hanken+Grotesk:wght@300;400;500;600&display=swap';
  document.head.appendChild(link);
  const style = document.createElement('style');
  style.id = 'taranis-fonts';
  style.textContent =
    "html body,body input,body select,body textarea,body button{font-family:'Hanken Grotesk',system-ui,sans-serif}"
  + ".mono{font-family:'Hanken Grotesk',system-ui,sans-serif;font-variant-numeric:tabular-nums lining-nums}"
  + "html #pg-title,.word,.rpt-kpi .v,.rpt-oc .sc b{font-family:'Fraunces',Georgia,serif;font-weight:500}";
  document.head.appendChild(style);
}

function ensureCardStyle() {
  if (document.getElementById('taranis-cards')) return;
  const s = document.createElement('style');
  s.id = 'taranis-cards';
  s.textContent =
    "#pg-body{background:#F3F7FA url('./brand-pattern-light.svg') center top / 1400px auto repeat}"
  + ".entry{display:flex;gap:0;align-items:stretch;background:#fff;border:1px solid var(--rule,#E9EFF3);border-radius:12px;padding:18px 20px;margin:0 0 14px;box-shadow:0 1px 2px rgba(16,35,58,.04),0 6px 16px rgba(16,35,58,.05)}"
  + ".entry:hover{border-color:#CFE6EF;box-shadow:0 2px 4px rgba(16,35,58,.05),0 10px 24px rgba(0,120,160,.08)}"
  + ".entry.good{box-shadow:inset 3px 0 0 #1E9E63,0 1px 2px rgba(16,35,58,.03)}"
  + ".entry.signal{box-shadow:inset 3px 0 0 var(--signal,#C89000),0 1px 2px rgba(16,35,58,.03)}"
  + ".entry.bad{box-shadow:inset 3px 0 0 #C6402B,0 1px 2px rgba(16,35,58,.03)}"
  + ".entry.quiet{box-shadow:inset 3px 0 0 #C6D2DC,0 1px 2px rgba(16,35,58,.03)}"
  + ".entry-rail{display:flex;flex-direction:row;align-items:flex-start;gap:6px;min-width:0;margin:0;padding:0;background:none;border-right:0;overflow:visible}"
  + ".entry .dot{display:none}"
  + ".entry .rail-n{display:none}"
  + ".entry-main{flex:1;min-width:0}"
  + ".entry-act{font-size:16px;font-weight:500;color:var(--ink);margin:0 0 3px;line-height:1.3}"
  + ".entry-who{font-size:12px;color:var(--ink-3);margin:0 0 12px}"
  + ".entry .acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center}"
  + ".entry .acts:has(.tag){margin:0 0 12px}"
  + ".entry .acts:has(.btn){margin:14px 0 0}"
  + ".entry .acts .tag{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;padding:3px 9px;border-radius:999px;background:rgba(0,168,208,.10);color:#0a6f8a;border:0}"
  + ".entry .acts .tag.signal{background:rgba(216,162,39,.16);color:#946200}"
  + ".entry .acts .tag.bad{background:#FBEAE5;color:#C1402A}"
  + ".entry .acts .tag.good{background:#E7F6EE;color:#147A50}"
  + ".entry .callout{border-radius:10px;padding:12px 14px;margin:2px 0 14px}"
  + ".entry .ev{font-size:13px}"
  + ".entry .ev .k{color:var(--ink-3);margin-right:10px}"
  + ".entry .acts .btn.btn-sm{border-radius:8px;padding:8px 14px;font-size:12.5px;font-weight:500;border:1px solid var(--rule,#E9EFF3);background:#fff;color:var(--ink-2)}"
  + ".entry .acts .btn.btn-sm:not(.btn-quiet){border-color:var(--accent,#00A8D0);color:var(--accent,#00A8D0)}"
  + ".entry .acts .btn.btn-sm:hover{background:rgba(0,168,208,.06)}";
  document.head.appendChild(s);
}

ensureBrandFonts();
ensureCardStyle();

function ensureEntrySkin() {
  if (document.getElementById('taranis-entry-skin')) return;
  const s = document.createElement('style');
  s.id = 'taranis-entry-skin';
  s.textContent =
    "#pg-body .entry{position:relative;border:1px solid var(--rule,#E9EFF3);border-radius:14px;overflow:hidden;"
      + "background:var(--card,#fff);box-shadow:0 1px 2px rgba(16,35,58,.03),0 12px 28px rgba(16,35,58,.05);"
      + "margin:0 0 14px}"
  + "#pg-body .entry::before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:#C6D2DC;z-index:1}"
  + "#pg-body .entry.good::before{background:#1E9E8A}#pg-body .entry.signal::before{background:#00A8D0}"
  + "#pg-body .entry.quiet::before{background:#C6D2DC}#pg-body .entry.bad::before{background:#C87A5A}"
  + "#pg-body .entry:hover{box-shadow:0 2px 4px rgba(16,35,58,.05),0 18px 40px rgba(0,120,160,.09)}"
  + "#pg-body .entry .entry-rail{position:absolute;top:14px;right:16px;left:auto;width:auto;min-width:0;padding:0}"
  + "#pg-body .entry .entry-rail .dot{display:none}"
  + "#pg-body .entry .entry-rail .rail-n{opacity:.32;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1}"
  + "#pg-body .entry .entry-act{font-size:16.5px;font-weight:500;color:var(--ink,#10233A);margin:0 0 2px;line-height:1.28}"
  + "#pg-body .entry .entry-who{font-size:12.5px;color:var(--ink-3,#7A8EA0);margin:0 0 2px}"
  + "#pg-body .entry .ev{margin-top:13px;display:flex;flex-direction:column;gap:7px}"
  + "#pg-body .entry .ev>div{font-size:13px;color:var(--ink-2,#41586C);line-height:1.4}"
  + "#pg-body .entry .ev .k{color:var(--ink-3,#7A8EA0);display:inline-block;min-width:78px}"
  + "#pg-body .entry .callout{border-radius:10px;padding:13px 16px}"
  + "#pg-body .entry .acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px}"
  + "#pg-body .entry .tag{border-radius:999px;padding:3px 10px;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;font-weight:600}"
  + "#pg-body .entry .btn{border-radius:9px;padding:9px 15px;font-weight:500;letter-spacing:.01em}";
  document.head.appendChild(s);
}
// Not called: ensureCardStyle() is the single entry skin.

let DEMO = false;                 // sample-data mode
let session = null;               // { email, token }
let pollTimer = null;
const counts = { today: 0, approvals: 0, opps: 0, intake: 0, hfn: 0, tools: 0, validate: 0 };
let intakeView = 'all';
let todayView = 'opps';

// Permissions (v44, unchanged from v43): every signed-in console user (an active console_users row, checked by the
// database's is_console_user() and by the edge functions) can do everything the console offers. There is no
// reviewer or role gate in the console: v43's ops-reviewer address check was never called, so it is gone, and no
// role is read.
// The meeting "Send" button names the team mailbox the invitation goes out from (v44), never a person's address.
const SEND_LABEL = 'Send from the team mailbox';
function sendFromLabel() { return SEND_LABEL; }

const jsonArr = (v) => {
  let x = v;
  for (let i = 0; i < 2 && typeof x === 'string'; i++) {
    try { x = JSON.parse(x); } catch (_) { x = []; }
  }
  return Array.isArray(x) ? x : [];
};

const TC_STATUS = {
  not_reviewed:        ['Not reviewed',        ''],
  pending_information: ['Pending information', 'signal'],
  under_review:        ['Under review',        'signal'],
  approved:            ['Approved',            'good'],
  rejected:            ['Rejected',            'bad']
};
const TC_RISK = { low: ['Low', 'good'], medium: ['Medium', 'signal'], high: ['High', 'bad'] };

const TC_SETTABLE = ['not_reviewed', 'pending_information', 'under_review'];

let toolsView = 'all';
let hfnFolder = 'hedge_fund';

const MEETING_PROVIDERS = [
  ['zoom',   'Zoom'],
  ['teams',  'Microsoft Teams'],
  ['meet',   'Google Meet']
];
let meetingProvider = 'zoom';

const MEETING_LANGUAGES = [['en', 'English'], ['fr', 'Français']];
let meetingLanguage = 'en';

let networkPrefill = '';
function providerLabel(v) {
  const hit = MEETING_PROVIDERS.find(p => p[0] === String(v || '').toLowerCase());
  return hit ? hit[1] : (v ? String(v) : '');
}

const HFN_FOLDERS = [
  ['hedge_fund',    'Hedge Fund Alert',           'hedge-fund'],
  ['family_office', 'Family Office Confidential', 'family-office']
];
const PENDING = { q: null, qmode: null, draft: null, meet: null };

/* ------------------------------------------------------------- DOM utils */

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    if (k === 'class') n.className = attrs[k];
    else if (k === 'onclick') n.addEventListener('click', attrs[k]);
    else if (k === 'oninput') n.addEventListener('input', attrs[k]);
    else if (k === 'onkeydown') n.addEventListener('keydown', attrs[k]);
    else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
  }
  for (const c of kids.flat()) {
    if (c === null || c === undefined || c === false) continue;
    n.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}
const $ = (id) => document.getElementById(id);

/* ---- Source icons and platform links (9 Dec 2026, approved) ------------------------------------------------------------
   One component for the platforms Taranis links to, used everywhere such a link or reference appears. The logos are the
   platforms' own icons, kept as small local files in assets/ (sources in the deploy allowlist comment):
     wi          With Intelligence profile         assets/src-wi.png           (withintelligence.com site icon)
     iconn       iConnections profile              assets/src-iconnections.png (app.iconnections.io site icon)
     preqin-ext  External Allocators (Preqin data) assets/src-preqin.png       (preqin.com site icon)
     grok        Grok Bot                          assets/src-grok.svg         (grok.com site icon)
   platformKind() is the one URL classifier: an iConnections link under /list/external/ is iConnections' External
   Allocators list, which shows Preqin data; it is never an iConnections profile. /allocators/company/N is a native
   iConnections profile and /user/N an iConnections person page. URLs and data are never changed, only labelled. */
const SOURCE_ICONS = {
  wi:           { src: './assets/src-wi.png',           label: 'With Intelligence profile' },
  iconn:        { src: './assets/src-iconnections.png', label: 'iConnections profile' },
  'iconn-person': { src: './assets/src-iconnections.png', label: 'iConnections person page' },
  'iconn-page': { src: './assets/src-iconnections.png', label: 'iConnections' },
  'preqin-ext': { src: './assets/src-preqin.png',       label: 'External Allocators (Preqin data)' },
  grok:         { src: './assets/src-grok.svg',         label: 'Grok Bot' },
  // 14 Dec 2026: other sites (siteKind / siteLink, used by the Peers page). Not platforms: platformKind ignores them.
  linkedin:     { src: './assets/src-linkedin.png',     label: 'LinkedIn page' },
  sec:          { src: './assets/src-sec.png',          label: 'SEC adviser record' },
  web:          { src: './assets/src-web.svg',          label: 'Website' },
  doc:          { src: './assets/src-doc.svg',          label: 'Source document' }
};
// 'wi' | 'iconn' | 'iconn-person' | 'iconn-page' | 'preqin-ext' | null (any other or no URL).
function platformKind(u) {
  let x;
  try { x = new URL(String(u || '').trim()); } catch (_) { return null; }
  if (x.protocol !== 'https:' && x.protocol !== 'http:') return null;
  const h = x.hostname.toLowerCase(), p = x.pathname;
  const on = (d) => h === d || h.endsWith('.' + d);
  if (on('withintelligence.com')) return 'wi';
  if (on('iconnections.io')) {
    if (/^\/list\/external\//i.test(p)) return 'preqin-ext';
    if (/^\/allocators\/company\/\d+/i.test(p)) return 'iconn';
    if (/^\/user\/\d+/i.test(p)) return 'iconn-person';
    return 'iconn-page';
  }
  if (on('grok.com')) return 'grok';
  return null;
}
// On iConnections itself (a profile or person page), not only in its External Allocators (Preqin data) list.
const iconnNative = (u) => ['iconn', 'iconn-person', 'iconn-page'].includes(platformKind(u));
const isPreqinExt = (u) => platformKind(u) === 'preqin-ext';
const platformLabel = (u) => { const k = platformKind(u); return k ? SOURCE_ICONS[k].label : null; };
// The icon: a small chip (16px inline; opts.size 'h' = 20px in headings) with a tooltip. opts.label replaces the
// tooltip; opts.decorative: the visible text next to it already says the same, so screen readers skip the icon.
function sourceIcon(kind, opts) {
  const s = SOURCE_ICONS[kind]; if (!s) return null;
  opts = opts || {};
  const tip = opts.label || s.label;
  const k = kind.startsWith('iconn') ? 'iconn' : kind;
  const box = el('span', { class: 'src-ic src-ic-' + k + (opts.size ? ' src-ic-' + opts.size : '') + (opts.cls ? ' ' + opts.cls : ''), title: tip },
    el('img', { src: s.src, alt: '', width: '16', height: '16', decoding: 'async', draggable: 'false' }));
  if (opts.decorative) box.setAttribute('aria-hidden', 'true'); else { box.setAttribute('role', 'img'); box.setAttribute('aria-label', tip); }
  return box;
}
// A labels the platform link would be given by older code (or by Grok's own text) that says less, or something wrong.
const GENERIC_PLATFORM_LABEL = /^(?:(?:with intelligence|wi|iconnections|i-connections|preqin)(?:\s+(?:profile|preqin|link|page))?|iconnections preqin(?: profile)?|preqin \(iconnections external allocators\))$/i;
// A link to a platform: the icon, then the label. The label is the platform's standard one unless the caller passes its
// own text (an investor's name, a URL); an External Allocators link is never labelled as an iConnections profile.
function platformLink(href, text, opts) {
  if (!href) return null;
  const kind = platformKind(href);
  const raw = text === undefined || text === null || text === '' ? null : String(text);
  let label = raw;
  if (kind && (!raw || GENERIC_PLATFORM_LABEL.test(raw.trim()) || (kind === 'preqin-ext' && /iconnections/i.test(raw) && !/external|preqin/i.test(raw))))
    label = SOURCE_ICONS[kind].label;
  const a = el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: (kind ? 'src-link' : '') + (opts && opts.cls ? ' ' + opts.cls : '') || null },
    kind ? sourceIcon(kind, { decorative: label === SOURCE_ICONS[kind].label, label: SOURCE_ICONS[kind].label, size: opts && opts.size }) : null,
    el('span', null, label || href));
  if (kind && label !== SOURCE_ICONS[kind].label) a.title = SOURCE_ICONS[kind].label;
  // An allocator often has two External Allocators links, its firm page and a person's page: say which.
  const sub = kind === 'preqin-ext' ? (/\/list\/external\/allocator-companies\//i.test(href) ? 'firm' : /\/list\/external\/allocators\//i.test(href) ? 'person' : '') : '';
  if (sub && label === SOURCE_ICONS[kind].label) { a.appendChild(el('span', { class: 'src-sub' }, ' · ' + sub)); a.title = label + ': ' + sub + ' page'; }
  return a;
}

// Any outside link with an icon (14 Dec 2026): a platform (With Intelligence, iConnections, External Allocators, Grok) as
// platformLink draws it; otherwise LinkedIn, an SEC adviser record, a document (PDF and the like) or a website. The kind
// only picks the icon and the default label; platformKind, and every count of platform links, is unchanged.
function siteKind(u) {
  const k = platformKind(u); if (k) return k;
  let x; try { x = new URL(String(u || '').trim()); } catch (_) { return null; }
  if (x.protocol !== 'https:' && x.protocol !== 'http:') return null;
  const h = x.hostname.toLowerCase(), on = (d) => h === d || h.endsWith('.' + d);
  if (on('linkedin.com')) return 'linkedin';
  if (on('sec.gov')) return 'sec';
  if (/\.(pdf|docx?|xlsx?|pptx?)$/i.test(x.pathname)) return 'doc';
  return 'web';
}
function siteLink(href, text, opts) {
  const kind = siteKind(href);
  if (!kind) return null;
  if (platformKind(href)) return platformLink(href, text, opts);
  const label = text === undefined || text === null || text === '' ? SOURCE_ICONS[kind].label : String(text);
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: 'src-link' + (opts && opts.cls ? ' ' + opts.cls : ''), title: SOURCE_ICONS[kind].label + ': ' + href },
    sourceIcon(kind, { decorative: label === SOURCE_ICONS[kind].label, label: SOURCE_ICONS[kind].label, size: opts && opts.size }), el('span', null, label));
}

// ---- Dropdowns -------------------------------------------------------------
// Every <select> in the app is shown as this dropdown: a field with a down
// arrow (▾, ▴ while open) and a list that opens under it, or above it only
// when there is no room below. A count at the end of an option's text,
// "Equity long/short  (43)", is drawn as a badge on the right; a disabled
// option (no results) is greyed out. The native <select> stays in the page,
// hidden, and keeps the value and the change event, so every caller works
// on it unchanged.
const DD = { open: null };
function ddParse(text) {
  const m = /^(.*?)\s*\((\d[\d,]*)\)\s*$/.exec(String(text || ''));
  return m ? { label: m[1], count: m[2] } : { label: String(text || ''), count: null };
}
function ddClose(focusBack) {
  const o = DD.open;
  if (!o) return;
  DD.open = null;
  o.panel.remove();
  o.sel._dd.wrap.classList.remove('open');
  o.sel._dd.btn.setAttribute('aria-expanded', 'false');
  o.sel._dd.arrow.textContent = '▾';
  if (focusBack) o.sel._dd.btn.focus();
}
function ddPlace(o) {
  const r = o.sel._dd.btn.getBoundingClientRect();
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const p = o.panel;
  p.style.minWidth = Math.round(r.width) + 'px';
  p.style.maxWidth = Math.max(220, vw - 16) + 'px';
  p.style.left = '0px'; p.style.top = '0px'; p.style.bottom = 'auto'; p.style.maxHeight = 'none';
  const want = Math.min(p.scrollHeight, 340);
  const below = vh - r.bottom - 10, above = r.top - 10;
  const down = below >= Math.min(want, 180) || below >= above;
  const w = p.offsetWidth;
  p.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + 'px';
  if (down) { p.style.top = (r.bottom + 4) + 'px'; p.style.maxHeight = Math.max(120, below) + 'px'; }
  else { p.style.top = 'auto'; p.style.bottom = (vh - r.top + 4) + 'px'; p.style.maxHeight = Math.max(120, above) + 'px'; }
  p.classList.toggle('up', !down);
}
function ddActive(o, i) {
  const items = o.items;
  if (!items.length) return;
  o.active = Math.max(0, Math.min(items.length - 1, i));
  items.forEach((x, k) => x.classList.toggle('act', k === o.active));
  items[o.active].scrollIntoView({ block: 'nearest' });
}
function ddPick(sel, value) {
  ddClose(true);
  if (sel.value === value) return;
  sel.value = value;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}
function ddOpen(sel) {
  ddClose(false);
  const d = sel._dd;
  const panel = el('div', { class: 'dd-panel', role: 'listbox' });
  const o = { sel, panel, items: [], active: 0 };
  [...sel.options].forEach((op) => {
    if (op.hidden) return;
    const p = ddParse(op.textContent);
    const on = op.value === sel.value;
    const it = el('div', { class: 'dd-opt' + (on ? ' sel' : '') + (op.disabled ? ' dis' : ''), role: 'option',
      'aria-selected': on ? 'true' : 'false', 'aria-disabled': op.disabled ? 'true' : null },
      el('span', { class: 'dd-txt' }, p.label || ' '),
      p.count !== null ? el('span', { class: 'dd-badge' }, p.count) : null);
    if (!op.disabled) {
      it.addEventListener('mousedown', (e) => e.preventDefault());
      it.addEventListener('click', () => ddPick(sel, op.value));
      o.items.push(it);
      it._v = op.value;
    }
    panel.appendChild(it);
  });
  document.body.appendChild(panel);
  DD.open = o;
  d.wrap.classList.add('open');
  d.btn.setAttribute('aria-expanded', 'true');
  d.arrow.textContent = '▴';
  ddPlace(o);
  ddActive(o, Math.max(0, o.items.findIndex(x => x._v === sel.value)));
}
function ddSync(sel) {
  const d = sel._dd;
  if (!d) return;
  const op = sel.options[sel.selectedIndex];
  const p = ddParse(op ? op.textContent : '');
  d.lab.textContent = p.label || ' ';
  d.badge.textContent = p.count === null ? '' : p.count;
  d.badge.hidden = p.count === null;
  d.btn.disabled = !!sel.disabled;
}
function ddUpgrade(sel) {
  if (sel._dd || sel.multiple || sel.size > 1 || (sel.dataset && sel.dataset.native) || !sel.parentNode) return;
  const wrap = el('div', { class: 'dd' });
  const st = sel.getAttribute('style');
  if (st) wrap.setAttribute('style', st);
  const lab = el('span', { class: 'dd-lab' });
  const badge = el('span', { class: 'dd-badge' });
  const arrow = el('span', { class: 'dd-arr', 'aria-hidden': 'true' }, '▾');
  const btn = el('button', { type: 'button', class: 'dd-btn', 'aria-haspopup': 'listbox', 'aria-expanded': 'false',
    'aria-label': sel.getAttribute('aria-label') || null }, lab, badge, arrow);
  sel.parentNode.insertBefore(wrap, sel);
  wrap.append(btn, sel);
  sel.classList.add('dd-native');
  sel.tabIndex = -1;
  sel._dd = { wrap, btn, lab, badge, arrow };
  ddSync(sel);
  new MutationObserver(() => { ddSync(sel); if (DD.open && DD.open.sel === sel) ddOpen(sel); })
    .observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled'] });
  sel.addEventListener('change', () => ddSync(sel));
  btn.addEventListener('click', () => { (DD.open && DD.open.sel === sel) ? ddClose(true) : ddOpen(sel); });
  btn.addEventListener('keydown', (e) => {
    const o = DD.open && DD.open.sel === sel ? DD.open : null;
    if (!o && ['ArrowDown', 'ArrowUp', 'Enter', ' '].indexOf(e.key) > -1) { e.preventDefault(); ddOpen(sel); return; }
    if (!o) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); ddActive(o, o.active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); ddActive(o, o.active - 1); }
    else if (e.key === 'Home') { e.preventDefault(); ddActive(o, 0); }
    else if (e.key === 'End') { e.preventDefault(); ddActive(o, o.items.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const it = o.items[o.active]; if (it) ddPick(sel, it._v); }
    else if (e.key === 'Escape') { e.preventDefault(); ddClose(true); }
    else if (e.key === 'Tab') ddClose(false);
  });
}
function ddUpgradeIn(node) {
  if (!node || node.nodeType !== 1) return;
  if (node.tagName === 'SELECT') ddUpgrade(node);
  else if (node.querySelectorAll) node.querySelectorAll('select').forEach(ddUpgrade);
}
if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof MutationObserver !== 'undefined'
    && typeof HTMLSelectElement !== 'undefined') {
  // A value set in code (select.value = ..., selectedIndex = ...) shows at once.
  for (const prop of ['value', 'selectedIndex']) {
    const d0 = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
    if (d0 && d0.set) Object.defineProperty(HTMLSelectElement.prototype, prop, {
      configurable: true, enumerable: d0.enumerable,
      get() { return d0.get.call(this); },
      set(v) { d0.set.call(this, v); if (this._dd) ddSync(this); }
    });
  }
  const start = () => {
    ddUpgradeIn(document.body);
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) ddUpgradeIn(n);
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  const outside = (e) => { const o = DD.open; if (o && !o.panel.contains(e.target) && !o.sel._dd.wrap.contains(e.target)) ddClose(false); };
  document.addEventListener('mousedown', outside, true);
  document.addEventListener('touchstart', outside, true);
  window.addEventListener('resize', () => { if (DD.open) ddPlace(DD.open); });
  document.addEventListener('scroll', (e) => { const o = DD.open; if (o && !o.panel.contains(e.target)) ddPlace(o); }, true);
}
// The drag-and-drop area of an upload form: a label for the hidden file input.
function upZone(forId, input, heading, text) {
  const ic = el('span', { class: 'up-ic', 'aria-hidden': 'true' });
  ic.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
    + 'stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4"/><path d="M7.5 8.5 12 4l4.5 4.5"/>'
    + '<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>';
  return el('label', { class: 'upzone', for: forId },
    input, ic, el('h4', null, heading), el('p', null, text),
    el('span', { class: 'up-btn' }, 'Choose a file'));
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

function toast(msg, bad, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'on' + (bad ? ' bad' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.className = ''; }, ms || 3600);
}

function num(v) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!isFinite(n)) return String(v);
  const s = (Math.abs(n) < 1 || n % 1 !== 0) ? String(parseFloat(n.toFixed(4))) : String(Math.round(n));
  const [i, f] = s.split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? '.' + f : '');
}

function scoreText(v) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!isFinite(n)) return String(v);
  return (n * 100).toFixed(1) + '%';
}

/* ---- full legal names ---- */
const LEGAL_NAMES = {
  'texas teachers': 'Teacher Retirement System of Texas',
  'trs': 'Teacher Retirement System of Texas',
  'texas trs': 'Teacher Retirement System of Texas',
  'calpers': 'California Public Employees Retirement System',
  'calstrs': 'California State Teachers Retirement System',
  'gic': 'GIC Private Limited',
  'adia': 'Abu Dhabi Investment Authority',
  'cppib': 'Canada Pension Plan Investment Board',
  'cpp investments': 'Canada Pension Plan Investment Board',
  'nbim': 'Norges Bank Investment Management',
  'apg': 'APG Asset Management',
  'pggm': 'PGGM Investments',
  'ontario teachers': 'Ontario Teachers Pension Plan',
  'omers': 'Ontario Municipal Employees Retirement System',
  'nystrs': 'New York State Teachers Retirement System',
  'nycers': 'New York City Employees Retirement System',
  'fsba': 'Florida State Board of Administration',
  'lacera': 'Los Angeles County Employees Retirement Association'
};

function legalName(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return s;
  const k = s.toLowerCase().replace(/[.,]/g, '');
  return LEGAL_NAMES[k] || (typeof MATCH_RULES !== 'undefined' && MATCH_RULES.legal[k]) || s;
}

// The public part of the manager rule is here; the entries that name non-public firms are added from the private table
// (MATCH_RULES, below). test() is the same as one regex holding every alternative: an alternation matches when any
// one alternative does, so "public or private" gives the same answer as the single v43 regex.
const KNOWN_MANAGERS = { base: /(^|\b)(bridgewater|citadel(?! multi-strategy| investment services)|two sigma|renaissance technologies|d\.? ?e\.? shaw|aqr capital|man group|brevan howard|elliott management|baupost|pershing square|third point|tiger global|coatue|marshall wace|capula|winton|bluecrest|balyasny|exodus ?point|schonfeld|\bkkr\b|blackstone|apollo global|carlyle|\btpg\b|ares management|plettenberg|hippocampus|mirabaud|bradesco asset management|\bbram\b)(\b|$)/i, extra: null, test(s) { return this.base.test(s) || (this.extra !== null && this.extra.test(s)); } };

/* ---- private match rules (v44) ----
   Entries of the rules above that name non-public firms are not in this public file. They live in the private table
   console_match_rules (row-level security: only signed-in console users can read it) and are read once after sign-in,
   kept in memory only (never in localStorage), and dropped at sign-out.
   rule_set 'legal_name' (match_kind 'exact_key'): pattern = the lower-case key legalName() looks up, value = full name.
   rule_set 'known_manager' (match_kind 'regex_alt'): pattern = one alternative of the KNOWN_MANAGERS regex.
   Until the rules are read, or when the read fails, matching is "degraded": cards show the stored verdict (calcOf),
   a change that would store a verdict or score made by the rule is refused (supaPatch), and a banner says so.
   Sample-data mode uses the invented placeholder rules below. */
const MATCH_RULES = { state: 'none', legal: Object.create(null), count: 0, error: '' };   // state: none | loading | ok | failed
const DEMO_MATCH_RULES = [
  { rule_set: 'known_manager', match_kind: 'regex_alt', pattern: 'quorvane capital', value: null },
  { rule_set: 'legal_name', match_kind: 'exact_key', pattern: 'zelmor', value: 'Zelmor Placeholder Pension Trust' }
];
function applyMatchRules(rows) {
  const legal = Object.create(null), alts = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const p = String((r && r.pattern) || '').trim();
    if (!p || (r.used_by && Array.isArray(r.used_by) && r.used_by.indexOf('console') === -1) || r.active === false) continue;
    if (r.rule_set === 'legal_name' && r.match_kind === 'exact_key' && r.value) legal[p.toLowerCase().replace(/[.,]/g, '')] = String(r.value);
    else if (r.rule_set === 'known_manager' && r.match_kind === 'regex_alt') {
      try { new RegExp(p); alts.push(p); } catch (_) { /* a malformed entry is skipped, never thrown */ }
    }
  }
  MATCH_RULES.legal = legal;
  KNOWN_MANAGERS.extra = alts.length ? new RegExp('(^|\\b)(' + alts.join('|') + ')(\\b|$)', 'i') : null;
  MATCH_RULES.count = Object.keys(legal).length + alts.length;
  CALC_CACHE = new WeakMap();   // verdicts calculated before the rules arrived are recalculated
}
function clearMatchRules() {
  MATCH_RULES.state = 'none'; MATCH_RULES.legal = Object.create(null); MATCH_RULES.count = 0; MATCH_RULES.error = '';
  KNOWN_MANAGERS.extra = null;
  CALC_CACHE = new WeakMap();
}
function matchRulesReady() { return DEMO || MATCH_RULES.state === 'ok'; }
const MATCH_DEGRADED_MSG = 'Matching is degraded: the private matching rules could not be read, so cards show the stored verdicts and '
  + 'changes that would store a rule-made verdict or score are paused. Reload the page to try again.';
async function loadMatchRules() {
  if (DEMO) { applyMatchRules(DEMO_MATCH_RULES); MATCH_RULES.state = 'ok'; return MATCH_RULES; }
  if (!session || !session.token) return MATCH_RULES;
  const mine = session;
  MATCH_RULES.state = 'loading';
  let rows = null, err = '';
  try {
    rows = await supaSelect('console_match_rules', 'select=rule_set,match_kind,pattern,value,used_by,active&active=is.true&used_by=cs.%7Bconsole%7D');
    if (!Array.isArray(rows)) { err = 'unexpected answer'; rows = null; }
  } catch (e) { err = String((e && e.message) || e || 'read failed'); }
  if (session !== mine) return MATCH_RULES;   // signed out or switched user meanwhile
  if (rows) { applyMatchRules(rows); MATCH_RULES.state = 'ok'; MATCH_RULES.error = ''; }
  else { clearMatchRules(); MATCH_RULES.state = 'failed'; MATCH_RULES.error = err; }
  paintMatchBanner();
  if (MATCH_RULES.state === 'failed') toast(MATCH_DEGRADED_MSG, true);
  return MATCH_RULES;
}
function paintMatchBanner() {
  let b = document.getElementById('match-degraded');
  if (MATCH_RULES.state !== 'failed' || DEMO) { if (b) b.remove(); return; }
  if (b) return;
  b = el('div', { id: 'match-degraded', role: 'status',
    style: 'margin:0 0 12px;padding:10px 14px;border-radius:10px;border:1px solid #C87A5A;background:rgba(200,122,90,.10);font-size:13px' },
    MATCH_DEGRADED_MSG);
  const host = document.getElementById('pg-body');
  if (host && host.parentElement) host.parentElement.insertBefore(b, host);
}

function resolvedInvestor(m) {
  const inv = legalName(m && m.investor_name);
  const org = legalName(m && m.organization_name);
  if (inv && org && inv !== org && KNOWN_MANAGERS.test(inv) && !KNOWN_MANAGERS.test(org)) {
    return { name: org, otherFirm: inv, corrected: true };
  }
  return { name: inv || org, otherFirm: null, corrected: false };
}

function investorLabel(m) {
  return resolvedInvestor(m).name || 'Unnamed investor';
}

function orgLabel(m) {
  const r = resolvedInvestor(m);
  const org = legalName(m && m.organization_name);
  return (!org || org === r.name) ? '' : org;
}

function isApproved(m) {
  return !!(m && m.approved_at);
}

function scoreChip(v, m) {
  const t = scoreText(v);
  if (!t) return document.createTextNode('');
  const b = el('button', { class: 'linkish', title: 'Why this score',
    style: 'font:inherit;padding:0;text-decoration:underline dotted' }, t);

  b.addEventListener('click', () => {
    const box = el('div', { style: 'min-width:min(720px,80vw)' });

    box.appendChild(el('p', { style: 'margin:0 0 4px;font-size:15px' },
      m ? (m.investor_name || m.organization_name || 'This investor') : 'How the score works'));
    box.appendChild(el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;margin:0 0 18px' },
      t + '   \u00B7   ' + (m ? (BAND_LABEL[bandOf(m)] || bandOf(m).replace(/_/g, ' ')) : 'scoring bands')));

    if (m) {
      box.appendChild(el('p', { style: 'margin:0 0 18px;font-size:12.5px;color:var(--ink-3);line-height:1.55' },
        'Scored on the three signals below. Only the first is a hard requirement: an investor that does '
        + 'not buy hedge funds is rejected. Strategy decides the band; technology keeps it in review. '
        + 'Geography and openness to emerging managers are shown for context and never count against anyone.'));
    }

    if (m) {
      const head = (a, bb) => el('div', { style: 'display:grid;grid-template-columns:26px 1fr 1fr;'
        + 'gap:14px;padding:0 0 7px;border-bottom:1px solid var(--rule)' },
        el('span', null, ''),
        el('span', { class: 'mono', style: 'font-size:10px;letter-spacing:.14em;'
          + 'text-transform:none;--lbl:1;color:var(--ink-3)' }, a),
        el('span', { class: 'mono', style: 'font-size:10px;letter-spacing:.14em;'
          + 'text-transform:none;--lbl:1;color:var(--ink-3)' }, bb));
      box.appendChild(head('What Taranis needs', 'What this investor is'));

      for (const row of taranisScorecard(m)) {
        const [glyph, colour, label] = MARK[row.state];
        box.appendChild(el('div', { title: label,
          style: 'display:grid;grid-template-columns:26px 1fr 1fr;gap:14px;'
               + 'padding:11px 0;border-bottom:1px solid var(--rule-2);align-items:start' },
          el('span', { style: 'color:' + colour + ';font-weight:700;font-size:15px;line-height:1.3' }, glyph),
          el('span', { style: 'font-size:13.5px;line-height:1.45' }, row.wants),
          el('span', { style: 'font-size:13.5px;line-height:1.45;color:'
            + (row.state === 'unknown' ? 'var(--ink-3)' : 'inherit') },
            row.has || (row.state === 'unknown' ? 'Not stated in the alert' : '\u2014'))));
        if (row.note) {
          box.appendChild(el('p', { style: 'margin:-4px 0 0 40px;font-size:12.5px;color:' + colour }, row.note));
        }
      }
      for (const [k, v] of contextLines(m)) {
        box.appendChild(el('div', { title: 'Context only, not scored',
          style: 'display:grid;grid-template-columns:26px 1fr 1fr;gap:14px;'
               + 'padding:11px 0;border-bottom:1px solid var(--rule-2);align-items:start;color:var(--ink-3)' },
          el('span', { style: 'font-weight:700;font-size:15px;line-height:1.3' }, '\u00B7'),
          el('span', { style: 'font-size:13.5px;line-height:1.45' }, k + ' (context, not scored)'),
          el('span', { style: 'font-size:13.5px;line-height:1.45' }, v)));
      }

      box.appendChild(el('p', { style: 'margin:18px 0 0;font-size:12.5px;color:var(--ink-3);line-height:1.55' },
        'A dash means the alert never stated it, which is not the same as failing — '
        + 'those are the gaps worth filling before a decision.'));
    }

    box.appendChild(el('p', { class: 'mono', style: 'font-size:10px;letter-spacing:.14em;'
      + 'text-transform:none;--lbl:1;color:var(--ink-3);margin:22px 0 8px' }, 'What the number means'));
    for (const [k, d] of [
      ['Matched',       '0.85 and up. Each signal adds its weight: long/short 40, Technology 45, emerging managers 10, Space 5. Long/short + Technology 85, + Space 90, + emerging managers 95, all four 100.'],
      ['Review',        '0.40 to 0.84. Technology without long/short (45 to 60) or long/short without Technology (40 to 55). A person decides.'],
      ['Low',           'Above 0 and below 0.40: only emerging managers and/or Space, or a checked strategy that does not match.'],
      ['No data',       'No data available on the platform: no score. Neither the alert nor the With Intelligence profile states long/short, Technology, Space or emerging managers. The card says whether the profile has been read yet.'],
      ['Rejected',      'Not a hedge-fund allocator, or not an investor mandate at all. The only reject.']
    ]) {
      box.appendChild(el('div', { style: 'display:flex;gap:14px;margin:0 0 8px;font-size:13.5px' },
        el('span', { style: 'min-width:104px;color:var(--ink-3)' }, k),
        el('span', null, d)));
    }

    sheet('Why this score', [box],
      [el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Close')]);
  });
  return b;
}

// ---- How values read on screen. Presentation only: nothing here changes data.
// Money as $35M, $2.4bn or $500K; whole dollars below a thousand.
// AUM as shown on cards and pages. A figure the data marks as estimated
// (evidence.aum_estimated: the midpoint of With Intelligence's AUM range when it
// gives no exact value) is shown as "\u2248 $3.75bn (estimated)".
function aumText(m) {
  const a = numOrNull(m && m.aum_usd);
  if (!(a > 0)) return '';
  let ev = m && (m.evidence_scored || m.evidence);
  if (typeof ev === 'string') { try { ev = JSON.parse(ev); } catch (_) { ev = null; } }
  const est = !!(ev && typeof ev === 'object' && ev.aum_estimated);
  return (est ? '\u2248 ' : '') + money(a) + (est ? ' (estimated)' : '');
}
function money(v) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(String(v).replace(/[^0-9.-]/g, ''));
  if (!isFinite(n) || n === 0) return String(v);
  const a = Math.abs(n), sign = n < 0 ? '-' : '';
  const one = (x) => { const s = x.toFixed(1); return s.endsWith('.0') ? s.slice(0, -2) : s; };
  if (a >= 1e9) return sign + '$' + one(a / 1e9) + 'bn';
  if (a >= 1e6) return sign + '$' + one(a / 1e6) + 'M';
  if (a >= 1e3) return sign + '$' + one(a / 1e3) + 'K';
  return sign + '$' + Math.round(a);
}
// A 0..1 share as a percentage with one decimal: 0.65 -> 65.0%.
function pct(v) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  return isFinite(n) ? (n * 100).toFixed(1) + '%' : '';
}
// A country code as its English name (US -> United States).
const REGION_NAMES = (typeof Intl !== 'undefined' && Intl.DisplayNames)
  ? (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch (_) { return null; } })() : null;
function countryName(c) {
  const s = String(c == null ? '' : c).trim();
  if (!s) return '';
  const up = s.toUpperCase();
  if (up === 'UK') return 'United Kingdom';
  if (/^[A-Z]{2}$/.test(up) && REGION_NAMES) { try { const n = REGION_NAMES.of(up); if (n && n !== up) return n; } catch (_) {} }
  return s;
}
// WI's tags and types as words: "equity_long_short" -> "Equity long/short",
// "public pension fund" -> "Public pension fund".
const TAG_WORDS = { 'equity long short': 'Equity long/short', 'long short': 'Long/short', cta: 'CTA',
  'em macro': 'EM macro', fohf: 'Fund of hedge funds', hf: 'Hedge funds', arp: 'Alternative risk premia',
  clo: 'CLO', rmbs: 'RMBS', cmbs: 'CMBS', esg: 'ESG', 'pre ipo': 'Pre-IPO', it: 'IT', 'us': 'US' };
function tagLabel(t) {
  let s = cleanText(String(t == null ? '' : t)).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || /^(null|undefined|n\/?a|unknown|unspecified|none)$/i.test(s)) return '';
  const k = s.toLowerCase().replace(/-/g, ' ');
  if (TAG_WORDS[k]) return TAG_WORDS[k];
  // Keep acronyms and names as written; lower-case shouting.
  if (s === s.toUpperCase() && s.length > 4) s = s.toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function tagList(v) {
  const seen = {}, out = [];
  for (const x of jsonArr(v)) {
    const t = tagLabel(x && typeof x === 'object' ? (x.name || x.label || x.value) : x);
    if (t && !seen[t.toLowerCase()]) { seen[t.toLowerCase()] = 1; out.push(t); }
  }
  return out.join(', ');
}
const typeLabel = (t) => tagLabel(t);
// The record's fields in plain words.
const FIELD_LABELS = {
  investor_name: 'Investor', organization_name: 'Organisation', contact_name: 'Contact person',
  investor_country: 'Country', investor_city: 'City', investor_type: 'Investor type',
  asset_classes: 'Asset classes', strategies: 'Strategies', ticket_min_usd: 'Minimum ticket',
  ticket_max_usd: 'Maximum ticket', ticket_currency: 'Ticket currency', aum_usd: 'Assets under management',
  aum_band: 'AUM range', min_manager_aum_usd: 'Minimum manager AUM', open_to_emerging_managers: 'Invests in emerging managers',
  emerging_managers: 'Invests in emerging managers', open_to_new_relationships: 'Open to new relationships',
  open_to_emerging_markets: 'Invests in emerging markets', emerging_markets: 'Invests in emerging markets',
  allocation_timing: 'Timing', intention_summary: 'Summary', requirements_raw: 'Looking for',
  appetite_raw: 'Appetite', hard_fail_reasons: 'Why it was turned away', missing_hard_fields: 'Not stated yet',
  fit_score: 'Fit score at intake', new_fit_score: 'Fit score', fit_reason: 'Note at intake',
  positive_signals: 'Signals', risks: 'Risks', missing_information: 'Missing information',
  recommended_next_action: 'Suggested next step', investor_tag: 'Filed by With Intelligence as',
  alert_type: 'Alert type', alert_date: 'Alert date', published_at: 'Published', approved_at: 'Approved',
  approved_by: 'Approved by', seen_at: 'Read', seen_by: 'Read by', commercial_status: 'Commercial status',
  compliance_status: 'Compliance status', intake_stage: 'Intake stage', required_documents: 'Documents required',
  documents_received: 'Documents received', compliance_checks: 'Compliance checks',
  compliance_reviewer: 'Compliance reviewer', compliance_approved_by: 'Compliance approved by',
  compliance_approval_date: 'Compliance approved on', excluded_reason: 'Excluded because',
  excluded_at: 'Excluded on', source_kind: 'Source', source_subject: 'Source email',
  source_page: 'Page in the report', wi_enriched_at: 'Profile read from With Intelligence',
  is_tech_investor: 'Technology investor', tech_signal: 'Technology note', ticket: 'Ticket', location: 'Location',
  strategy: 'Strategy', investor_type_: 'Investor type', validated_by: 'Confirmed by', validated_at: 'Confirmed on',
  verdict_set_by: 'Decision by', verdict_set_at: 'Decision on', rescored_at: 'Scored on',
  published_via: 'Published via', entity_class: 'Kind of firm', cleanup_notes: 'Notes'
};
function fieldLabel(k) {
  const key = String(k || '').trim();
  return FIELD_LABELS[key] || tagLabel(key);
}
// A stored reason as a sentence a person would write.
function humanReason(s) {
  let t = cleanText(String(s == null ? '' : s)).trim();
  if (!t || /^hard criteria failure$/i.test(t)) return '';
  t = t.replace(/\bWI\b/g, 'With Intelligence')
       .replace(/Asset class excludes hedge funds:\s*(.+)$/i, (m0, x) => 'Invests in ' + tagList(x.split(/\s*,\s*/)).toLowerCase() + ', not hedge funds')
       .replace(/No eligible strategy:\s*(.+)$/i, (m0, x) => 'No eligible strategy (' + tagList(x.split(/\s*,\s*/)).toLowerCase() + ')')
       .replace(/Ticket below USD 100k floor/i, 'Ticket below the $100K minimum')
       .replace(/\s+-\s+/g, ': ')
       .replace(/\(With Intelligence filed it under ([^)]+)\)/i, '— With Intelligence filed it under “$1”')
       .replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// Any stored value, formatted for reading. '' when there is nothing to show.
function displayValue(k, v) {
  if (v === null || v === undefined || v === '') return '';
  const key = String(k || '');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (/_usd$/.test(key)) return money(v);
  if (/fit_score/.test(key)) return pct(v);
  if (/(_at|_date)$/.test(key)) return fmtDate(v);
  if (key === 'investor_country') return countryName(v);
  if (/^(strategies|asset_classes|positive_signals|risks|missing_information|required_documents|documents_received)$/.test(key)) return tagList(v);
  if (key === 'missing_hard_fields' || key === 'intake_missing') return jsonArr(v).map(fieldLabel).filter(Boolean).join(', ');
  if (key === 'hard_fail_reasons') return jsonArr(v).map(humanReason).filter(Boolean).join('; ');
  if (/^(investor_type|entity_class|investor_tag|alert_type|source_kind|commercial_status|compliance_status|intake_stage)$/.test(key)) return tagLabel(v);
  let x = v;
  if (typeof x === 'string' && /^[\[{]/.test(x.trim())) { try { x = JSON.parse(x); } catch (_) {} }
  if (Array.isArray(x)) return x.map(i => (i && typeof i === 'object') ? displayValue(key, i) : tagLabel(i)).filter(Boolean).join(', ');
  if (x && typeof x === 'object') {
    return Object.keys(x).map(kk => { const vv = displayValue(kk, x[kk]); return vv ? fieldLabel(kk) + ': ' + vv : ''; })
      .filter(Boolean).join('; ');
  }
  const s = cleanText(String(x));
  return /^(null|undefined|n\/?a|unknown|none|nan)$/i.test(s) ? '' : s;
}

const ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: '\u2019',
  rsquo: '\u2019', lsquo: '\u2018', ldquo: '\u201C', rdquo: '\u201D',
  ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', middot: '\u00B7',
  eacute: '\u00E9', egrave: '\u00E8', agrave: '\u00E0', ccedil: '\u00E7',
  euro: '\u20AC', pound: '\u00A3', deg: '\u00B0', trade: '\u2122', copy: '\u00A9'
};

function cleanText(s) {
  let t = String(s);

  t = t
    .replace(/\u00E2\u20AC\u2122/g, '\u2019')
    .replace(/\u00E2\u20AC\u009C/g, '\u201C')
    .replace(/\u00E2\u20AC\u009D/g, '\u201D')
    .replace(/\u00E2\u20AC\u201C/g, '\u2013')
    .replace(/\u00E2\u20AC\u201D/g, '\u2014')
    .replace(/\u00E2\u0080\u0099/g, '\u2019')
    .replace(/\u00C3\u00A9/g, '\u00E9')
    .replace(/\u00C2\u00A0/g, ' ');

  t = t.replace(/&([a-zA-Z]+);/g, (m, name) => {
    const k = name.toLowerCase();
    return Object.prototype.hasOwnProperty.call(ENTITIES, k) ? ENTITIES[k] : m;
  });
  t = t.replace(/&#(\d+);/g, (m, n) => {
    const c = Number(n);
    return (c > 0 && c < 1114112) ? String.fromCodePoint(c) : m;
  });
  t = t.replace(/&#x([0-9a-fA-F]+);/g, (m, n) => {
    const c = parseInt(n, 16);
    return (c > 0 && c < 1114112) ? String.fromCodePoint(c) : m;
  });

  // Only things shaped like HTML tags go ("<b>", "</p>", "<a href=...>"):
  // "AUM < $500m and returns > 8%" is text, and used to lose its middle.
  t = t.replace(/<br\s*\/?>/gi, ' ').replace(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]{0,200})?\/?>/gi, '');

  t = t.replace(/[ \t\u00A0]+/g, ' ').trim();

  if (!/\s/.test(t) && t.indexOf('_') > -1
      && !/@/.test(t) && !/^https?:/i.test(t) && !/\//.test(t)) {
    t = t.replace(/_/g, ' ');
  }

  return t;
}

function deMojibake(s) { return cleanText(s); }

function asText(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) {
    return v.map(x => cleanText((x && typeof x === 'object')
      ? (x.name || x.label || x.value || JSON.stringify(x))
      : String(x))).filter(Boolean).join(', ');
  }
  if (typeof v === 'object') {
    const parts = [];
    for (const k in v) if (v[k] !== null && v[k] !== '') {
      parts.push(cleanText(k) + ': ' + cleanText(v[k]));
    }
    return parts.join(', ');
  }
  return cleanText(v);
}

function lastSpoken(c, days) {
  const at = c && (c.last_contact_at || c.last_interaction || c.last);
  if (at) return fmtDate(at) + (days !== null && days !== undefined ? '   (' + days + ' days)' : '');
  const addr = c && (c.email || c.addr || c.contact_email);
  return String(addr || '').trim()
    ? 'no email on record'
    : 'no email address on file';
}

function lastSpokenRail(days) {
  return (days === null || days === undefined) ? '\u2014' : days + 'd';
}

// Today (or a date) as YYYY-MM-DD in the browser's own time zone. Default
// dates came from toISOString(), the UTC day, which is still yesterday for
// the first hours after midnight in Cairo or Zurich.
function localDay(d) {
  const x = d || new Date();
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}

// Links that come out of the data (parsed from inbound email, stored by a
// workflow) open only if they are web addresses: a "javascript:" or "data:"
// value is refused rather than handed to the browser.
function openExternal(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) { toast('That link is not a web address, so it was not opened.', true); return null; }
  return window.open(u, '_blank', 'noopener,noreferrer');
}

function fmtDate(v) {
  if (!v) return '\u2014';
  const d = new Date(v);
  if (isNaN(d)) return String(v);
  // DD/MM/YYYY. A plain date ("2026-11-03") is read as that day, not shifted by the time zone.
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v).trim());
  if (ymd) return ymd[3] + '/' + ymd[2] + '/' + ymd[1];
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}
function daysSince(v) {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d)) return null;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

/* --------------------------------------------------------------- gateway */

async function createMeeting(payload) {
  if (DEMO) return demoResponse('meeting.create', payload);
  if (!CFG.supabaseUrl) throw new Error('No Supabase configured.');
  if (!session || !session.token) throw new Error('Signed out. Sign in again.');
  await ensureToken();

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(CFG.supabaseUrl + '/functions/v1/create-meeting', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: CFG.supabaseAnonKey,
        Authorization: 'Bearer ' + session.token
      },
      body: JSON.stringify(payload || {}),
      signal: ctrl.signal,
      mode: 'cors'
    });
    if (res.status === 401) { signOut(); throw new Error('Signed out. Sign in again.'); }
    const out = await res.json().catch(() => ({}));
    // A refusal (not on the allow list, no usable time, the platform said no)
    // comes back as ok:false, with a 2xx or a 4xx/5xx status, and is an error
    // here. ok:false with status 'pending' is not: the server kept the meeting
    // in the diary without a link, and the caller shows it that way.
    if (!res.ok || (out.ok === false && out.status !== 'pending')) {
      const err = new Error(out.message || ('The meeting service returned ' + res.status));
      err.refused = true;
      throw err;
    }
    return out;
  } catch (e) {
    if (e.name === 'AbortError') {
      // The server may still finish (and write its own row) after we stop
      // waiting, so the caller must not book again or write a second row.
      const err = new Error('The meeting service did not answer in time. Check Meetings in a minute before booking again.');
      err.timedOut = true;
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function callGateway(action, payload) {
  if (DEMO) return demoResponse(action, payload);

  if (!CFG.gatewayUrl) throw new Error('No gateway configured. Set TARANIS_CONFIG.gatewayUrl.');
  if (!session || !session.token) throw new Error('Signed out. Sign in again.');
  await ensureToken();

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(CFG.gatewayUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + session.token
      },
      body: JSON.stringify({ action, payload: payload || {} }),
      signal: ctrl.signal,
      credentials: 'omit',
      mode: 'cors'
    });
    if (res.status === 401 || res.status === 403) {
      signOut();
      throw new Error('Your session expired. Sign in again.');
    }
    const raw = (await res.text()).trim();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) { data = null; }
    // The gateway answers a refusal or an unwired action with { error }, and a
    // send that could not go out comes back as { error } with status 200. Say
    // so, rather than reporting success.
    const said = data && !Array.isArray(data) && typeof data.error === 'string' ? data.error.trim() : '';
    if (!res.ok) throw new Error(said || ('Gateway returned ' + res.status));
    if (said) throw new Error(said);
    return data || { rows: [], items: [] };
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('That took too long. Try again.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------- read straight from Supabase */

async function supaWhy(res, what) {
  let e = {};
  try { e = await res.json(); } catch (_) { /* not JSON */ }
  const msg = String(e.message || e.error || '').trim();
  const hint = String(e.hint || e.details || '').trim();

  if (res.status === 401 || res.status === 403 || /row-level security/i.test(msg)) {
    return 'Not permitted ' + what + '. That table needs a policy for the console.'
      + (msg ? ' (' + msg + ')' : '');
  }
  if (/column .* does not exist|Could not find the .* column/i.test(msg)) {
    return 'A column the app sends does not exist on that table: ' + msg;
  }
  if (/null value in column/i.test(msg)) {
    return 'A required column was left empty and has no default: ' + msg;
  }
  if (/^Cannot approve |^A compliance decision must |^Compliance decisions cannot /.test(msg)) {
    return msg;
  }
  if (/invalid input syntax|violates .* constraint/i.test(msg)) {
    return 'The database rejected a value: ' + msg + (hint ? ' \u2014 ' + hint : '');
  }
  return 'Database returned ' + res.status + ' ' + what + (msg ? ': ' + msg : '')
       + (hint ? ' (' + hint + ')' : '');
}

async function supaSelect(table, query) {
  if (!CFG.supabaseUrl || !session || !session.token) throw new Error('NO_SUPABASE');
  await ensureToken();
  const res = await fetch(CFG.supabaseUrl + '/rest/v1/' + table + '?' + query, {
    headers: {
      apikey: CFG.supabaseAnonKey,
      Authorization: 'Bearer ' + session.token,
      Accept: 'application/json'
    }
  });
  if (!res.ok) throw new Error(await supaWhy(res, 'reading ' + table));
  return await res.json();
}

// Call a database function through PostgREST. The arguments travel as JSON and
// arrive in the function as bound parameters, never as SQL text.
async function supaRpc(fn, args) {
  if (!CFG.supabaseUrl || !session || !session.token) throw new Error('NO_SUPABASE');
  await ensureToken();
  const res = await fetch(CFG.supabaseUrl + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: {
      apikey: CFG.supabaseAnonKey,
      Authorization: 'Bearer ' + session.token,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(args || {})
  });
  if (!res.ok) throw new Error(await supaWhy(res, 'calling ' + fn));
  return await res.json();
}

// How many rows match, without downloading them: a HEAD request with
// Prefer: count=exact, read from Content-Range ("*/41").
async function supaCount(table, filter) {
  if (!CFG.supabaseUrl || !session || !session.token) throw new Error('NO_SUPABASE');
  await ensureToken();
  const res = await fetch(CFG.supabaseUrl + '/rest/v1/' + table + '?select=id' + (filter ? '&' + filter : ''), {
    method: 'HEAD',
    headers: {
      apikey: CFG.supabaseAnonKey,
      Authorization: 'Bearer ' + session.token,
      Prefer: 'count=exact'
    }
  });
  if (!res.ok) throw new Error('Counting ' + table + ' failed (' + res.status + ').');
  const m = /\/(\d+)\s*$/.exec(res.headers.get('content-range') || '');
  if (!m) throw new Error('NO_COUNT');
  return Number(m[1]);
}

async function supaDelete(table, filter) {
  if (!CFG.supabaseUrl || !session || !session.token) throw new Error('NO_SUPABASE');
  await ensureToken();
  const res = await fetch(CFG.supabaseUrl + '/rest/v1/' + table + '?' + filter, {
    method: 'DELETE',
    headers: {
      apikey: CFG.supabaseAnonKey,
      Authorization: 'Bearer ' + session.token,
      Prefer: 'return=minimal'
    }
  });
  if (!res.ok) throw new Error(await supaWhy(res, 'deleting from ' + table));
}

// opts.returnRows: answer with the rows the filter actually changed (an
// empty list means it changed none), for a caller that must know.
async function supaPatch(table, filter, patch, opts) {
  if (!CFG.supabaseUrl || !session || !session.token) throw new Error('NO_SUPABASE');
  // Matching degraded (v44): a verdict or score made by the rule is not stored while the private rules are missing.
  // A rejection (verdict 'rejected', score 0) does not depend on them and still goes through.
  if (patch && typeof matchRulesReady === 'function' && !matchRulesReady() && (('new_qualification' in patch && patch.new_qualification !== 'rejected')
      || ('new_fit_score' in patch && patch.new_qualification !== 'rejected'))) {
    throw new Error('Not saved: ' + MATCH_DEGRADED_MSG);
  }
  await ensureToken();
  const want = !!(opts && opts.returnRows);
  const res = await fetch(CFG.supabaseUrl + '/rest/v1/' + table + '?' + filter, {
    method: 'PATCH',
    headers: {
      apikey: CFG.supabaseAnonKey,
      Authorization: 'Bearer ' + session.token,
      'Content-Type': 'application/json',
      Prefer: want ? 'return=representation' : 'return=minimal'
    },
    body: JSON.stringify(patch)
  });
  if (!res.ok) throw new Error(await supaWhy(res, 'updating ' + table));
  return want ? await res.json() : undefined;
}

async function supaInsert(table, row) {
  if (!CFG.supabaseUrl || !session || !session.token) throw new Error('NO_SUPABASE');
  await ensureToken();
  const res = await fetch(CFG.supabaseUrl + '/rest/v1/' + table, {
    method: 'POST',
    headers: {
      apikey: CFG.supabaseAnonKey,
      Authorization: 'Bearer ' + session.token,
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    },
    body: JSON.stringify(row)
  });
  if (!res.ok) throw new Error(await supaWhy(res, 'saving to ' + table));
  const back = await res.json();
  return Array.isArray(back) ? back[0] : back;
}

async function readRows(table, query, action, payload) {
  if (DEMO) { const d = await demoResponse(action); return d.rows || []; }
  try {
    return await supaSelect(table, query);
  } catch (e) {
    if (e.message !== 'NO_SUPABASE') throw e;
    const d = await callGateway(action, payload);
    return d.rows || [];
  }
}

// Every row a query matches, up to `max`, a page at a time. The Supabase API
// returns at most 1,000 rows per request whatever `limit` asks for, so a
// single "limit=5000" read silently stops at the newest 1,000 (1,402 rows
// were rejected on 30 Oct 2026). The query must carry its own order=, so the
// pages are stable; no limit= or offset=.
const PAGE_ROWS = 1000;
async function readAllRows(table, query, action, payload, max) {
  if (DEMO) return readRows(table, query, action, payload);
  const cap = max || 10000;
  const out = [];
  for (let off = 0; off < cap; off += PAGE_ROWS) {
    let page;
    try {
      page = await supaSelect(table, query + '&limit=' + Math.min(PAGE_ROWS, cap - off) + '&offset=' + off);
    } catch (e) {
      if (e.message === 'NO_SUPABASE' && off === 0) return readRows(table, query, action, payload);
      throw e;
    }
    // 6 Dec 2026: a row inserted while the pages load shifts the offsets, and the row at a page boundary would come
    // back twice; rows already read (by id) are skipped.
    for (const r of (page || [])) {
      if (r && r.id !== undefined && r.id !== null) { if (out._ids && out._ids.has(r.id)) continue; (out._ids = out._ids || new Set()).add(r.id); }
      out.push(r);
    }
    if (!page || page.length < PAGE_ROWS) break;
  }
  return out;
}

// A Storage object path as a URL: each segment encoded on its own. encodeURI
// leaves "#" and "?" alone, so a version label "Q3#2" uploaded to ".../Q3"
// while the full path was saved, and the link pointed at nothing.
function storageUrlPath(path) {
  return String(path).split('/').map(encodeURIComponent).join('/');
}
// Free text that goes into a Storage path: the same characters as the file
// name, everything else a hyphen.
function storageSafe(s) {
  return String(s || '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

async function deleteFromStorage(path) {
  await ensureToken();
  const res = await fetch(CFG.supabaseUrl + '/storage/v1/object/documents/' + storageUrlPath(path), {
    method: 'DELETE',
    headers: { apikey: CFG.supabaseAnonKey, Authorization: 'Bearer ' + session.token }
  });
  if (!res.ok) throw new Error('Storage refused the delete (' + res.status + ')');
}

async function uploadToStorage(file, path, onProgress, replace) {
  await ensureToken();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', CFG.supabaseUrl + '/storage/v1/object/documents/' + storageUrlPath(path));
    xhr.setRequestHeader('apikey', CFG.supabaseAnonKey);
    xhr.setRequestHeader('Authorization', 'Bearer ' + session.token);
    xhr.setRequestHeader('x-upsert', replace ? 'true' : 'false');
    if (file.type) xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(path);
      let why = '';
      try {
        const e = JSON.parse(xhr.responseText || '{}');
        why = e.message || e.error || '';
        if (/row-level security|Unauthorized|403/i.test(why + ' ' + (e.statusCode || ''))) {
          return reject(new Error('The documents bucket will not accept uploads from the console. '
            + 'It needs a storage insert policy. (' + why + ')'));
        }
        if (/Bucket not found/i.test(why)) {
          return reject(new Error('There is no bucket called "documents" in this project.'));
        }
        if (/exceeded|too large/i.test(why)) {
          return reject(new Error('The bucket rejects a file this size. Raise its limit in Storage settings.'));
        }
        if (/already exists|Duplicate/i.test(why)) {
          return reject(new Error('Something is already stored at ' + path
            + '. Give this one a version label, or tick "Replace what is there" to overwrite it.'));
        }
      } catch (_) { /* not JSON; fall through to the status */ }

      if (xhr.status === 409) return reject(new Error('A file with that name is already stored. Change the version label.'));
      if (xhr.status === 401 || xhr.status === 403) return reject(new Error('Not allowed to upload. Ask for the documents bucket to be opened to you.'));
      reject(new Error('Upload failed (' + xhr.status + ')' + (why ? ': ' + why : '')));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection.'));
    xhr.send(file);
  });
}

/* ------------------------------------------------------------------ auth */

const SESSION_KEY = 'taranis.session';

async function signInWithPassword(email, password) {
  const res = await fetch(CFG.supabaseUrl + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseAnonKey },
    body: JSON.stringify({ email, password })
  });
  let data = {};
  try { data = await res.json(); } catch (_) { /* fall through to the generic message */ }
  if (!res.ok) {
    const m = String(data.error_description || data.msg || data.error || '');
    if (/invalid login/i.test(m))  throw new Error('That email and password do not match.');
    if (/not confirmed/i.test(m))  throw new Error('This account has not been confirmed. Ask an admin to confirm it in Supabase.');
    if (/rate limit|too many/i.test(m)) throw new Error('Too many attempts. Wait a minute and try again.');
    throw new Error(m || 'Could not sign in.');
  }
  return {
    token:   data.access_token,
    refresh: data.refresh_token,
    email:   (data.user && data.user.email) || email,
    expires: Date.now() + (Number(data.expires_in || 3600) * 1000)
  };
}

const KEEP_KEY = 'taranis.keep';

function keepSignedIn() {
  try { return localStorage.getItem(KEEP_KEY) === '1'; } catch (_) { return false; }
}

function setKeepSignedIn(on) {
  try {
    if (on) { localStorage.setItem(KEEP_KEY, '1'); }
    else { localStorage.removeItem(KEEP_KEY); localStorage.removeItem(SESSION_KEY); }
  } catch (_) { /* private mode */ }
}

function saveSession(s) {
  session = s;
  const raw = JSON.stringify(s);
  try {
    sessionStorage.setItem(SESSION_KEY, raw);
    if (keepSignedIn()) localStorage.setItem(SESSION_KEY, raw);
  } catch (_) { /* private mode */ }
}

function loadSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
             || (keepSignedIn() ? localStorage.getItem(SESSION_KEY) : null);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}

// true = renewed; false = the server refused (the sign-in is over);
// 'offline' = no answer (no network, a blip), which says nothing about the
// sign-in, so the caller keeps it and tries again on the next request.
async function refreshSession() {
  if (!session || !session.refresh) return false;
  try {
    let res;
    try {
      res = await fetch(CFG.supabaseUrl + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseAnonKey },
        body: JSON.stringify({ refresh_token: session.refresh })
      });
    } catch (_) { return 'offline'; }
    if (res.status >= 500) return 'offline';
    if (!res.ok) return false;
    const d = await res.json();
    if (!d.access_token) return false;
    saveSession({
      token:   d.access_token,
      refresh: d.refresh_token || session.refresh,
      email:   session.email,
      expires: Date.now() + (Number(d.expires_in || 3600) * 1000)
    });
    return true;
  } catch (_) { return false; }
}

async function ensureToken() {
  if (DEMO || !session || !session.token) return;
  if (!session.expires || Date.now() < session.expires - 120000) return;
  const r = await refreshSession();
  if (r === 'offline') throw new Error('No connection, so the sign-in could not be renewed. Check the network and try again.');
  if (!r) {
    signOut();
    throw new Error('Your session expired. Sign in again.');
  }
}

function readTokenFromUrl() {
  if (!location.hash || location.hash.length < 2) return null;
  const p = new URLSearchParams(location.hash.slice(1));
  const token = p.get('access_token');
  if (!token) return null;
  history.replaceState(null, '', location.pathname + location.search);
  let email = '', exp = 0;
  try {
    const body = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    email = body.email || '';
    exp = Number(body.exp) || 0;
  } catch (_) { /* token still usable; the server check at boot is the real verifier */ }
  // Keep the refresh token and the real expiry, so the sign-in renews like
  // any other instead of ending (or failing with 401s) after an hour.
  const at = Number(p.get('expires_at')) || exp;
  const expires = at ? at * 1000 : Date.now() + (Number(p.get('expires_in') || 3600) * 1000);
  return { token, email, refresh: p.get('refresh_token') || null, expires };
}

function signOut() {
  session = null;
  DEMO = false;
  clearMatchRules();   // the private match rules leave memory with the session
  try { paintMatchBanner(); } catch (_) {}
  try { sessionStorage.removeItem(SESSION_KEY); } catch (_) {}
  try { localStorage.removeItem(SESSION_KEY); localStorage.removeItem(KEEP_KEY); } catch (_) {}
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  // Nothing of the last session stays on screen or in the badges for the
  // next person to sign in at this browser.
  for (const k of Object.keys(counts)) delete counts[k];
  try { const b = $('pg-body'); if (b) clear(b); } catch (_) {}
  $('app').className = '';
  $('gate').style.display = 'grid';
}

/* The three signals the current mandate scores on (used by the score popup),
   in MATCH_CRITERIA / critStatus order. Geography and emerging managers follow
   as context rows. */
const TARANIS_CRITERIA = [
  { wants: 'Long/short equity or quant / systematic \u2014 the strongest fit',
    no: 'Another strategy is stated',
    has: (m) => jsonArr(m.strategies).join(', ').replace(/_/g, ' ') },
  { wants: 'Technology focus \u2014 a positive that keeps it in review',
    no: null,
    has: () => '' },
  { wants: 'Space \u2014 invests in or shows interest in the space theme',
    no: null,
    has: (m) => String((m && m.space_signal) || '') }
];

/* Whether the allocator's "Investor page" link was checked against
   With Intelligence: Correct / Fixed / Linked / Not found / No link, with the reason. */
const WI_MATCH_TEXT = {
  'Correct': 'With Intelligence profile checked: the link opens this organisation.',
  'Fixed': 'With Intelligence link corrected.',
  'Linked': 'With Intelligence profile found by name and linked.',
  'Not found': 'With Intelligence profile not found. The old link was removed.',
  'No link': 'No With Intelligence profile linked.'
};
function wiMatchLine(m) {
  const st = String((m && m.wi_match_status) || '').trim();
  if (!st || !WI_MATCH_TEXT[st] || st === 'No link') return null;
  const note = st === 'Correct' ? '' : String(m.wi_match_note || '').trim();
  return infoNote(st === 'Not found' ? 'muted' : 'link', st === 'Not found' ? 'alert' : st === 'Correct' ? 'check' : 'link',
    WI_MATCH_TEXT[st].replace(/\.$/, ''), note ? note + (/[.!?]$/.test(note) ? '' : '.') : '');
}

/* The iConnections section of the investor card (indigo, set apart from the rest):
   the linked iConnections firm(s) and the contact names the iConnections imports hold,
   then the firm details and contacts read from the With Intelligence profile (the Grok
   fill, schema-30 wi_investor_contacts). One call, console_investor_iconn. Display only. */
const ICONN_HOW = { wi_id: 'linked by With Intelligence id', name: 'linked by name' };
function iconnSection(d, state) {
  const box = el('section', { class: 'iconn-sec', 'aria-label': 'iConnections' }, el('h3', null, 'iConnections'));
  if (state === 'loading') { box.appendChild(el('div', { class: 'iconn-none' }, 'Reading iConnections…')); return box; }
  if (state === 'missing') {
    box.appendChild(el('div', { class: 'iconn-none' }, 'iConnections details are not available yet.')); return box;
  }
  if (state === 'error') {
    box.appendChild(el('div', { class: 'iconn-none' }, 'iConnections details could not be read. Refresh to try again.')); return box;
  }
  d = d || {};
  const links = Array.isArray(d.links) ? d.links : [];
  const f0 = d.firm || null, gs = f0 && f0.iconn_status;   // Grok's iConnections read (12 Nov 2026)
  // 9 Dec 2026: the platform link (icon and label); an External Allocators link says so instead of "Open on iConnections".
  const ilink = (u, label) => u && /^https:\/\/app\.iconnections\.io\//.test(u)
    ? platformLink(u, label || (isPreqinExt(u) ? null : 'Open on iConnections')) : null;
  if (gs === 'found' && !links.length) {
    box.appendChild(el('div', { class: 'iconn-kv' },
      el('span', null, 'Firm'), el('b', null, f0.iconn_firm_name || '\u2014'),
      el('span', null, 'Profile'), el('span', null, ilink(f0.iconn_profile_url) || '\u2014'),
      el('span', null, 'Checked'), el('span', null, 'found on iConnections by Grok' + (f0.read_on ? ', ' + fmtDate(f0.read_on) : ''))));
  } else if (gs === 'candidate') {
    box.appendChild(el('div', { class: 'iconn-cand', title: 'Grok was not sure this is the same firm. Not confirmed: for a person to review.' },
      el('div', { class: 'iconn-cand-h' }, 'Possible match, not confirmed'),
      el('div', { class: 'iconn-kv' },
        el('span', null, 'Firm'), el('span', null, f0.iconn_firm_name || '\u2014'),
        el('span', null, 'Profile'), el('span', null, ilink(f0.iconn_profile_url) || '\u2014'),
        f0.notes ? el('span', null, 'Why unsure') : null,
        f0.notes ? el('span', null, String(f0.notes).replace(/^Not certain it is the same firm, so left blank\.\s*/, '')
          .replace(/^Possible match:[^)]*\)\.\s*/, '')) : null)));
  }
  // One state per card: a confirmed link (above), a candidate (above), or not on iConnections.
  if (!links.length && gs !== 'found' && gs !== 'candidate') box.appendChild(el('div', { class: 'iconn-v', style: 'font-weight:600' },
    'Not on iConnections' + (gs === 'not_found' ? ' (checked' + (f0.read_on ? ' ' + fmtDate(f0.read_on) : '') + ')' : '')));
  for (const l of links) {
    const ppl = (Array.isArray(l.people) ? l.people : []).filter(Boolean);
    box.appendChild(el('div', { class: 'iconn-kv' },
      el('span', null, 'Firm'), el('b', null, l.firm || '—'),
      el('span', null, 'Link'), el('span', null,
        (/^Approved/.test(l.detail || '') ? 'approved by a person' : (ICONN_HOW[l.how] || l.how || ''))
        + (l.certain ? '' : ' (likely, not certain)')),
      el('span', null, 'Contacts'), el('span', null, ppl.length ? ppl.join(', ') : 'none named in the iConnections file'),
      // Grok's read of the same firm: its profile link and when it was checked (once, on the first link).
      gs === 'found' && l === links[0] ? el('span', null, 'Profile') : null,
      gs === 'found' && l === links[0] ? el('span', null, ilink(f0.iconn_profile_url) || '\u2014') : null,
      gs === 'found' && l === links[0] ? el('span', null, 'Checked') : null,
      gs === 'found' && l === links[0] ? el('span', null, 'found on iConnections by Grok' + (f0.read_on ? ', ' + fmtDate(f0.read_on) : '')) : null));
  }
  const f = d.firm || null, people = Array.isArray(d.people) ? d.people : [];
  // Firm contact details and people (from a With Intelligence read): shown only when loaded. The
  // iConnections read itself (firm, link, status) is shown above.
  const hasDetails = f && ['website', 'firm_linkedin', 'general_email', 'phone', 'address', 'other_names'].some(k => f[k]);
  if (!hasDetails && !people.length) return box;
  box.appendChild(el('div', { class: 'iconn-sub' }, 'Contact details (With Intelligence, via Grok)'));
  const web = (u) => u && /^https?:\/\//i.test(u)
    ? el('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))
    : (u || null);
  if (f) {
    const kv = el('div', { class: 'iconn-kv' });
    const add = (k, v) => { if (v) kv.append(el('span', null, k), el('span', null, v)); };
    if (f.read_status && f.read_status !== 'read' && !f.iconn_status) add('Read', f.read_status);
    if (!f.iconn_status) { add('iConnections name', f.iconn_firm_name);
      add(isPreqinExt(f.iconn_profile_url) ? 'External Allocators (Preqin data)' : 'iConnections profile', f.iconn_profile_url && platformKind(f.iconn_profile_url) ? platformLink(f.iconn_profile_url, f.iconn_profile_url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')) : web(f.iconn_profile_url)); }
    add('Website', web(f.website));
    add('LinkedIn', web(f.firm_linkedin));
    add('Email', mailLink(f.general_email));
    add('Phone', telLink(f.phone));
    add('Address', f.address);
    add('Other names', f.other_names);
    if (!f.iconn_status) { add('Notes', f.notes); if (f.read_on) add('Read on', fmtDate(f.read_on)); }
    if (kv.childNodes.length) box.appendChild(kv);
  }
  if (people.length) {
    // 4 Dec 2026 (mobile): a table on a wide screen, one card per person on a phone (resp-table + data-label); email
    // and phone are links; every column and the source are kept.
    const td = (label, v) => el('td', { 'data-label': label, class: v ? '' : 'empty' }, v || '');
    box.appendChild(el('table', { class: 'resp-table' },
      el('thead', null, el('tr', null, ['Name', 'Title', 'Email', 'Phone', 'LinkedIn', 'iConnections'].map(h => el('th', null, h)))),
      el('tbody', null, people.map(p => el('tr', { title: p.source ? 'Source: ' + p.source : '' },
        td('Name', p.contact_name || ''), td('Title', p.title || ''), td('Email', mailLink(p.email)),
        td('Phone', telLink(p.phone)), td('LinkedIn', web(p.linkedin)), td('iConnections', web(p.iconn_profile_url)))))));
    const srcs = [...new Set(people.map(p => p.source).filter(Boolean))];
    if (srcs.length) box.appendChild(el('div', { class: 'iconn-srcs' }, 'Source: ' + srcs.join('; ')));
  }
  return box;
}
function iconnBlock(m) {
  const wi = String((m && m.evidence && m.evidence.wi_investor_id) || '').trim();
  const holder = el('div');
  holder.appendChild(iconnSection(null, 'loading'));
  (async () => {
    let node;
    try {
      const d = await supaRpc('console_investor_iconn', { p_wi: wi || null, p_mandate: wi ? null : Number(m.id) });
      node = iconnSection(d);
    } catch (e) {
      // Before schema-30 is applied the function is not there yet.
      node = iconnSection(null, /console_investor_iconn|PGRST202|NO_SUPABASE|Could not find the function/i.test(String(e && e.message)) ? 'missing' : 'error');
    }
    clear(holder); holder.appendChild(node);
  })();
  return holder;
}

function taranisScorecard(m) {
  const st = critStatus(m);
  return TARANIS_CRITERIA.map((c, i) => ({
    wants: c.wants,
    has:   String(c.has(m) || '').trim() || (st[i] === 'yes' ? 'Yes' : ''),
    state: st[i] === 'yes' ? 'met' : st[i] === 'no' ? 'failed' : 'unknown',
    note:  st[i] === 'no' ? (i === 0 && newestIntentionNoLS(m) ? 'The newest intention no longer asks for long/short' : c.no) : null
  }));
}

const MARK = {
  met:     ['\u2713', 'var(--good)',   'Meets it'],
  soft:    ['\u2713', 'var(--signal)', 'Plausible, not proven'],
  failed:  ['\u2715', 'var(--bad)',    'Does not meet it'],
  unknown: ['\u2013', 'var(--ink-3)',  'The alert never said']
};

/* ------------------------------------------------------------------ tabs */

const TABS = [
  { id: 'today', archived: true, icon: '\u25CF', label: 'Today',        title: 'Today',
    sub: 'What arrived while you were away, and what is waiting on you.' },
  { id: 'opps',     icon: '\u25B8', label: 'Opportunities', title: 'Opportunities', group: 'wi',
    sub: 'The live pipeline. Filter by read and by approved rather than moving between queues.' },
  { id: 'approvals',icon: '\u2192', label: 'Approved',      title: 'Approved Opportunities', group: 'wi', sub2: true,
    sub: 'The ones a person has approved. A subset of Opportunities, not a separate list.' },
  // Empty for now (17 Nov 2026): the iConnections allocators under Opportunities, and their Approved subset.
  // Not the hidden 'iconn' export matcher further down, which stays as it is.
  { id: 'oppsiconn', icon: '⇄', label: 'iConnections', title: 'iConnections', group: 'wi', sub2: true,
    sub: 'Allocators from iConnections.' },
  // Empty for now (17 Nov 2026): directly under iConnections, at the same level.
  { id: 'preqin',   icon: '◈', label: 'Preqin',        title: 'Preqin', group: 'wi', sub2: true,
    sub: 'Allocators in the enriched file with an iConnections Preqin profile.' },
  // 30 Nov 2026: every allocator in the enriched file, read live; read only. Its own entry right after the
  // Opportunities group (Opportunities and its sub-tabs), at the same level: a holding place until scoring is decided.
  // 4 Dec 2026: the allocators are in Opportunities (mergeAllocators); the separate tab is out of the nav. The view
  // stays (go('allocators')) so nothing is lost; the upload is on the iConnections tab.
  { id: 'allocators', hidden: true, icon: '▦', label: 'Allocators', title: 'Allocators', group: 'wi',
    sub: 'Every allocator in the enriched file, read live. Filter by tier, Tech, Emerging and long/short.' },
  { id: 'rejected', icon: '\u25BD', label: 'Rejected',      title: 'Rejected', group: 'wi',
    sub: 'Screened out on two or more criteria. Kept so you can see what was turned away, and why.' },
  { id: 'hedgefunds', icon: '\u25C6', label: 'Hedge funds', title: 'Hedge funds in the alerts', group: 'wi',
    sub: 'Managers With Intelligence writes about: launches, new firms, hires, closures, performance. They raise money rather than place it, so they are kept out of Opportunities and listed here.' },
  { id: 'peers', icon: '◇', label: 'Taranis’s Peers', title: 'Taranis’s Peers', group: 'wi', sub2: true,
    sub: 'Hedge funds that compete with Taranis: strategy, size, performance and risk, as the peers workflow sends them. Kept apart from the alerts.' },
  { id: 'hfn',      icon: '\u25A4', label: 'HFA & FOC',     title: 'Hedge Fund Alert & Family Office Confidential', group: 'wi',
    sub: 'Filed by publication, each with a summary written beside it so you need not open the PDF.' },
  { id: 'validate', icon: '\u2713', label: 'To validate',   title: 'To validate', group: 'wi', sub2: true,
    sub: 'Investors read out of a report wait here. Nothing in this list reaches Opportunities, Find or Ask until you confirm it.' },
  { id: 'contacts', archived: true, icon: '\u25A0', label: 'Contacts',     title: 'Contacts',
    sub: 'The fundraising book. Who knows Taranis, when you last emailed, and what is owed.' },
  { id: 'notes', archived: true,    icon: '\u25A5', label: 'Notes',        title: 'Notes',
    sub: 'What was said, where, and with whom. Linked to the contact book when the person is in it.' },
  { id: 'email', archived: true,    icon: '\u2709', label: 'Email',        title: 'Email',
    sub: 'Draft to a contact, read it back, then send. Nothing leaves without you approving it.' },
  { id: 'inbox', archived: true,    icon: '\u25A4', label: 'Follow up',      title: 'Follow up',
    sub: 'Who is owed a reply and who has gone quiet, clients first. Every message is still here if you need it.' },
  { id: 'meetings', icon: '\u25D0', label: 'Meetings',      title: 'Meetings',
    sub: 'Book on Zoom, Teams or Google Meet. The link comes back on the row as soon as it is issued.' },
  { id: 'docs',     icon: '\u25AC', label: 'Documents',    title: 'Documents',
    sub: 'Upload a deck or report, and it is versioned, stored and announced to the team.' },
  { id: 'reports',  icon: '\u25F0', label: 'Weekly report',      title: 'Weekly report',
    sub: 'The Friday dashboard, read from the stored snapshot rather than a Telegram attachment.' },
  { id: 'network',  icon: '\u25CB', label: 'Network',      title: 'LinkedIn network',
    sub: 'The people on your opportunities whose LinkedIn profile we hold: open the person’s opportunity from their card.' },
  { id: 'search',   icon: '\u2315', label: 'Search', foot: true,
    title: 'Search',
    sub: 'Start typing a company \u2014 part of a word is enough \u2014 and see every mandate, contact, document and LinkedIn link we hold on it.' },
  { id: 'find',     icon: '\u2317', label: 'Find an investor',
    title: 'Find an investor',
    sub: 'Every screened mandate, narrowed by date, investor type, geography, asset class, strategy, ticket or outcome.' },
  { id: 'ask',      icon: '\u25C7', label: 'Ask',          title: 'Ask',
    sub: 'Anything you used to type into the bot. It queries before it answers.' },
  { id: 'tools',    icon: '\u25A3', label: 'Tools & CPs',  title: 'Tools & counterparties', foot: true,
    sub: 'Every tool, vendor and counterparty Taranis uses, and where each one stands.' },
  // Reached from the iConnections tab's toolbar (moved from Opportunities, 4 Dec 2026), not the nav.
  { id: 'iconn', hidden: true, icon: '\u21C4', label: 'iConnections', title: 'Match an iConnections export',
    sub: 'Which of your opportunities each allocator in the file matches, with duplicates and disagreements flagged. Read-only.' }
];

let current = 'opps';

function buildNav() {
  const list = $('navlist');
  clear(list);
  const GROUPS = { wi: 'With Intelligence' };
  let openGroup = null;
  for (const t of TABS) {
    if (t.archived || t.hidden) continue;
    // 7 Dec 2026: the group label and the indents are classes (not inline styles), so the phone layout can place them.
    if (t.group && t.group !== openGroup) {
      list.appendChild(el('p', { class: 'mono navgrp' }, GROUPS[t.group]));
      openGroup = t.group;
    } else if (!t.group) {
      openGroup = null;
    }
    const b = el('button', {
      class: 'navbtn' + (t.group ? (t.sub3 ? ' nav-l3' : t.sub2 ? ' nav-l2' : ' nav-l1') : '') + (t.foot ? ' nav-foot' : ''),
      type: 'button', 'data-tab': t.id,
      onclick: () => go(t.id)
    }, el('span', { class: 'ic' }, t.icon), el('span', null, t.label));
    list.appendChild(b);
  }
  paintCounts();
}

function paintCounts() {
  document.querySelectorAll('.navbtn').forEach(b => {
    const id = b.getAttribute('data-tab');
    b.querySelectorAll('.ct').forEach(x => x.remove());
    const n = counts[id];
    if (n > 0) b.appendChild(el('span', { class: 'ct' }, String(n)));
  });
}

// The page scrolls inside <main>, not the window (11 Nov 2026): every scroll reset or restore
// goes through mainScroller().
function mainScroller() { return document.querySelector('main') || document.scrollingElement; }
function scrollMainTo(top, smooth) {
  const m = mainScroller(); if (!m) return;
  try { m.scrollTo({ top: top, behavior: smooth ? 'smooth' : 'auto' }); } catch (_) { m.scrollTop = top; }
}
// Where each list was when a record was opened from it, so Back returns to the same place
// (the scroll offset and the card that was opened).
const LIST_POS = {};
function rememberListPos(view, id) {
  if (!view || view === 'mandate' || view === 'profile') return;
  const m = mainScroller();
  LIST_POS[view] = { top: m ? m.scrollTop : 0, id: id === undefined || id === null ? null : String(id) };
}
function restoreListPos(pos) {
  if (!pos) return;
  scrollMainTo(pos.top);
  // The list may have changed meanwhile (a verdict changed, new rows): then bring the card itself back into view.
  if (pos.id !== null) {
    // 4 Dec 2026: cards can be taller than the screen, so "center" would put a card's top out of view: bring the
    // card's top back to where it was (just below the top of the list) instead, once the layout has settled.
    const fix = () => {
      const card = document.querySelector('main [data-mid="' + String(pos.id).replace(/"/g, '') + '"]');
      const m = mainScroller();
      if (!card || !m) return;
      const r = card.getBoundingClientRect(), mr = m.getBoundingClientRect();
      if (r.top < mr.top || r.top > window.innerHeight) m.scrollTop += r.top - mr.top - 100;
    };
    fix();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fix);
  }
}
// Back from a record: the list it was opened from, where it was. Opportunities reuses the rows already
// loaded (unless a change made them stale), so the cards come back in the same order.
function goBack(view) {
  const pos = LIST_POS[view];
  if (view === 'opps' && OPPS_ROWS) oppsReuse = true;
  go(view, { restore: pos || null });
}

function go(id, opts) {
  opts = opts || {};
  const prev = current;
  current = id;
  const t = TABS.find(x => x.id === id);
  if (!t || !RENDER[id]) return go('opps', opts);
  document.querySelectorAll('.navbtn').forEach(b =>
    b.setAttribute('aria-current', b.getAttribute('data-tab') === id ? 'page' : 'false'));
  $('pg-title').textContent = t.title;
  $('pg-sub').textContent = t.sub;
  syncGrokLauncher(id);
  // A new view starts at the top; re-drawing the same view (a filter, a sort, a verdict change)
  // keeps its place; Back restores where the list was.
  stagePane((body) => RENDER[id](body), {
    onShown: () => { if (opts.restore) restoreListPos(opts.restore); else if (prev !== id) scrollMainTo(0); }
  });
}

/* Views never pass through an empty pane. A view renders into a hidden pane
   beside the visible one; every fill()/load() started inside it counts as
   pending, and when the last one has drawn, the new pane replaces the old in a
   single step. Until then the old content stays on screen, dimmed under a thin
   progress bar once the wait is noticeable (STAGE_SLOW_MS). A view that never
   settles is shown anyway after STAGE_MAX_MS, with whatever it has drawn. */
let STAGE = null;
const STAGE_SLOW_MS = 150, STAGE_MAX_MS = 10000;

// A one-shot step for the next pane to run once it is on screen (set by openMandate / openProfile).
let NEXT_ON_SHOWN = null;
function stagePane(build, opts) {
  const onShown = opts && typeof opts.onShown === 'function' ? opts.onShown : NEXT_ON_SHOWN;
  NEXT_ON_SHOWN = null;
  const old = $('pg-body');
  if (STAGE && !STAGE.done) STAGE.abandon();    // a newer view replaces one still loading
  if (!old.childNodes.length) busy(old);           // first view after sign-in: say so, never blank
  // The new pane takes the old one's classes but never its busy dimming: a view
  // abandoned mid-load leaves the old pane dimmed (pointer-events:none), and a
  // copy of that class would keep every later view dimmed and unclickable.
  const next = el('div', { class: old.className, style: 'display:none' });
  next.classList.remove('is-busy');
  old.parentNode.insertBefore(next, old.nextSibling);
  const st = { root: next, pending: 0, done: false };
  const slow = setTimeout(() => { if (!st.done) old.classList.add('is-busy'); }, STAGE_SLOW_MS);
  const cap = setTimeout(() => st.swap(), STAGE_MAX_MS);
  const stop = () => { st.done = true; clearTimeout(slow); clearTimeout(cap); if (STAGE === st) STAGE = null; };
  st.swap = () => {
    if (st.done) return;
    stop();
    old.removeAttribute('id');
    next.id = 'pg-body';
    next.style.display = '';
    next.classList.remove('is-busy');
    old.remove();
    if (onShown) { try { onShown(); } catch (_) {} }
  };
  st.abandon = () => { stop(); next.remove(); old.classList.remove('is-busy'); };
  STAGE = st;
  st.pending++;
  let ret;
  try { ret = build(next); }
  catch (e) { settleStage(st); throw e; }
  if (ret && typeof ret.then === 'function') ret.then(() => settleStage(st), () => settleStage(st));
  else settleStage(st);
  return ret;
}

// The stage a node is being built in, if it is still waiting to be shown.
function stageOf(node) {
  return STAGE && !STAGE.done && STAGE.root.contains(node) ? STAGE : null;
}
function settleStage(st) {
  if (--st.pending > 0) return;
  // A draw can start another fetch; give it a tick to register before showing.
  Promise.resolve().then(() => { if (st.pending === 0) st.swap(); });
}

// Reloading a list in place: keep what is on screen, dimmed, until fill()
// replaces it. An empty container says Loading instead.
function busy(node) {
  if (node.childNodes.length) { node.classList.add('is-busy'); return; }
  node.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px' }, 'Loading\u2026'));
}

const RFSH_CSS = `
.rfsh{float:right;display:inline-flex;align-items:center;gap:7px;font-family:inherit;font-size:12.5px;
  color:var(--ink-2);background:var(--card);border:1px solid var(--rule);border-radius:8px;
  padding:7px 12px;cursor:pointer;margin:2px 0 0 12px}
.rfsh:hover{border-color:var(--accent);color:var(--accent)}
.rfsh:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.rfsh[disabled]{opacity:.6;cursor:default}
.rfsh .ic{font-size:15px;line-height:1;display:inline-block}
.rfsh.spin .ic{animation:rfspin .65s linear}
@keyframes rfspin{to{transform:rotate(360deg)}}
@media (max-width:640px){.rfsh .lb{display:none}.rfsh{padding:8px}}
`;

/* Grok Bot launcher (7 Dec 2026, approved). A compact "Ask Grok Bot" button in the page header of the listed tabs opens a side
   panel (a bottom sheet on phones) without leaving the page. It uses the existing, supported channel only: the question is
   filed through Supabase (console_grok_ask, the person's sign-in) and Grok Bot picks it up through its n8n gateway
   (ask_todo) and answers there (ask_answer); the app polls (console_grok_answers). No Grok API, key, webhook or bot id is in
   the app. The context sent is the tab's name only, no investor data from the page. The Ask tab is unchanged. */
const GROK_TABS = ['opps', 'approvals', 'oppsiconn', 'preqin', 'hedgefunds', 'peers', 'find'];
function syncGrokLauncher(id) {
  const title = $('pg-title'); if (!title) return;
  const head = title.parentElement || title;
  let btn = $('grok-launch');
  if (!btn) {
    btn = el('button', { id: 'grok-launch', class: 'rfsh grok-launch', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
      title: 'Ask Grok Bot a research question without leaving this page', onclick: () => openGrokPanel() },
      el('span', { class: 'ic', 'aria-hidden': 'true' }, grokMark('s')), el('span', { class: 'lb' }, 'Ask Grok Bot'));
    btn.setAttribute('aria-label', 'Ask Grok Bot');
    const r = $('rfsh');
    head.insertBefore(btn, r ? r.nextSibling : head.firstChild);
  }
  btn.hidden = !GROK_TABS.includes(id) && !askGrokUnread().length;
  if (!GROK_TABS.includes(id)) closeGrokPanel(false);
  paintGrokBadge();
}
function closeGrokPanel(restoreFocus) {
  const p = $('grok-panel'); if (!p) return;
  p.remove();
  const b = $('grok-launch'); if (b) { b.setAttribute('aria-expanded', 'false'); if (restoreFocus !== false && !b.hidden) b.focus(); }
  paintGrokBadge();
}
// opts.focusId (7 Dec 2026): opened from the answer pop-up; scroll to that answer and mark it briefly.
function grokFocusAnswer(id) {
  const p = $('grok-panel'); if (!p || !id) return;
  const sel = '.grok-bub[data-req="' + String(id).replace(/[^0-9]/g, '') + '"]';
  const seek = () => { const bub = p.querySelector(sel); if (!bub) return; bub.scrollIntoView({ block: 'nearest' });
    bub.classList.add('grok-hit'); setTimeout(() => bub.classList.remove('grok-hit'), 2600); };
  seek(); setTimeout(seek, 1200);
}
// New answers to questions asked on the Ask page: one line in the panel that opens them in their Ask conversation.
function grokAskLine(panel) {
  const old = panel.querySelector('.grok-askline'); if (old) old.remove();
  const askU = askGrokUnread().filter(u => grokIsAsk(u));
  if (!askU.length) return;
  const last = askU[askU.length - 1];
  const line = el('p', { class: 'grok-askline' }, askU.length === 1 ? 'A new answer to a question you asked on the Ask page. ' : askU.length + ' new answers to questions you asked on the Ask page. ',
    el('button', { type: 'button', class: 'grok-sys-btn', onclick: () => openGrokAnswer(last.id) }, 'Open in Ask'));
  const log = panel.querySelector('.grok-log');
  log.parentNode.insertBefore(line, log);
}
function openGrokPanel(opts) {
  // 9 Dec 2026: the panel shows the answers itself, so the pop-up announcing them closes (it stayed on screen before).
  { const pop = $('grok-pop'); if (pop) pop.remove(); }
  if ($('grok-panel')) {
    const p = $('grok-panel');
    // Answers that arrived since the panel was opened are added to it, then the count clears.
    const shown = new Set([...p.querySelectorAll('.grok-bub[data-req]')].map(x => x.getAttribute('data-req')));
    const all = askGrokUnread(), unread = all.filter(u => !grokIsAsk(u)), log = p.querySelector('.grok-log');
    for (const u of unread) if (!shown.has(String(u.id))) { const e = log.querySelector('.grok-empty'); if (e) e.remove(); askGrokBot(log, u.q, '', u.id, { noDb: true }); }
    const fid = opts && opts.focusId && String(opts.focusId).replace(/[^0-9]/g, '');
    if (fid && !shown.has(fid) && !unread.some(u => String(u.id) === fid)) { const e = log.querySelector('.grok-empty'); if (e) e.remove(); askGrokBot(log, 'Your Grok Bot question (request ' + fid + ')', '', fid, { noDb: true }); }
    if (unread.length) setAskGrokUnread(all.filter(u => grokIsAsk(u)));
    grokAskLine(p);
    if (opts && opts.focusId) grokFocusAnswer(opts.focusId); else { const ta = p.querySelector('textarea'); if (ta) ta.focus(); }
    return;
  }
  const t = TABS.find(x => x.id === current) || {};
  const log = el('div', { class: 'grok-log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Grok Bot answers' });
  const ta = el('textarea', { class: 'grok-in', rows: '3', maxlength: '2000', 'aria-label': 'Your question for Grok Bot',
    placeholder: 'e.g. Has this allocator changed its hedge fund plans this year?' });
  const send = el('button', { type: 'button', class: 'cbox-btn primary grok-send' }, 'Send to Grok Bot');
  // 8 Dec 2026: a short intro; where the question is asked from is the same source icon the answers carry.
  const here = grokSource('[Asked from the Taranis app, ' + (t.title || 'Taranis') + ' tab] ').src;
  const note = el('p', { class: 'grok-note' }, 'Researches outside the Taranis database and answers with sources. Answers can take a few minutes; '
    + 'you can close this panel and keep working.');
  const from = el('p', { class: 'grok-from' }, grokSrcIcon(here.key), el('span', null, 'Asking from ', el('b', null, here.label)));
  const empty = el('div', { class: 'grok-empty' }, grokMark('l'), el('p', null, 'No question yet.'), el('p', { class: 'grok-empty-sub' }, 'Ask Grok Bot about an allocator, a market or a person; it researches the web and cites its sources.'));
  const panel = el('aside', { id: 'grok-panel', class: 'grok-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'grok-panel-h' },
    el('div', { class: 'grok-panel-head' }, el('h2', { id: 'grok-panel-h' }, grokMark('l'), el('span', null, 'Ask Grok Bot')),
      el('button', { type: 'button', class: 'grok-x', 'aria-label': 'Close the Grok Bot panel', onclick: () => closeGrokPanel() }, '×')),
    note, log, el('div', { class: 'grok-compose' }, ta, el('div', { class: 'grok-compose-row' }, from, send)),
    // 7 Dec 2026 (user): Grok Bot's scheduled check (grok-todo), so people know when to expect an answer.
    el('p', { class: 'grok-sched' }, 'Grok checks every 5 minutes, Monday–Friday 08:00–20:00 Cairo time.'),
    grokSysLine());
  const submit = () => {
    const q = ta.value.trim();
    if (q.length < 3) { ta.focus(); return; }
    if (empty.isConnected) empty.remove();
    // 8 Dec 2026: the question shows once, as the "Your question" card of its conversation.
    // The tab's name travels with the question so the answering bot knows where it was asked; nothing else from the page.
    askGrokBot(log, '[Asked from the Taranis app, ' + (t.title || 'Taranis') + ' tab] ' + q, '', null, { noDb: true });
    ta.value = '';
  };
  send.addEventListener('click', submit);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeGrokPanel(); } });
  document.body.appendChild(panel);
  // Answers that arrived while the panel was closed first (then cleared), then questions still waiting.
  // 7 Dec 2026: only questions asked in this panel; answers to questions asked on the Ask page open there (grokAskLine).
  const allUnread = askGrokUnread(), unread = allUnread.filter(u => !grokIsAsk(u));
  for (const u of unread) askGrokBot(log, u.q, '', u.id, { noDb: true });
  if (unread.length) setAskGrokUnread(allUnread.filter(u => grokIsAsk(u)));
  const pend = askGrokPending().filter(p => !grokIsAsk(p));
  for (const p of pend) askGrokBot(log, p.q, '', p.id, { noDb: true });
  grokAskLine(panel);
  // Opened for one answer that this browser has not listed (a notification clicked after Taranis was closed): load it.
  // console_grok_answers returns only the signed-in person's own questions.
  const fid = opts && opts.focusId && String(opts.focusId).replace(/[^0-9]/g, '');
  if (fid && ![...unread, ...pend].some(x => String(x.id) === fid)) askGrokBot(log, 'Your Grok Bot question (request ' + fid + ')', '', fid, { noDb: true });
  else if (!unread.length && !pend.length) log.appendChild(empty);
  const b = $('grok-launch'); if (b) b.setAttribute('aria-expanded', 'true');
  if (opts && opts.focusId) grokFocusAnswer(opts.focusId); else ta.focus();
}

function mountRefresh() {
  if ($('rfsh')) return;
  const title = $('pg-title');
  if (!title) return;
  const head = title.parentElement || title;
  if (!$('rfsh-css')) document.head.appendChild(el('style', { id: 'rfsh-css' }, RFSH_CSS));
  const btn = el('button', { id: 'rfsh', class: 'rfsh', type: 'button',
    title: 'Refresh this view', 'aria-label': 'Refresh this view', onclick: doRefresh },
    el('span', { class: 'ic' }, '\u21BB'), el('span', { class: 'lb' }, 'Refresh'));
  head.insertBefore(btn, head.firstChild);
}

async function doRefresh() {
  const btn = $('rfsh');
  if (btn) { btn.classList.add('spin'); btn.setAttribute('disabled', ''); }
  try { if (!DEMO) await poll(); } catch (_) { /* counts are best-effort */ }
  try { if (RENDER[current]) go(current); } catch (_) { /* leave the view as it is */ }
  setTimeout(() => { const b = $('rfsh'); if (b) { b.classList.remove('spin'); b.removeAttribute('disabled'); } }, 650);
}

/* ------------------------------------------------------- entry component */
/* ---------- Match card (ported from the WI analysis page) ---------- */

/* EDIT 3 — criteria constants redefined to the new mandate. */
// The three scored criteria. Geography and openness to emerging managers are
// context (contextLines): shown on every card, never a fail, never counted.
// The three points scored (4 Nov 2026): buying hedge funds is no longer one of
// them (every allocator in Opportunities does); it stays the hard rule that
// sends an allocator whose asset classes exclude hedge funds to Rejected
// (hedgeStatus). Space replaces it.
const MATCH_CRITERIA = ['Long/short or quant', 'Technology focus', 'Space'];

const GEO_NAMES = { GB: 'United Kingdom', UK: 'United Kingdom', CH: 'Switzerland', US: 'United States' };
function geoText(m) {
  const city = String(m.investor_city || '').trim();
  const c = String(m.investor_country || '').trim();
  const name = countryName(c);
  if (city && name) return city.toLowerCase() === name.toLowerCase() ? name : city + ', ' + name;
  if (name) return name;
  return city || 'not stated';
}
function emergingText(m) {
  const e = emergingOf(m);
  if (e === 'unknown') { const c = focusCheckOf(m, 'emerging'); if (c) return focusCheckLabel(c); }
  return EMERGING_LABEL[e];
}
// A field Grok looked for on With Intelligence and did not find (schema-26:
// focus_checks {tech|emerging: {result, note, at, by}}), on the card's row or any
// alert it folds. result not_stated, or private_markets_only (emerging managers
// mentioned for private equity / private debt only, which does not count).
function focusCheckOf(m, key) {
  const all = [m].concat(Array.isArray(m && m._intentions) ? m._intentions : []);
  for (const x of all) {
    const fc = x && x.focus_checks;
    if (fc && typeof fc === 'object' && fc[key] && fc[key].result) return fc[key];
  }
  return null;
}
// The evidence behind a Technology ✓, for the hover on the card (11 Nov 2026): the
// stored note (a person's choice, or the quote from the With Intelligence profile),
// on the card's row or any alert it folds; else the alert text that says it.
function techEvidenceOf(m) {
  const all = [m].concat(Array.isArray(m && m._intentions) ? m._intentions : []);
  for (const x of all) {
    const sig = String((x && x.tech_signal) || '').trim();
    if (sig && x.is_tech_investor === true) return sig.replace(/^With Intelligence profile \((Grok|theme line|Central Bot)\): /, 'With Intelligence profile: ');
  }
  return 'From the alert or mandate text (no quote stored)';
}
function focusCheckLabel(c) {
  return c.result === 'private_markets_only' ? 'Only for private markets (checked)'
    : c.result === 'stated_other_currency' ? 'Stated in another currency (checked)' : 'Not stated (checked)';
}
function focusCheckTitle(c) {
  return 'Checked on With Intelligence' + (c.at ? ' on ' + String(c.at).slice(0, 10) : '')
    + (c.by ? ' by ' + c.by : '') + (c.note ? ': ' + c.note : '');
}
function contextLines(m) {
  return [['Geography', geoText(m)], ['Emerging managers', emergingText(m)]];
}

// The text a mandate's fit is actually described in (same fields the SQL/WI 01 read).
// The rule scores the investor's own fields only. A report row's evidence also
// keeps the PDF passage it was read from and the report's title; both stay
// stored for people to read, but the passage runs on into other firms' stories
// and a title such as "Qizune Funds in Hot Water" is about nobody, so neither is
// scored. Same rule as WI 01 and HFN 02. WI's profile summary (wi_summary) is
// background on the firm, not this mandate, so it is shown but never scored.
// The With Intelligence data attached by the profile reads (11 Nov 2026) is shown, not scored either:
// the industry tag list (wi_industries; "Technology" there is not a technology focus), the stored
// intentions (wi_intentions; the newest one is the row's own intention text), the themes line
// (wi_themes_line; it already decided Tech / Space through the fields) and the discovery record
// (discovery; its "via fund" names, e.g. "... Long Short Fund", are not the investor's mandate).
const EVIDENCE_NOT_SCORED = ['passage', 'from_report', 'page', 'wi_summary', 'wi_industries', 'wi_intentions', 'wi_themes_line', 'discovery',
  'equity_not_long_short', 'equity_long_short', 'equity_review_only', 'tech_hf_intention', 'tech_quote_older', 'tech_not_hf_intention', 'no_matching_strategy',
  'wi_summary_equity_hedge'];
// "does not state hedge fund appetite" is silence, not a hedge-fund signal.
const RE_NO_APPETITE = /(does not state|doesn't state|no) hedge.fund appetite( stated)?|hedge.fund appetite (is )?not stated/g;
function evidenceText(ev) {
  let x = ev;
  for (let i = 0; i < 2 && typeof x === 'string'; i++) {
    try { x = JSON.parse(x); } catch (_) { return String(ev); }
  }
  if (!x || typeof x !== 'object' || Array.isArray(x)) return JSON.stringify(x || {});
  const own = {};
  for (const k of Object.keys(x)) if (EVIDENCE_NOT_SCORED.indexOf(k) < 0) own[k] = x[k];
  return JSON.stringify(own);
}
// Strategy tags are read as words ("equity_long_short" -> "equity long short",
// stratWords below), so a tag says long/short however With Intelligence spells it.
function sigText(m) {
  return [m.intention_summary, m.requirements_raw, m.appetite_raw, evidenceText(m.evidence),
    JSON.stringify(stratWords(m)), JSON.stringify(jsonArr(m.asset_classes)),
    m.investor_type].join(' ').toLowerCase().replace(RE_NO_APPETITE, ' ');
}
// What the mandate itself says, for the CTA / macro / market-neutral test: its
// own text, and its strategy tags only when there are 3 or fewer (the same
// threshold isStrong uses). A long tag list is the investor's whole With
// Intelligence menu, so one "cta" or "global macro" among many does not make
// the mandate a macro or CTA mandate (decided 9 Nov 2026).
function mandateText(m) {
  const w = stratWords(m);
  return [m.intention_summary, m.requirements_raw, m.appetite_raw, evidenceText(m.evidence),
    w.length <= 3 ? JSON.stringify(w) : ''].join(' ').toLowerCase().replace(RE_NO_APPETITE, ' ');
}
const RE_HEDGE = /hedge|alternative|absolute return|liquid alt/;
// Hedge-fund eligibility (2 Dec 2026, decided by the user). Asset classes stated without hedge funds reject a row
// only when nothing else qualifies it: a confirmed hf_evidence (an audited record, e.g. the 5 Nov 2026 audit) or
// hedge-fund wording in the alert / the row's own text establishes eligibility. Same rule as WI 01; the database
// guards never reject on asset classes.
const REJ_ASSET = 'Asset classes do not include hedge funds and no qualifying evidence of hedge-fund investing was found.';
function hfEligibleByEvidence(m, t) {
  return String((m && m.hf_evidence) || '') === 'confirmed' || RE_HEDGE.test(t === undefined ? sigText(m) : t);
}
function assetsExcludeHf(m, t) {
  const a = jsonArr(m.asset_classes).map(x => String(x).toLowerCase());
  return a.length > 0 && !RE_HEDGE.test(a.join(' ')) && !hfEligibleByEvidence(m, t);
}
// "equity long" is the start of "equity long/short" or "equity long-short",
// never of "equity long-only" (the opposite); "quant" is a word, not the start
// of "quantitative easing". Same rule as WI 01.
const RE_STRONG = /long short|long\/short|long-short|l\/s|equity hedge|equity long(?![ -]?only)|\bquant(?!itative (?:easing|tightening|analysis|due diligence|screening|assessment|review|research))|systematic/;
// "systematic" alone is not long/short or quant: "systematic trend following"
// is a CTA. It only counts when the text has no CTA, macro or market-neutral
// wording. A strong word inside a refusal ("avoiding any systematic or quant
// strategies") is dropped before matching. Same rule as WI 01.
const RE_STRONG_CORE = /long short|long\/short|long-short|l\/s|equity hedge|equity long(?![ -]?only)|\bquant(?!itative (?:easing|tightening|analysis|due diligence|screening|assessment|review|research))/;
const RE_NEGATED = /(avoid[a-z]*|exclud[a-z]*|without|\bnot\b|\bno\b)\s[^.;,]{0,40}(systematic|quant[a-z]*|long.?short|l\/s)/g;
// Technology as whole words, so biotech, techniques and technician do not
// count. Before matching, the text loses any clause that turns tech away
// ("avoid funds overly exposed to software and technology", "low on
// software/tech", "excluding ... fintech") and plan or company names
// ("Information Technology Industry", "Qipoge Tech Foundation"). Plain
// "technologies" is nearly always a firm's name (Raytheon Technologies,
// Mcube Investment Technologies), so it only counts as "emerging/innovative/...
// technologies". Same rule as WI 01 and the gateway's technology topic.
const RE_TECH = /\b(?:tech|technology|software|semiconductors?|tmt|internet|saas|fintech)\b/;
// A tech word inside a clause that turns it away does not count. The clause
// runs to the end of the sentence ("excluding energy, tobacco and technology"
// is one list), but stops at a comma that opens a positive clause
// ("excluding tobacco, focus on technology"; "..., and instead looks for
// essential software"). Same rule as WI 01.
const RE_TECH_OFF = /\b(?:avoid[a-z]*|exclud[a-z]*|low on|away from|otherwise be)\b(?:(?!,\s*(?:and\s+)?(?:instead|but|while|whereas|rather|focus\w*|prefer\w*|seek\w*|look\w*|interest\w*|keen|target\w*|want\w*|lik\w*)\b)[^.;])*/g;
const RE_TECH_NAME = /\b(?:information )?technology industry\b|\b[a-z]+ tech (?:foundation|university)\b/g;
const RE_TECH_PLURAL = /\b(?:emerging|innovative|new|disruptive|digital|climate|clean|financial|advanced) technologies\b/g;
// A With Intelligence "investment themes" line ("The investor's primary investment themes over
// the next 12-18 months include artificial intelligence, ...") names technology themes that are
// not tech words: AI, machine learning, data, digital infrastructure, blockchain, cybersecurity,
// deep tech (decided 11 Nov 2026). Only in that sentence form, so a consultant's "caution over
// AI-driven investment themes" does not count. Same rule as WI 01.
const RE_THEME_TECH = /\b(?:investment )?themes?\b[^.;]{0,40}?\b(?:over|for|include[sd]?|focus(?:es|ed)? on|are|is)\b[^.;]*?\b(?:artificial intelligence|ai|machine learning|data|digital infrastructure|blockchain|cyber ?security|deep tech)\b/i;
function isTech(t) {
  const u = String(t).replace(/_/g, ' ').replace(RE_TECH_OFF, ' ');
  return RE_TECH.test(u.replace(RE_TECH_NAME, ' ').replace(RE_TECH_PLURAL, ' technology ')) || RE_THEME_TECH.test(u);
}

// Technology, as the score reads it. A person's Tech choice (the dropdown on
// Opportunities and Rejected: is_tech_investor, with tech_signal saying who
// set it) decides. Otherwise the text does, or the enrichment's evidence-based
// is_tech_investor = true (schema-13).
const TECH_BY_PERSON = /^Set by a person/;
function techSetByPerson(m) { return TECH_BY_PERSON.test(String((m && m.tech_signal) || '')); }
// Technology backed by a With Intelligence quote (saved by Grok from the profile)
// or set by a person: the only technology that can make a match (11 Nov 2026).
// Grok's profile quote, or a With Intelligence "investment themes" line (11 Nov 2026).
// 4 Dec 2026: "(Central Bot)" = a quote the Central Bot verified on the live profile (stage-3 enrichment, approved).
const TECH_QUOTE = /^With Intelligence profile \((Grok|theme line|Central Bot)\): "/;
// A match whose technology is in the alert text only ranks at the bottom of Matched (11 Nov 2026).
// 2 Dec 2026: technology from the alert text counts in full, so there is no "low match" any more.
function lowMatch(m) { return false; }
// Technology confirmed on the With Intelligence profile itself (4 Dec 2026), the fourth step of techOf():
//   - the database's list flag evidence.wi_profile_tech (schema-37: the stored tech quote is found word for word in
//     the stored profile summary / intentions / themes line), or, on a full row, the same check made here.
// It only confirms technology already stated (is_tech_investor true): it never adds Technology to a score.
// Industry tags are not a technology focus (EVIDENCE_NOT_SCORED).
function techFromProfile(m) {
  if (!m) return false;
  const ev = evidenceObj(m);
  if (ev.wi_profile_tech === true) return true;
  // 4 Dec 2026 (audit): the profile's industry tags are NOT a technology focus (EVIDENCE_NOT_SCORED, decided
  // 11 Nov 2026), so they never confirm or add Technology; only a quote that is the profile's own does.
  const prof =[ev.wi_summary, ev.wi_themes_line, JSON.stringify(ev.wi_intentions || '')].filter(Boolean).join(' ');
  if (!prof || m.is_tech_investor !== true) return false;
  const q = String(m.tech_signal || '').replace(TECH_QUOTE, '').replace(/^\([^)]*\)\s*\|?\s*/, '').replace(/["“”]$/, '').trim();
  const norm = (s) => String(s).toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ');
  // The tech judgement is the enrichment's (is_tech_investor true); this only checks the quote is the profile's own.
  return q.length >= 25 && norm(prof).includes(norm(q.slice(0, 60)));
}
function techQuoted(m) {
  if (!m) return false;
  if (techSetByPerson(m)) return m.is_tech_investor === true;
  return (m.is_tech_investor === true && TECH_QUOTE.test(String(m.tech_signal || ''))) || techFromProfile(m);
}
// Technology that counts but comes from the alert text only (4 Dec 2026): scores in full (0.45, no cap), the card
// says so, a person can confirm it, and such cards sort below confirmed technology within their verdict.
function techAlertOnly(m) { return !!m && techOf(m) && !techQuoted(m) && !techSetByPerson(m); }
// The card's view: alert-text-only unless another alert folded into the card has confirmed technology. The note and
// the sort both read this, so a card that shows the note always sorts with the alert-only cards.
// The three Taranis criteria as the cards and the detail page show them (4 Dec 2026), in the Allocators card style:
// The three criteria: Long/Short (long/short or quant: the same criterion that scores 40), Tech (technology, 45),
// Emerging Managers (open to emerging managers, 10). Space (5) is a scoring part, not one of the three. Until
// 4 Dec 2026 the first was labelled "Strong", a name left from the allocator file's tiers; it was never a separate
// criterion, so it now carries the criterion's own name everywhere.
const CRIT3 = [['Long/Short', 't1', 'Long/short or quant strategy'], ['Tech', 't2', 'Technology focus'], ['Emerging Managers', 't3', 'Open to emerging managers']];
function crit3Of(m) {
  if (!m) return [false, false, false];
  if (m._alloc && m._allocScore) return [!!m._allocScore.L, !!m._allocScore.T, !!m._allocScore.E];
  const c = critOf(m);
  return [!!c[0], !!c[1], emergingOf(m) === 'yes'];
}
const crit3Count = (m) => crit3Of(m).filter(Boolean).length;
// Yes / No / Not stated for each of the three (the same values the score uses).
function crit3State(m) {
  const v = crit3Of(m);
  return v.map((on, i) => {
    if (on) return 'yes';
    if (m && m._alloc) { const a = m._alloc; const raw = i === 0 ? lsNote(a).k : yn(i === 1 ? a.tech : a.emerging); return raw === 'no' ? 'no' : 'unknown'; }
    const st = i === 2 ? emergingOf(m) : ((critStatus(m) || [])[i] || 'unknown');
    return st === 'no' ? 'no' : 'unknown';
  });
}
function criteriaPills(m) {
  ensureAllocCss();
  const v = crit3Of(m), st = crit3State(m);
  const box = el('div', { class: 'crit3', title: v.filter(Boolean).length + ' of the 3 Taranis criteria met' });
  CRIT3.forEach(([label, cls, what], i) => box.appendChild(el('span',
    { class: 'alc-tier ' + (v[i] ? cls : 'off'), title: what + ': ' + (st[i] === 'yes' ? 'yes' : st[i] === 'no' ? 'no' : 'not stated') },
    (st[i] === 'yes' ? '✓ ' : st[i] === 'no' ? '✗ ' : '') + label + (st[i] === 'unknown' ? ' · not stated' : ''))));
  box.appendChild(el('span', { class: 'crit3-n' }, v.filter(Boolean).length + '/3'));
  return box;
}
function cardTechAlertOnly(m) {
  // An allocator from the file: its Tech column is the enrichment's reading, confirmed only by a profile quote.
  if (m && m._alloc) return !!(m._allocScore && m._allocScore.T && !m._allocScore.techProfile);
  return techAlertOnly(m) && !(Array.isArray(m && m._intentions) && m._intentions.some((x) => x !== m && techOf(x) && !techAlertOnly(x)));
}
const TECH_ALERT_NOTE = 'Tech signal from alert text only — profile not yet confirmed.';
// Tech evidence tier (12 Nov 2026), for "best match first" and the card's Tech line. Strongest first:
//   1 stated: a hedge fund intention on the With Intelligence profile names a tech theme
//     (evidence.tech_hf_intention, read from the stored profile intentions), or the profile
//     states a technology / AI interest directly (Grok's quote that is not a themes line),
//     or a person set Tech to yes;
//   2 themes: only a general "primary investment themes" line names a tech theme;
//   3 alert text: technology from the alert text only (the low match);
//   4 none.
// Read from the quote already stored (tech_signal); the best tier across the card's alerts counts.
// Ordering only: no verdict or score depends on it.
const RE_THEMES_LINE = /\binvestment themes?\b|\bprimary themes?\b|\bthemes? (?:over|for|include|focus)/i;
function techHfIntention(x) { return x ? String(evidenceObj(x).tech_hf_intention || '') : ''; }
function techTierOfRow(x) {
  if (!x) return 4;
  const sig = String(x.tech_signal || '');
  if (techSetByPerson(x)) return x.is_tech_investor === true ? 1 : 4;
  const quoted = x.is_tech_investor === true && TECH_QUOTE.test(sig);
  // Technology from the alert text only stays a low match (tier 3), whatever else is stored.
  // 4 Dec 2026: confirmed on the With Intelligence profile without the quote prefix (techFromProfile): tier 2.
  if (!quoted) return techFromProfile(x) ? 2 : techOf(x) ? 3 : 4;
  if (techHfIntention(x)) return 1;
  // Checked on the live profile (12 Nov 2026): the tech statement is not in a hedge fund intention.
  if (evidenceObj(x).tech_not_hf_intention) return 2;
  // A stated quote (Grok's or the Central Bot's, not a themes line) is tier 1; a themes line is tier 2.
  const stated = /^With Intelligence profile \((Grok|Central Bot)\): "/.exec(sig);
  return stated && !RE_THEMES_LINE.test(sig.slice(stated[0].length)) ? 1 : 2;
}
// Not cached: a Tech choice changes tech_signal on the row in place, and this is cheap.
function techTier(m) {
  if (!m || typeof m !== 'object') return 4;
  let best = techTierOfRow(m);
  for (const x of (Array.isArray(m._intentions) ? m._intentions : [])) best = Math.min(best, techTierOfRow(x));
  return best;
}

/* Investment intention (4 Dec 2026): how strongly an allocator's own words match what Taranis looks for, in the
   user's priority order: 1 Long/Short Equity as a primary strategy, 2 AI as a primary theme, 3 Financial Technology
   as a primary theme, 4 technology-focused investing. It orders records that are equal on criteria met, verdict and
   fit score (the approved hierarchy comes first) and is what the card's "Primary strategy / themes / Technology
   focus" line shows. Display and order only:
   it never changes a score or a verdict.
   Each priority gets one level, from what the record actually says (nothing is inferred):
     primary    - stated as the mandate's own aim: in its intention / requirements text as what it seeks or invests in,
                  among its own few (<= 3) strategy tags, or inside a line With Intelligence labels "primary / key /
                  main ... themes"; for technology, a stated technology interest (techTier 1);
     secondary  - mentioned as one option among others ("other opportunities such as ... are considered", "also"),
                  in a long strategy menu, in an older stored intention, or (technology) a themes line (techTier 2);
     incidental - only in passing: operational use ("using AI for ..."), a redemption or reduction, or (technology)
                  the alert text alone (techTier 3);
     none       - not mentioned.
   Sources read (all on the list row and the full row alike): intention_summary, requirements_raw, appetite_raw,
   strategy tags, the stored profile quote (tech_signal), the With Intelligence themes line and stored intentions.
   The profile summary (wi_summary) and industry tags are never read here (EVIDENCE_NOT_SCORED).
   Rank: primary L/S 8, AI 4, FinTech 2, Technology 1 (so a primary L/S outranks any mix of the other three);
   secondary counts a quarter (2, 1, 0.5, 0.25); incidental and none 0. Sum = intentRank. */
const RE_I_LS = /\blong[\s\/-]*short equit(?:y|ies)\b|\bequity long[\s\/-]*short\b|\bequity l\/s\b|\bl\/s equit(?:y|ies)\b|\bequity hedge\b/i;
// "AI" only in capitals (not "ai" inside other words), any case for the spelled-out forms; "AI-driven tools" and the
// like describe how a firm works, not what it invests in.
const RE_I_AI = { test: (s) => /\bartificial intelligence\b|\bmachine learning\b|\bgenerative ai\b/i.test(String(s))
  || /\bA\.?I\b(?![-\s]?(?:driven|enabled|powered|based|tools?)\b)/.test(String(s)) };
const RE_I_FIN = /\bfin[-\s]?tech\b|\bfinancial technolog(?:y|ies)\b/i;
const RE_I_PRIMARY_LINE = /\b(?:primary|key|main|core|principal)\b[^.;]{0,40}\b(?:themes?|focus|strateg(?:y|ies))\b/i;
const RE_I_SEEK = /\b(?:seek(?:s|ing)?|look(?:s|ing)? (?:for|to)|invest(?:s|ing)? in|allocat\w* to|focus(?:es|ed|ing)? on|target(?:s|ing)?|plans? to (?:invest|allocate|commit)|commit\w* to|wants?|interested in|searching for|eyeing|prefers?|favou?rs?)\b/i;
const RE_I_SECONDARY = /\b(?:other opportunities|also (?:consider|look|open)|(?:are|is|be) considered|as well as|alongside|opportunistic(?:ally)?|among others|may also|could also)\b/i;
const RE_I_INCIDENTAL = /\b(?:redeem\w*|redemption|exit\w*|dropped|terminat\w*|reduc\w* (?:beta|exposure|its)|cut(?:ting)? back|using (?:ai|artificial intelligence|technology) (?:for|to|in))\b/i;
// 6 Dec 2026 (Albacore): a theme named after restrictive wording ("Avoids excessive sector concentration,
// particularly in IT and AI") is a restriction, not an interest: level 'restricted'. It never counts toward the
// intention rank and is shown in red; it is not a rejection and changes no score.
const RE_I_RESTRICT = /\b(?:avoid\w*|underweight\w*|limit(?:s|ed|ing)?|restrict\w*|cautious|wary|not interested|exclud\w*|steer\w* clear|away from|reduc\w* (?:exposure|allocation)|concentration limits?)\b/i;
const I_LEVEL = { none: 0, restricted: 0.5, incidental: 1, secondary: 2, primary: 3 };
// The restrictive clause of a sentence that names the theme after the restriction ("Avoids ... IT and AI"), or null.
function restrictClause(s, re) {
  const m = RE_I_RESTRICT.exec(s);
  if (!m) return null;
  const after = s.slice(m.index).split(/,\s*(?:and\s+)?(?:instead|but|while|whereas|rather)\b/i)[0];
  return re.test(after) ? after.trim() : null;
}
const I_WEIGHT = { ls: 8, ai: 4, fin: 2, tech: 1 };
// The allocator across platforms (schema-42, 6 Dec 2026): With Intelligence, iConnections, Preqin (as shown in
// iConnections' External Allocators) and Taranis research, one column each, every value with its source. Where two
// sources give different AUM, emerging-manager, ticket or strategy values both are kept and the row is flagged; none
// is chosen silently. Loaded on the record page only.
const PF_PLATFORMS = ['With Intelligence', 'iConnections', 'Preqin', 'Taranis research'];
const PF_COMPARE = /^(AUM \/ portfolio|Emerging managers|Ticket size|Strategies|Hedge fund allocation)$/;
function platformFactsBlock(full) {
  const wi = String((evidenceObj(full) || {}).wi_investor_id || '').trim();
  if (!wi || DEMO || !session) return null;
  const sec = el('section', { class: 'alc-card md-sec pf-sec' }, el('h5', { class: 'alc-sub-h' }, 'Across platforms'));
  const body = el('div', null, el('span', { class: 'alc-muted' }, 'Loading…'));
  sec.appendChild(body);
  (async () => {
    let facts = [];
    try { facts = await supaRpc('console_platform_facts', { p_wi: wi }); } catch (_) { sec.remove(); return; }
    if (!Array.isArray(facts) || !facts.length) { sec.remove(); return; }
    clear(body);
    const fields = [...new Set(facts.map(f => f.field))];
    const plats = PF_PLATFORMS.filter(p => facts.some(f => f.platform === p));
    const val = (fld, p) => facts.filter(f => f.field === fld && f.platform === p);
    const norm = (v) => String(v || '').toLowerCase().replace(/considered/, 'yes').replace(/[^a-z0-9.%]+/g, ' ').trim();
    const table = el('table', { class: 'pf-table' },
      el('thead', null, el('tr', null, el('th', null, 'Field'), ...plats.map(p => el('th', null, p)))),
      el('tbody', null, ...fields.map(fld => {
        const vals = plats.map(p => val(fld, p).map(f => f.value).join('; ')).filter(v => v && !/^not (provided|shown)/i.test(v));
        const differs = PF_COMPARE.test(fld) && new Set(vals.map(norm)).size > 1;
        return el('tr', { class: differs ? 'pf-diff' : '' },
          el('td', null, fld, differs ? el('span', { class: 'pf-flag', title: 'The sources disagree: both values are kept.' }, ' differs') : null),
          ...plats.map(p => {
            const fs = val(fld, p);
            return el('td', null, ...fs.map(f => el('div', null, /^https:\/\//.test(f.value) ? extLink(f.value, 'Open profile') : tidyText(f.value),
              f.note ? el('div', { class: 'pf-note' }, f.note) : null)));
          }));
      })));
    body.appendChild(el('div', { class: 'ic-wrap' }, respTable(table)));
    const last = facts.map(f => f.entered_at).filter(Boolean).sort().pop();
    body.appendChild(el('div', { class: 'pf-note', style: 'margin-top:6px' }, 'Values as each platform shows them, entered '
      + (last ? fmtDate(last) : '') + '. Preqin values are those shown in iConnections’ External Allocators view.'));
  })();
  return sec;
}
// Restrictive wording about a Taranis theme, in red inside the source text (6 Dec 2026, Albacore: "Avoids excessive
// sector concentration, particularly in IT and AI"). Only the clause is marked; the text itself is unchanged.
// Case: the restrictive words in any case; "AI" and "IT" only in capitals (so "it" the pronoun never matches).
const ci = (w) => w.split('').map(c => /[a-z]/.test(c) ? '[' + c + c.toUpperCase() + ']' : c).join('');
const RE_MARK_NEG = new RegExp('\\b(?:' + ['avoid', 'underweight', 'limit', 'restrict', 'exclud', 'steer clear', 'away from', 'cautious', 'wary', 'not interested'].map(ci).join('|') + ')[A-Za-z]*'
  + '[^.;•]*?\\b(?:AI|IT|' + ['artificial intelligence', 'technolog', 'tech', 'software', 'fintech', 'financial technolog'].map(ci).join('|') + ')[A-Za-z]*[^.;•,]*', 'g');
function markRestrictive(node) {
  const t = node.textContent || '';
  const parts = [];
  let last = 0;
  const re = new RegExp(RE_MARK_NEG.source, 'g');
  for (const m of t.matchAll(re)) { parts.push(t.slice(last, m.index), el('mark', { class: 'neg-mark', title: 'Restrictive wording: not an interest in this theme' }, m[0])); last = m.index + m[0].length; }
  if (!parts.length) return node;
  parts.push(t.slice(last));
  node.textContent = '';
  node.append(...parts.filter(x => x !== ''));
  return node;
}
// Display tidy for source text (6 Dec 2026): no space before punctuation ("here ." -> "here."), and a lone closing
// quotation mark with no opening one is dropped. The stored source text is never changed.
function tidyText(s) {
  let t = String(s == null ? '' : s).replace(/[ \t]+([.,;:!?])(?=\s|$)/g, '$1');
  const straight = (t.match(/"/g) || []).length;
  if (straight % 2 === 1 && /"\s*$/.test(t)) t = t.replace(/"\s*$/, '');
  return t;
}
// Shorten text for display without ever cutting a word in two; marks the cut with an ellipsis.
function cutWords(s, n) {
  const t = tidyText(String(s || '').replace(/\s+/g, ' ').trim());
  if (t.length <= n) return t;
  const c = t.slice(0, n), at = Math.max(c.lastIndexOf(' '), c.lastIndexOf(','));
  return (at > n * 0.6 ? c.slice(0, at) : c).replace(/[\s,;:–-]+$/, '') + '…';
}
function intentSentences(t) { return String(t || '').replace(/\s+/g, ' ').split(/(?<=[.;!?])\s+|\.(?=[A-Z])/).map(s => s.trim()).filter(Boolean); }
// The level of one priority (re) across the record's own sources; returns { level, src, quote }.
function intentLevel(m, re) {
  const ev = evidenceObj(m);
  const best = { level: 'none', src: '', quote: '' };
  // 6 Dec 2026: the quote is the source sentence, cut only at a word boundary (with "…") when very long. A plain
  // character cut left "digital i" at the end of Jasper Ridge's themes line.
  const take = (level, src, quote) => { if (I_LEVEL[level] > I_LEVEL[best.level]) { best.level = level; best.src = src; best.quote = cutWords(quote, 600); } };
  const own = [m.intention_summary, m.requirements_raw, m.appetite_raw].map(x => String(x || '')).join(' ');
  // 10 Dec 2026: an allocator from the file names where its text comes from (the With Intelligence intention, or the
  // file's AI-written summary), so a quote is never presented as With Intelligence's when it is not.
  const ownSrc = m._intentSrc || 'the intention';
  for (const s of intentSentences(own.replace(/\s*•\s*/g, '. '))) {
    if (!re.test(s)) continue;
    const rc = restrictClause(s, re);
    if (rc) { if (best.level === 'none') { best.level = 'restricted'; best.src = ownSrc; best.quote = cutWords(rc, 600); } continue; }
    if (RE_I_INCIDENTAL.test(s)) take('incidental', ownSrc, s);
    else if (RE_I_SECONDARY.test(s)) take('secondary', ownSrc, s);
    else if (RE_I_PRIMARY_LINE.test(s) || RE_I_SEEK.test(s)) take('primary', ownSrc, s);
    else take('secondary', ownSrc, s);
  }
  const tags = jsonArr(m.strategies).map(x => String(x).replace(/_/g, ' '));
  const tagHit = tags.filter(x => re.test(x));
  if (tagHit.length) take(tags.length <= 3 ? 'primary' : 'secondary', tags.length <= 3 ? 'its strategy tags' : 'its strategy menu (' + tags.length + ' strategies)', tagHit.join(', '));
  const lines = [['the With Intelligence themes line', ev.wi_themes_line]];
  if (m.is_tech_investor === true && TECH_QUOTE.test(String(m.tech_signal || ''))) lines.push(['the With Intelligence profile quote', String(m.tech_signal || '').replace(TECH_QUOTE, '')]);
  for (const [src, text] of lines) for (const s of intentSentences(text)) {
    if (!re.test(s)) continue;
    if (RE_I_INCIDENTAL.test(s)) take('incidental', src, s);
    else if (RE_I_PRIMARY_LINE.test(s)) take('primary', src, s);
    else take('secondary', src, s);
  }
  const older = (Array.isArray(ev.wi_intentions) ? ev.wi_intentions : []).map(x => x && (x.note || x.text || '')).join(' ');
  for (const s of intentSentences(older)) {
    if (!re.test(s)) continue;
    take(RE_I_INCIDENTAL.test(s) ? 'incidental' : 'secondary', 'a stored With Intelligence intention', s);
  }
  if (re === RE_I_LS && ev.equity_long_short) take('secondary', 'a stored hedge fund intention', ev.equity_long_short);
  return best;
}
const INTENT_CACHE = new WeakMap();
function intentOf(m) {
  if (!m || typeof m !== 'object') return { ls: { level: 'none' }, ai: { level: 'none' }, fin: { level: 'none' }, tech: { level: 'none' }, rank: 0 };
  if (INTENT_CACHE.has(m)) return INTENT_CACHE.get(m);
  const rows = [m].concat(Array.isArray(m._intentions) ? m._intentions.filter(x => x && x !== m) : []);
  const pick = (re) => rows.map(x => intentLevel(x, re)).reduce((a, b) => I_LEVEL[b.level] > I_LEVEL[a.level] ? b : a, { level: 'none', src: '', quote: '' });
  const t = techTier(m);
  const tech = t === 1 ? { level: 'primary', src: techSetByPerson(m) ? 'a person’s Tech choice' : 'a stated technology interest' }
    : t === 2 ? { level: 'secondary', src: 'a themes line' } : t === 3 ? { level: 'incidental', src: 'the alert text only' } : { level: 'none', src: '' };
  const r = { ls: pick(RE_I_LS), ai: pick(RE_I_AI), fin: pick(RE_I_FIN), tech };
  const w = (lv, k) => lv === 'primary' ? I_WEIGHT[k] : lv === 'secondary' ? I_WEIGHT[k] / 4 : 0;
  r.rank = w(r.ls.level, 'ls') + w(r.ai.level, 'ai') + w(r.fin.level, 'fin') + w(r.tech.level, 'tech');
  INTENT_CACHE.set(m, r);
  return r;
}
function intentRank(m) { return intentOf(m).rank; }
// The two primary-only sort keys (a secondary or incidental mention never counts here).
function intentLsPrimary(m) { return intentOf(m).ls.level === 'primary' ? 1 : 0; }
function intentThemesPrimary(m) {
  const r = intentOf(m);
  return (r.ai.level === 'primary' ? 4 : 0) + (r.fin.level === 'primary' ? 2 : 0) + (r.tech.level === 'primary' ? 1 : 0);
}
// Priority (kept): 1 a person's choice, 2 the alert / profile text, 3 the enrichment flag, 4 (4 Dec 2026) a direct
// check of the With Intelligence profile (techFromProfile).
function techOf(m, t) {
  if (techSetByPerson(m) && typeof m.is_tech_investor === 'boolean') return m.is_tech_investor;
  return isTech(t === undefined ? sigText(m) : t) || (m && m.is_tech_investor === true) || techFromProfile(m);
}
// Space: investing in, or interest in, the space theme. is_space is set from
// the With Intelligence profile (its Aerospace industry, or space wording in
// the profile) and the alert text, with space_signal saying where; true /
// false / null (no information). The alert text alone can also say yes.
// "Space" on its own is not enough ("office space", "in the AI space").
// 6 Dec 2026 (user): Industrials stated as a sector or industry of interest / focus is a supportive Space signal under
// the Taranis sector mapping (e.g. TRS, July 2026: "Industries of interest include healthcare, technology, industrials
// and utilities"). A passing mention ("taps an industrials PM") does not count. Same rule in WI 01 (SPACE).
const RE_SPACE = /\b(space (economy|technology|technologies|tech|sector|industry|exploration|infrastructure|companies|startups?|ventures?|investing|investments?|theme)|spacetech|new space|outer space|satellite (operators?|compan(y|ies)|communications|constellations?|launch(es)?|imagery|broadband|internet|networks?)|aerospace|orbital|launch vehicles?|launch (?:services?|providers?)|satellites|earth observation|geospatial(?: intelligence| data| analytics)?|spaceflight|space-related|space and defen[cs]e|security (?:and|&) defen[cs]e|security & defen[cs]e|(?:industr(?:y|ies) of interest|interests?|focus(?:es|ed)? on|prefers?|sectors?|themes?)[^.;]{0,80}\bindustrials|industrials (?:sector|focus))\b/i;
function spaceOf(m, t) {
  if (m && typeof m.is_space === 'boolean' && m.is_space) return true;
  return RE_SPACE.test(t === undefined ? sigText(m) : t);
}
function spaceStatus(m, t) {
  if (spaceOf(m, t)) return 'yes';
  return m && m.is_space === false ? 'no' : 'unknown';
}
// The hard rule: does the allocator buy hedge funds? yes / no / unknown.
function hedgeStatus(m, t) {
  const assets = jsonArr(m.asset_classes);
  const u = t === undefined ? sigText(m) : t;
  if (assets.some(a => RE_HEDGE.test(String(a).toLowerCase()))) return 'yes';
  if (hfEligibleByEvidence(m, u)) return 'yes';          // confirmed record or hedge-fund wording (2 Dec 2026)
  return assets.length ? 'no' : 'unknown';
}

// Strategy tags as words: "equity_long_short" -> "equity long short", so
// RE_STRONG can read them. A long/short or quant tag only counts when the
// mandate lists 3 strategies or fewer; on a long menu (a pension's whole
// hedge-fund book) one tag among many says little. Same rule as WI 01.
function stratWords(m) {
  return jsonArr(m.strategies).map(s => String(s).toLowerCase().replace(/_/g, ' '));
}
// The investor's newest HEDGE FUND intention no longer asks for long/short
// (evidence.newest_intention_criteria.long_short = false). Set 11 Nov 2026 from the newest intention of any
// asset class; since 13 Nov 2026 (decided by staff7@example.org) only a hedge fund intention can set it,
// so a newer real-estate or infrastructure note never hides an older hedge fund ask for long/short.
function newestIntentionNoLS(m) {
  let ev = m && (m.evidence_scored || m.evidence);
  for (let i = 0; i < 2 && typeof ev === 'string'; i++) { try { ev = JSON.parse(ev); } catch (_) { ev = null; } }
  const c = ev && typeof ev === 'object' && !Array.isArray(ev) ? ev.newest_intention_criteria : null;
  return !!(c && typeof c === 'object' && c.long_short === false);
}
// Equity in a hedge-fund context counts toward long/short (decided 11 Nov 2026): a strategy of
// "equity", "equity hedge", "equity long/short", "equity l/s" or "fundamental equity", when the
// investor's asset classes include hedge funds (a With Intelligence strategy tag) or when it sits in a
// sentence about hedge funds (an intention). Never long-only, private equity, equity market-neutral,
// or listed / public equity without hedge-fund context. Returns how it was found, or null.
const RE_EQ_TAG = /^(fundamental )?equit(y|ies)$|^equity (hedge|long ?\/ ?short|long short|l\/s)$/;
const RE_HF_WORD = /\bhedge[- ]funds?\b|\bhfs?\b|\bfund of hedge funds\b|\babsolute return\b/;
const RE_EQ_NOT = /private equity|equity market[- ]neutral|long[- ]only equit(y|ies)|equit(y|ies) long[- ]only|long[- ]only|(listed|public) equit(y|ies)|1[2-5]0\s*\/\s*[2-5]0(?: equit(?:y|ies))?/g;
// How the equity tick was found, and whether it may make a match (decided 11 Nov 2026):
//   'text'   a sentence about hedge funds names equity                          -> may match
//   'quote'  evidence.equity_long_short holds the hedge-fund intention (or the user's decision) -> may match
//   'tag'    an "equity" tag, the investor's only asset class is hedge funds, no long-only tag -> may match
//   'review' an "equity" tag with other asset classes or a long-only tag beside it, or a row flagged
//            evidence.equity_review_only (e.g. a fund vehicle): since 2 Dec 2026 counts as full long/short (0.40) too
function evidenceObj(m) {
  let ev = m && (m.evidence_scored || m.evidence);
  for (let i = 0; i < 2 && typeof ev === 'string'; i++) { try { ev = JSON.parse(ev); } catch (_) { ev = null; } }
  return ev && typeof ev === 'object' && !Array.isArray(ev) ? ev : {};
}
function equityInHf(m) {
  if (!m) return null;
  // A row checked and found not to be long/short (its "equity" is long-only, market-neutral or a
  // manager's own fund): evidence.equity_not_long_short says why, and the tag does not count.
  const ev = evidenceObj(m);
  if (ev.equity_not_long_short) return null;
  const own = [m.intention_summary, m.requirements_raw, m.appetite_raw].map(x => String(x || '')).join(' ').toLowerCase();
  for (const sen of own.split(/(?<=[.!?;\u2022])\s+/)) {
    if (!RE_HF_WORD.test(sen)) continue;
    if (/\b(fundamental )?equit(y|ies)\b/.test(sen.replace(RE_EQ_NOT, ' '))) return ev.equity_review_only ? 'review' : 'text';
  }
  // A hedge fund intention on the profile that names equity (evidence.equity_long_short, stored from
  // the read) counts on its own, with or without an "equity" strategy tag (decided 12 Nov 2026).
  if (ev.equity_long_short) return ev.equity_review_only ? 'review' : 'quote';
  const assets = jsonArr(m.asset_classes).map(a => String(a));
  const words = stratWords(m);
  if (!assets.some(a => /hedge/i.test(a)) || !words.some(s => RE_EQ_TAG.test(s.trim()))) return null;
  if (ev.equity_review_only) return 'review';
  const onlyHf = assets.every(a => /hedge|alternative|absolute return/i.test(a));
  const longOnly = words.some(s => /long only|long-only|long bias/.test(s));
  return onlyHf && !longOnly ? 'tag' : 'review';
}
// Long/short without the equity rule (the wording and short tag lists that always counted).
// The mandate's own text, evidence and asset classes, without the strategy tags (used to rank the
// long/short evidence, lsTier below).
function lsText(m) {
  return [m.intention_summary, m.requirements_raw, m.appetite_raw, evidenceText(m.evidence),
    JSON.stringify(jsonArr(m.asset_classes)), m.investor_type].join(' ').toLowerCase().replace(RE_NO_APPETITE, ' ');
}
function isStrongCore(m, t) {
  if (newestIntentionNoLS(m)) return false;
  const u = t.replace(RE_NEGATED, ' ');
  const sysOk = !RE_EXCL.test(t);
  if (RE_STRONG_CORE.test(u) || (sysOk && /systematic/.test(u))) return true;
  const w = stratWords(m);
  return w.length > 0 && w.length <= 3 && w.some(x => RE_STRONG_CORE.test(x) || (sysOk && /systematic/.test(x)));
}
function isStrong(m, t) {
  if (newestIntentionNoLS(m)) return false;
  const u = t.replace(RE_NEGATED, ' ');
  const sysOk = !RE_EXCL.test(t);
  if (RE_STRONG_CORE.test(u) || (sysOk && /systematic/.test(u))) return true;
  const w = stratWords(m);
  if (w.length > 0 && w.length <= 3
    && w.some(s => RE_STRONG_CORE.test(s) || (sysOk && /systematic/.test(s)))) return true;
  return !!equityInHf(m);
}
// How strong the long/short evidence is, strongest first (13 Nov 2026, decided by staff7@example.org),
// for "Best match first" within a verdict:
//   1 "long/short equity" / "equity long/short" (or l/s, long-short), or quant / systematic, stated
//   2 "equity hedge fund" / "equity hedge"
//   3 plain "equity" in a hedge fund intention, or as a tag when hedge funds are the asset class
//   4 no long/short tick
// The text, the hedge fund intention quote (evidence.equity_long_short) and the tags all count; a tag in a
// long list is the investor's whole menu, so it ranks one step lower than the same words said in text.
// Long-only, market-neutral, 130/30 and private equity never count (RE_EQ_NOT, RE_NEGATED).
const RE_LS_EXPLICIT = /long[ -]?\/?[ -]?short|\bl\/s\b|equity long(?![ -]?only)|\bquant(?!itative (?:easing|tightening|analysis|due diligence|screening|assessment|review|research))|systematic/;
const RE_LS_EQHEDGE = /equity hedge/;
function lsTierOfRow(x) {
  if (!x) return 4;
  const t = sigText(x);
  if (!isStrong(x, t)) return 4;
  const own = lsText(x).replace(RE_NEGATED, ' ').replace(RE_EQ_NOT, ' ');
  const quote = String(evidenceObj(x).equity_long_short || '').toLowerCase().replace(RE_EQ_NOT, ' ');
  const words = stratWords(x);
  const tags = words.join(' | ').replace(RE_EQ_NOT, ' ');
  const shortList = words.length > 0 && words.length <= 3;
  if (RE_LS_EXPLICIT.test(own) || RE_LS_EXPLICIT.test(quote) || (shortList && RE_LS_EXPLICIT.test(tags))) return 1;
  if (RE_LS_EQHEDGE.test(own) || RE_LS_EQHEDGE.test(quote) || (shortList && RE_LS_EQHEDGE.test(tags))) return 2;
  if (RE_LS_EXPLICIT.test(tags)) return 2;          // "long/short equity" only as a tag in a long menu
  return 3;
}
function lsTier(m) {
  if (!m || typeof m !== 'object') return 4;
  let best = lsTierOfRow(m);
  for (const x of (Array.isArray(m._intentions) ? m._intentions : [])) best = Math.min(best, lsTierOfRow(x));
  return best;
}

// A manager's own news is not an allocator's mandate: anything typed as a hedge
// fund, anything WI files under Shutter or Manager information, and People items
// with no investor type unless they speak of placing money. People items about
// an allocator stay (a pension hiring a hedge-fund head is a lead). Hedge Fund
// Alert is WI's hedge-fund industry desk (launches, hires, new firms): manager
// news too, unless it has an investor type or speaks of placing money; "search"
// counts only as "search for" / "manager search", so a new executive-search
// firm stays manager news. Same as WI 01.
// A type that makes the firm a hedge fund itself: "hedge fund", "startup
// hedge fund", "hedge fund manager". A fund *of* hedge funds buys them, and is
// an investor. ("startup hedge fund" was in Review, 2 Nov 2026.)
function isHedgeFundType(typ) {
  const t = String(typ || '').trim().toLowerCase();
  return /\bhedge funds?\b/.test(t) && !/\b(funds?|fund-of) of hedge funds?\b|\bfund of funds\b/.test(t);
}

// Words that make a People item an allocator's: whole words, so a manager's
// "head of quant research", "investment committee" or "seedling" is not one.
const RE_PEOPLE_PLACES = /third.party|allocat|\bcommit(s|ted|ting|ment|ments)?\b|\bsearch(es|ing)?\b|\bseed(s|ed|er|ers|ing)?\b/;
const RE_HFA_PLACES = /third.party|allocat|commit|\bsearch(es|ing)? for\b|manager search|\bseed(s|ed|er|ers|ing)?\b/;
// Manager news by its links and headline (WI 01 since 11 Nov 2026; the console from 4 Dec 2026, the same regexes):
// (a) its With Intelligence links reach only a manager or fund page, never an investor page, or (b) it has no investor
// page and no investor type and its headline is a manager's own event, with no word of placing money. The list rows
// carry the link labels only (source_links:link_labels, schema-37); the full row carries source_links itself.
const RE_MGR_EVENT = /\b(launch(es|ed|ing)?|unveils?|debuts?|startup|start-up|spins? (out|off)|spin-?(out|off)|posts?|net (in)?flows|returned|takes on|taps|hires?|names|appoints?|joins|promotes?|rebrands?|shutters?|winds? down)\b/i;
const RE_PLACES_MONEY = /allocat|commit|\bevaluat\w*|\b(hf|hedge fund|manager) hires\b|\blook(s|ing)? for\b|\bsearch(es|ing)?\b|\bseeks?\b|\beyes?\b|\bplans?\b|\bconsider|\binvest(s|ing|ment)?\b|\bwants?\b|\bmandates?\b|\brfp\b|\bseed(s|ed|ing)?\b|\bbacks?\b|\bfavou?rs?\b|\bprefers?\b|\binvestors? (target|seek|eye)\w*/i;
function managerNewsByLinks(m) {
  const typ = String(m.investor_type || '').trim().toLowerCase();
  const labels = jsonArr(m.source_links).map(l => String((l && l.label) || '').replace(/\s+/g, ' ').trim());
  const linkMgr = labels.some(l => /^view (manager|fund)$/i.test(l));
  const linkInv = labels.some(l => /^view investor$/i.test(l)) || /withintelligence\.com\/(explore\/)?investors\//i.test(String(m.view_investor_url || ''));
  const headline = labels.filter(l => l && !/^view /i.test(l)).join(' | ') || String(m.intention_summary || '');
  // 23 Dec 2026 (research review, approved): an item WI filed under Intentions is an allocator's plan, so a hire/taps/names
  // word in its headline ("up to two hires possible") does not make it manager news. People items keep the rule.
  const tag = String(m.investor_tag || '').trim().toLowerCase();
  return (linkMgr && !linkInv && !RE_PLACES_MONEY.test(headline))
    || (!linkInv && !typ && tag !== 'intentions' && RE_MGR_EVENT.test(headline) && !RE_PLACES_MONEY.test(headline));
}
function isManagerNews(m, t) {
  const tag = String(m.investor_tag || '').trim().toLowerCase();
  const typ = String(m.investor_type || '').trim().toLowerCase();
  if (isHedgeFundType(typ) || tag === 'shutter' || tag === 'manager information') return true;
  if (managerNewsByLinks(m)) return true;
  if (tag === 'hedge fund alert') return !typ && !RE_HFA_PLACES.test(t.replace(RE_NEGATED, ' '));
  return tag === 'people' && !typ
    && !RE_PEOPLE_PLACES.test(t.replace(RE_NEGATED, ' '));
}

/* EDIT 4 — critOf computes the four new signals. */
function critOf(m) {
  const t = sigText(m);
  const assets = jsonArr(m.asset_classes).map(s => String(s).toLowerCase());
  return [
    isStrong(m, t) || lsFromProfile(m),                      // long/short or quant (or equity hedge in the WI profile); an equity tag counts in full
    techOf(m, t),                                            // technology
    spaceOf(m, t)                                            // space
  ];
}

/* EDIT 5 — critStatus: yes / no / unknown for the same four. */
function critStatus(m) {
  const t = sigText(m);
  const assets = jsonArr(m.asset_classes);
  const strats = jsonArr(m.strategies);
  const cc = String(m.investor_country || '').trim().toUpperCase().slice(0, 2);
  return [
    isStrong(m, t) || lsFromProfile(m) ? 'yes' : (strats.length || newestIntentionNoLS(m) ? 'no' : 'unknown'),
    techOf(m, t) ? 'yes' : (techSetByPerson(m) ? 'no' : 'unknown'),
    spaceStatus(m, t)
  ];
}

// What each reason is about, so the console's own verdict and the reason WI 01
// stored for the same criterion list once. Hedge funds collapses to one line;
// for the others the first wording wins. Geography and emerging managers are
// context now, so an older stored reason about either is not shown as a fail.
const FAIL_GROUPS = [
  { key: 'hedge',    re: /does not buy hedge funds|excludes hedge funds|do not include hedge funds/i, label: REJ_ASSET },
  { key: 'strategy', re: /no long\/short or quant|no eligible strategy/i },
  { key: 'tech',     re: /no technology focus/i },
  { key: 'ticket',   re: /ticket below|maximum ticket below/i },
  { key: 'geo',      re: /outside gb\/ch\/us|investor outside/i, drop: true },
  { key: 'emerging', re: /emerging managers/i, drop: true }
];
function rejectFails(m) {
  const out = [], seen = {}, groups = {};
  const add = (s) => {
    s = String(s == null ? '' : s).trim();
    if (!s) return;
    const g = FAIL_GROUPS.find(x => x.re.test(s));
    if (g) {
      if (g.drop || groups[g.key]) return;
      groups[g.key] = true;
      if (g.label) s = g.label;
    }
    const k = s.toLowerCase().replace(/\s+/g, ' ');
    if (!seen[k]) { seen[k] = true; out.push(s); }
  };
  const st = critStatus(m);
  if (hedgeStatus(m) === 'no') add(REJ_ASSET);
  if (st[0] === 'no') add('No long/short or quant');
  if (st[1] === 'no') add('No technology focus');
  const tmax = Number(m.ticket_max_usd || m.ticket_min_usd || 0);
  if (tmax > 0 && tmax < 100000) add('Ticket below USD 100k floor');
  let w = m.hard_fail_reasons;
  for (let i = 0; i < 2 && typeof w === 'string'; i++) { try { w = JSON.parse(w); } catch (_) { w = []; } }
  if (Array.isArray(w)) for (const r of w) add(r);
  return out;
}

const NOT_MANDATE_RE = /launch|new manager|market trend|service provider|people move|performance|fundrais|regulat|top story|top insight|managers insight/i;
function wiReasonsOf(m) {
  let r = m.hard_fail_reasons;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch (_) { r = []; } }
  if (!Array.isArray(r) || !r.length) r = m.fit_reason ? [m.fit_reason] : [];
  return r.map(String);
}
function isNotMandate(m) {
  return /not an investor mandate/i.test(wiReasonsOf(m).join(' '))
    || NOT_MANDATE_RE.test(String(m.investor_tag || ''));
}

// A reject that disqualifies the whole investor, not one of its mandates: the
// reason says it is not an allocator / not an investor / raises capital rather
// than placing it, it is a known manager, or its type is a VC, PE or other
// non-allocator firm (or a hedge fund itself). Only such a reject hides the
// investor's other open rows in Opportunities. A mandate rejected on asset
// class, strategy or as an item that is not a mandate (news, a performance
// report, a people move) says nothing about the investor's other mandates.
const RE_ENTITY_REJECT = /not an allocator|not a direct allocator|is not an investor\b|not an investor\b(?! mandate)|raises capital rather than placing|asset manager|known manager/i;
function entityRejected(m) {
  if (RE_ENTITY_REJECT.test(wiReasonsOf(m).join(' '))) return true;
  if (KNOWN_MANAGERS.test(String(m.investor_name || ''))) return true;
  const typ = String(m.investor_type || '').trim().toLowerCase();
  return isHedgeFundType(typ) || RE_NOT_ALLOCATOR.test(typ);
}

function isSwiss(m) {
  return String(m.investor_country || '').trim().toUpperCase().slice(0, 2) === 'CH';
}

/* EDIT 6 — trust the DB verdict for rejection when present. */
function effectivelyRejected(m) {
  const nq = String((m && m.new_qualification) || '').toLowerCase();
  if (nq) return nq === 'rejected';
  if (String(m.qualification || '').trim().toLowerCase() !== 'rejected') return false;
  if (isSwiss(m) && !isNotMandate(m)) return false;   // Switzerland exception
  return isNotMandate(m) || rejectFails(m).length > 0;
}
/* EDIT 7 — no browser-side reclaim when the DB has an authoritative verdict. */
function reclaimedOpportunity(m) {
  if (m && m.new_qualification) return false;
  if (String(m.qualification || '').trim().toLowerCase() !== 'rejected') return false;
  if (isNotMandate(m)) return false;
  return isSwiss(m) || rejectFails(m).length === 0;
}

/* EDIT 1 — score from the DB re-score when present. */
function matchScore(m) {
  if (m && m.new_qualification) {
    const n = Number(m.new_fit_score);
    return isFinite(n) ? n : 0;
  }
  const crit = critOf(m);
  if (!crit.length) return 0;
  return crit.filter(Boolean).length / crit.length;
}

/* EDIT 2 — band from the DB verdict when present. */
function scoreBand(m) {
  const c = calcOf(m);
  if (c) return c.q === 'matched' ? 'matched' : c.q === 'rejected' ? 'rejected' : 'review';
  const nq = String((m && m.new_qualification) || '').toLowerCase();
  if (nq === 'rejected') return 'rejected';
  if (nq === 'matched')  return 'matched';
  if (nq) return 'review';
  if (String(m.qualification || '').toLowerCase() === 'rejected') return 'rejected';
  return matchScore(m) >= MATCH_LINE ? 'matched' : 'review';
}

/* The re-score rule in the browser — the same rule WI 01 (Apply Taranis Hard
   Criteria + Build Mandate SQL) applies, on the same 0..1 scale as the backfill. */
const RE_EXCL = /\bcta\b|managed future|trend follow|global macro|macro strategy|macro fund|macro manager|discretionary macro|systematic macro|market neutral|market-neutral/;
// Hedge-fund strategies that are not long/short, quant, technology or space (13 Nov 2026). An allocator whose
// stated hedge-fund strategies are all of these was checked and has no matching strategy: Low fit, not
// Needs data. Needs data stays for an allocator with no hedge-fund strategy stated at all. Same rule as WI 01.
const RE_HF_STRAT = /\b(?:global )?macro\b|event[- ]driven|multi[- ]?strateg|relative value|\bcta\b|managed futures?|trend[- ]follow|market[- ]neutral|merger arbitrage|convertible arbitrage|fixed income arbitrage|statistical arbitrage|volatility|risk premia|insurance[- ]linked/;
const RE_HF_SENT = /\bhedge[- ]funds?\b|\bhfs?\b|\bfund of hedge funds\b|\babsolute return\b/;
function noMatchingStrategy(m) {
  if (evidenceObj(m).no_matching_strategy) return true;
  // Tags count only on a short list (3 or fewer, as for long/short): a long list is the investor's whole
  // With Intelligence menu (decided 9 Nov 2026), and never when a long/short tag is on it.
  const w = stratWords(m).map(x => String(x).toLowerCase());
  if (w.length > 0 && w.length <= 3 && w.some(x => RE_HF_STRAT.test(x)) && !w.some(x => RE_STRONG_CORE.test(x))) return true;
  const own = [m.intention_summary, m.requirements_raw, m.appetite_raw].map(x => String(x || '')).join(' ').toLowerCase();
  return RE_HF_SENT.test(own) && RE_HF_STRAT.test(own);
}
const RE_NOT_ALLOCATOR = /private equity|venture capital|service provider|placement agent|law firm|real estate|infrastructure|data provider/;
const IN_MARKET = new Set(['GB', 'UK', 'GBR', 'CH', 'CHE', 'US', 'USA', 'UNITEDSTATES', 'UNITEDKINGDOM', 'ENGLAND', 'SCOTLAND', 'SWITZERLAND']);
// The Taranis score (2 Dec 2026, decided by the user; replaces the 17 Nov table). Additive: each confirmed
// signal adds its weight. L = long/short or quant 0.40, T = technology 0.45, E = invests in emerging
// managers 0.10 (true; unknown counts as no), S = space 0.05.
//   L+T+E+S 1.00   L+T+E 0.95   L+T+S 0.90   L+T 0.85                          -> Matched (0.85 and up)
//   T+E+S 0.60   L+E+S 0.55   T+E 0.55   L+E 0.50   T+S 0.50   T 0.45   L+S 0.45   L 0.40  -> Review (0.40 to 0.84)
//   E+S 0.15   E 0.10   S 0.05                                                 -> Low fit (above 0, below 0.40)
//   nothing                                                                     -> No signals (no score; a With
//                                                                                  Intelligence check is pending)
// Technology from the alert text, a With Intelligence intention or the profile counts in full (no cap, no
// "low match"). A checked strategy mismatch (CTA / macro / market-neutral only, or hedge-fund strategies stated
// and none long/short) has no L; the other signals score as usual, and with none it is Low fit at 0.
// Long/short from an "equity" tag beside other asset classes counts toward Review but never makes a match on its
// own: when it would, the score is taken without it. "Equity hedge" in the With Intelligence profile summary or a
// stored intention counts as long/short. No country bonus. Same rule as WI 01 (Apply Taranis Hard Criteria +
// Build Mandate SQL) and the database guards (hf_hard_rule, match_rule; schema-35).
const SCORE_W = { L: 0.40, T: 0.45, E: 0.10, S: 0.05 };
const MATCH_LINE = 0.85, REVIEW_LINE = 0.40;
function taranisScore(L, T, S, E) {
  return Math.round(((L ? SCORE_W.L : 0) + (T ? SCORE_W.T : 0) + (E ? SCORE_W.E : 0) + (S ? SCORE_W.S : 0)) * 100) / 100;
}
// The verdict for a score: matched / uncertain (Review) / low / needs_data (stored key for "No signals").
function qualOfScore(s, mismatch) {
  if (s >= MATCH_LINE) return 'matched';
  if (s >= REVIEW_LINE) return 'uncertain';
  if (s > 0 || mismatch) return 'low';
  return 'needs_data';
}
// "Equity hedge" in the With Intelligence profile summary or a stored intention (2 Dec 2026): long/short.
// The list rows carry evidence_scored, without wi_summary; the database adds wi_summary_equity_hedge = true there
// when the summary says it (schema-35), so the list and the full row read the same.
const RE_LS_PROFILE = /\bequity hedge\b/i;
function lsFromProfile(m) {
  if (!m || newestIntentionNoLS(m)) return false;
  const ev = evidenceObj(m);
  return ev.wi_summary_equity_hedge === true
    || RE_LS_PROFILE.test(String(ev.wi_summary || '') + ' ' + JSON.stringify(ev.wi_intentions || ''));
}

function rescore(m) {
  const t = sigText(m);
  const assets = jsonArr(m.asset_classes).map(s => String(s).toLowerCase());
  // Judged on WI's own tag, as WI 01 does: hard_fail_reasons can still carry an
  // older rule's wording, so they are not evidence here.
  if (NOT_MANDATE_RE.test(String(m.investor_tag || '')) || KNOWN_MANAGERS.test(String(m.investor_name || ''))
      || RE_NOT_ALLOCATOR.test(String(m.investor_type || '').toLowerCase())
      || isManagerNews(m, t)
      || assetsExcludeHf(m, t)) {
    return { band: 'rejected', q: 'rejected', s: 0 };
  }
  // Hedge fund hard rule: not a hedge fund investor is rejected.
  const hf = m && m.hf_evidence ? String(m.hf_evidence) : null;
  if (hf === 'no' || hf === 'not_allocator') return { band: 'rejected', q: 'rejected', s: 0 };
  const prof = lsFromProfile(m);
  const strong = isStrong(m, t) || prof;   // an equity tag counts as full long/short, 0.40 (decided 2 Dec 2026)
  const techOnly = !!techOf(m, t), space = !!spaceOf(m, t), em = m.open_to_emerging_managers === true;
  const mismatch = !strong && (RE_EXCL.test(mandateText(m)) || noMatchingStrategy(m));
  const s = taranisScore(strong, techOnly, space, em);
  const q = qualOfScore(s, mismatch);
  // band names the signals (as WI 01's score_band); q is the verdict, s the score.
  const reviewOnly = strong && techOnly && s < MATCH_LINE;
  const band = strong && techOnly && !reviewOnly ? 'strong_tech' : strong ? 'strong' : (techOnly || space) ? 'tech' : q === 'low' ? 'low' : 'needs_data';
  return { band, q, s: q === 'needs_data' ? null : s, low: false };
}

// The coarse qualification the workflow routes on, from the fine-grained band.
function legacyQual(nq) {
  return nq === 'matched' || nq === 'rejected' ? nq : 'uncertain';
}

// new_qualification / new_fit_score for a human decision to move m to `to`.
function verdictPatch(m, to) {
  if (to === 'rejected') return { new_qualification: 'rejected', new_fit_score: 0 };
  const r = rescore(m);
  if (to === 'matched') {
    // Matched sits at 0.85 and up. A score already there is kept; otherwise
    // the rule's own score if it reaches the line, else the line itself. A
    // rejected row carries 0, and "matched at 0" would sort last under
    // "Best match first" and contradict its own verdict.
    const cur = m.new_fit_score === null || m.new_fit_score === undefined || m.new_fit_score === ''
      ? NaN : Number(m.new_fit_score);
    const s = isFinite(cur) && cur >= MATCH_LINE ? cur : Math.max(MATCH_LINE, Number(r.s) || 0);
    return { new_qualification: 'matched', new_fit_score: s };
  }
  // Any other choice ("Waiting for decision", "Send to review") is the person's Review, stored as Review with
  // today's calculated score. 4 Dec 2026: it used to store the rule's own band instead (needs_data / low), so a
  // person's "send to review" was saved as "No data" (The Rotary Foundation, McKnight, Textron on 4 Nov).
  return { new_qualification: 'uncertain', new_fit_score: r.q === 'rejected' || r.s === null || r.s === undefined ? null : r.s };
}

// A verdict a person chose. The database keeps it from then on: a workflow
// re-run or a re-score never changes a row whose verdict_source is manual
// (trigger wi_keep_manual_verdict); only a new decision, which sets
// verdict_set_at again, can.
function manualVerdict() {
  return { verdict_source: 'manual', verdict_set_by: (session && session.email) || null,
           verdict_set_at: new Date().toISOString() };
}

// matched / uncertain / rejected from the console's verdict (new_qualification),
// for the three-way controls. Low fit and needs data are waiting for a decision.
function verdictGroup(m) {
  return legacyQual(bandOf(m));
}

// Display label + tone for the fine-grained verdict.
// 4 Dec 2026 (audit): one name per verdict everywhere: Matched, Under review, Low fit, No data available on the platform, Rejected.
const BAND_LABEL = { matched: 'matched', uncertain: 'under review', low: 'low fit', needs_data: 'no data available on the platform', rejected: 'rejected' };
/* Calculated view (7 Dec 2026, user: "display only the latest calculated score", option "calculated only"). For an open
   pipeline record the category, the score and the order on screen come from the current rule (rescore, the same rule WI 01
   and the database guards apply) on the record's stored WI data. Nothing is written: stored verdicts, scores and manual
   decisions stay as they are in the database. Kept as stored: a stored rejection (1 Dec instruction), merged rows, and the
   allocator-file cards (their own file calculation, allocScore). Cached per row object. */
let CALC_CACHE = new WeakMap();   // replaced when the private match rules arrive or are dropped (applyMatchRules)
function calcOf(m) {
  if (!m || typeof m !== 'object' || m._alloc) return null;
  // Matching degraded (private rules not read yet, or the read failed): the stored verdict is shown, not a partial calculation.
  if (typeof matchRulesReady === 'function' && !matchRulesReady()) return null;
  const stored = String(m.new_qualification || m.qualification || '').trim().toLowerCase();
  if (stored === 'rejected' || String(m.validation_status || '') === 'merged') return null;
  if (CALC_CACHE.has(m)) return CALC_CACHE.get(m);
  let c = null;
  try { const r = rescore(m); if (r && r.q) c = { q: String(r.q), s: r.s === null || r.s === undefined || !isFinite(Number(r.s)) ? null : Math.round(Number(r.s) * 10000) / 10000 }; }
  catch (_) { c = null; }
  CALC_CACHE.set(m, c);
  return c;
}
function bandOf(m) {
  const c = calcOf(m);
  if (c) return c.q;
  return String((m && m.new_qualification) || (m && m.qualification) || 'uncertain').trim().toLowerCase();
}
function bandTone(b) {
  return b === 'matched' ? 'good' : b === 'rejected' ? 'bad' : 'signal';
}

/* Why a row has its verdict, from the same source as the verdict.
   The verdict is new_qualification: the rule's re-score (WI 01, HFN 02,
   rescore() here) or a person's choice. fit_reason is something else: the
   language model's opinion, written once at intake and never checked against
   the verdict, so it can contradict it (NYU, matched 1.0, read "macro/CTA -
   wrong fit"; 166 rows did on 12 Oct 2026). So the reason a person reads is
   built from the rule's own signals, or is the person's own words where a
   person decided. fit_reason is only ever shown as the AI's opinion. */
const RE_HAND_REASON = /^(Not an allocator|Not a direct allocator|Not an investor mandate|Review: |Criteria mismatch)/;
function handReason(m) {
  const r = String((m && m.fit_reason) || '').trim();
  return m && m.verdict_source === 'manual' && RE_HAND_REASON.test(r) ? r : '';
}
// The long/short or quant wording that made isStrong() true, named.
function strongTerm(m, t) {
  if (!isStrong(m, t) && lsFromProfile(m)) return 'equity hedge (With Intelligence profile)';   // 2 Dec 2026
  const sysOk = !RE_EXCL.test(t);
  const u = t.replace(RE_NEGATED, ' ');
  const hit = (u.match(RE_STRONG_CORE) || (sysOk && u.match(/systematic/)) || [])[0]
    || stratWords(m).find(w => RE_STRONG_CORE.test(w) || (sysOk && /systematic/.test(w))) || '';
  return /quant/.test(hit) ? 'quant' : /systematic/.test(hit) ? 'systematic' : 'long/short equity';
}
const capFirst = (x) => x ? x.charAt(0).toUpperCase() + x.slice(1) : x;
function verdictReason(m) {
  if (!m) return '';
  const hand = handReason(m);
  if (hand) return 'Decided by hand: ' + hand;
  const lead = m.verdict_source === 'manual' ? 'Set by hand. ' : '';
  const band = bandOf(m);
  const t = sigText(m);
  if (band === 'rejected') {
    const typ = String(m.investor_type || '').trim();
    const fails = rejectFails(m);
    let s;
    if (isNotMandate(m)) s = 'Not an investor mandate' + (m.investor_tag ? ': With Intelligence filed it under ' + m.investor_tag : '');
    else if (KNOWN_MANAGERS.test(String(m.investor_name || ''))) s = 'A hedge-fund manager, not an allocator';
    else if (isHedgeFundType(typ) || RE_NOT_ALLOCATOR.test(typ.toLowerCase())) s = 'Not an allocator (' + typ + ')';
    else if (assetsExcludeHf(m, t)) s = REJ_ASSET;   // one sentence, the same as the stored reason (2 Dec 2026)
    else if (fails.length) s = fails.map((f, i) => i ? f.charAt(0).toLowerCase() + f.slice(1) : f).join('; ');
    else s = 'No hedge-fund mandate found';
    return lead + s.replace(/[.\s]+$/, '') + '.';
  }
  const st = critStatus(m);   // long/short or quant, technology, space
  const hs = hedgeStatus(m, t);
  const strong = st[0] === 'yes', tech = st[1] === 'yes', space = st[2] === 'yes';
  const assetsNoHf = jsonArr(m.asset_classes).length > 0 && !RE_HEDGE.test(jsonArr(m.asset_classes).join(' ').toLowerCase());
  const byRecord = hs === 'yes' && assetsNoHf && !RE_HEDGE.test(t);   // eligible on an audited record only (2 Dec 2026)
  const hedge = byRecord ? 'buys hedge funds (confirmed by an audited record; the asset classes do not list hedge funds)'
    : hs === 'yes' ? 'buys hedge funds' : hs === 'no' ? 'asset class stated without hedge funds' : 'hedge-fund appetite not stated';
  const strongBit = strong ? capFirst(strongTerm(m, t)) + ' stated' : '';
  const techBit = [tech ? 'technology interest' : '', space ? 'space interest' : ''].filter(Boolean).join(', ');
  let s;
  if (band === 'matched') {
    s = strong || tech || space ? [strongBit, techBit, hs === 'yes' ? hedge : ''].filter(Boolean).join(', ')
      : 'Matched by the re-score, though the stored fields no longer show a long/short, quant or technology signal';
  } else if (band === 'uncertain') {
    if (strong && !tech) s = capFirst(strongBit) + (space ? ', space interest' : '') + ', but no technology interest stated: worth a look';
    else if ((tech || space) && !strong) s = capFirst(techBit) + ', but no long/short or quant stated: worth a look';
    else s = 'Held for a person to look at: ' + [strongBit, techBit, hedge].filter(Boolean).join(', ');
  } else if (band === 'low') {
    const x = mandateText(m).match(RE_EXCL);
    const em = m.open_to_emerging_managers === true;
    const bits = [em ? 'open to emerging managers' : '', space ? 'space interest' : ''].filter(Boolean).join(', ');
    if (x || noMatchingStrategy(m)) s = 'Only ' + (x ? x[0] : 'hedge-fund strategies other than long/short') + ' stated, no long/short, quant or technology signal: the wrong fit for a long-biased L/S equity fund' + (bits ? ' (' + bits + ')' : '');
    else s = capFirst(bits || 'weak signals only') + ', but no long/short or technology stated: below the review line';
  } else {
    const w = stratWords(m);
    s = capFirst(hedge) + (hs === 'yes' ? ', but ' : '; ') + (newestIntentionNoLS(m) ? 'its newest intention does not ask for long/short, quant or technology'
      : w.length ? 'its strategy (' + w.slice(0, 3).join(', ') + ') is not long/short, quant or technology'
      : 'no strategy or technology stated') + ': no data available on the platform yet';
  }
  const where = geoText(m);
  const ctx = [where !== 'not stated' ? where : '',
    m.open_to_emerging_managers === true ? 'open to emerging managers'
      : m.open_to_emerging_managers === false ? 'not open to emerging managers' : ''].filter(Boolean).join(', ');
  return lead + capFirst(s) + (ctx ? ' (' + ctx + ')' : '') + '.';
}
// The language model's opinion from intake, labelled as such and folded away.
// Never the reason for the verdict; shown so nothing it said is hidden.
function aiOpinion(m) {
  // "Hard criteria failure" is the workflow's hard-fail stamp, not an opinion;
  // the banner already says which criteria failed.
  const r0 = handReason(m) ? '' : String((m && m.fit_reason) || '').trim();
  const r = /^hard criteria failure$/i.test(r0) ? '' : r0;
  const lists = [['Signals', m && m.positive_signals], ['Risks', m && m.risks],
    ['Missing', m && m.missing_information]]
    .map(([k, v]) => [k, jsonArr(v).map(x => htmlToText(String(x))).filter(Boolean)])
    .filter(([, v]) => v.length);
  if (!r && !lists.length) return null;
  const score = m.fit_score !== null && m.fit_score !== undefined && m.fit_score !== '' ? scoreText(m.fit_score) : '';
  // 8 Dec 2026: same words, set out as a quiet fold: a label, a "not used for the verdict" tag, then the opinion
  // and each list as its own labelled row.
  return el('details', { class: 'ai-opinion' },
    el('summary', null, el('span', { class: 'aio-label' }, 'AI opinion at intake'),
      el('span', { class: 'aio-tag' }, 'not used for the verdict')),
    el('div', { class: 'aio-body' },
      r ? el('p', { class: 'aio-reason' }, r, score ? el('span', { class: 'aio-score' }, score) : null) : null,
      ...lists.map(([k, v]) => el('p', { class: 'aio-row' }, el('span', { class: 'aio-k' }, k), el('span', null, v.join('; '))))));
}

/* Information notes on the investor card (8 Dec 2026): the verdict, the hedge-fund evidence and the With Intelligence
   link check. One design: a tinted card with a coloured edge, an icon, a bold status line and its explanation below.
   Display only; the words are the same ones the record and verdictReason give. */
const NOTE_ICONS = {
  check: 'M5 10.5l3 3 7-7',
  x: 'M6 6l8 8M14 6l-8 8',
  review: 'M10 6.5v3.8l2.4 1.4M3.8 10a6.2 6.2 0 1012.4 0a6.2 6.2 0 10-12.4 0',
  alert: 'M10 6v5M10 14h.01',
  link: 'M8.5 11.5l3-3M7.4 9.2L6 10.6a2.4 2.4 0 003.4 3.4l1.4-1.4M12.6 10.8L14 9.4A2.4 2.4 0 0010.6 6L9.2 7.4',
  fund: 'M4 15h12M6 15V9M10 15V6M14 15v-4'
};
function noteIcon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', NOTE_ICONS[name] || NOTE_ICONS.alert);
  s.appendChild(p);
  return el('span', { class: 'inote-ic' }, s);
}
// kind: matched | review | rejected | confirmed | pending | bad | link | muted
function infoNote(kind, icon, title, body, tag) {
  return el('div', { class: 'inote inote-' + kind, role: 'note' },
    noteIcon(icon),
    el('div', { class: 'inote-txt' },
      el('div', { class: 'inote-head' }, el('b', null, title), tag ? el('span', { class: 'inote-tag' }, tag) : null),
      body ? el('div', { class: 'inote-body' }, body) : null));
}
// The verdict note: "Set by hand." / "Decided by hand:" becomes a tag beside the status; the reason is unchanged.
function verdictNote(q, reason) {
  let tag = '', body = String(reason || '');
  if (body.startsWith('Set by hand. ')) { tag = 'Set by hand'; body = body.slice(13); }
  else if (body.startsWith('Decided by hand: ')) { tag = 'Decided by hand'; body = capFirst(body.slice(17)); }
  return q === 'rejected' ? infoNote('rejected', 'x', 'Rejected', body, tag)
    : q === 'matched' ? infoNote('matched', 'check', 'Matched', body, tag)
    : infoNote('review', 'review', 'Awaiting a decision', body, tag);
}

function ensureMatchCss() {
  if (document.getElementById('taranis-matchcard-css')) return;
  const s = document.createElement('style');
  s.id = 'taranis-matchcard-css';
  s.textContent =
    ".matchgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}"
  + ".mcard{background:var(--card);border:1px solid var(--rule);border-radius:12px;padding:18px 20px;display:flex;flex-direction:column;box-shadow:0 1px 2px rgba(16,35,58,.04),0 6px 16px rgba(16,35,58,.05)}"
  + ".mcard-done{opacity:.72}"
  + ".mcard-done-note{align-self:flex-start;margin:4px 0 8px;padding:3px 10px;border-radius:999px;background:var(--good-soft);color:var(--good);font-size:13px;font-weight:600}"
  + ".mcard.good{box-shadow:inset 3px 0 0 var(--good),0 1px 2px rgba(16,35,58,.04)}"
  + ".mcard.signal{box-shadow:inset 3px 0 0 var(--signal),0 1px 2px rgba(16,35,58,.04)}"
  + ".mcard.bad{box-shadow:inset 3px 0 0 var(--bad),0 1px 2px rgba(16,35,58,.04)}"
  + ".mcard-h{font-family:var(--font-display);font-size:16px;font-weight:400;color:var(--ink);margin:0 0 3px;line-height:1.28}"
  + ".mcard-sub{font-size:11.5px;color:var(--ink-3);margin-bottom:14px;letter-spacing:.01em;text-transform:none;--lbl:1}"
  + ".mcard-prof{font-size:11.5px;color:var(--ink-3);margin:-10px 0 14px;letter-spacing:.01em;text-transform:none;--lbl:1}"
  + ".mcard-score{display:flex;justify-content:space-between;align-items:baseline;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin-bottom:8px}"
  + ".mcard-score b{font-family:var(--font-display);font-size:15px;color:var(--ink-2)}"
  + ".mcard-fit{font-weight:600;color:var(--ink-2);font-variant-numeric:tabular-nums}"
  + ".mcard-seg{display:flex;gap:4px;margin-bottom:15px}"
  + ".mcard-seg .seg{height:8px;flex:1;border-radius:3px;background:var(--rule-2,#E9EFF3)}"
  + ".mcard-seg .seg.on{background:linear-gradient(90deg,#00A8D0,#00A8C8)}"
  + ".mcard-seg .seg.miss{background:var(--bad)}"
  + ".mcard-crit{display:flex;flex-direction:column;gap:8px}"
  + ".mcard-c{display:flex;align-items:center;gap:9px;font-size:13px;color:var(--ink-2)}"
  + ".mcard-c .mk{width:16px;height:16px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;flex:none}"
  + ".mcard-c .mk.yes{background:rgba(30,158,99,.14);color:var(--good)}"
  + ".mcard-c .mk.no{background:rgba(198,64,43,.12);color:var(--bad)}"
  + ".mcard-c .mk.unk{background:rgba(90,110,130,.14);color:var(--ink-3)}"
  + ".mcard-ev{cursor:help;text-decoration:underline dotted;text-decoration-color:var(--rule-2,#C9D6DD);text-underline-offset:3px}"
  + ".mcard-unk{margin-left:auto;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);background:var(--rule-2,#E9EFF3);padding:1px 7px;border-radius:10px;flex:none}"
  + ".mcard .acts{display:flex;gap:8px;flex-wrap:wrap}"
  + ".mcard-reason{margin-top:13px;padding:10px 12px;border-radius:8px;font-size:12.5px;line-height:1.45;background:rgba(198,64,43,.07);border:1px solid rgba(198,64,43,.18)}"
  + ".mcard-reason.signal{background:rgba(200,144,0,.08);border-color:rgba(200,144,0,.25)}"
  + ".mcard-reason-k{display:block;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin-bottom:3px}"
  + ".mcard-reason-v{color:var(--ink-2)}"
  + ".mcard-ints{margin-top:13px;border-top:1px solid var(--rule);padding-top:11px}"
  + ".mcard-ints-h{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin-bottom:8px}"
  + ".mcard-int{display:block;font-size:12.5px;color:var(--ink-2);padding:7px 0 7px 11px;border-left:2px solid var(--rule-2,#E9EFF3)}"
  + ".mcard-int.mcard-int-matched{border-left-color:var(--good)}.mcard-int.mcard-int-rejected{border-left-color:var(--bad)}.mcard-int.mcard-int-uncertain{border-left-color:var(--signal)}"
  + ".mcard-int-top{display:flex;justify-content:space-between;gap:10px;margin-bottom:2px}"
  + ".mcard-int-d{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3)}"
  + ".mcard-int-t{font-variant-numeric:tabular-nums;color:var(--ink-3);font-size:11.5px;white-space:nowrap}"
  + ".mcard-int-s{display:block;line-height:1.5;overflow-wrap:break-word;word-break:normal}"
  + ".mcard-hfnote{font-size:11.5px;color:var(--signal);margin:6px 0 2px}"
  + ".mcard-technote{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--signal);margin:6px 0 2px}"
  + ".mcard-technote .mcard-techbtn{padding:2px 8px;font-size:11.5px}"
  + ".mcard-nodata{font-size:11.5px;color:var(--ink-3);margin:6px 0 2px}"
  + ".mcard-stale{font-size:11.5px;color:var(--signal);margin:6px 0 2px;font-style:italic}"
  + ".mcard-stale.mcard-manual{font-style:normal;color:var(--ink-2);background:var(--signal-soft,#fdf3e1);border-radius:8px;padding:8px 10px;line-height:1.45}"
  + ".mcard-stale.mcard-manual b{color:var(--ink)}.mcard-why{color:var(--ink-3);margin:3px 0}"
  // Risks and next step (all cards).
  + ".mcard-intel{margin-top:12px;display:flex;flex-direction:column;gap:5px;font-size:12.5px;line-height:1.45;color:var(--ink-2)}"
  + ".mcard-intel-l{display:flex;gap:8px}.mcard-intel-l .k{flex:none;width:68px;color:var(--ink-3);font-size:12px}"
  + ".mcard-intel-l.risk span:last-child{color:var(--bad)}"
  // Source variants: same card, the source's own accent (iConnections purple, Preqin green).
  + ".mcard.v-iconn{--v:var(--iconn-purple);--v-soft:var(--iconn-purple-soft)}.mcard.v-preqin{--v:var(--preqin);--v-soft:var(--preqin-soft)}"
  + ".mcard.v-iconn,.mcard.v-preqin{border-top:3px solid var(--v);box-shadow:0 1px 2px rgba(16,35,58,.04),0 6px 16px rgba(16,35,58,.05)}"
  + ".mcard.v-iconn .mcard-h,.mcard.v-preqin .mcard-h{color:var(--v)}"
  + ".mcard.v-iconn .mcard-seg .seg.on,.mcard.v-preqin .mcard-seg .seg.on{background:var(--v)}"
  + ".mcard.v-iconn .mcard-unk,.mcard.v-preqin .mcard-unk{background:var(--v-soft);color:var(--v)}"
  + ".mcard.v-iconn .btn:not(.btn-quiet),.mcard.v-preqin .btn:not(.btn-quiet){background:var(--v);border-color:var(--v);color:#fff}"
  + ".mcard-src{align-self:flex-start;margin:0 0 8px;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:600;background:var(--v-soft);color:var(--v)}"
  + ".mcard-src-facts{margin-top:12px;padding-top:10px;border-top:1px solid var(--rule);display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--ink-2)}"
  + ".mcard-src-l{display:flex;gap:8px}.mcard-src-l .k{flex:none;width:110px;color:var(--ink-3);font-size:12px}.mcard-src-l.bad span:last-child{color:var(--bad)}"
  + ".src-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px}"
  + ".src-chip{border:1px solid var(--rule);background:var(--card);color:var(--ink-2);border-radius:999px;padding:5px 12px;font:inherit;font-size:13px;cursor:pointer}"
  + ".src-chip.v-iconn.on{background:var(--iconn-purple);border-color:var(--iconn-purple);color:#fff}.src-chip.v-preqin.on{background:var(--preqin);border-color:var(--preqin);color:#fff}"
  + ".src-q{margin-left:auto;min-width:180px;padding:6px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--card);color:var(--ink);font:inherit;font-size:13px}";
  document.head.appendChild(s);
}

// Plain context lines under the scored criteria: no mark, never red.
function contextRows(host, m) {
  for (const [k, v] of contextLines(m)) {
    host.appendChild(el('div', { class: 'mcard-c', style: 'color:var(--ink-3)' },
      el('span', { style: 'width:16px;flex:none;text-align:center' }, '\u00B7'),
      el('span', k === 'Emerging managers' && focusCheckOf(m, 'emerging') && emergingOf(m) === 'unknown'
      ? { title: focusCheckTitle(focusCheckOf(m, 'emerging')) } : null, k + ' \u2014 ' + v)));
  }
}

// The "NEEDS DATA · x/3" meter: the verdict band, then how many of the
// three MATCH_CRITERIA critOf() finds (buys hedge funds, long/short or quant,
// technology focus), drawn as segments. Used by matchCard and by the Taranis
// fit cell on the iConnections results, so the two always look the same.
function critMeter(m, opts) {
  ensureMatchCss();
  const q  = bandOf(m);
  const ql = (q === 'rejected') ? 'reclaimed' : (BAND_LABEL[q] || q.replace(/_/g, ' '));
  // 4 Dec 2026 (simplified card): the qualification and the effective score (the stored one: a person's kept score, or
  // the rule's), the four score parts, and only when the latest calculation differs, one quiet line with it. A
  // person's decision is protected in the database (schema-40); the card does not talk about it.
  const qLabel = ql.charAt(0).toUpperCase() + ql.slice(1);
  // 7 Dec 2026: one score, the calculated one (bandOf / sortFit read calcOf); no "effective" or second score line.
  const fit = sortFit(m);
  const pct = (s) => s === null || s === undefined ? '' : Math.round(Number(s) * 100) + '%';
  return [
    criteriaPills(m),
    opts && opts.intent ? intentLine(m) : null,
    el('div', { class: 'mcard-score' },
      el('span', { class: 'mcard-q' }, qLabel),
      // No data available reads as zeros (0%, with 0/3 on the pills), as the user asked (4 Dec 2026).
      fit === null ? (q === 'needs_data' ? el('span', { class: 'mcard-fit' }, '0%') : null)
        : el('span', { class: 'mcard-fit' }, pct(fit))),
    weightLine(m),
    q === 'matched' && !sortHf(m) ? el('div', { class: 'mcard-hfnote' }, 'Hedge fund investing not confirmed') : null,
    q !== 'rejected' && cardTechAlertOnly(m) ? techAlertNote(m, opts && opts.noButton) : null,
    q === 'needs_data' ? el('div', { class: 'mcard-nodata', title: noDataTitle(m) }, noDataText(m)) : null].filter(Boolean);
}
// Database vs card (4 Dec 2026): the card shows the stored verdict and score. When the row's current data (after an
// enrichment) gives another verdict under the same rule, the card says so instead of hiding it. Nothing is written:
// stored verdicts change only through the approved, logged re-score. A person's verdict, the protected row 1358,
// rows waiting in To validate and merged rows are never flagged.
const STALE_GROUP = { matched: 'Matched', uncertain: 'Under review', low: 'Low fit', needs_data: 'No data available', rejected: 'Rejected' };
function staleOf(m) {
  if (!m || m._alloc || Number(m.id) === 1358 || ['pending', 'merged'].includes(String(m.validation_status || ''))) return null;
  if (typeof matchRulesReady === 'function' && !matchRulesReady()) return null;   // matching degraded: no comparison
  let r; try { r = rescore(m); } catch (_) { return null; }
  const cur = STALE_GROUP[bandOf(m)] || 'Review', now = STALE_GROUP[r.q] || 'Review';
  const manual = m.verdict_source === 'manual';
  // A person's decision: shown whenever today's calculation differs from it, in verdict or in score (4 Dec 2026).
  const stored = sortFit(m), calc = r.s === null || r.s === undefined ? null : Math.round(r.s * 100) / 100;
  if (manual && cur === now && (stored === null ? null : Math.round(stored * 100) / 100) === calc) return null;
  if (!manual && cur === now) return null;
  return { now, s: r.s, manual, sameVerdict: cur === now };
}
// The weighted parts of today's calculation, so a card can show how a score is made (L 40, T 45, E 10, S 5).
function scoreParts(m) {
  const c = critOf(m), em = emergingOf(m) === 'yes';
  const parts = [['long/short', 40, c[0]], ['Technology', 45, c[1]], ['emerging managers', 10, em], ['Space', 5, c[2]]].filter(p => p[2]);
  return parts.length ? parts.map(p => p[0] + ' ' + p[1]).join(' + ') : '';
}
// The four weighted parts of the score, each marked counted or not (4 Dec 2026): Space is a scoring part (5), not one
// of the three qualification criteria the "x/3" pills count, so a 3/3 card can have Space not counted (95%).
function weightLine(m) {
  if (!m) return null;
  // An allocator from the file: its own L / T / E / S (allocScore), the same values its pills and score use.
  const sc = m._alloc ? (m._allocScore || {}) : null;
  if (sc && sc.L === null && sc.T === null) return null;
  const c = sc ? [!!sc.L, !!sc.T, !!sc.S] : critOf(m), em = sc ? !!sc.E : emergingOf(m) === 'yes';
  const parts = [['Long/Short', 40, c[0]], ['Technology', 45, c[1]], ['Emerging Managers', 10, em], ['Space', 5, c[2]]];
  const total = parts.reduce((a, p) => a + (p[2] ? p[1] : 0), 0);
  return el('div', { class: 'mcard-weights', title: 'How the score is calculated: Long/Short 40, Technology 45, Emerging Managers 10, Space 5.' },
    ...parts.map(p => el('span', { class: 'mw-p ' + (p[2] ? 'on' : 'off'), title: p[0] + ': ' + (p[2] ? p[1] : 0) + ' of ' + p[1] }, el('span', { class: 'mw-n' }, p[0] === 'Emerging Managers' ? 'Emerging' : p[0]), el('b', null, (p[2] ? p[1] : 0) + '/' + p[1]))),
    el('span', { class: 'mw-t' }, '= ' + total + '%'));
}
function staleLine(m) {
  const st = staleOf(m);
  if (!st) return null;
  // A person's verdict is never changed by the rule (wi_keep_manual_verdict): the card says where the current data
  // points, and the Qualification control below is how a person changes it (4 Dec 2026: The Rotary Foundation, set to
  // No data by hand on 4 Nov while the data now meets 3 of 3).
  if (st.manual) {
    const parts = scoreParts(m);
    const why = String(m.fit_reason || '').replace(/^(Hedge fund investing not confirmed\. )+/, '').split(/(?<=\.)\s/)[0];
    return el('div', { class: 'mcard-stale mcard-manual', title: 'A verdict a person set is kept as it is, with the score stored when it was set. Change it with Qualification if you agree with the calculation.' },
      el('div', null, el('b', null, 'Calculated today: ' + st.now + (st.s === null || st.s === undefined ? ' (no score)' : ' ' + Math.round(st.s * 100) + '%')),
        parts ? ' = ' + parts : '', '. Not applied: the decision above was set by a person'
        + (m.verdict_set_at ? ' on ' + ymd(m.verdict_set_at) : '') + (st.sameVerdict ? ' (same verdict, different score).' : '.')),
      why && why.length > 12 ? el('div', { class: 'mcard-why' }, 'Stored note: “' + cutWords(why, 180) + '”') : null,
      el('div', null, 'To apply the calculation, change it with Qualification.'));
  }
  return el('div', { class: 'mcard-stale', title: 'The stored verdict predates the latest data on this row. It changes only through the approved re-score (backed up and logged).' },
    'Out of date: the current data gives ' + st.now + (st.s === null || st.s === undefined ? '' : ' ' + Math.round(st.s * 100) + '%') + ' — re-score pending approval');
}
// The alert-text-only technology note with its manual override (4 Dec 2026). The button is the person's Tech
// choice (setTech 'yes'): it is logged as "Set by a person", re-scores the row upward only, and is never applied by
// a workflow. Sample data and a list without a session show the note without the button.
function techAlertNote(m, noButton) {
  const box = el('div', { class: 'mcard-technote', title: 'Technology counts in full (45%), but it comes from the alert text; no With Intelligence profile line confirms it yet.' },
    el('span', null, TECH_ALERT_NOTE));
  if (!noButton && !DEMO && session && m && m.id != null) {
    const b = el('button', { type: 'button', class: 'btn btn-sm btn-quiet mcard-techbtn', title: 'Confirm technology yourself (recorded as your Tech choice).' }, 'Confirm tech');
    b.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!confirm('Confirm technology for ' + (m.investor_name || m.organization_name || 'this investor') + '?\n\nIt is saved as your Tech choice ("Set by a person") and the card is re-scored upward only.')) return;
      b.disabled = true;
      try { const { note } = await setTech(m, 'yes'); toast('Tech confirmed.' + note); box.replaceChildren(el('span', null, 'Technology confirmed by you.')); }
      catch (err) { toast(err.message, true); b.disabled = false; }
    });
    box.appendChild(b);
  }
  return box;
}
// "No data available on the platform" (4 Dec 2026) replaces "No signals" / "Needs data". It says whether the With
// Intelligence profile was checked: a linked profile with its summary stored means it was read and shows none of the
// criteria; a row without a stored profile is waiting for the enrichment (WI 01b / 01c) to read it.
function wiProfileChecked(m) { const ev = evidenceObj(m); return !!(ev.wi_investor_id && (ev.wi_summary || ev.wi_summary_equity_hedge !== undefined || m.wi_enriched_at)); }
function noDataText(m) { return wiProfileChecked(m) ? 'With Intelligence profile checked: no criteria stated' : 'With Intelligence profile not read yet'; }
function noDataTitle(m) { return wiProfileChecked(m)
  ? 'The With Intelligence profile was read and states none of long/short, technology, emerging managers or space.'
  : 'No With Intelligence profile is stored for this row yet; the enrichment reads it, then the row is re-scored.'; }
// The three criteria, each met (\u2713), not stated (?) or contradicted (\u2717).
function critRows(m) {
  ensureMatchCss();
  const crit = critOf(m);
  const stat = critStatus(m);
  const cr = el('div', { class: 'mcard-crit' });
  MATCH_CRITERIA.forEach((name, i) => {
    const st   = crit[i] ? 'yes' : (stat[i] === 'unknown' ? 'unknown' : 'no');
    const mark = st === 'yes' ? '\u2713' : st === 'unknown' ? '?' : '\u2717';
    const cls  = st === 'yes' ? 'yes' : st === 'unknown' ? 'unk' : 'no';
    const ev   = (st === 'yes' && name === 'Technology focus') ? techEvidenceOf(m) : '';
    const row  = el('div', { class: 'mcard-c' },
      el('span', { class: 'mk ' + cls }, mark),
      el('span', ev ? { class: 'mcard-ev', title: ev } : null, name));
    if (st === 'yes' && name === 'Long/short or quant' && !isStrong(m, sigText(m)) && lsFromProfile(m)) {
      row.appendChild(el('span', { class: 'mcard-unk', title: '"Equity hedge" in the With Intelligence profile or a stored intention counts as long/short (2 Dec 2026).' },
        '(equity hedge in the With Intelligence profile)'));
    } else if (st === 'yes' && name === 'Long/short or quant' && !isStrongCore(m, sigText(m))) {
      const how = equityInHf(m);
      if (how) row.appendChild(el('span', { class: 'mcard-unk', title: how === 'review'
          ? 'An "equity" strategy tag beside other asset classes or a long-only tag counts as full long/short (0.40; decided 2 Dec 2026).'
          : 'Long/short from equity in a hedge-fund context' + (evidenceObj(m).equity_long_short ? ': ' + evidenceObj(m).equity_long_short : '.') },
        how === 'review' ? '(equity tag: counts as long/short)' : '(equity in a hedge-fund context)'));
    }
    if (st === 'yes' && name === 'Technology focus' && techTier(m) <= 2) {
      const hfq = [m].concat(Array.isArray(m._intentions) ? m._intentions : []).map(techHfIntention).find(Boolean) || '';
      row.appendChild(el('span', { class: 'mcard-unk', title: techTier(m) === 1
          ? (hfq ? 'A hedge fund intention names it: ' + hfq : 'With Intelligence states a technology or AI interest for this investor (or a person set Tech to yes).')
            + ' Ranks first in "best match first".'
          : 'Technology comes from a general "primary investment themes" line only. Ranks after a stated interest in "best match first".' },
        techTier(m) === 1 ? (hfq ? 'in a hedge fund intention' : 'stated interest') : 'from themes line'));
    }
    if (st === 'yes' && name === 'Technology focus' && techTier(m) === 3) {
      row.appendChild(el('span', { class: 'mcard-unk', title: 'Technology comes from the alert text; the With Intelligence profile has no quote for it yet.' },
        '(alert text only, no profile quote)'));
    }
    if (st === 'no' && i === 0 && newestIntentionNoLS(m)) {
      row.appendChild(el('span', { class: 'mcard-unk', title: 'The strategy tags still list long/short, but the investor\u2019s newest intention does not ask for it.' },
        'Not in the newest intention'));
    }
    if (st === 'unknown') {
      const chk = name === 'Technology focus' ? focusCheckOf(m, 'tech') : name === 'Space' ? focusCheckOf(m, 'space') : null;
      row.appendChild(chk ? el('span', { class: 'mcard-unk', title: focusCheckTitle(chk) }, focusCheckLabel(chk))
                          : el('span', { class: 'mcard-unk' }, 'Not stated'));
    }
    cr.appendChild(row);
  });
  return cr;
}

function matchCard(m, opts) {
  opts = opts || {};
  ensureMatchCss();
  const crit  = critOf(m);
  const score = crit.filter(Boolean).length;
  const q     = bandOf(m);
  const rej0  = opts.reject ? true : effectivelyRejected(m);
  const tone  = opts.tone || (rej0 ? 'bad' : bandTone(q));

  // opts.variant: 'v-iconn' (purple) or 'v-preqin' (green) for the source tabs; none = the Opportunities colours.
  const card = el('div', { class: 'mcard ' + tone + (opts.variant ? ' ' + opts.variant : '') + (opts.look === 'alc' ? ' alc-look' : ''), 'data-mid': m && m.id !== undefined && m.id !== null ? String(m.id) : '' });
  if (opts.badge) card.appendChild(el('span', { class: 'mcard-src' }, opts.badge));
  // 17 Dec 2026 (Search): opts.place / opts.status say where the record sits (a pill under the name); opts.title names it.
  if (opts.place) card.setAttribute('data-place', opts.place);
  card.appendChild(el('h4', { class: 'mcard-h' }, opts.title || investorLabel(m)));
  if (opts.status) card.appendChild(opts.status);
  card.appendChild(el('div', { class: 'mcard-sub' },
    [typeLabel(m.investor_type) || (opts.look === 'alc' ? 'Type not stated' : ''),
     m.investor_country ? countryName(m.investor_country) : (opts.look === 'alc' ? 'Country not stated' : ''),
     aumText(m) ? 'AUM ' + aumText(m) + (m._alloc ? allocAumSuffix(m) : '') : (m.aum_band ? 'AUM ' + cleanText(m.aum_band) : (opts.look === 'alc' ? 'AUM not stated' : ''))]
      .filter(Boolean).join('  \u00B7  ') || '\u00A0'));
  // An allocator's type / country / AUM read from its With Intelligence profile says so (16 Dec 2026).
  const profNote = m && m._alloc ? allocProfileNote(m) : '';
  if (profNote) card.appendChild(el('div', { class: 'mcard-prof' }, profNote));

  const rejected = rej0;
  if (rejected) {
    let fails = (Array.isArray(opts.reject) && opts.reject.length) ? opts.reject : rejectFails(m);
    if (!fails.length) fails = [isNotMandate(m) ? 'Not an investor mandate' : 'Rejected'];
    const n = fails.length;
    // opts.rejectHead [label, line] (17 Dec 2026, Search): an alert set aside as news, not an investor mandate, says so
    // in a neutral colour; its stored automatic reason is listed as what it was set aside for, not as a fail.
    const head = Array.isArray(opts.rejectHead) ? opts.rejectHead : null;
    const col = head ? 'var(--ink-2)' : 'var(--bad)';
    card.appendChild(el('div', { class: 'mcard-score' },
      el('span', { style: 'color:' + col }, head ? head[0] : 'Rejected'),
      el('b', { style: 'color:' + col + ';font-family:var(--font-body);font-weight:600;font-size:12.5px;letter-spacing:.01em;text-transform:none' },
        head ? head[1] : isNotMandate(m) ? 'Not an investor mandate'
          : (n === 1 ? 'Fails one Taranis criterion' : 'Fails ' + n + ' Taranis criteria'))));
    if (!head) {
      const seg = el('div', { class: 'mcard-seg' });
      for (let i = 0; i < n; i++) seg.appendChild(el('div', { class: 'seg miss' }));
      card.appendChild(seg);
    }
    const cr = el('div', { class: 'mcard-crit' });
    fails.map(humanReason).filter(Boolean).forEach((name) => cr.appendChild(el('div', { class: 'mcard-c' },
      el('span', { class: 'mk ' + (head ? 'unk' : 'no') }, head ? '\u2013' : '\u2717'), el('span', null, name))));
    contextRows(cr, m);
    card.appendChild(cr);
  } else {
    // One block, top to bottom: the three criteria, the investment intention, the qualification and effective score,
    // the score parts; then the evidence and the next step (4 Dec 2026, simplified card).
    card.append(...critMeter(m, { noButton: !!m._alloc, intent: opts.look === 'alc' }));
    const cr = m._alloc ? allocCritRows(m) : critRows(m);
    contextRows(cr, m);
    card.appendChild(cr);
  }
  // Risks (stored + the screening line) and the next step, on every card (25 Nov 2026); on the Opportunities cards
  // always the same lines, plus what is missing (4 Dec 2026).
  if (!opts.noIntel) { const ib = intelBlock(m, { always: opts.look === 'alc' }); if (ib) card.appendChild(ib); }

  if (opts.reasonLine) {
    const rl = el('div', { class: 'mcard-reason ' + (opts.reasonTone || 'bad') });
    if (opts.reasonLabel) rl.appendChild(el('span', { class: 'mcard-reason-k' }, opts.reasonLabel));
    rl.appendChild(el('span', { class: 'mcard-reason-v' }, opts.reasonLine));
    card.appendChild(rl);
  }

  if (opts.extra) for (const n of [].concat(opts.extra)) if (n) card.appendChild(n);

  const acts = (opts.actions || []).filter(Boolean);
  const rawInts = (m && m._intentions) || [];
  if (Array.isArray(rawInts) && rawInts.length > 1) {
    const seen = {}, ints = [];
    for (const it of rawInts) {
      const sum = String(it.intention_summary || '').replace(/\s+/g, ' ').trim();
      const key = sum.toLowerCase() + '|' + String(it.ticket_min_usd || '');
      if (seen[key]) continue;
      seen[key] = 1;
      ints.push({ it: it, sum: sum });
    }
    if (ints.length > 1) {
      const box = el('div', { class: 'mcard-ints' });
      box.appendChild(el('div', { class: 'mcard-ints-h' }, ints.length + ' intentions'));
      for (const row of ints.slice(0, 10)) {
        const it = row.it;
        let sum = row.sum;
        sum = cutWords(sum, 130);
        const dt = el('span', { class: 'mcard-int-d' }, it.alert_date ? fmtDate(it.alert_date) : '');
        const tk = el('span', { class: 'mcard-int-t' }, (it.ticket_min_usd && Number(it.ticket_min_usd) > 0) ? money(it.ticket_min_usd) : '');
        const line = el('div', { class: 'mcard-int mcard-int-' + String(it.qualification || 'uncertain'),
          style: 'cursor:pointer', title: 'Open this intention' },
          el('div', { class: 'mcard-int-top' }, dt, tk),
          el('div', { class: 'mcard-int-s' }, sum || '\u2013'));
        line.addEventListener('click', (ev) => { ev.stopPropagation(); openMandate(it); });
        box.appendChild(line);
      }
      card.appendChild(box);
    }
  }
  if (opts.controls) {
    const list = Array.isArray(opts.controls) ? opts.controls : [opts.controls];
    for (const c of list) if (c) {
      const wrap = el('div', { style: 'margin-top:14px' }, c);
      card.appendChild(wrap);
    }
  }

  if (acts.length) {
    const row = el('div', { class: 'acts', style: 'margin-top:14px' });
    for (const a of acts) {
      row.appendChild(el('button', { class: 'btn btn-sm ' + (a.primary ? '' : 'btn-quiet'), onclick: a.run }, a.label));
    }
    card.appendChild(row);
  }
  if (!opts.noComments) card.appendChild(commentsBlock(m));
  return card;
}

const QUALIFICATIONS = [
  ['matched',   'Matched'],
  ['uncertain', 'Waiting for decision'],
  ['rejected',  'Rejected']
];

// Writes a person's verdict and takes back what the database stored, so the
// card, its mode (Matched / Waiting for decision / Rejected) and the counts
// follow the row as it really is. Then the Opportunities list is read afresh
// and the sidebar counts are refreshed at once, not at the next poll.
async function saveVerdict(m, patch) {
  const rows = await supaPatch('wi_mandates', 'id=eq.' + encodeURIComponent(m.id), patch, { returnRows: true });
  const row = Array.isArray(rows) && rows[0] ? rows[0] : patch;
  const keep = {};
  for (const k of ['qualification', 'new_qualification', 'new_fit_score', 'fit_reason', 'verdict_source',
                   'verdict_set_by', 'verdict_set_at', 'approved_at', 'approved_by', 'hf_evidence']) {
    if (k in row) keep[k] = row[k];
  }
  Object.assign(m, keep);
  OPPS_ROWS = null; OPPS_AT = 0;
  setTimeout(() => { try { poll(); } catch (_) {} }, 0);
  return keep;
}

function qualificationControl(m, after) {
  const cur = verdictGroup(m);
  const sel = el('select', { class: 'search', style: 'flex:none;min-width:150px' });
  let known = false;
  for (const [v, label] of QUALIFICATIONS) {
    const o = el('option', { value: v }, label);
    if (v === cur) { o.selected = true; known = true; }
    sel.appendChild(o);
  }
  if (!known && cur) {
    const o = el('option', { value: cur }, cur.replace(/_/g, ' '));
    o.selected = true;
    sel.insertBefore(o, sel.firstChild);
  }

  sel.addEventListener('change', async () => {
    const to = sel.value;
    if (to === cur) return;
    sel.disabled = true;
    try {
      const full = await fullMandate(m);
      const patch = Object.assign({ qualification: to }, verdictPatch(full, to), manualVerdict());
      if (to === 'rejected') { patch.approved_at = null; patch.approved_by = null; }
      const saved = await saveVerdict(m, patch);
      toast(saved.new_qualification === patch.new_qualification
        ? 'Qualification set to ' + to.replace(/_/g, ' ') + '.'
        : 'Saved, but the database kept ' + String(saved.new_qualification || '').replace(/_/g, ' ') + '.', saved.new_qualification !== patch.new_qualification);
      if (typeof after === 'function') after(to);
    } catch (e) {
      toast(e.message, true);
      sel.value = cur;
      sel.disabled = false;
    }
  });

  return el('label', { class: 'field', style: 'margin-bottom:0' },
    el('span', null, 'Qualification'), sel);
}

// A person's exact score (4 Dec 2026, permanent manual override). Saving it makes the row a person's decision
// (verdict_source manual, verdict_set_at now) with the current qualification kept, so the score and verdict stay
// exactly as set: the database (schema-40, wi_keep_manual_verdict) lets only a signed-in console user change them
// again and logs who, when, the previous and the new value in wi_manual_override_log. Today's calculation is still
// shown on the card, apart, for transparency.
function scoreOverrideControl(m, after) {
  const cur = sortFit(m);
  const inp = el('input', { type: 'number', min: '0', max: '100', step: '1', inputmode: 'numeric', class: 'search',
    style: 'width:84px;flex:none', value: cur === null || cur === undefined ? '' : String(Math.round(cur * 100)),
    'aria-label': 'Score in percent' });
  const btn = el('button', { type: 'button', class: 'btn btn-sm btn-quiet' }, 'Set score');
  btn.addEventListener('click', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const n = Number(inp.value);
    if (inp.value === '' || !isFinite(n) || n < 0 || n > 100) { toast('Enter a score from 0 to 100.', true); return; }
    const band = bandOf(m);
    if (!confirm('Set ' + (m.investor_name || m.organization_name || 'this record') + ' to ' + Math.round(n) + '% ('
      + (BAND_LABEL[band] || band) + ')?\n\nIt stays exactly as set until you change it.')) return;
    btn.disabled = true;
    try {
      const patch = Object.assign({ new_fit_score: Math.round(n) / 100, new_qualification: band, qualification: legacyQual(band) }, manualVerdict());
      const saved = await saveVerdict(m, patch);
      const ok = Math.round(Number(saved.new_fit_score) * 100) === Math.round(n);
      toast(ok ? 'Score set to ' + Math.round(n) + '%.' : 'Saved, but the database kept ' + Math.round(Number(saved.new_fit_score) * 100) + '%.', !ok);
      if (typeof after === 'function') after(band);
    } catch (err) { toast(err.message, true); btn.disabled = false; }
  });
  return el('label', { class: 'field', style: 'margin-bottom:0', title: 'Set an exact score. It stays as set until you change it.' },
    el('span', null, 'Score'), el('span', { style: 'display:flex;gap:6px;align-items:center' }, inp, el('span', null, '%'), btn));
}

// Tech: Not set / Yes / No, per row, on Opportunities and Rejected. The choice
// is the person's (is_tech_investor + tech_signal "Set by a person ..."), and
// the row is re-scored with it at once:
//   Yes - technology counts. The verdict and score only ever go up; a row the
//         rule rejects outright (a manager, no hedge funds) stays rejected.
//   No  - technology does not count. The row is re-scored, unless a person
//         already set its verdict, which is kept.
//   Not set - back to what the text says.
const TECH_CHOICES = [['', 'Not set'], ['yes', 'Yes'], ['no', 'No']];
function techChoiceOf(m) {
  if (!techSetByPerson(m) || typeof m.is_tech_investor !== 'boolean') return '';
  return m.is_tech_investor ? 'yes' : 'no';
}

async function setTech(m, choice) {
  const full = await fullMandate(m);
  const who = (session && session.email) || 'someone';
  const patch = choice === ''
    ? (techSetByPerson(full) ? { is_tech_investor: null, tech_signal: null } : {})
    : { is_tech_investor: choice === 'yes',
        tech_signal: 'Set by a person: ' + who + ', ' + localDay() };
  const next = Object.assign({}, full, patch);
  const r = rescore(next);
  const curBand = bandOf(full);
  const curScore = Number(full.new_fit_score);
  const manual = String(full.verdict_source || '') === 'manual';
  let note = '';
  if (r.q === 'rejected') {
    if (choice === 'yes' && curBand === 'rejected') note = ' It stays rejected: ' + (rejectFails(next)[0] || 'the rule rejects it whatever its technology') + '.';
  } else {
    const up = (VERDICT_RANK[r.q] || 0) > (VERDICT_RANK[curBand] || 0)
      || ((VERDICT_RANK[r.q] || 0) === (VERDICT_RANK[curBand] || 0) && (Number(r.s) || 0) > (isFinite(curScore) ? curScore : -1));
    const apply = choice === 'yes' ? up : !manual;
    if (apply && (r.q !== curBand || r.s !== (isFinite(curScore) ? curScore : null))) {
      Object.assign(patch, { new_qualification: r.q, new_fit_score: r.s, qualification: legacyQual(r.q) });
      if (choice === 'yes') Object.assign(patch, manualVerdict());
      note = ' Re-scored: ' + (BAND_LABEL[r.q] || r.q) + (r.s !== null && r.s !== undefined ? ' ' + Math.round(r.s * 100) + '%' : '') + '.';
    } else if (choice === 'no' && manual) {
      note = ' The verdict a person set is kept.';
    }
  }
  if (!Object.keys(patch).length) return { patch, note: ' Nothing to change.' };
  await supaPatch('wi_mandates', 'id=eq.' + encodeURIComponent(m.id), patch);
  Object.assign(m, patch);
  return { patch, note };
}

function techControl(m, after) {
  const cur = techChoiceOf(m);
  const sel = el('select', { class: 'search', style: 'flex:none;min-width:120px',
    title: 'Is this investor looking for technology? Your answer re-scores the row.' });
  for (const [v, label] of TECH_CHOICES) {
    const o = el('option', { value: v },
      v === '' ? (techQuoted(m) ? 'Not set (With Intelligence says yes)'
        : techOf(Object.assign({}, m, { tech_signal: null }), undefined) ? 'Not set (alert text says yes)' : 'Not set') : label);
    if (v === cur) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener('change', async () => {
    const to = sel.value;
    if (to === cur) return;
    sel.disabled = true;
    try {
      const { note } = await setTech(m, to);
      toast('Tech: ' + (to === 'yes' ? 'yes' : to === 'no' ? 'no' : 'not set') + '.' + note);
      if (typeof after === 'function') after();
    } catch (e) {
      toast(e.message, true);
      sel.value = cur;
      sel.disabled = false;
    }
  });
  return el('label', { class: 'field', style: 'margin-bottom:0' }, el('span', null, 'Tech'), sel);
}

// A verdict or approval made on a list card (Opportunities, Rejected): the page stays where it
// is. The card says what was done and its verdict controls are switched off; the list itself
// is redrawn the next time it is opened or filtered. Nothing here changes what is saved.
const SETTLED_TEXT = { approved: 'Approved \u2713', unapproved: 'Approval withdrawn \u2713',
  rejected: 'Rejected \u2713', matched: 'Marked as matched \u2713', uncertain: 'Sent to review \u2713' };
const VERDICT_BUTTONS = new Set(['Approve', 'Withdraw approval', 'Mark as matched', 'Send to review', 'Reconsider', 'Reject']);
function settleCard(m, to) {
  const id = String((m && m.id) == null ? '' : m.id).replace(/"/g, '');
  const text = SETTLED_TEXT[to] || ('Set to ' + String(to || '').replace(/_/g, ' ') + ' \u2713');
  for (const card of document.querySelectorAll('main .mcard[data-mid="' + id + '"]')) {
    card.classList.add('mcard-done');
    for (const b of card.querySelectorAll('button')) if (VERDICT_BUTTONS.has(b.textContent.trim())) b.disabled = true;
    for (const s of card.querySelectorAll('select')) s.disabled = true;
    let note = card.querySelector('.mcard-done-note');
    if (!note) {
      note = el('div', { class: 'mcard-done-note', role: 'status' });
      card.insertBefore(note, card.children[1] || null);
    }
    note.textContent = text;
  }
  OPPS_AT = 0;   // the next visit to Opportunities reads the list afresh
}
// For verdictActions / qualificationControl on a list card: approvals call after('approved')
// or after('opps') (withdrawn), verdicts after(<new verdict>).
function stayOnList(m, approval) {
  return (to) => settleCard(m, approval ? (to === 'approved' ? 'approved' : 'unapproved') : to);
}


function ensureTodayCss() {
  if (document.getElementById('taranis-droplist-css')) return;
  const s = document.createElement('style');
  s.id = 'taranis-droplist-css';
  s.textContent =
    ".droplist{display:flex;flex-direction:column;gap:8px}"
  + ".drop{border:1px solid var(--rule);border-radius:11px;background:var(--card);overflow:hidden;box-shadow:0 1px 2px rgba(16,35,58,.04)}"
  + ".drop:hover{border-color:#CFE6EF;box-shadow:0 2px 4px rgba(16,35,58,.05),0 10px 22px -12px rgba(0,120,160,.5)}"
  + ".drop.open{border-color:#CFE6EF;box-shadow:0 2px 4px rgba(16,35,58,.05),0 12px 26px -14px rgba(0,120,160,.55)}"
  + ".drop.read{opacity:.6}"
  + ".drop-h{width:100%;display:flex;align-items:center;gap:12px;padding:14px 16px;background:none;border:0;cursor:pointer;text-align:left;font:inherit}"
  + ".drop-dot{width:8px;height:8px;border-radius:50%;flex:none;background:var(--ink-3)}"
  + ".drop-dot.good{background:var(--good)}.drop-dot.signal{background:var(--signal)}.drop-dot.accent{background:var(--sky,#00A8D0)}"
  + ".drop-t{display:flex;flex-direction:column;min-width:0;flex:1}"
  + ".drop-name{font-family:var(--font-display);font-size:15px;font-weight:400;color:var(--ink);line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
  + ".drop-co{font-size:12px;color:var(--ink-3);margin-top:2px;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
  + ".drop-when{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);flex:none}"
  + ".drop-chev{flex:none;color:var(--ink-3);font-size:19px;line-height:1;transform:rotate(90deg)}"
  + ".drop.open .drop-chev{transform:rotate(270deg);color:var(--sky,#00A8D0)}"
  + ".drop-p{max-height:0;overflow:hidden;padding:0 18px 0 36px}"
  + ".drop.open .drop-p{max-height:640px;padding:2px 18px 16px 36px}"
  + ".drop-p .ev{font-size:13px}.drop-p .ev>div{margin:5px 0}.drop-p .ev .k{color:var(--ink-3);margin-right:8px}";
  document.head.appendChild(s);
}

function investorKey(m) {
  return String(resolvedInvestor(m).name || '').toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
}

const VERDICT_RANK = { matched: 5, uncertain: 4, low: 3, needs_data: 2, rejected: 1 };
function dedupeInvestors(rows) {
  if (!Array.isArray(rows)) return rows;
  // The investor's card is its strongest row by the console's verdict, then the
  // re-score (new_fit_score, the old score only where there is none), then
  // enrichment and recency. Ranking by the old fit_score alone let a needs_data
  // row front an investor whose other row is matched (a firm seen 8 Dec).
  const rank = (m) => [VERDICT_RANK[bandOf(m)] || 0, sortFit(m) || 0,
    m && m.wi_enriched_at ? 1 : 0, Number(m && m.id) || 0];
  const better = (a, b) => { const ra = rank(a), rb = rank(b); for (let i = 0; i < ra.length; i++) { if (ra[i] !== rb[i]) return ra[i] > rb[i]; } return false; };
  // 6 Dec 2026 (Find duplicates): one card per investor entity. The key is the With Intelligence investor id when the
  // row has one; a row without one joins the card of the investor whose name is the same once legal suffixes,
  // brackets and a leading "the" are set aside ("Quzago Capital Group Ltd" joins "... Limited"); otherwise its own
  // name. Two different With Intelligence ids are never joined (that needs a person's review), whatever the names say.
  const nameNorm = (m) => investorKey(m).replace(/\([^)]*\)/g, ' ').replace(/^the /, '')
    .replace(/\b(s\.?a|llc|l\.?p|ltd|limited|ag|gmbh|inc|plc|corp(oration)?|co)\b\.?/g, ' ').replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const wiOf = (m) => String((evidenceObj(m) || {}).wi_investor_id || '').trim();
  const nameToWi = new Map();
  for (const m of rows) { const w = wiOf(m), n = nameNorm(m); if (w && n && !nameToWi.has(n)) nameToWi.set(n, w); }
  const groups = new Map(), unnamed = [];
  for (const m of rows) {
    const w = wiOf(m), n = nameNorm(m);
    const key = w ? 'wi:' + w : (n && nameToWi.has(n) ? 'wi:' + nameToWi.get(n) : (n ? 'n:' + n : ''));
    if (!key) { unnamed.push(m); continue; }
    let g = groups.get(key);
    if (!g) { g = []; groups.set(key, g); }
    g.push(m);
  }
  const out = [];
  for (const g of groups.values()) {
    let best = g[0];
    for (const m of g) if (better(m, best)) best = m;
    if (g.length > 1) {
      const sorted = g.slice().sort((a, b) => {
        const da = String(a.alert_date || a.created_at || ''), db = String(b.alert_date || b.created_at || '');
        if (da !== db) return db < da ? -1 : 1;
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      });
      // Distinct alerts: the same alert delivered in several emails (same date, same text) counts once.
      const seenAlert = new Set();
      for (const x of sorted) seenAlert.add(String(x.alert_date || '') + '|' + String(x.intention_summary || '').toLowerCase().replace(/\s+/g, ' ').trim());
      best = Object.assign({}, best, { _intentions: sorted, _alertCount: seenAlert.size });
    }
    out.push(best);
  }
  const res = unnamed.concat(out);
  res.sort((a, b) => (Number(b && b.id) || 0) - (Number(a && a.id) || 0));
  return res;
}

// One sort for every mandate list (Opportunities, Rejected, Approved, Find),
// applied to the rows already filtered for display. Each tab remembers its own
// choice in this browser; nothing is written to the database.
const LIST_SORTS = [
  ['best',       'Score: best match first'],
  ['score_asc',  'Score: lowest first'],
  ['latest',     'Date: newest first'],
  ['oldest',     'Date: oldest first'],
  ['ticket',     'Ticket: biggest first'],
  ['ticket_asc', 'Ticket: smallest first'],
  ['aum',        'AUM: largest first'],
  ['aum_asc',    'AUM: smallest first'],
  ['name',       'Name: A–Z'],
  ['name_desc',  'Name: Z–A'],
  ['country',    'Country: A–Z'],
  ['unread',     'Unread first']
];
const SORT_KEY = 'taranis.listSort';
let listSort = {};
try { listSort = JSON.parse(localStorage.getItem(SORT_KEY) || '{}') || {}; } catch (_) { listSort = {}; }
const sortModeOf = (tab) => LIST_SORTS.some(([k]) => k === listSort[tab]) ? listSort[tab] : 'best';
function setSortMode(tab, mode) {
  listSort[tab] = mode;
  try { localStorage.setItem(SORT_KEY, JSON.stringify(listSort)); } catch (_) {}
}

// Every sort key is a number or a string, or null when the row has no value.
// Numbers are compared as numbers ("9" before "10"), dates as times and names
// as text, ignoring case and accents. Empty values go to the bottom in both
// directions.
const numOrNull = (v) => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,\s]/g, ''));
  return isFinite(n) ? n : null;
};
// The score the card shows: the DB re-score once a verdict is set (no score
// there means none, not the intake's old fit_score), the old score otherwise.
// Rounded to 4 places so 0.74 stored by the database and 0.7400000001 worked out
// in the browser tie, and the tie-breaks below decide between them.
const sortFit = (m) => {
  if (!m) return null;
  // 7 Dec 2026: the calculated score for an open pipeline record (calcOf); a number, compared as a number.
  const c = calcOf(m);
  if (c) return c.s;
  const n = m.new_qualification ? numOrNull(m.new_fit_score) : numOrNull(m.fit_score);
  return n === null ? null : Math.round(n * 10000) / 10000;
};
// Practical-fit tie-breakers (6 Dec 2026). Verified values only: a missing one returns null and sorts last.
// Minimum ticket (USD) and minimum fund size, i.e. the smallest manager AUM the allocator invests with (USD): the record's
// own values, not its AUM.
const sortTicketMin = (m) => { const n = m ? numOrNull(m.ticket_min_usd) : null; return n !== null && n > 0 ? n : null; };
const sortFundMin = (m) => { const n = m ? numOrNull(m.min_manager_aum_usd) : null; return n !== null && n > 0 ? n : null; };
// Geography (user, 6 Dec 2026): Switzerland 0, United Kingdom 1 (London 0.5, first within it), United Arab Emirates 2,
// any other stated country 3, no country on file null (last).
function geoRank(m) {
  const c = String((m && m.investor_country) || '').trim().toUpperCase();
  if (!c) return null;
  if (c === 'CH' || c === 'SWITZERLAND') return 0;
  if (c === 'GB' || c === 'UK' || c === 'UNITED KINGDOM') return /\blondon\b/i.test(String(m.investor_city || '')) ? 0.5 : 1;
  if (c === 'AE' || c === 'UAE' || c === 'UNITED ARAB EMIRATES') return 2;
  return 3;
}
// Verified Preqin information: a Preqin profile link, or Preqin facts recorded with the allocator (not a link alone
// for compatibility, only as the last tie-breaker).
// Tie-breaker 4 (7 Dec 2026): platform coverage, iConnections and Preqin. 2 = on both, 1 = on one, 0 = neither. Ranking only:
// it never changes a score or a verdict.
function hasPreqinInfo(m) {
  const as = !m ? [] : m._alloc ? [m._alloc] : (Array.isArray(m._allocs) ? m._allocs : []);
  // 9 Dec 2026: an iConnections link under /list/external/ is the External Allocators list (Preqin data): it counts as
  // Preqin, not as iConnections. Only a native iConnections page counts as iConnections (platformKind).
  const pq = as.some(a => a && (a.preqin_url || isPreqinExt(a.iconn_url) || /\bPreqin\b/.test(String(a.iconn_notes || '')))) ? 1 : 0;
  const ic = as.some(a => a && iconnNative(a.iconn_url)) ? 1 : 0;
  return pq + ic;
}
// Confirmed hedge fund evidence on the card: on its own row or on any alert it folds.
const sortHf = (m) => {
  if (!m) return 0;
  if (hfConfirmed(m)) return 1;
  return (Array.isArray(m._intentions) ? m._intentions : []).some(hfConfirmed) ? 1 : 0;
};
// The verdict's place in "best match first".
const BEST_VERDICT_ORDER = { matched: 0, uncertain: 1, needs_data: 2, low: 3, rejected: 4 };
const sortVerdict = (m) => { const v = BEST_VERDICT_ORDER[bandOf(m)]; return v === undefined ? 5 : v; };
// How many of the three criteria the card meets; worked out once per row.
const CRIT_N = new WeakMap();
const sortCrit = (m) => {
  if (!m || typeof m !== 'object') return 0;
  if (!CRIT_N.has(m)) CRIT_N.set(m, critOf(m).filter(Boolean).length);
  return CRIT_N.get(m);
};
const sortTicket = (m) => {
  const hi = numOrNull(m && m.ticket_max_usd);
  if (hi !== null && hi > 0) return hi;
  const lo = numOrNull(m && m.ticket_min_usd);
  return lo !== null && lo > 0 ? lo : null;
};
const sortAum = (m) => { const a = numOrNull(m && m.aum_usd); return a !== null && a > 0 ? a : null; };
const timeOf = (v) => { if (!v) return null; const t = Date.parse(String(v)); return isFinite(t) ? t : null; };
// An investor's card folds several alerts: its date is the newest of them.
const sortDate = (m) => {
  if (!m) return null;
  let best = timeOf(m.alert_date) ?? timeOf(m.created_at);
  for (const x of (Array.isArray(m._intentions) ? m._intentions : [])) {
    const t = timeOf(x && x.alert_date) ?? timeOf(x && x.created_at);
    if (t !== null && (best === null || t > best)) best = t;
  }
  return best;
};
const sortText = (v) => { const s = String(v == null ? '' : v).trim(); return s ? s : null; };
const sortName = (m) => sortText(m && (m.investor_name || m.organization_name));
const sortCountry = (m) => { const c = sortText(m && m.investor_country); return c ? (OPPS_COUNTRY_NAMES[c.toUpperCase()] || c) : null; };
const TEXT_ORDER = (typeof Intl !== 'undefined' && Intl.Collator)
  ? new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare
  : (a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0;
const keyCmp = (a, b) => typeof a === 'string' ? TEXT_ORDER(a, b) : (a < b ? -1 : a > b ? 1 : 0);
// dir 1 = ascending, -1 = descending; null always last.
const orderBy = (key, dir) => (x, y) => {
  const a = key(x), b = key(y);
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return dir * keyCmp(a, b);
};

function sortMandates(rows, mode) {
  const byId = (x, y) => (Number(y && y.id) || 0) - (Number(x && x.id) || 0);
  const then = (...cs) => (x, y) => { for (const c of cs) { const r = c(x, y); if (r) return r; } return 0; };
  const byName = orderBy(sortName, 1);
  // Equal scores: more of the three criteria met first, then the most recent
  // alert or intention, then confirmed hedge fund evidence, then name and id so
  // the order never changes between redraws.
  const hfFirst = (x, y) => sortHf(y) - sortHf(x);
  const ties = [orderBy(sortCrit, -1), orderBy(sortDate, -1), hfFirst, byName, byId];
  // Best match first (11 Nov 2026): the verdict first (Matched, Review, Needs
  // data, Low fit, then Rejected where a list shows it), then the score, then
  // the ties above. A review capped at 74% never ranks above a match.
  // Within a verdict, stronger long/short evidence first (lsTier, 13 Nov 2026: long/short equity, then
  // equity hedge, then plain equity), then stronger technology evidence (techTier, 12 Nov 2026): a stated
  // tech / AI interest, then a themes line, then alert text only, then none.
  // 17 Nov 2026: within a verdict the score comes first (100% above 95% above 90%), then the long/short and
  // Technology evidence tiers break ties between equal scores.
  // 4 Dec 2026: within a verdict, cards whose technology comes from the alert text only sort below the others
  // (confirmed technology, or none needed), whatever their score.
  const softLast = (m) => cardTechAlertOnly(m) ? 1 : 0;
  // 4 Dec 2026 (the user's ranking): 1. the three criteria met (Strong, Tech, Emerging Managers): 3/3, 2/3, 1/3, 0/3;
  // 2. the verdict (Matched before Under review) within the same count; 3. the highest fit score. A 3/3 card ranks above
  // a 2/3 card even when the 2/3 card is Matched and the 3/3 card is Under review. Alert-text-only technology then
  // breaks ties between equal scores.
  // The hierarchy (user, 4 Dec 2026, latest): 1 criteria met (3/3 > 2/3 > 1/3 > 0/3); 2 a primary Long/Short Equity
  // strategy; 3 primary AI / Financial Technology / technology themes (AI 4 + FinTech 2 + technology 1, primary only);
  // 4 Matched before Under review; 5 the effective score (the stored one: a person's locked score, else the rule's).
  // Secondary mentions (intentRank) only break the remaining ties; incidental mentions count for nothing. Same order
  // on load, refresh, filters and every view (one comparator).
  // 6 Dec 2026 (user): records still equal after the effective score are ordered by practical fit: the smaller verified
  // minimum ticket first, then the smaller minimum fund size, then geography (Switzerland, United Kingdom with London
  // first, United Arab Emirates, then the rest), then verified Preqin information. A missing value sorts after every
  // stated one and is never filled in. None of these can lift a record over a higher criteria count, intention,
  // qualification or score.
  // 6 Dec 2026 (user, IAS / Albacore): 1 the score (the effective score shown on the card), highest first; 2 criteria
  // met; 3 affirmative thematic interest (intentRank: primary Long/Short Equity, AI, FinTech, technology; a theme named
  // after restrictive wording such as "avoids ... AI" counts nothing); 4 smaller minimum ticket; 5 smaller minimum fund
  // size; 6 Switzerland, UK (London first), UAE, others; 7 Preqin information. No later key can lift a lower score.
  const best = then(orderBy(sortFit, -1), orderBy(crit3Count, -1), orderBy(intentRank, -1),
    orderBy(sortTicketMin, 1), orderBy(sortFundMin, 1), orderBy(geoRank, 1), orderBy(hasPreqinInfo, -1),
    orderBy(sortVerdict, 1), orderBy(softLast, 1), orderBy(lsTier, 1), orderBy(techTier, 1), ...ties);
  const cmp = {
    best:       best,
    score_asc:  then(orderBy(sortFit, 1), ...ties),
    latest:     then(orderBy(sortDate, -1), byId),
    oldest:     then(orderBy(sortDate, 1), byId),
    ticket:     then(orderBy(sortTicket, -1), best),
    ticket_asc: then(orderBy(sortTicket, 1), best),
    aum:        then(orderBy(sortAum, -1), best),
    aum_asc:    then(orderBy(sortAum, 1), best),
    name:       then(byName, byId),
    name_desc:  then(orderBy(sortName, -1), byId),
    country:    then(orderBy(sortCountry, 1), byName, byId),
    unread:     then((x, y) => ((x && x.seen_at) ? 1 : 0) - ((y && y.seen_at) ? 1 : 0), best)
  }[mode] || best;
  return (rows || []).slice().sort(cmp);
}

// The Sort dropdown, styled like the other toolbar selects. scope says what the
// sort covers, so a capped list is not read as "across everything".
function sortControl(tab, onChange, scope) {
  const s = el('select', { class: 'search', style: 'flex:0 1 220px;min-width:180px', 'aria-label': 'Sort' });
  for (const [k, l] of LIST_SORTS) s.appendChild(el('option', { value: k }, l));
  s.value = sortModeOf(tab);
  s.addEventListener('change', () => { setSortMode(tab, s.value); onChange(s.value); });
  return el('div', { class: 'toolbar', style: 'margin-bottom:12px' },
    el('span', { class: 'mono', style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3)' }, 'Sort'),
    s,
    scope ? el('span', { class: 'mono', style: 'font-size:11.5px;color:var(--ink-3)' }, scope) : null);
}

function entry(o) {
  const rail = el('div', { class: 'entry-rail' },
    o.tone ? el('span', { class: 'dot ' + o.tone }) : null,
    (o.rail && !/^#\d+$/.test(String(o.rail)))
      ? el('span', { class: 'rail-n', title: String(o.rail), style: 'opacity:.32' }, o.rail)
      : null);

  const ev = el('div', { class: 'ev' });
  for (const [k, v] of (o.evidence || [])) {
    if (v === null || v === undefined || v === '') continue;
    const hot = /last email|email|starts|on\s/.test(k);
    const key = String(k).trim();
    let node;
    if (/^score$/i.test(key)) {
      node = scoreChip(v, o.record);
    } else if (typeof v === 'number' || (/^-?\d+(\.\d+)?$/.test(String(v)) && !/url|id$|pass|code|pin|phone|tel|ref/i.test(key))) {
      node = document.createTextNode(num(v));
    } else if (hot) {
      node = el('span', { class: 'gold' }, String(v));
    } else {
      node = document.createTextNode(String(v));
    }
    const kl = String(k).trim();
    ev.appendChild(el('div', null, el('span', { class: 'k' }, kl.charAt(0).toUpperCase() + kl.slice(1)), node));
  }

  const call = o.callout
    ? el('div', { class: 'callout ' + (o.calloutTone || '') },
        o.calloutLabel ? el('span', { class: 'callout-k' }, o.calloutLabel) : null,
        el('span', { class: 'callout-v' }, o.callout))
    : null;

  const main = el('div', { class: 'entry-main' },
    el('p', { class: 'entry-act' }, o.action),
    o.who ? el('p', { class: 'entry-who' }, o.who) : null,
    call,
    (o.evidence && o.evidence.length) ? ev : null);

  if (o.tags && o.tags.length) {
    const row = el('div', { class: 'acts' });
    for (const t of o.tags) row.appendChild(el('span', { class: 'tag ' + (t[1] || '') }, t[0]));
    main.insertBefore(row, main.firstChild.nextSibling);
  }
  if (o.actions && o.actions.length) {
    const row = el('div', { class: 'acts' });
    for (const a of o.actions) {
      row.appendChild(el('button', { class: 'btn btn-sm ' + (a.primary ? '' : 'btn-quiet'), onclick: a.run }, a.label));
    }
    main.appendChild(row);
  }
  if (o.comments) main.appendChild(commentsBlock(o.comments));
  return el('div', { class: 'entry' + (o.tone ? ' ' + o.tone : '') }, rail, main);
}

function askAbout(q, mode) {
  PENDING.q = q;
  PENDING.qmode = mode || 'local';
  go('ask');
}

function empty(headline, note) {
  return el('div', { class: 'empty' },
    el('div', { class: 'big' }, headline),
    el('p', null, note || ''));
}

// Both loaders leave whatever is on screen until the data is in, then clear
// and draw in one go; inside a staged view they hold the swap until drawn.
// Each fill()/load() into a node supersedes the ones before it: when a
// slower, older request (a search typed earlier, the previous filter) answers
// after a newer one, it is dropped instead of drawing over the newer result.
let fillSeq = 0;

async function fill(body, get, draw) {
  const st = stageOf(body);
  const seq = body._fillSeq = ++fillSeq;
  if (st) st.pending++;
  try {
    const rows = await get();
    if (body._fillSeq !== seq) return;
    clear(body); body.classList.remove('is-busy');
    draw(rows);
  } catch (e) {
    if (body._fillSeq !== seq) return;
    clear(body); body.classList.remove('is-busy');
    body.appendChild(el('div', { class: 'banner' }, el('b', null, 'Could not load. '), e.message));
  } finally {
    if (st) settleStage(st);
  }
}

async function load(body, action, payload, draw) {
  const st = stageOf(body);
  const seq = body._fillSeq = ++fillSeq;
  if (st) st.pending++;
  try {
    const data = await callGateway(action, payload);
    if (body._fillSeq !== seq) return;
    clear(body); body.classList.remove('is-busy');
    draw(data);
  } catch (e) {
    if (body._fillSeq !== seq) return;
    clear(body); body.classList.remove('is-busy');
    body.appendChild(el('div', { class: 'banner' },
      el('b', null, 'Could not load. '), e.message));
  } finally {
    if (st) settleStage(st);
  }
}

/* --------------------------------------------------------------- renders */

const RENDER = {};

async function wiStrip(host) {
  try {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const rows = await readRows('wi_mandates',
      'select=qualification,hard_fail_reasons,created_at'
      + '&created_at=gte.' + since + '&' + NOT_PENDING + '&limit=500', 'wi.mandates.list', {});
    if (!rows.length) return;

    const by = { matched: 0, uncertain: 0, rejected: 0 };
    const why = {};
    for (const r of rows) {
      const q = String(r.qualification || '').toLowerCase();
      if (by[q] !== undefined) by[q] += 1;
      if (q !== 'rejected') continue;
      let reasons = r.hard_fail_reasons;
      if (typeof reasons === 'string') { try { reasons = JSON.parse(reasons); } catch (_) { reasons = []; } }
      if (!Array.isArray(reasons) || !reasons.length) reasons = ['not stated'];
      for (const x of reasons) { const k = String(x).trim(); if (k) why[k] = (why[k] || 0) + 1; }
    }
    const top = Object.keys(why).sort((x, y) => why[y] - why[x]).slice(0, 5);

    const num = (n, lbl, cls) => el('div', { style: 'min-width:96px' },
      el('div', { style: 'font-size:11.5px;letter-spacing:.02em;color:var(--ink-3)' }, lbl),
      el('div', { style: 'font-size:26px;font-weight:600;letter-spacing:.01em;' + (cls || '') }, String(n)));

    const box = el('div', { style: 'border:1px solid var(--rule);border-radius:10px;padding:16px 18px;margin-bottom:22px;background:var(--card)' },
      el('p', {
        style: 'font-size:12px;letter-spacing:.02em;color:var(--ink-3);margin:0 0 14px' },
        'Screening \u2014 last 7 days'),
      el('div', { style: 'display:flex;gap:26px;flex-wrap:wrap;margin-bottom:' + (top.length ? '14px' : '0') },
        num(rows.length, 'Screened'),
        num(by.matched, 'Matched', 'color:var(--good)'),
        num(by.uncertain, 'To review', 'color:var(--signal)'),
        num(by.rejected, 'Rejected', 'color:var(--bad)')));

    if (top.length) {
      box.appendChild(el('p', {
        style: 'font-size:12px;letter-spacing:.02em;color:var(--ink-3);margin:0 0 8px' },
        'Why they were rejected'));
      const list = el('div', { class: 'ev' });
      for (const k of top) {
        list.appendChild(el('div', null,
          el('span', { class: 'k' }, String(why[k]).padStart(3, ' ') + '  '), k));
      }
      box.appendChild(list);
      box.appendChild(el('div', { class: 'acts' },
        el('button', { class: 'btn btn-sm btn-quiet', onclick: () => go('opps') }, 'See the mandates'),
        by.uncertain ? el('button', { class: 'btn btn-sm', onclick: () => {
          oppsView = 'pending'; go('opps');
        } }, by.uncertain + ' waiting on you') : null));
    }
    host.insertBefore(box, host.firstChild);
  } catch (_) { /* the feed still shows without it */ }
}

function notificationMandateId(n) {
  if (n && n.mandate_id) return String(n.mandate_id);
  const m = String((n && n.review_id) || '').match(/^wi-(\d+)-/);
  return m ? m[1] : null;
}

async function openMandateById(id, fallbackTab) {
  // If the person moves to another tab while the row loads, they stay there.
  const from = current;
  try {
    const rows = await supaSelect('wi_mandates',
      'select=*&limit=1&id=eq.' + encodeURIComponent(id));
    if (current !== from) return;
    if (rows && rows[0]) return openMandate(rows[0]);
    toast('That opportunity is no longer in the table.', true);
  } catch (e) {
    toast(e.message, true);
  }
  if (fallbackTab) go(fallbackTab);
}

RENDER.today = function (body) {
  clear(body);
  const strip = el('div');
  body.appendChild(strip);
  wiStrip(strip);

  const feed = el('div');
  body.appendChild(feed);
  body = feed;

  fill(body, async () => {
    const cutoff = new Date(Date.now() - 7 * 86400000).toISOString();
    const mands = await readRows('wi_mandates',
      'select=*&' + VERDICT_OPEN + '&created_at=gte.' + cutoff
      + '&order=id.desc&limit=150', 'today.mandates', {});
    return { mands: mands };
  }, (d) => {
    const seen = (m) => !!m.seen_at;
    const grouped = dedupeInvestors(d.mands || []);

    const VIEWS = [['new', 'New'], ['read', 'Cleared']];
    if (['new', 'read'].indexOf(todayView) === -1) todayView = 'new';
    const chips = el('div', { class: 'chips', style: 'margin-bottom:14px' });
    for (const [k, lbl] of VIEWS) {
      const on = todayView === k;
      const n = grouped.filter(m => (k === 'read' ? seen(m) : !seen(m))).length;
      const c = el('button', { class: 'chip', onclick: () => { todayView = k; go('today'); } }, lbl + '  ' + n);
      c.style.borderColor = on ? 'var(--accent)' : '';
      c.style.color = on ? 'var(--accent)' : '';
      c.style.fontWeight = on ? '600' : '';
      chips.appendChild(c);
    }
    body.appendChild(chips);

    const rows = grouped.filter(m => (todayView === 'read' ? seen(m) : !seen(m)));
    if (!rows.length) {
      return body.appendChild(todayView === 'read'
        ? empty('Nothing cleared yet', 'Investors you mark as read collect here.')
        : empty('You are up to date', 'New investors worth a decision land here.'));
    }
    const grid = el('div', { class: 'matchgrid' });
    body.appendChild(grid);
    for (const m of rows) {
      const band = scoreBand(m);
      const tone = band === 'matched' ? 'good' : band === 'rejected' ? 'bad' : 'signal';
      grid.appendChild(matchCard(m, {
        tone: tone,
        actions: [
          { label: 'View the mandate', primary: true, run: () => { markSeen(m).catch(() => {}); openMandate(m); } },
          { label: 'Fill a gap', run: () => fillSheet(m) },
          seen(m) ? null : { label: 'Mark as read', run: async () => {
              try { await markSeen(m); go('today'); } catch (e) { toast(e.message, true); } } }
        ].filter(Boolean)
      }));
    }
  });
};

RENDER.intake = function (body) {
  clear(body);

  let data = null;
  let view = intakeView;

  const VIEWS = [
    ['all',        'Everything',   'accent'],
    ['matched',    'Accepted',     'good'],
    ['uncertain',  'Needs review', 'signal'],
    ['rejected',   'Rejected',     'bad'],
    ['incomplete', 'To complete',  'signal'],
    ['unread',     'Nothing read', 'bad']
  ];

  const chips = el('div', { class: 'chips' });
  const btns  = {};
  const list  = el('div', { style: 'margin-top:14px' });
  body.append(chips, list);

  // The verdict (new_qualification where the re-score set one), in the three
  // buckets the chips use, so a row re-scored to rejected is not "accepted".
  const verdict = (m) => {
    const nq = String(m.new_qualification || '').trim().toLowerCase();
    return nq ? legacyQual(nq) : String(m.qualification || '').trim().toLowerCase();
  };
  const shown   = (m) => view === 'all' || verdict(m) === view;

  const jarr = (v) => {
    let x = v;
    for (let n = 0; n < 2 && typeof x === 'string'; n++) { try { x = JSON.parse(x); } catch (_) { x = []; } }
    return Array.isArray(x) ? x.map(s => String(s).trim()).filter(Boolean) : [];
  };

  const gapsOf = (m) => {
    const blank = (v) => v === null || v === undefined || String(v).trim() === '';
    const g = [];
    if (blank(m.investor_country))   g.push('investor_country');
    if (blank(m.investor_type))      g.push('investor_type');
    if (blank(m.contact_name))       g.push('contact_name');
    if (blank(m.ticket_min_usd))     g.push('ticket_min_usd');
    if (blank(m.aum_usd) && blank(m.aum_band)) g.push('aum_usd');
    if (blank(m.linkedin_url))       g.push('linkedin_url');
    if (blank(m.allocation_timing))  g.push('allocation_timing');
    if (!jarr(m.strategies).length)  g.push('strategies');
    return g;
  };

  for (const v of VIEWS) {
    btns[v[0]] = el('button', { class: 'chip',
      onclick: () => { view = v[0]; intakeView = view; paintChips(); paint(); } }, v[1]);
    chips.appendChild(btns[v[0]]);
  }

  function paintChips() {
    for (const [key, label, tone] of VIEWS) {
      const b = btns[key];
      const on = key === view;
      b.style.borderColor = on ? 'var(--' + tone + ')' : '';
      b.style.color       = on ? 'var(--' + tone + ')' : '';
      b.style.fontWeight  = on ? '600' : '';
      if (data) {
        let n = 0;
        if (key === 'incomplete') {
          n = (data.incomplete || []).length;
        } else if (key === 'unread') {
          n = data.emails.filter(e => !e.items.length).length;
        } else {
          for (const e of data.emails) {
            n += (key === 'all') ? e.items.length
                                 : e.items.filter(m => verdict(m) === key).length;
          }
        }
        b.textContent = label + '  ' + n;
        b.classList.toggle('chip-zero', !n);
      } else {
        b.textContent = label;
      }
    }
  }

  function paintIncomplete() {
    const rows = data.incomplete || [];
    list.appendChild(el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;margin:0 0 14px' },
      'Already sent to the team, but with fields the alert never stated. '
      + 'Best fit score first. This is the one view that looks past today.'));

    if (!rows.length) {
      return list.appendChild(empty('Nothing to complete',
        'Every mandate published in the last month has what it needs.'));
    }

    for (const m of rows) {
      const g = gapsOf(m);
      list.appendChild(entry({
        tone: 'signal',
        rail: '#' + m.id,
        action: investorLabel(m),
        who: [orgLabel(m), m.investor_country, m.investor_city].filter(Boolean).join('  \u00B7  '),
        callout: g.map(fieldLabel).join(', '),
        calloutLabel: g.length === 1 ? 'One field missing' : g.length + ' fields missing',
        calloutTone: 'signal',
        record: m,
        evidence: [
          ['score     ', scoreText(m.new_fit_score)],
          ['published ', m.published_at ? fmtDate(m.published_at) : null],
          ['ticket    ', money(m.ticket_min_usd)],
          ['strategy  ', tagList(m.strategies)],
          ['WI filed as', tagLabel(m.investor_tag)]
        ],
        tags: [['published', 'good'], [g.length + (g.length === 1 ? ' gap' : ' gaps'), 'signal']],
        actions: [
          { label: 'Fill the gaps', primary: true, run: () => fillSheet(m) },
          { label: 'View the mandate', run: () => openMandate(m) }
        ]
      }));
    }
  }

  function paint() {
    clear(list);
    if (view === 'incomplete') return paintIncomplete();

    const emails = (data && data.emails) || [];
    if (!emails.length) {
      return list.appendChild(empty('Nothing in yet today',
        'Alerts appear here as soon as WI 01 finishes reading them.'));
    }

    if (view === 'unread') {
      list.appendChild(el('div', { class: 'banner' },
        el('b', null, 'Stored, but nothing could be read out. '),
        'The splitter found no "Asset class:" line, which usually means the '
        + 'forward arrived without its HTML. The alert is safe in wi_raw_emails, '
        + 'so re-sending it as HTML and replaying is enough to recover it.'));
    }

    let drawn = 0, shownEmails = 0;
    for (const e of emails) {
      const keep   = e.items.filter(shown);
      const silent = !e.items.length;

      if (view === 'unread') { if (!silent) continue; }
      else if (view !== 'all' && !keep.length) continue;

      const forwarded = /megarbane/i.test(String(e.from_addr || ''));
      const count = (view === 'all' || silent)
        ? (e.items.length + (e.items.length === 1 ? ' item' : ' items'))
        : (keep.length + ' of ' + e.items.length + ' items');

      shownEmails++;

      if (view !== 'all' && view !== 'unread') {
        list.appendChild(el('p', { class: 'mono',
          style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;'
               + 'color:var(--ink-3);margin:24px 0 9px' },
          (cleanText(e.subject) || 'No subject') + '  \u00B7  ' + count));
      } else {
      list.appendChild(el('div', { class: 'entry' + (silent ? ' bad' : '') },
        el('div', { class: 'entry-rail' },
          el('span', { class: 'dot ' + (silent ? 'bad' : 'good') })),
        el('div', { class: 'entry-main' },
          el('p', { class: 'entry-act' }, cleanText(e.subject) || 'No subject'),
          el('p', { class: 'entry-who' },
            (forwarded ? 'Forwarded by ' + cleanText(e.from_addr)
                       : 'Sent direct by With Intelligence')
            + '  \u00B7  ' + fmtDate(e.received_at)),
          silent
            ? el('div', { class: 'callout bad' },
                el('span', { class: 'callout-k' }, 'Nothing read out of this'),
                el('span', { class: 'callout-v' },
                  'The message was stored but no item was found in it. Usually the '
                  + 'forward arrived without its HTML, so there was no "Asset class:" '
                  + 'line to split on.'))
            : el('div', { class: 'ev' },
                el('div', null,
                  el('span', { class: 'k' }, 'read out  '),
                  document.createTextNode(count)))
        )));
      }

      for (const m of keep) {
        drawn++;
        const q = verdict(m);
        const tone = q === 'matched' ? 'good' : q === 'uncertain' ? 'signal' : 'bad';
        list.appendChild(entry({
          tone,
          rail: '#' + m.id,
          action: m.investor_name || m.organization_name || ('Item #' + m.id),
          who: asText(m.intention_summary),
          record: m,
          evidence: [
            ['WI filed as', tagLabel(m.investor_tag)],
            ['country    ', asText(m.investor_country)],
            ['type       ', tagLabel(m.investor_type)],
            ['strategy   ', tagList(m.strategies)],
            ['ticket     ', money(m.ticket_min_usd)],
            ['score      ', scoreText(m.new_fit_score)]
          ],
          tags: [[q, tone]],
          actions: [
            { label: 'Open it', primary: true,
              run: () => go(q === 'rejected' ? 'rejected' : 'opps') }
          ]
        }));
      }
    }

    if (view !== 'all' && !drawn && !shownEmails) {
      list.appendChild(empty(
        view === 'unread' ? 'Everything was read' : 'Nothing under that filter',
        view === 'unread'
          ? 'Every alert that arrived today was split into items successfully.'
          : 'Today\'s post carried no items with that verdict.'));
    }
  }

  paintChips();
  list.appendChild(el('p', { class: 'mono',
    style: 'color:var(--ink-3);font-size:12px' }, 'Loading…'));

  fill(list, async () => {
    if (DEMO) return { demo: true, emails: [], incomplete: [] };

    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const monthBack = new Date(Date.now() - 30 * 864e5).toISOString();

    const [emails, published] = await Promise.all([
      supaSelect('wi_raw_emails',
        'select=id,from_addr,subject,received_at'
        + '&received_at=gte.' + encodeURIComponent(dayStart.toISOString())
        + '&order=received_at.desc&limit=50'),
      supaSelect('wi_mandates',
        'select=*&published_at=not.is.null&' + VERDICT_OPEN
        + '&created_at=gte.' + encodeURIComponent(monthBack)
        + '&order=new_fit_score.desc.nullslast,fit_score.desc.nullslast&limit=200')
    ]);

    const incomplete = published.filter(m => gapsOf(m).length > 0);

    if (!emails.length) return { emails: [], incomplete: incomplete };

    const ids = emails.map(e => e.id).filter(v => v !== null && v !== undefined);
    const mandates = ids.length ? await supaSelect('wi_mandates',
      'select=id,raw_email_id,investor_name,organization_name,qualification,new_qualification,new_fit_score,'
      + 'investor_country,investor_type,investor_tag,strategies,ticket_min_usd,intention_summary'
      + '&raw_email_id=in.(' + ids.join(',') + ')'
      + '&order=id.asc&limit=300') : [];

    const byEmail = new Map();
    for (const m of mandates) {
      const key = String(m.raw_email_id);
      if (!byEmail.has(key)) byEmail.set(key, []);
      byEmail.get(key).push(m);
    }

    return {
      emails: emails.map(e =>
        Object.assign({}, e, { items: byEmail.get(String(e.id)) || [] })),
      incomplete: incomplete
    };
  }, (d) => {
    if (d.demo) {
      return list.appendChild(empty('Not in the sample',
        'Intake reads the real mailbox. Sign in to see it.'));
    }
    data = d;
    counts.intake = (d.emails || []).filter(e => !e.items.length).length;
    paintCounts();
    paintChips();
    paint();
  });
};

RENDER.approvals = function (body) {
  fill(body, async () => {
    const rows = await readAllRows('wi_mandates',
      'select=id,investor_name,organization_name,investor_country,investor_type,hf_evidence,created_at,'
      + 'ticket_min_usd,ticket_max_usd,alert_date,fit_score,fit_reason,approved_at,approved_by,seen_at,qualification,new_qualification,new_fit_score,'
      + 'intention_summary,requirements_raw,appetite_raw,evidence,strategies,asset_classes,investor_city,open_to_emerging_managers,'
      + 'investor_tag,hard_fail_reasons,verdict_source,positive_signals,risks,missing_information'
      + '&approved_at=not.is.null&' + VERDICT_OPEN
      + '&order=approved_at.desc.nullslast,id.desc',
      'wi.reviews.pending', {}, 5000);
    return { rows: rows.map(r => Object.assign({}, r, {
      review_id: String(r.id),
      contact_name: r.investor_name,
      company: r.organization_name
    })) };
  }, (d) => {
    const rows = dedupeInvestors(d.rows || []);
    counts.approvals = 0;
    paintCounts();
    if (!rows.length) {
      return body.appendChild(empty('Nothing approved yet',
        'Approve an opportunity and it appears here. This is a view of Opportunities, not a queue of its own.'));
    }
    const grid = el('div', { class: 'matchgrid' });
    body.append(sortControl('approvals', () => paintApproved(),
      'Sorts all ' + rows.length + ' approved'), grid);
    paintApproved();
    function paintApproved() {
      clear(grid);
      for (const r of sortMandates(rows, sortModeOf('approvals'))) {
        grid.appendChild(matchCard(r, {
          tone: 'good',
          rail: r.review_id,
          action: investorLabel(r),
          who: orgLabel(r) || '',
          record: r,
          evidence: [
            ['country  ', asText(r.investor_country)],
            ['type     ', tagLabel(r.investor_type)],
            ['ticket   ', money(r.ticket_min_usd)],
            ['score    ', scoreText(r.new_fit_score)],
            ['approved ', r.approved_at ? fmtDate(r.approved_at) : null],
            ['by       ', r.approved_by],
            ['reason   ', verdictReason(r)]
          ],
          tags: [['approved', 'good']],
          actions: [
            { label: 'View the mandate', primary: true, run: () => openMandate(r) },
            { label: 'Fill the gaps', run: () => fillSheet(r) },
            { label: 'Withdraw approval',
              run: () => setApproved(r, false, () => go('approvals')) },
            { label: 'Reject',
              run: () => setQualification(r, 'rejected', 'Moved to Rejected.', () => go('rejected')) }
          ]
        }));
      }
    }
  });
};

const tcMissing = (r) => jsonArr(r.missing_requirements);

const tcDue = (r) => {
  if (!r.next_review_date) return false;
  const d = new Date(r.next_review_date + 'T23:59:59');
  return !isNaN(d.getTime()) && d <= new Date();
};

function tcRow(label, node) {
  return el('label', { class: 'field' }, el('span', null, label), node);
}

function tcSelect(options, value) {
  const s = el('select', { class: 'search' });
  for (const [v, lbl] of options) {
    const o = el('option', { value: v }, lbl);
    if (v === value) o.selected = true;
    s.appendChild(o);
  }
  return s;
}

function tcReqEditor(r) {
  const host = el('div');
  let docs   = jsonArr(r && r.required_documents);
  let got    = jsonArr(r && r.documents_received);
  let checks = jsonArr(r && r.compliance_checks);

  const heading = (t, note) => el('div', { style: 'margin:22px 0 8px' },
    el('p', { class: 'mono', style: 'font-size:10px;letter-spacing:.14em;'
      + 'text-transform:none;--lbl:1;color:var(--ink-3);margin:0' }, t),
    note ? el('p', { style: 'font-size:12.5px;color:var(--ink-3);margin:4px 0 0' }, note) : null);

  const docList = el('div');
  const chkList = el('div');

  function drawDocs() {
    clear(docList);
    if (!docs.length) {
      docList.appendChild(el('p', { style: 'font-size:13px;color:var(--ink-3);margin:0 0 6px' },
        'No documents required yet.'));
    }
    docs.forEach((d, i) => {
      const has = got.some(g => g.key === d.key);
      const tick = el('input', { type: 'checkbox' });
      tick.checked = has;
      tick.addEventListener('change', () => {
        if (tick.checked) {
          if (!got.some(g => g.key === d.key)) {
            got.push({ key: d.key, received_at: new Date().toISOString(),
                       by: (session && session.email) || null });
          }
        } else {
          got = got.filter(g => g.key !== d.key);
        }
        drawDocs();
      });
      const mand = el('input', { type: 'checkbox' });
      mand.checked = d.mandatory !== false;
      mand.addEventListener('change', () => { docs[i].mandatory = mand.checked; drawDocs(); });

      docList.appendChild(el('div', { style: 'display:flex;gap:10px;align-items:center;'
        + 'padding:7px 0;border-bottom:1px solid var(--rule-2)' },
        tick,
        el('span', { style: 'flex:1;font-size:13.5px'
          + (has ? '' : ';color:var(--ink-2)') }, d.label || d.key),
        el('span', { class: 'mono', style: 'font-size:11px;color:var(--ink-3);'
          + 'display:flex;gap:5px;align-items:center' }, mand, 'required'),
        el('button', { class: 'linkish', style: 'color:var(--bad)',
          onclick: () => { docs.splice(i, 1); got = got.filter(g => g.key !== d.key); drawDocs(); } }, 'remove')));
    });
    const nd = el('input', { class: 'search', placeholder: 'Add a required document\u2026' });
    nd.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const label = nd.value.trim();
      if (!label) return;
      const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      if (!docs.some(d => d.key === key)) docs.push({ key: key, label: label, mandatory: true });
      nd.value = '';
      drawDocs();
    });
    docList.appendChild(el('div', { style: 'margin-top:9px' }, nd));
  }

  function drawChecks() {
    clear(chkList);
    if (!checks.length) {
      chkList.appendChild(el('p', { style: 'font-size:13px;color:var(--ink-3);margin:0 0 6px' },
        'No checks defined yet.'));
    }
    checks.forEach((c, i) => {
      const sel = tcSelect([['pending', 'Pending'], ['passed', 'Passed'], ['failed', 'Failed']],
        c.status || 'pending');
      sel.style.maxWidth = '130px';
      sel.addEventListener('change', () => {
        checks[i].status = sel.value;
        checks[i].checked_at = new Date().toISOString();
        checks[i].by = (session && session.email) || null;
        drawChecks();
      });
      const mand = el('input', { type: 'checkbox' });
      mand.checked = c.mandatory !== false;
      mand.addEventListener('change', () => { checks[i].mandatory = mand.checked; });

      chkList.appendChild(el('div', { style: 'display:flex;gap:10px;align-items:center;'
        + 'padding:7px 0;border-bottom:1px solid var(--rule-2)' },
        el('span', { style: 'flex:1;font-size:13.5px' }, c.label || c.key),
        sel,
        el('span', { class: 'mono', style: 'font-size:11px;color:var(--ink-3);'
          + 'display:flex;gap:5px;align-items:center' }, mand, 'required'),
        el('button', { class: 'linkish', style: 'color:var(--bad)',
          onclick: () => { checks.splice(i, 1); drawChecks(); } }, 'remove')));
    });
    const nc = el('input', { class: 'search', placeholder: 'Add a compliance check\u2026' });
    nc.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const label = nc.value.trim();
      if (!label) return;
      const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      if (!checks.some(c => c.key === key)) {
        checks.push({ key: key, label: label, mandatory: true, status: 'pending' });
      }
      nc.value = '';
      drawChecks();
    });
    chkList.appendChild(el('div', { style: 'margin-top:9px' }, nc));
  }

  host.append(
    heading('Required documents', 'Tick one when it arrives. Untick "required" for anything optional.'),
    docList,
    heading('Compliance checks', 'A check counts as done only at Passed. Pending and Failed both block approval.'),
    chkList);

  drawDocs();
  drawChecks();

  return { node: host,
           read: () => ({ required_documents: docs, documents_received: got, compliance_checks: checks }) };
}

function toolSheet(r) {
  const isNew = !r;
  r = r || {};

  const name  = el('input', { class: 'search', value: r.name || '' });
  const type  = tcSelect([['tool', 'Tool'], ['counterparty', 'Counterparty']], r.entity_type || 'tool');
  const prov  = el('input', { class: 'search', value: r.provider || '' });
  const purp  = el('input', { class: 'search', value: r.purpose || '' });
  const owner = el('input', { class: 'search', value: r.owner || (session && session.email) || '' });
  const risk  = tcSelect([['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], r.risk_level || 'medium');
  const stat  = tcSelect(TC_SETTABLE.map(k => [k, TC_STATUS[k][0]]),
                         TC_SETTABLE.indexOf(r.compliance_status) >= 0 ? r.compliance_status : 'not_reviewed');
  const rev   = el('input', { class: 'search', value: r.reviewer || '' });
  const lastR = el('input', { class: 'search', type: 'date', value: r.last_review_date || '' });
  const nextR = el('input', { class: 'search', type: 'date', value: r.next_review_date || '' });
  const notes = el('textarea', { class: 'search', rows: '3', style: 'resize:vertical' });
  notes.value = r.notes || '';

  const reqs = tcReqEditor(r);

  const inner = el('div', { style: 'min-width:min(780px,80vw)' },
    tcRow('Name', name),
    el('div', { class: 'grid2' }, tcRow('Type', type), tcRow('Provider / company', prov)),
    tcRow('Purpose / use case', purp),
    el('div', { class: 'grid2' }, tcRow('Owner', owner), tcRow('Risk level', risk)),
    reqs.node);

  const gate = el('p', { style: 'font-size:12.5px;color:var(--ink-3);margin:6px 0 0' },
    'Approved and Rejected are not on this list. Both follow from a decision '
    + 'recorded under "Record a decision", which is also what the database requires.');

  inner.append(
    el('p', { class: 'mono', style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;'
      + 'color:var(--ink-3);margin:22px 0 8px' }, 'Where it stands'),
    el('div', { class: 'grid2' }, tcRow('Status', stat), tcRow('Reviewer', rev)),
    gate,
    el('div', { class: 'grid2' }, tcRow('Last reviewed', lastR), tcRow('Next review', nextR)),
    tcRow('Notes', notes));

  if (!isNew) {
    const missing = tcMissing(r);
    inner.appendChild(el('div', { class: 'banner', style: missing.length
        ? 'background:var(--bad-soft);border-color:var(--bad);color:var(--bad)' : '' },
      el('b', null, missing.length
        ? (missing.length + (missing.length === 1 ? ' requirement outstanding. ' : ' requirements outstanding. '))
        : 'Nothing outstanding. '),
      missing.length
        ? missing.map(m => m.label).join(', ')
        : 'This record can be put to a reviewer for a decision.'));
  }

  const save = el('button', { class: 'btn btn-sm' }, isNew ? 'Add it' : 'Save changes');
  save.addEventListener('click', async () => {
    if (!name.value.trim()) return toast('Give it a name.', true);
    const payload = Object.assign({
      name: name.value.trim(),
      entity_type: type.value,
      provider: prov.value.trim() || null,
      purpose: purp.value.trim() || null,
      owner: owner.value.trim() || null,
      risk_level: risk.value,
      compliance_status: stat.value,
      reviewer: rev.value.trim() || null,
      last_review_date: lastR.value || null,
      next_review_date: nextR.value || null,
      notes: notes.value.trim() || null
    }, reqs.read());

    if (!isNew && (r.compliance_status === 'approved' || r.compliance_status === 'rejected')) {
      delete payload.compliance_status;
    }

    try {
      if (isNew) await supaInsert('tools_counterparties', payload);
      else await supaPatch('tools_counterparties', 'id=eq.' + encodeURIComponent(r.id), payload);
      closeSheet();
      toast(isNew ? 'Added.' : 'Saved.');
      go('tools');
    } catch (e) { toast(e.message, true); }
  });

  sheet(isNew ? 'Add a tool or counterparty' : r.name, [inner],
    [el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Cancel'), save]);
}

function decisionSheet(r) {
  const missing  = tcMissing(r);
  const docs     = jsonArr(r.required_documents);
  const checks   = jsonArr(r.compliance_checks);
  const reviewed = docs.map(d => ({ kind: 'document', key: d.key, label: d.label || d.key }))
    .concat(checks.map(c => ({ kind: 'check', key: c.key, label: c.label || c.key,
                               status: c.status || 'pending' })));

  const decision = tcSelect(
    (missing.length ? [] : [['approved', 'Approve']])
      .concat([['more_information_required', 'Ask for more information'], ['rejected', 'Reject']]),
    missing.length ? 'more_information_required' : 'approved');
  const comments = el('textarea', { class: 'search', rows: '3', style: 'resize:vertical' });
  const reason   = el('input', { class: 'search',
    placeholder: 'Why, in one line \u2014 recorded against your name' });

  const inner = el('div', { style: 'min-width:min(640px,76vw)' });

  if (missing.length) {
    inner.appendChild(el('div', { class: 'banner', style: 'background:var(--bad-soft);border-color:var(--bad);color:var(--bad)' },
      el('b', null, 'Approval is not available. '),
      missing.length + (missing.length === 1 ? ' mandatory requirement is ' : ' mandatory requirements are ')
      + 'outstanding: ' + missing.map(m => m.label).join(', ')
      + '. You can still ask for more information or reject.'));
  }

  inner.append(
    el('p', { style: 'font-size:13.5px;color:var(--ink-2);margin:4px 0 16px;line-height:1.55' },
      'This is recorded against your sign-in, with the time, and cannot be edited '
      + 'afterwards. A correction is made by recording a further decision.'),
    tcRow('Decision', decision),
    tcRow('Reason', reason),
    tcRow('Comments', comments));

  if (reviewed.length) {
    inner.append(
      el('p', { class: 'mono', style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;'
        + 'color:var(--ink-3);margin:20px 0 8px' }, 'What you are confirming you reviewed'),
      el('div', { class: 'ev' }, ...reviewed.map(x => el('div', null,
        el('span', { class: 'k' }, (x.kind === 'check' ? 'check    ' : 'document ')),
        document.createTextNode(x.label + (x.status ? ' \u2014 ' + x.status : ''))))));
  }

  const go2 = el('button', { class: 'btn btn-sm' }, 'Record it');
  go2.addEventListener('click', async () => {
    if (!reason.value.trim()) return toast('Give a reason. It is the part that is read later.', true);
    const d = decision.value;
    go2.disabled = true; go2.textContent = 'Recording\u2026';
    try {
      await supaInsert('compliance_reviews', {
        subject_type: 'tool_counterparty',
        subject_id: r.id,
        decision: d,
        decided_by: (session && session.email) || 'unknown',
        reason: reason.value.trim(),
        comments: comments.value.trim() || null,
        requirements_reviewed: reviewed
      });
      const status = d === 'approved' ? 'approved'
                   : d === 'rejected' ? 'rejected'
                   : 'pending_information';
      await supaPatch('tools_counterparties', 'id=eq.' + encodeURIComponent(r.id),
        { compliance_status: status, last_review_date: localDay() });
      closeSheet();
      toast('Decision recorded.');
      go('tools');
    } catch (e) {
      toast(e.message, true);
      go2.disabled = false; go2.textContent = 'Record it';
    }
  });

  sheet('Decision \u2014 ' + r.name, [inner],
    [el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Cancel'), go2]);
}

function historySheet(r) {
  const inner = el('div', { style: 'min-width:min(720px,78vw)' });
  inner.appendChild(el('p', { class: 'mono', style: 'font-size:12px;color:var(--ink-3);margin:0 0 14px' },
    'Every change, newest first. Written by the database, not by this page.'));
  const host = el('div');
  inner.appendChild(host);
  sheet('History \u2014 ' + r.name, [inner],
    [el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Close')]);

  fill(host, async () => {
    const [log, revs] = await Promise.all([
      supaSelect('audit_log',
        'select=*&table_name=eq.tools_counterparties&row_id=eq.' + encodeURIComponent(r.id)
        + '&order=changed_at.desc&limit=60'),
      supaSelect('compliance_reviews',
        'select=*&subject_type=eq.tool_counterparty&subject_id=eq.' + encodeURIComponent(r.id)
        + '&order=decided_at.desc&limit=30')
    ]);
    return { log: log, revs: revs };
  }, (d) => {
    if (d.revs.length) {
      host.appendChild(el('p', { class: 'mono', style: 'font-size:10px;letter-spacing:.14em;'
        + 'text-transform:none;--lbl:1;color:var(--ink-3);margin:0 0 8px' }, 'Decisions'));
      for (const v of d.revs) {
        host.appendChild(entry({
          tone: v.decision === 'approved' ? 'good' : v.decision === 'rejected' ? 'bad' : 'signal',
          action: (TC_STATUS[v.decision] ? TC_STATUS[v.decision][0] : v.decision).replace(/_/g, ' '),
          who: asText(v.reason),
          evidence: [
            ['by      ', v.decided_by],
            ['at      ', fmtDate(v.decided_at)],
            ['comments', asText(v.comments)],
            ['reviewed', jsonArr(v.requirements_reviewed).length + ' items']
          ]
        }));
      }
    }
    host.appendChild(el('p', { class: 'mono', style: 'font-size:10px;letter-spacing:.14em;'
      + 'text-transform:none;--lbl:1;color:var(--ink-3);margin:22px 0 8px' }, 'Changes'));
    if (!d.log.length) {
      return host.appendChild(empty('Nothing recorded', 'Changes appear here as they are made.'));
    }
    for (const a of d.log) {
      const ch = jsonArr(a.changes);
      host.appendChild(entry({
        tone: a.action === 'insert' ? 'good' : a.action === 'delete' ? 'bad' : 'accent',
        action: a.action === 'insert' ? 'Created'
              : a.action === 'delete' ? 'Deleted'
              : ch.length + (ch.length === 1 ? ' field changed' : ' fields changed'),
        who: (a.changed_by || 'unknown') + '  \u00B7  ' + fmtDate(a.changed_at),
        evidence: ch.slice(0, 8).map(c => [
          String(c.field).replace(/_/g, ' ').padEnd(10),
          (asText(c.old) || '\u2014') + '  \u2192  ' + (asText(c.new) || '\u2014')
        ])
      }));
    }
  });
}

/* Compact box (6 Dec 2026): the shared small card of the management tabs (Tools & Counterparties, Documents,
   Meetings, LinkedIn network). Name on top; short label / value sub-lines; small pills; one concise note line;
   compact actions. Laid out by .cbox-grid: several per row on a wide screen, one column on a phone.
   opts: { title, sub, pills: [[text, tone]], lines: [[label, value]], note, noteTone, actions: [{label, run, primary, href}],
           tone, onOpen, attrs } */
function compactBox(o) {
  const box = el('article', Object.assign({ class: 'cbox' + (o.tone ? ' t-' + o.tone : '') }, o.attrs || {}));
  const head = el('div', { class: 'cbox-head' },
    el('h4', { class: 'cbox-title', title: typeof o.title === 'string' ? o.title : '' }, o.title || '—'));
  box.appendChild(head);
  if (o.sub) box.appendChild(el('div', { class: 'cbox-sub' }, o.sub));
  const pills = (o.pills || []).filter(p => p && p[0]);
  if (pills.length) box.appendChild(el('div', { class: 'cbox-pills' }, ...pills.map(([t, tone]) => el('span', { class: 'cbox-pill' + (tone ? ' ' + tone : '') }, t))));
  const lines = (o.lines || []).filter(l => l && l[1] !== null && l[1] !== undefined && l[1] !== '');
  if (lines.length) box.appendChild(el('dl', { class: 'cbox-lines' }, ...lines.flatMap(([k, v]) => [el('dt', null, k), el('dd', null, v)])));
  if (o.note) box.appendChild(el('div', { class: 'cbox-note' + (o.noteTone ? ' ' + o.noteTone : ''), title: typeof o.note === 'string' ? o.note : '' }, o.note));
  const acts = (o.actions || []).filter(Boolean);
  if (acts.length) box.appendChild(el('div', { class: 'cbox-acts' }, ...acts.map(a => a.href
    ? el('a', { class: 'cbox-btn' + (a.primary ? ' primary' : ''), href: a.href, target: '_blank', rel: 'noopener noreferrer' }, a.label)
    : el('button', { type: 'button', class: 'cbox-btn' + (a.primary ? ' primary' : ''), onclick: (e) => { e.stopPropagation(); a.run(e); } }, a.label))));
  return box;
}

RENDER.tools = function (body) {
  clear(body);

  let all = null;

  const find = el('input', { class: 'search', type: 'search',
    placeholder: 'Name, provider or owner\u2026' });
  const fType = tcSelect([['', 'Any type'], ['tool', 'Tools'], ['counterparty', 'Counterparties']], '');
  const fRisk = tcSelect([['', 'Any risk'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], '');
  const dueBox = el('input', { type: 'checkbox', id: 'tc-due' });
  const dueLbl = el('label', { for: 'tc-due',
    style: 'display:flex;gap:7px;align-items:center;font-size:13px;color:var(--ink-2);white-space:nowrap' },
    dueBox, 'Review due');
  const addBtn = el('button', { class: 'btn btn-sm', onclick: () => toolSheet(null) }, 'Add');

  body.appendChild(el('div', { class: 'toolbar' }, find, fType, fRisk, dueLbl, addBtn));

  const chips = el('div', { class: 'chips', style: 'margin:12px 0 4px' });
  const out = el('div');
  body.append(chips, out);

  const VIEWS = [
    ['all',          'Everything',   'accent'],
    ['outstanding',  'Outstanding',  'signal'],
    ['not_reviewed', 'Not reviewed', ''],
    ['under_review', 'Under review', 'signal'],
    ['approved',     'Approved',     'good'],
    ['rejected',     'Rejected',     'bad'],
    ['high',         'High risk',    'bad']
  ];
  const btns = {};
  for (const [k, lbl] of VIEWS) {
    btns[k] = el('button', { class: 'chip',
      onclick: () => { toolsView = k; paintChips(); paint(); } }, lbl);
    chips.appendChild(btns[k]);
  }

  const inView = (r, k) =>
      k === 'all'         ? true
    : k === 'outstanding' ? tcMissing(r).length > 0
    : k === 'high'        ? r.risk_level === 'high'
    :                       r.compliance_status === k;

  function paintChips() {
    for (const [k, lbl, tone] of VIEWS) {
      const b = btns[k];
      const on = k === toolsView;
      b.style.borderColor = on ? 'var(--' + (tone || 'accent') + ')' : '';
      b.style.color       = on ? 'var(--' + (tone || 'accent') + ')' : '';
      b.style.fontWeight  = on ? '600' : '';
      if (all) {
        const n = all.filter(r => inView(r, k)).length;
        b.textContent = lbl + '  ' + n;
        b.classList.toggle('chip-zero', !n);
      } else {
        b.textContent = lbl;
      }
    }
  }

  function paint() {
    clear(out);
    const q = find.value.trim().toLowerCase();
    let rows = all.filter(r => inView(r, toolsView));
    if (fType.value) rows = rows.filter(r => r.entity_type === fType.value);
    if (fRisk.value) rows = rows.filter(r => r.risk_level === fRisk.value);
    if (dueBox.checked) rows = rows.filter(tcDue);
    if (q) {
      rows = rows.filter(r => [r.name, r.provider, r.owner, r.purpose]
        .some(v => String(v || '').toLowerCase().includes(q)));
    }

    if (!rows.length) {
      return out.appendChild(all.length
        ? empty('Nothing under that filter', 'Widen the filters, or clear the search box.')
        : empty('The register is empty',
            'Add the first tool or counterparty and it starts at Not reviewed.'));
    }

    // 6 Dec 2026: compact boxes in a grid (compactBox), the same information as before in short sub-lines.
    const grid = el('div', { class: 'cbox-grid' });
    out.appendChild(grid);
    for (const r of rows) {
      const missing = tcMissing(r);
      const st = TC_STATUS[r.compliance_status] || ['Unknown', ''];
      const rk = TC_RISK[r.risk_level] || ['?', ''];
      const due = tcDue(r);
      const reqLine = missing.length
        ? missing.length + ' outstanding'
        : r.compliance_status === 'approved' ? (due ? 'None \u00B7 review overdue' : 'None \u00B7 cleared')
        : r.compliance_status === 'rejected' ? 'None' : 'None \u00B7 ready for a decision';
      grid.appendChild(compactBox({
        tone: missing.length ? 'bad' : (st[1] || ''),
        title: r.name,
        // As the user's example: provider, type, status and risk, requirements; owner, reviewer, dates and purpose
        // are on the box's tooltip and in Open.
        attrs: { 'data-tc': String(r.id), title: [asText(r.purpose), r.owner ? 'Owner: ' + asText(r.owner) : '', r.reviewer ? 'Reviewer: ' + asText(r.reviewer) : '',
          r.last_review_date ? 'Last review: ' + fmtDate(r.last_review_date) : ''].filter(Boolean).join('\n') },
        pills: [[st[0], st[1]], [rk[0] + ' risk', rk[1]], due ? ['Review due', 'signal'] : null],
        lines: [
          ['Provider', asText(r.provider) || null],
          ['Type', r.entity_type === 'counterparty' ? 'Counterparty' : 'Tool'],
          ['Requirements', reqLine],
          ['Next review', r.next_review_date ? fmtDate(r.next_review_date) : null]
        ],
        note: missing.length ? missing.map(m => m.label + (m.why === 'failed' ? ' (failed)' : '')).join(' \u00B7 ')
          : r.compliance_status === 'approved' ? 'Approved by ' + (r.approved_by || 'a reviewer') + (r.approval_date ? ' on ' + fmtDate(r.approval_date) : '') : null,
        noteTone: missing.length ? 'bad' : '',
        actions: [
          { label: 'Open', primary: true, run: () => toolSheet(r) },
          { label: 'Record a decision', run: () => decisionSheet(r) },
          { label: 'History', run: () => historySheet(r) }
        ]
      }));
    }
    out.appendChild(el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;margin-top:18px' },
      'Showing ' + rows.length + ' of ' + all.length));
  }

  for (const c of [fType, fRisk]) c.addEventListener('change', paint);
  dueBox.addEventListener('change', paint);
  find.addEventListener('input', () => { if (all) paint(); });

  paintChips();
  out.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px' }, 'Loading\u2026'));

  fill(out, async () => {
    if (DEMO) return [];
    return await supaSelect('tools_counterparties', 'select=*&order=name.asc&limit=300');
  }, (rows) => {
    all = rows;
    counts.tools = rows.filter(r => tcMissing(r).length > 0).length;
    paintCounts();
    paintChips();
    paint();
  });
};

RENDER.contacts = function (body) {
  const bar = el('div', { class: 'toolbar' });
  const input = el('input', { class: 'search', type: 'search', placeholder: 'Name, firm or city…' });
  let filter = 'all';
  const chips = el('div', { class: 'chips' });
  for (const [k, lbl] of [['all', 'Everyone'], ['clients', 'Clients'], ['taranis', 'Taranis people'],
                          ['knows', 'Knows us'], ['due', 'Due a follow-up'], ['quiet', 'Gone quiet']]) {
    chips.appendChild(el('button', { class: 'chip', onclick: () => { filter = k; run(); } }, lbl));
  }
  bar.append(input,
    el('button', { class: 'btn btn-sm btn-quiet', onclick: () => run() }, 'Search'),
    el('button', { class: 'btn btn-sm', onclick: () => addContactSheet(() => run()) }, '+ Add a person'));
  const out = el('div');
  clear(body); body.append(bar, chips, out);

  let shown = 120;

  function markDuplicates(rows) {
    const byMail = {}, byName = {};
    for (const c of rows) {
      const m = String(c.email || '').toLowerCase().trim();
      const n = (String(c.name || '').toLowerCase().trim() + '|'
               + String(c.company || '').toLowerCase().trim());
      if (m) (byMail[m] = byMail[m] || []).push(c);
      if (n !== '|') (byName[n] = byName[n] || []).push(c);
    }
    for (const c of rows) {
      const m = String(c.email || '').toLowerCase().trim();
      const n = (String(c.name || '').toLowerCase().trim() + '|'
               + String(c.company || '').toLowerCase().trim());
      const twins = new Set();
      for (const g of [byMail[m], byName[n]]) {
        if (!g || g.length < 2) continue;
        for (const other of g) if (other !== c) twins.add(other);
      }
      c._dupes = Array.from(twins);
    }
    return rows;
  }
  input.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });

  function run(keepCount) {
    if (!keepCount) shown = 120;
    busy(out);
    fill(out, () => {
      const q = input.value.trim();
      let sel = 'select=*&limit=' + shown + '&order=last_contact_at.desc.nullslast';
      if (q) {
        const t = lk(q);
        sel += '&or=(name.ilike.' + t + ',company.ilike.' + t + ',city.ilike.' + t + ')';
      }
      if (filter === 'knows')   sel += '&knows_us=in.(yes,vaguely)';
      if (filter === 'due')     sel += '&has_open_next_step=is.true&side=neq.taranis';
      if (filter === 'quiet')   sel += '&side=neq.taranis&or=(days_quiet.gt.60,last_contact_at.is.null)';
      if (filter === 'taranis') sel += '&side=eq.taranis';
      if (filter === 'clients') sel += '&side=eq.external';
      return readRows('contacts_app', sel, 'contacts.search', { q, filter });
    }, (rows) => {
      markDuplicates(rows);
      if (!rows.length) return out.appendChild(empty('No one matches', 'Try a surname, or the firm on its own.'));
      for (const c of rows) {
        const q = (c.days_quiet !== null && c.days_quiet !== undefined)
          ? c.days_quiet : daysSince(c.last_interaction || c.last_contact_at);
        out.appendChild(entry({
          tone: c.knows_us === 'yes' ? 'good' : c.knows_us === 'vaguely' ? 'signal' : '',
          rail: lastSpokenRail(q),
          action: c.name,
          who: [c.company, c.city, c.country].filter(Boolean).join(' · '),
          evidence: [
            ['last email ', lastSpoken(c, q)],
            ['email      ', c.email],
            ['about      ', c.last_contact_summary || c.last_contact_note],
            ['next step  ', c.next_step],
            ['ticket     ', c.aum_band],
            ['duplicate  ', (c._dupes && c._dupes.length)
                ? 'Also in the book as #' + c._dupes.map(d => d.id).join(', #')
                  + ' \u2014 same ' + (c._dupes.some(d =>
                      String(d.email || '').toLowerCase() === String(c.email || '').toLowerCase() && c.email)
                    ? 'email address' : 'name and firm')
                : null],
            ['region     ', c.region],
            ['terms      ', c.introducer_terms],
            ['intel      ', c.intelligence_text || c.raw_notes]
          ],
          tags: [
            [c.knows_us === 'yes' ? 'knows us'
              : c.knows_us === 'vaguely' ? 'vaguely'
              : 'not approached',
             c.knows_us === 'yes' ? 'good' : c.knows_us === 'vaguely' ? 'signal' : 'quiet'],
            c.side === 'taranis' ? ['taranis', 'accent'] : null,
            c.category ? [c.category, ''] : null,
            (c._dupes && c._dupes.length) ? ['possible duplicate', 'signal'] : null
          ].filter(Boolean),
          actions: [
            { label: 'View profile', primary: true, run: () => openProfile(c) },
            { label: 'Draft an email', run: () => { PENDING.draft = c.name; go('email'); } },
            { label: 'Book a Zoom', run: () => { PENDING.meet = c.name; go('meetings'); } },
            { label: 'History', run: () => askAbout('What did we send ' + c.name + ' and when was our last contact?') }
          ]
        }));
      }
      const foot = el('p', { class: 'mono',
        style: 'color:var(--ink-3);font-size:12px;margin-top:18px;display:flex;gap:12px;align-items:center' },
        el('span', null, 'Showing ' + rows.length));
      if (rows.length >= shown) {
        foot.appendChild(el('button', { class: 'btn btn-sm btn-quiet',
          onclick: () => { shown += 200; run(true); } }, 'Show more'));
      }
      out.appendChild(foot);
    });
  }
  run();
};

RENDER.email = function (body) {
  clear(body);
  const to = el('input', { class: 'search', placeholder: 'Contact name, e.g. Morgan Kerr' });
  const brief = el('input', { class: 'search', placeholder: 'What should it say? e.g. share the July TMS and ask for a call' });
  const go1 = el('button', { class: 'btn btn-sm' }, 'Write a draft');
  const out = el('div'); body.appendChild(out);
  if (PENDING.draft) { to.value = PENDING.draft; PENDING.draft = null; brief.focus(); }

  let side = 'external', findTimer = null;
  const find = el('input', { class: 'search', type: 'search',
    placeholder: 'Search by name, firm, city or country\u2026' });
  find.addEventListener('input', () => { clearTimeout(findTimer); findTimer = setTimeout(runList, 300); });

  const sideChips = el('div', { class: 'chips' });
  const sideBtns = {};
  for (const [k, lbl] of [['external', 'Clients'], ['taranis', 'Taranis people'],
                          ['quiet', 'Gone quiet'], ['all', 'Everyone']]) {
    sideBtns[k] = el('button', { class: 'chip', onclick: () => { side = k; paintSide(); runList(); } }, lbl);
    sideChips.appendChild(sideBtns[k]);
  }
  function paintSide() {
    for (const k in sideBtns) {
      sideBtns[k].style.borderColor = (k === side) ? 'var(--accent)' : '';
      sideBtns[k].style.color       = (k === side) ? 'var(--accent)' : '';
      sideBtns[k].style.fontWeight  = (k === side) ? '600' : '';
    }
  }

  const cSubj = el('input', { class: 'search', placeholder: 'Subject' });
  const cBody = el('textarea', { class: 'ta', style: 'min-height:200px',
    placeholder: 'Write the email. It is saved as a draft \u2014 nothing sends until you approve it.' });
  const cSave = el('button', { class: 'btn', onclick: () => saveDraft() }, 'Save as a draft');

  async function saveDraft() {
    const who = to.value.trim();
    if (!who) return toast('Say who it goes to first.', true);
    if (!cSubj.value.trim()) return toast('Give it a subject.', true);
    if (!cBody.value.trim()) return toast('The email is empty.', true);
    cSave.disabled = true; cSave.textContent = 'Saving\u2026';
    try {
      const hit = await readRows('contacts_app',
        'select=id,name,email&limit=2' + ilikeAny(['name', 'email'], who),
        'contacts.search', { q: who, filter: 'all' });
      const found = hit.filter(x => x.email);
      if (!found.length) throw new Error('Nobody in the book called "' + who + '" has an email address.');
      if (found.length > 1) throw new Error('That matches ' + found.length + ' people. Use a fuller name.');
      const c = found[0];

      const id = 'app-' + Date.now().toString(36) + '-'
        + Math.random().toString(36).slice(2, 8);
      await supaInsert('outbound_email_drafts', {
        draft_id:   id,
        contact_id: c.id,
        to_addr:    c.email,
        subject:    cSubj.value.trim(),
        body_text:  cBody.value.trim(),
        status:     'pending_approval'
      });
      toast('Draft saved for ' + c.name + '. Approve it below to send.');
      cSubj.value = ''; cBody.value = '';
      runDrafts();
    } catch (e) {
      toast(e.message, true);
    } finally {
      cSave.disabled = false; cSave.textContent = 'Save as a draft';
    }
  }

  const composeForm = el('div', { style: 'max-width:900px;display:none;margin:6px 0 18px' },
    el('label', { class: 'field' }, el('span', null, 'Subject'), cSubj),
    el('label', { class: 'field' }, el('span', null, 'The email'), cBody),
    cSave);

  let composeOpen = false;
  const composeToggle = el('button', { class: 'btn btn-sm btn-quiet', onclick: () => {
    composeOpen = !composeOpen;
    composeForm.style.display = composeOpen ? 'block' : 'none';
    composeToggle.textContent = composeOpen ? 'Never mind' : 'Write it yourself';
    if (composeOpen) cSubj.focus();
  } }, 'Write it yourself');

  const drafts = el('div');

  function runDrafts() {
    clear(drafts);
    fill(drafts, () => supaSelect('outbound_email_drafts',
      'select=draft_id,to_addr,subject,body_text,status,created_at'
      + '&status=eq.pending_approval&order=created_at.desc&limit=25'), (rows) => {
      if (!rows.length) return;
      drafts.appendChild(el('p', { class: 'mono',
        style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:22px 0 8px' },
        rows.length === 1 ? 'One draft waiting' : rows.length + ' drafts waiting'));
      for (const d of rows) {
        drafts.appendChild(entry({
          tone: 'signal', rail: 'draft',
          action: d.subject || '(no subject)',
          who: 'To ' + d.to_addr,
          evidence: [['written', fmtDate(d.created_at)], ['says   ', d.body_text]],
          actions: [
            { label: 'Send it', primary: true, run: async () => {
                if (!confirm('Send this to ' + d.to_addr + '? It goes immediately.')) return;
                toast('Sending\u2026');
                try {
                  await callGateway('email.send', { draft_id: d.draft_id });
                  toast('Sent.');
                  runDrafts();
                } catch (e) { toast(e.message, true); }
              } },
            { label: 'Discard', run: async () => {
                if (!confirm('Throw this draft away?')) return;
                try {
                  await supaPatch('outbound_email_drafts',
                    'draft_id=eq.' + encodeURIComponent(d.draft_id), { status: 'rejected' });
                  runDrafts();
                } catch (e) { toast(e.message, true); }
              } }
          ]
        }));
      }
    });
  }

  body.append(
    el('div', { class: 'banner' },
      el('b', null, 'Two steps, same as the bot. '),
      'Writing a draft never sends. The address is resolved from the contact book — nothing is invented.'),
    el('div', { class: 'toolbar' }, to),
    el('div', { class: 'toolbar' }, brief, go1, composeToggle));
  body.append(composeForm, drafts);
  runDrafts();

  const nName  = el('input', { class: 'search', placeholder: 'Full name' });
  const nMail  = el('input', { class: 'search', type: 'email', placeholder: 'Email address' });
  const nPhone = el('input', { class: 'search', placeholder: 'Phone' });
  const nComp  = el('input', { class: 'search', placeholder: 'Company' });
  const nRole  = el('input', { class: 'search', placeholder: 'Role' });
  const nCity  = el('input', { class: 'search', placeholder: 'City' });
  const nCtry  = el('input', { class: 'search', placeholder: 'Country' });
  const nSide  = el('select', { class: 'search' },
    el('option', { value: 'client' }, 'Client'),
    el('option', { value: 'taranis' }, 'Taranis'));
  const nKnows = el('select', { class: 'search' },
    el('option', { value: '' }, 'Do they know Taranis?'),
    el('option', { value: 'yes' }, 'Yes'),
    el('option', { value: 'vaguely' }, 'Vaguely'),
    el('option', { value: 'no' }, 'No'));
  const nNotes = el('textarea', { class: 'ta', style: 'min-height:90px',
    placeholder: 'Anything else worth knowing \u2014 where you met, what they are after, ticket size.' });

  const addBtn = el('button', { class: 'btn', onclick: () => addPerson() }, 'Add them to the book');

  async function addPerson() {
    if (!nName.value.trim()) return toast('A name is the one thing required.', true);
    addBtn.disabled = true; addBtn.textContent = 'Saving\u2026';
    try {
      const row = {
        name:              nName.value.trim(),
        email:             nMail.value.trim().toLowerCase() || null,
        phone:             nPhone.value.trim() || null,
        company:           nComp.value.trim() || null,
        role:              nRole.value.trim() || null,
        city:              nCity.value.trim() || null,
        country:           nCtry.value.trim() || null,
        category:          nSide.value === 'taranis' ? 'taranis' : 'client',
        knows_taranis:     nKnows.value || null,
        intelligence_text: nNotes.value.trim() || null,
        source:            'console'
      };
      const saved = await supaInsert('contacts', row);
      toast(row.name + ' added to the book.');
      [nName, nMail, nPhone, nComp, nRole, nCity, nCtry].forEach(x => { x.value = ''; });
      nNotes.value = ''; nKnows.value = '';
      runList();
      if (saved && saved.id) openProfile(Object.assign({ knows_us: 'unknown' }, saved));
    } catch (e) {
      toast(e.message, true);
    } finally {
      addBtn.disabled = false; addBtn.textContent = 'Add them to the book';
    }
  }

  const lbl2 = (t, node) => el('label', { class: 'field' }, el('span', null, t), node);
  const addForm = el('div', { style: 'max-width:900px;display:none;margin-bottom:8px' },
    el('div', { class: 'grid2' }, lbl2('Name', nName), lbl2('Email', nMail)),
    el('div', { class: 'grid2' }, lbl2('Phone', nPhone), lbl2('Company', nComp)),
    el('div', { class: 'grid2' }, lbl2('Role', nRole), lbl2('Taranis or client', nSide)),
    el('div', { class: 'grid2' }, lbl2('City', nCity), lbl2('Country', nCtry)),
    lbl2('Do they know Taranis?', nKnows),
    lbl2('Anything else', nNotes),
    addBtn);

  let addOpen = false;
  const addToggle = el('button', { class: 'btn btn-sm btn-quiet', onclick: () => {
    addOpen = !addOpen;
    addForm.style.display = addOpen ? 'block' : 'none';
    addToggle.textContent = addOpen ? 'Never mind' : '+ Add a person';
    if (addOpen) nName.focus();
  } }, '+ Add a person');

  const list = el('div');
  body.append(
    el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:26px 0 8px' },
      'Who to write to'),
    el('div', { class: 'toolbar' }, find, addToggle),
    addForm, sideChips, list);
  paintSide();

  function runList() {
    busy(list);
    fill(list, () => {
      const q = find.value.trim();
      let sel = 'select=*&limit=120&order=last_contact_at.desc.nullslast';
      if (q) {
        const t = lk(q);
        sel += '&or=(name.ilike.' + t + ',company.ilike.' + t
             + ',city.ilike.' + t + ',country.ilike.' + t + ')';
      }
      if (side === 'external' || side === 'taranis') sel += '&side=eq.' + side;
      else if (side === 'quiet') sel += '&side=neq.taranis&or=(days_quiet.gt.60,last_contact_at.is.null)';
      return readRows('contacts_app', sel, 'contacts.search',
        { q: q, filter: side === 'taranis' ? 'taranis' : side === 'external' ? 'clients' : 'all' });
    }, (rows) => {
      if (!rows.length) {
        return list.appendChild(empty('Nobody here',
          side === 'taranis' ? 'No internal people match that.' : 'Try a surname, a firm, or a country.'));
      }
      for (const c of rows) {
        const dq = daysSince(c.last_contact_at || c.last_interaction);
        list.appendChild(entry({
          tone: c.knows_us === 'yes' ? 'good' : c.knows_us === 'vaguely' ? 'signal' : '',
          rail: lastSpokenRail(dq),
          action: c.name,
          who: [c.country, c.company].filter(Boolean).join('  \u00B7  '),
          evidence: [
            ['country    ', c.country],
            ['last email ', lastSpoken(c, dq)],
            ['about      ', c.last_contact_summary || c.last_contact_note],
            ['email      ', c.email]
          ],
          tags: [
            c.side === 'taranis' ? ['taranis', 'accent'] : ['client', 'good'],
            c.knows_us === 'yes' ? ['knows us', 'good'] : null
          ].filter(Boolean),
          actions: [
            { label: 'Write to them', primary: true, run: () => {
                to.value = c.name;
                brief.focus();
                scrollMainTo(0, true);   // the page scrolls inside <main>; window.scrollTo did nothing
                toast('Writing to ' + c.name + '. Say what it should cover.');
              } },
            { label: 'View profile', run: () => openProfile(c) }
          ]
        }));
      }
      list.appendChild(el('p', { class: 'mono',
        style: 'color:var(--ink-3);font-size:12px;margin-top:18px' }, 'Showing ' + rows.length));
    });
  }
  runList();

  go1.addEventListener('click', async () => {
    if (!to.value.trim()) return toast('Name the contact first.', true);
    go1.disabled = true; go1.textContent = 'Writing…';
    try {
      const d = await callGateway('crm.email.draft', { to: to.value.trim(), brief: brief.value.trim() });
      clear(out);
      out.appendChild(entry({
        tone: 'accent',
        rail: 'draft',
        action: d.subject || 'Draft ready',
        who: 'To ' + (d.contact_name || to.value) + '  <' + (d.to_addr || '?') + '>',
        evidence: [['draft id ', d.draft_id]],
        actions: [
          { label: 'Read it, then send', primary: true, run: () => reviewDraft(d) }
        ]
      }));
      const pre = el('div', { class: 'bub', style: 'margin-top:10px;max-width:78ch' }, d.body || '');
      out.appendChild(pre);
    } catch (e) { toast(e.message, true); }
    finally { go1.disabled = false; go1.textContent = 'Write a draft'; }
  });
};

RENDER.inbox = function (body) {
  clear(body);
  const input = el('input', { class: 'search', type: 'search',
    placeholder: 'Name, firm, subject or summary\u2026' });

  let view = 'client';
  const chips = el('div', { class: 'chips' });
  for (const [k, lbl] of [['client', 'Clients'], ['internal', 'Taranis side'],
                          ['emails', 'All email'], ['unknown', 'Unmatched']]) {
    chips.appendChild(el('button', { class: 'chip', onclick: () => { view = k; run(); } }, lbl));
  }
  body.append(el('div', { class: 'toolbar' }, input,
    el('button', { class: 'btn btn-sm btn-quiet', onclick: () => run() }, 'Search')), chips);
  const out = el('div'); body.appendChild(out);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });

  async function contactIndex() {
    try {
      const rows = await readRows('contacts_app',
        'select=name,email,country,company,city&limit=1000',
        'contacts.search', { q: '', filter: 'all' });
      const byMail = {}, byName = {};
      for (const c of rows) {
        if (c.email) byMail[String(c.email).toLowerCase().trim()] = c;
        if (c.name)  byName[String(c.name).toLowerCase().trim()]  = c;
      }
      return { byMail, byName };
    } catch (_) { return { byMail: {}, byName: {} }; }
  }

  function foldToPeople(rows, idx) {
    const seen = new Map();
    for (const m of rows) {
      const addr = String(m.counterparty_addr || '').toLowerCase().trim();
      const name = m.counterparty_name || m.person_name || addr;
      const key  = addr || String(name || '').toLowerCase().trim();
      if (!key) continue;
      const c = idx.byMail[addr] || idx.byName[String(name || '').toLowerCase().trim()] || {};
      if (!seen.has(key)) {
        seen.set(key, {
          name: name || addr,
          company: m.person_company || c.company || '',
          country: c.country || countryFromAddress(addr),
          id: m.id,
          summary: m.summary || '',
          subject: m.subject || '',
          last: m.received_at,
          outbound: String(m.direction || '').toLowerCase().indexOf('out') === 0
                 || String(m.direction || '').toLowerCase() === 'sent',
          owed: !!m.requires_action && !m.replied,
          addr: addr,
          n: 1
        });
      } else {
        const p = seen.get(key);
        p.n += 1;
        if (!p.summary && m.summary) p.summary = m.summary;
      }
    }
    const list = Array.from(seen.values());
    list.sort((x, y) => {
      if (x.owed !== y.owed) return x.owed ? -1 : 1;
      const dx = daysSince(x.last), dy = daysSince(y.last);
      return (dy === null ? -1 : dy) - (dx === null ? -1 : dx);
    });
    return list;
  }

  function run() {
    busy(out);
    const q = input.value.trim();
    const people = (view === 'client' || view === 'internal');

    let sel = 'select=*&order=received_at.desc&limit=' + (people ? 400 : 60);
    if (q) {
      const t = lk(q);
      sel += '&or=(subject.ilike.' + t + ',summary.ilike.' + t
           + ',counterparty_name.ilike.' + t + ',counterparty_addr.ilike.' + t + ')';
    }
    if (view === 'client')        sel += '&side=eq.client';
    else if (view === 'internal') sel += '&side=eq.internal';
    else if (view === 'unknown')  sel += '&side=eq.unknown';
    else                          sel += '&side=in.(client,internal)';

    fill(out, async () => {
      const rows = await readRows('crm_emails_app', sel, 'emails.search',
        { q: q, side: view === 'emails' ? 'all' : view });
      if (!people) return rows;
      return foldToPeople(rows, await contactIndex());
    }, (rows) => {
      if (!rows.length) {
        return out.appendChild(empty('Nothing here',
          view === 'unknown'
            ? 'Good \u2014 every email is matched to a person.'
            : 'Try a surname, a firm, or a subject line.'));
      }

      if (people) {
        for (const p of rows) {
          const q2 = daysSince(p.last);
          out.appendChild(entry({
            tone: p.owed ? 'signal' : (view === 'internal' ? 'accent' : 'good'),
            rail: q2 === null ? '' : q2 + 'd',
            action: p.name,
            who: [p.country, p.company].filter(Boolean).join('  \u00B7  '),
            evidence: [
              ['country    ', p.country || 'not on the record'],
              ['last email ', lastSpoken(p, q2)],
              ['about      ', p.summary || p.subject],
              ['exchanges  ', p.n]
            ],
            tags: [
              [p.outbound ? 'we spoke last' : 'they spoke last', p.outbound ? '' : 'accent'],
              p.owed ? ['owed a reply', 'signal'] : null
            ].filter(Boolean),
            actions: [
              { label: 'View profile', primary: true, run: () => openProfile(p) },
              { label: 'Draft an email', run: () => { PENDING.draft = p.name; go('email'); } },
              { label: 'Read the last email', run: () => readEmail(p.id, p.subject) },
              { label: 'All their email', run: () => { input.value = p.name; view = 'emails'; run(); } },
              { label: 'History', run: () => askAbout('What did we send ' + p.name
                  + ' and when did we last speak?') }
            ]
          }));
        }
        return;
      }

      for (const m of rows) {
        const outbound = String(m.direction || '').toLowerCase().indexOf('out') === 0
          || String(m.direction || '').toLowerCase() === 'sent';
        out.appendChild(entry({
          tone: m.side === 'internal' ? 'accent' : m.side === 'unknown' ? 'quiet' : 'good',
          rail: outbound ? 'sent' : 'in',
          action: m.subject || '(no subject)',
          who: (outbound ? 'To ' : 'From ')
            + (m.counterparty_name || m.counterparty_addr || '')
            + (m.person_company ? '  \u00B7  ' + m.person_company : ''),
          evidence: [
            ['on      ', fmtDate(m.received_at)],
            ['about   ', m.summary],
            ['intent  ', m.intent]
          ],
          tags: [
            [m.side === 'internal' ? 'taranis side' : m.side === 'unknown' ? 'unmatched' : 'client',
             m.side === 'internal' ? 'accent' : m.side === 'unknown' ? 'quiet' : 'good'],
            m.requires_action && !m.replied ? ['owed a reply', 'signal'] : null,
            m.has_attachments ? ['attachment', ''] : null
          ].filter(Boolean),
          actions: [
            { label: 'Read the email', primary: true, run: () => readEmail(m.id, m.subject) },
            m.counterparty_name || m.counterparty_addr
              ? { label: 'View profile', run: () => openProfile({
                  name: m.counterparty_name || m.counterparty_addr,
                  email: m.counterparty_addr }) }
              : null,
            m.counterparty_name
              ? { label: 'Draft a reply', run: () => { PENDING.draft = m.counterparty_name; go('email'); } }
              : null
          ].filter(Boolean)
        }));
      }
    });
  }
  run();
};

let oppsView = 'all';
let oppsMode = 'all';   // 4 Dec 2026: Matched and Under review together, ranked by the three criteria first
const NO_FILTERS = () => ({ q: '', country: '', type: '', strategy: '', asset: '', tmin: '', emerging: '', tech: '' });
let oppsFilters = NO_FILTERS();
let oppsFilterOpen = true;

const OPPS_COUNTRY_NAMES = { GB: 'United Kingdom', US: 'United States', CH: 'Switzerland',
  SG: 'Singapore', AE: 'UAE', SA: 'Saudi Arabia', DE: 'Germany', FR: 'France',
  HK: 'Hong Kong', CA: 'Canada', AU: 'Australia', IE: 'Ireland', NL: 'Netherlands',
  SE: 'Sweden', NO: 'Norway', DK: 'Denmark', IT: 'Italy', ES: 'Spain', LU: 'Luxembourg',
  IL: 'Israel', JP: 'Japan', CN: 'China', IN: 'India' };

// An asset-class filter key against a row's asset classes. "Equities" is
// public equities: "Private Equity" contains "equit" too, and is a private
// market, not a listed-equity allocation.
function assetMatches(list, key) {
  if (key === 'equit') return list.some(a => /equit/.test(a) && !/private equit/.test(a));
  return list.some(a => a.includes(key));
}

// Does the investor invest in emerging managers? The record's own With Intelligence value (open_to_emerging_managers),
// exactly what the score uses (rescore and WI 01: E = open_to_emerging_managers === true). Until 4 Dec 2026 a Yes on
// another alert folded into the same card also counted here, so the pill and the score parts could say Emerging
// Managers while the score did not (#3592, #172). Never guessed.
function emergingOf(m) {
  if (!m) return 'unknown';
  return m.open_to_emerging_managers === true ? 'yes' : m.open_to_emerging_managers === false ? 'no' : 'unknown';
}
const EMERGING_LABEL = { yes: 'Yes', no: 'No', unknown: 'Unknown' };

// ---- Strategy -> Asset class (the mapping table approved on 4 Nov 2026) ----
// Asset-class groups over With Intelligence's own asset-class names
// (lower-cased). A group is a test on one name.
const ASSET_GROUPS = [
  ['hedge',          'Hedge funds',               a => /hedge|^hf$|fohf/.test(a)],
  // Sector equity classes (technology, semiconductors, biotech, healthcare) count as listed
  // equities: "Tech & biotech equity" was dropped on 11 Nov 2026; Technology focus is its own filter.
  ['equity',         'Equities (listed)',         a => (/equit/.test(a) && !/private equit|real estate equit/.test(a)) || /biotech|semiconductor|^it$|technology|healthcare/.test(a)],
  ['fixed_income',   'Fixed income',              a => /fixed.?income|bond|^debt$/.test(a)],
  ['credit',         'Credit',                    a => /credit|high yield/.test(a) && !/private.?credit/.test(a)],
  ['private_credit', 'Private debt / credit',     a => /private.?(debt|credit)|direct loan|real.?estate debt|natural resources debt/.test(a)],
  ['private_equity', 'Private equity',            a => /private.?equit/.test(a)],
  ['venture',        'Venture capital',           a => /venture/.test(a)],
  ['real_estate',    'Real estate',               a => /real.?estate|private re\b/.test(a) && !/real.?estate debt/.test(a)],
  ['infra_real',     'Infrastructure & real assets', a => /infrastructure|real.?assets|forest|natural resources$/.test(a)],
  ['commodities',    'Commodities & natural resources', a => /commodit|natural resources$/.test(a)],
  ['currency',       'Currency',                  a => /currenc/.test(a)],
  ['multi',          'Multi-asset',               a => /multi.?asset|broadly diversified/.test(a)],
  ['alts',           'Alternatives / liquid alts', a => /alternative|\balts\b|niche|less-correlated|special situations/.test(a)],
  ['insurance',      'Insurance-linked',          a => /insurance/.test(a)],
  ['cash',           'Cash',                      a => /cash/.test(a)]
];
const ASSET_GROUP = Object.fromEntries(ASSET_GROUPS.map(g => [g[0], g]));
// Strategies: the With Intelligence strategy tags each covers (tags compared
// with "_" and "-" read as spaces) and the asset classes it selects.
const STRATEGY_MAP = [
  ['equity_long_short', 'Equity long/short', /equity long.?short|long.?short equity|^long.?short$|equity hedge|long bias equity|^equity$|^equity growth$|short bias|small.?micro.?cap/, ['hedge', 'equity']],
  ['market_neutral', 'Equity market neutral', /market.?neutral|statistical arbitrage/, ['hedge', 'equity']],
  ['macro', 'Macro', /macro|^directional$|^currency$/, ['hedge', 'fixed_income', 'currency', 'commodities']],
  ['cta', 'CTA / managed futures', /\bcta\b|managed futures|trend.?following/, ['hedge', 'commodities', 'currency']],
  ['quant', 'Quant / systematic', /^quant|systematic|alternative risk premia|^arp$|risk parity/, ['hedge', 'equity', 'multi']],
  ['multi_strategy', 'Multi-strategy', /^multi ?strat|^multistrat|^hedge funds?$|^hf$|^hedge$|fohf|absolute return|portable alpha|liquid alts|^diversified$|broadly diversified|^alternative$/, ['hedge', 'alts', 'multi']],
  ['relative_value', 'Relative value / arbitrage', /^relative value$|relative value arbitrage|convertible arbitrage|fixed income arbitrage|volatility arbitrage|long volatility|short volatility|tail risk|low volatility|^arbitrage$|^convertibles$|^derivatives$/, ['hedge', 'fixed_income', 'equity']],
  ['event', 'Event driven', /event driven|merger arbitrage|activist|special situations|^distressed$/, ['hedge', 'equity', 'credit']],
  ['credit', 'Credit (liquid)', /^credit$|fixed income.?credit|multi strategy credit|multi asset credit|relative value credit|long.?short credit|specialty finance|structured|high yield|investment grade|bonds|^fixed income$|bank loans|^clo$|rmbs|cmbs|asset backed|mortgages|semi liquid credit|specialized credit|insurance linked|distressed debt|emerging markets debt/, ['fixed_income', 'credit', 'hedge', 'insurance']],
  ['private_credit', 'Private credit', /direct lending|private credit|mezzanine|relationship driven lending|infrastructure debt|asset based lending|venture debt|trade finance|transportation finance|litigation finance/, ['private_credit']],
  ['private_equity', 'Private equity', /buyout|^growth$|growth capital|growth equity|private equity|secondar|co investment|late stage|pre ipo|lower middle market|closed end partnerships|turnaround|expansion/, ['private_equity']],
  ['venture', 'Venture capital', /early stage|seed$|venture(?! debt)|^series [a-z]/, ['venture']],
  ['real_estate', 'Real estate', /^core$|core plus|value add|^opportunistic$|opportunistic real estate|real estate|^development$|^land$/, ['real_estate']],
  ['real_assets', 'Real assets / infrastructure', /^infrastructure$|^energy$|power generation|metals|agriculture|real assets|^commodities$|timberland|natural gas|^water$/, ['infra_real', 'commodities']],
  ['digital_assets', 'Digital assets', /digital assets/, ['hedge', 'alts']],
  ['long_only', 'Long-only / multi-asset', /long only|multi asset(?! credit)|^blend$|^value$|^income|international|small cap emerging|long term investment|target date|^balanced$|tactical asset allocation/, ['equity', 'fixed_income', 'multi']]
];
const STRATEGY = Object.fromEntries(STRATEGY_MAP.map(s => [s[0], s]));
const STRATEGY_OPTS = [['', 'Any strategy']].concat(STRATEGY_MAP.map(s => [s[0], s[1]]));
const ASSET_OPTS = [['', 'All asset classes']].concat(ASSET_GROUPS.map(g => [g[0], g[1]]));
// The asset-class options under a strategy: only its own classes, the first
// ("All for ...") selecting all of them at once.
function assetOptsFor(strategy) {
  const s = STRATEGY[strategy];
  if (!s) return ASSET_OPTS;
  return [['', 'All asset classes']].concat(s[3].map(k => [k, ASSET_GROUP[k][1]]));
}

// An investor's tags and asset classes, across every alert folded into its card.
const listOf = (v) => {
  let x = v;
  for (let i = 0; i < 2 && typeof x === 'string'; i++) { try { x = JSON.parse(x); } catch (_) { x = []; } }
  return Array.isArray(x) ? x.map(s => String(s).toLowerCase().trim()).filter(Boolean) : [];
};
const rowsOf = (m) => [m].concat(Array.isArray(m && m._intentions) ? m._intentions : []).filter(Boolean);
const strategyTagsOf = (m) => [...new Set(rowsOf(m).flatMap(x => listOf(x.strategies)).map(t => t.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()))];
const assetNamesOf = (m) => [...new Set(rowsOf(m).flatMap(x => listOf(x.asset_classes)).map(a => a.replace(/_/g, ' ')))];
// The strategies (keys of STRATEGY_MAP) an investor's tags fall under.
function strategiesOf(m) {
  const tags = strategyTagsOf(m);
  return STRATEGY_MAP.filter(s => s[2] && tags.some(t => s[2].test(t))).map(s => s[0]);
}
function assetGroupsOf(m) {
  const names = assetNamesOf(m);
  const groups = ASSET_GROUPS.filter(g => names.some(a => g[2](a))).map(g => g[0]);
  return groups;
}
function strategyPasses(m, key) {
  if (!key) return true;
  return strategiesOf(m).indexOf(key) > -1;
}
// The asset filter: one group, or, under a strategy with no single class
// picked, any of that strategy's classes. An investor whose profile lists no
// asset class at all is kept (nothing contradicts the strategy).
function assetPasses(m, key, strategy) {
  const keys = key ? [key] : (STRATEGY[strategy] ? STRATEGY[strategy][3] : null);
  if (!keys) return true;
  const have = assetGroupsOf(m);
  if (!key && !assetNamesOf(m).length) return true;
  return keys.some(k => have.indexOf(k) > -1);
}
// A filter dropdown's options, each with the number of rows the list shows
// when it is picked (countOf). "Any ..." keeps its count; an option with no
// rows is greyed out (disabled) at the bottom, unless it is the one selected.
function fillCountedSelect(node, items, current, countOf) {
  while (node.firstChild) node.removeChild(node.firstChild);
  const rows = items.map(([v, l]) => [v, l, countOf(v)]);
  const live = rows.filter(([v, , n]) => !v || n > 0 || v === current);
  const dead = rows.filter(r => live.indexOf(r) < 0);
  for (const [v, l, n] of live) node.appendChild(el('option', { value: v }, l + '  (' + n + ')'));
  for (const [v, l] of dead) node.appendChild(el('option', { value: v, disabled: 'disabled' }, l + '  (0)'));
  node.value = current || '';
}
const EMERGING_OPTS = [['', 'All'], ['yes', 'Yes'], ['no', 'No'], ['unknown', 'Unknown (profile silent)']];
// Technology focus, the criterion itself (11 Nov 2026; replaces the "Technology" strategy and
// "Tech & biotech equity"): Yes = the Technology criterion is met (techOf, as the score reads
// it); No = the field says no (a person's or With Intelligence's evidence); otherwise Not stated.
const TECH_OPTS = [['', 'All'], ['yes', 'Yes'], ['unknown', 'Not stated'], ['no', 'No']];
function techFilterOf(m) {
  if (techOf(m)) return 'yes';
  return m && m.is_tech_investor === false ? 'no' : 'unknown';
}

// Geography (17 Dec 2026; Rejected, read the same way as Opportunities): the stored investor_country, trimmed and
// upper-cased (an ISO code). GEO_NONE picks the rows with no country stored ("Country not stated"); a code picks that
// country. Display only: the stored value is never changed.
const GEO_NONE = 'none';
const geoCodeOf = (m) => String((m && m.investor_country) || '').trim().toUpperCase();
function geoPasses(m, key) {
  if (!key) return true;
  const c = geoCodeOf(m);
  return key === GEO_NONE ? !c : c === key;
}
const geoLabel = (c) => OPPS_COUNTRY_NAMES[c] || (typeof countryName === 'function' ? countryName(c) : '') || c;
// The Geography options for a list: every country found on its rows (and GB / CH / US, as on Opportunities), most rows
// first when picked (countOf), then A to Z; "Country not stated" last when any row has no country.
function geoOptions(rows, countOf, keep) {
  const codes = new Set(['GB', 'CH', 'US']);
  let none = keep === GEO_NONE;
  if (keep && keep !== GEO_NONE) codes.add(keep);
  for (const r of rows || []) { const c = geoCodeOf(r); if (c) codes.add(c); else none = true; }
  const items = [...codes].map(c => [c, geoLabel(c), countOf(c)])
    .sort((a, b) => b[2] - a[2] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)).map(x => [x[0], x[1]]);
  return [['', 'Anywhere']].concat(items, none ? [[GEO_NONE, 'Country not stated']] : []);
}

function oppsPasses(m, skip) { return listPasses(m, oppsFilters, skip); }
function listPasses(m, F, skip) {
  const skips = String(skip || '').split('+');
  // Country and type are compared in the same form the option counts use
  // (trimmed; exact type), so "Family office (5)" shows those five and not
  // the multi-family offices as well.
  if (skips.indexOf('country') < 0  && !geoPasses(m, F.country)) return false;
  if (skips.indexOf('type') < 0     && F.type && String(m.investor_type || '').trim().toLowerCase() !== F.type) return false;
  // "Technology" is not a strategy tag: it is the tech signal the score reads
  // (the text, the enrichment, or a person's Tech choice).
  if (skips.indexOf('strategy') < 0 && !strategyPasses(m, F.strategy)) return false;
  // Under a strategy the asset filter is that strategy's classes (all of
  // them, or the one picked), whatever skip says about the strategy.
  if (skips.indexOf('asset') < 0    && !assetPasses(m, F.asset, F.strategy)) return false;
  if (skips.indexOf('emerging') < 0 && F.emerging && emergingOf(m) !== F.emerging) return false;
  if (skips.indexOf('tech') < 0     && F.tech && techFilterOf(m) !== F.tech) return false;
  if (skips.indexOf('tmin') < 0     && F.tmin) {
    const t = Number(m.ticket_max_usd || m.ticket_min_usd || 0);
    if (!(t >= Number(F.tmin))) return false;
  }
  if (skips.indexOf('q') < 0        && F.q) {
    const hay = [m.investor_name, m.organization_name, m.investor_city, m.investor_country,
      m.investor_type, asText(m.strategies), asText(m.intention_summary), commentsText(m)]
      .filter(Boolean).join(' ').toLowerCase();
    if (!hay.includes(F.q.toLowerCase())) return false;
  }
  return true;
}

// A row's verdict is new_qualification where the DB re-score set one, the old
// qualification column otherwise. PostgREST filters for each side of it.
// Investors read out of a report wait in To validate until a person confirms
// them (schema 10). Until then they are in no list, count or answer: this keeps
// rows that are not from a report (null) and every decided one. Rows merged into
// another row of the same investor and alert (5 Nov 2026) are left out the same way.
const NOT_PENDING = 'and=(or(validation_status.is.null,validation_status.not.in.(pending,merged)))';
const VERDICT_OPEN = NOT_PENDING + '&or=(new_qualification.neq.rejected,'
  + 'and(new_qualification.is.null,or(qualification.is.null,qualification.neq.rejected)))';
const VERDICT_REJECTED = NOT_PENDING + '&or=(new_qualification.eq.rejected,'
  + 'and(new_qualification.is.null,qualification.eq.rejected))';

// What the mandate lists (Opportunities, Rejected, Find, Ask) read from a row:
// every field their cards, filters, sorts, dedupe and the rule use, found by
// recording each field read in each tab. Left out: source_links, intake_missing,
// field_sources, the raw block, keys and bookkeeping. evidence comes as
// evidence_scored (schema 12): the same object without the PDF passage, report
// title, page and WI summary, which the rule never scores. A list row is for
// showing; anything that writes re-reads the whole row first (fullMandate).
const MANDATE_LIST_COLS = [
  'id', 'investor_name', 'organization_name', 'contact_name', 'investor_country', 'investor_city',
  'investor_type', 'investor_tag', 'asset_classes', 'strategies', 'ticket_min_usd', 'ticket_max_usd',
  'aum_usd', 'aum_band', 'min_manager_aum_usd', 'open_to_emerging_managers', 'is_space', 'space_signal', 'hf_evidence', 'hf_evidence_note', 'hf_evidence_source', 'allocation_timing', 'intention_summary',
  'requirements_raw', 'appetite_raw', 'evidence:evidence_scored', 'hard_fail_reasons',
  'missing_hard_fields', 'qualification', 'new_qualification', 'fit_score', 'new_fit_score',
  'fit_reason', 'positive_signals', 'view_intention_url', 'view_investor_url', 'view_article_url',
  'linkedin_url', 'linkedin_urls', 'emails', 'contact_id', 'created_at', 'source_email_date',
  'alert_date', 'published_at', 'approved_at', 'approved_by', 'seen_at', 'wi_enriched_at',
  'source_page', 'source_kind', 'validation_status', 'verdict_source', 'verdict_set_at',
  'is_tech_investor', 'tech_signal', 'focus_checks', 'risks', 'recommended_next_action',
  // 4 Dec 2026: the link labels only (schema-37 link_labels), for the manager-news rule (managerNewsByLinks).
  'source_links:link_labels'
].join(',');

// The whole row as the database holds it now. Every verdict or field write
// computes its patch from this, never from a list row, so nothing a list left
// out (field_sources above all) is lost, and the rule scores the real fields.
async function fullMandate(m) {
  const rows = await supaSelect('wi_mandates', 'select=*&limit=1&id=eq.' + encodeURIComponent(m.id));
  if (!rows || !rows[0]) throw new Error('That mandate could not be read back. Refresh and try again.');
  return rows[0];
}

// Everything the Opportunities tab lists, one row per investor: every row not
// rejected, plus the rejected rows the browser reclaims, minus investors that a
// reject disqualifies as a whole (entityRejected). read(verdictFilter, limit) fetches the rows. The tab
// and the nav badge both count this list, so the badge always equals Matched +
// Waiting.
async function openOpportunities(read) {
  const main = await read(VERDICT_OPEN, 5000);
  let reclaimed = [];
  const rejectedKeys = new Set();
  try {
    const rejList = (await read(VERDICT_REJECTED, 5000)) || [];
    reclaimed = rejList.filter(reclaimedOpportunity);
    for (const m of rejList) {
      if (effectivelyRejected(m) && entityRejected(m)) {
        const k = investorKey(m); if (k) rejectedKeys.add(k);
      }
    }
  } catch (_) { /* leave the pipeline as it is */ }
  const merged = (main || []).concat(reclaimed), byId = {}, uniq = [];
  for (const m of merged) {
    const k = investorKey(m);
    if (k && rejectedKeys.has(k)) continue;
    const id = m && m.id;
    if (id == null) { uniq.push(m); continue; }
    if (!byId[id]) { byId[id] = 1; uniq.push(m); }
  }
  return dedupeInvestors(uniq);
}

// 4 Dec 2026: the badge counts what Opportunities shows: Matched and Under review, allocators from the file included.
// 7 Dec 2026: one definition for the badge and the cards (oppsModeOf). The badge used to count a record the rule rejects
// (bandOf 'rejected', e.g. #237: a manual "Under review" with a hard fail), which the cards leave out: 380 vs 379.
const oppsModeOf = (m) => { const b = bandOf(m); if (b === 'rejected') return 'rejected'; if (scoreBand(m) === 'matched') return 'matched'; return b === 'low' ? 'low' : b === 'needs_data' ? 'nodata' : 'review'; };
const inOpportunities = (m) => ['matched', 'review'].includes(oppsModeOf(m));
async function openOpportunityCount() {
  // The tab's own load, in flight or under a minute old, is the same list.
  if (OPPS_LOADING) return (await OPPS_LOADING).filter(inOpportunities).length;
  if (OPPS_ROWS && Date.now() - OPPS_AT < 60000) return OPPS_ROWS.filter(inOpportunities).length;
  const rows = await openOpportunities(async (verdict, limit) => {
    const q = (sel, extra) => readAllRows('wi_mandates',
      'select=' + sel + '&' + verdict + extra + '&order=id.desc', 'wi.mandates.list', {}, limit);
    // 7 Dec 2026: the same columns as the Opportunities tab (MANDATE_LIST_COLS). The short list (OPPS_COUNT_COLS) leaves
    // out fields the category is calculated from: on the same rows it counted 178 where the cards counted 451, whenever
    // the badge refreshed more than a minute after the Opportunities tab had loaded (on any other tab).
    const [scored, unscored] = await Promise.all([
      q(MANDATE_LIST_COLS, '&new_qualification=not.is.null'),
      q(MANDATE_LIST_COLS, '&new_qualification=is.null')
    ]);
    return scored.concat(unscored).sort((a, b) => Number(b.id) - Number(a.id)).slice(0, limit);
  });
  const all = ALLOC.rows ? mergeAllocators(rows, ALLOC.rows) : rows;
  return all.filter(inOpportunities).length;
}

// The Opportunities list, loaded once and shared. The tab and the nav badge
// read the same rows: a load already in flight is joined rather than repeated,
// and changing a filter, the mode, a chip or the sort redraws from the rows
// already loaded (redrawOpps) instead of fetching them again. Entering the tab,
// Refresh, and any verdict change load afresh.
let OPPS_ROWS = null, OPPS_AT = 0, OPPS_LOADING = null, oppsReuse = false;
function loadOpportunities() {
  if (OPPS_LOADING) return OPPS_LOADING;
  OPPS_LOADING = Promise.all([openOpportunities(
    (verdict, limit) => readAllRows('wi_mandates',
      'select=' + MANDATE_LIST_COLS + '&' + verdict + '&order=id.desc', 'wi.mandates.list', { limit: limit }, limit)
  ), loadScreening(), ensureAllocators().catch(() => [])])
   .then(([rows, , allocs]) => { OPPS_ROWS = mergeAllocators(rows, allocs); OPPS_AT = Date.now(); return OPPS_ROWS; })
   .finally(() => { OPPS_LOADING = null; });
  return OPPS_LOADING;
}

/* Allocators in Opportunities (4 Dec 2026). The enriched allocator file (allocators_view) joins the pipeline here, in
   the browser; nothing is written, copied or merged in the database:
   - an allocator that is already an Opportunities card (the same With Intelligence id, the card's own row, or the
     same investor name) is shown ON that card ("Also in the allocator file"), never as a second card;
   - an allocator whose pipeline row is rejected or waiting in To validate stays out (that row's verdict stands),
     except a row rejected automatically as a news alert or item, not as the investor (10 Dec 2026, allocAlertRejected:
     the allocator then gets its own card, scored from the file);
   - every other allocator becomes its own card, in the allocator card design with its Taranis score line, scored by
     the same table (allocScore) and sorted with the pipeline (best match first).
   Matched and Under review show in Opportunities; low fit and "no data available" sit behind their own link.
   Merging an allocator into a pipeline row in the database is a separate, approved step (the dry-run merge plan). */
let ALLOC_PROMISE = null, OPPS_ALLOC_STATS = null;
function ensureAllocators() {
  if (ALLOC.rows) return Promise.resolve(ALLOC.rows);
  if (!ALLOC_PROMISE) ALLOC_PROMISE = loadAllocators().then(() => { ALLOC_PROMISE = null; return ALLOC.rows || []; });
  return ALLOC_PROMISE;
}
const allocKeyName = (s) => String(s || '').toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
/* 10 Dec 2026 (user request): the allocator file's "intention" is an AI-written summary of the
   investor, not With Intelligence's wording, and it must never be shown as if it were the With Intelligence intention.
   allocWiIntent(a) is the latest With Intelligence intention known for the allocator, or null:
   - one stored on the allocator: field_sources.wi_latest_intention = { text, date, source_url, read_at, aum_text }
     (read from the live profile; written only by an approved repair, the file's text is kept);
   - else the intention of its pipeline record with the same With Intelligence id (ALLOC_PIPE, or the view's join).
   The newer of the two wins when both have a date. Display only: the score still comes from the file (allocScore). */
function wiIntentTime(d) {
  const s = String(d || '').trim(); if (!s) return 0;
  const t = Date.parse(/^[A-Za-z]{3,9}\s+\d{4}$/.test(s) ? '1 ' + s : s);
  return isFinite(t) ? t : 0;
}
function wiIntentDateText(d) {
  const s = String(d || '').trim();
  if (!s) return '';
  if (/^[A-Za-z]{3,9}\s+\d{4}$/.test(s)) return s;
  const t = Date.parse(s);
  return isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : s;
}
function allocWiIntent(a) {
  if (!a) return null;
  const fs = a.field_sources && typeof a.field_sources === 'object' ? a.field_sources : {};
  const st = fs.wi_latest_intention && typeof fs.wi_latest_intention === 'object' ? fs.wi_latest_intention : null;
  const stored = st && String(st.text || '').trim()
    ? { text: String(st.text).trim(), date: st.date || '', url: st.source_url || a.wi_url || null, readAt: st.read_at || null,
        aum: st.aum_text || null, from: 'stored' } : null;
  let rec = null;
  const pipe = a.mandate_id != null && typeof ALLOC_PIPE !== 'undefined' ? ALLOC_PIPE.get(String(a.mandate_id)) : null;
  const pipeWi = pipe ? evidenceObj(pipe).wi_investor_id : null;
  if (pipe && String(pipe.intention_summary || '').trim() && (!a.wi_id || !pipeWi || String(pipeWi) === String(a.wi_id)))
    rec = { text: String(pipe.intention_summary).trim(), date: pipe.alert_date || pipe.source_email_date || '',
      url: pipe.view_intention_url || pipe.view_investor_url || a.wi_url || null, from: 'record', id: pipe.id };
  else if (a.mandate_id != null && a.wi_id && String(a.intention_summary || '').trim())
    rec = { text: String(a.intention_summary).trim(), date: '', url: a.wi_url || null, from: 'record', id: a.mandate_id };
  if (stored && rec) return wiIntentTime(rec.date) > wiIntentTime(stored.date) ? rec : stored;
  return stored || rec;
}
// How an allocator's intention is labelled wherever it is shown or quoted.
const ALLOC_FILE_SUMMARY = 'the enriched file’s AI-written summary';
function wiIntentLabel(w) {
  const d = w ? wiIntentDateText(w.date) : '';
  return 'With Intelligence intention' + (d ? ', ' + d : '');
}
// The With Intelligence intention block (label with date, the text as With Intelligence wrote it, its source).
// opts.noLabel: the section heading already names it; opts.noLink: the card lists the profile link already.
function wiIntentBlock(w, opts) {
  opts = opts || {};
  const src = w.from === 'stored'
    ? 'Read from the live With Intelligence profile' + (w.readAt ? ' on ' + fmtDate(w.readAt) : '')
    : 'From the With Intelligence alert record' + (w.id != null ? ' #' + w.id : '');
  return el('div', { class: 'alc-wiint' },
    el('p', { class: 'alc-int2' }, opts.noLabel ? null : el('span', { class: 'k' }, wiIntentLabel(w) + ': '), linkText(w.text, { cls: 'alc-pre' })),
    el('div', { class: 'alc-src' }, src + (w.aum ? ' · AUM ' + w.aum : ''), w.url && !opts.noLink ? el('span', null, ' · ', extLink(w.url, 'With Intelligence profile')) : null));
}
// The file's summary, labelled as such.
function fileSummaryBlock(text) {
  return el('div', { class: 'alc-filesum' },
    el('div', { class: 'alc-src' }, 'Enriched allocator file: an AI-written summary, not With Intelligence’s wording.'),
    linkText(text, { cls: 'alc-pre' }));
}
/* Allocator country, type and AUM from its With Intelligence profile (16 Dec 2026). allocators_view takes these from
   the pipeline row with the same With Intelligence id; an allocator with no pipeline row had none, so its card showed
   "Country not stated" and the Geography filter left it out. An approved repair stores what the live profile says in
   allocators.field_sources.wi_profile = { country (ISO 2 letters), city, type, aum_usd (full dollars), aum_as_of
   (YYYY-MM-DD), aum_level ('firm' | 'fund'), aum_text, profile_updated, source_url, read_at }; the view (schema-53)
   exposes it as investor_country / investor_city / investor_type / aum_usd when the pipeline row has none, plus
   geo_source, aum_as_of, aum_level and wi_profile_read_at. allocWithProfile does the same in the browser, so the cards
   and the filter work with the old view too. Fill blanks only: a value from the pipeline row is never replaced. */
function allocProfileOf(a) {
  const fs = a && a.field_sources && typeof a.field_sources === 'object' ? a.field_sources : null;
  const p = fs && fs.wi_profile && typeof fs.wi_profile === 'object' ? fs.wi_profile : null;
  if (!p) return null;
  const s = (v) => { const t = String(v == null ? '' : v).trim(); return t || null; };
  const country = s(p.country); const aum = numOrNull(p.aum_usd);
  return { country: country && /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : null, city: s(p.city), type: s(p.type),
    aum_usd: aum !== null && aum > 0 ? aum : null, aum_as_of: s(p.aum_as_of), aum_level: s(p.aum_level),
    read_at: s(p.read_at), source_url: s(p.source_url) };
}
function allocWithProfile(a) {
  if (!a || typeof a !== 'object') return a;
  const p = allocProfileOf(a);
  const from = [];
  if (p) {
    const blank = (v) => v === null || v === undefined || String(v).trim() === '';
    if (blank(a.investor_country) && p.country) { a.investor_country = p.country; from.push('country'); if (blank(a.investor_city) && p.city) a.investor_city = p.city; }
    else if (blank(a.investor_city) && p.city && !blank(a.investor_country) && a.investor_country === p.country) a.investor_city = p.city;
    if (blank(a.investor_type) && p.type) { a.investor_type = p.type; from.push('type'); }
    if (!(numOrNull(a.aum_usd) > 0) && blank(a.aum_band) && p.aum_usd) {
      a.aum_usd = p.aum_usd; from.push('AUM');
      if (!a.aum_as_of && p.aum_as_of) a.aum_as_of = p.aum_as_of;
      if (!a.aum_level && p.aum_level) a.aum_level = p.aum_level;
    }
    if (!a.wi_profile_read_at && p.read_at) a.wi_profile_read_at = p.read_at;
  }
  // The view (schema-53) may already have filled them: it lists them in wi_profile_fields.
  const viewFields = Array.isArray(a.wi_profile_fields) ? a.wi_profile_fields.filter(x => ['country', 'type', 'AUM'].includes(x)) : [];
  a._profileFields = from.length ? from : viewFields.length ? viewFields : (Array.isArray(a._profileFields) ? a._profileFields : []);
  return a;
}
// The line under an allocator card's type / country / AUM when any of them came from the With Intelligence profile.
function allocProfileNote(a) {
  const f = a && Array.isArray(a._profileFields) ? a._profileFields : [];
  if (!f.length) return '';
  const read = a.wi_profile_read_at ? ', read ' + fmtDate(a.wi_profile_read_at) : '';
  const names = f.join(', ').replace(/, ([^,]*)$/, ' and $1');
  return names.charAt(0).toUpperCase() + names.slice(1) + ' from the With Intelligence profile' + read;
}
// "AUM $12.3bn (31 Dec 2025, fund level)": the date and the level the figure is for, when stored.
function allocAumSuffix(a) {
  if (!a) return '';
  const bits = [a.aum_as_of ? fmtDate(a.aum_as_of) : '', a.aum_level === 'fund' ? 'fund level' : ''].filter(Boolean);
  return bits.length ? ' (' + bits.join(', ') + ')' : '';
}
function allocToRow(a) {
  allocWithProfile(a);
  const sc = allocScore(a);
  const wi = allocWiIntent(a);
  const txt = String(wi ? wi.text : (a.intention || ''));
  const head = wi ? '' : (txt.split(/\r?\n\s*\r?\n/)[0] || '');
  return { id: 'alloc-' + a.id, _alloc: a, _allocScore: sc,
    investor_name: a.name, organization_name: a.name, investor_country: a.investor_country || null, investor_city: a.investor_city || null,
    investor_type: a.investor_type || null, aum_usd: a.aum_usd || null, aum_band: a.aum_band || null,
    aum_as_of: a.aum_as_of || null, aum_level: a.aum_level || null,
    _profileFields: Array.isArray(a._profileFields) ? a._profileFields : [], wi_profile_read_at: a.wi_profile_read_at || null,
    ticket_min_usd: a.ticket_min_usd || null, ticket_max_usd: a.ticket_max_usd || null,
    strategies: Array.isArray(a.strategies) ? a.strategies : [], asset_classes: ['Hedge Funds'],
    new_qualification: sc.q, new_fit_score: sc.s, qualification: legacyQual(sc.q),
    open_to_emerging_managers: sc.E === null ? null : !!sc.E, is_tech_investor: sc.T ? true : null,
    tech_signal: a.tech_signal || null, intention_summary: txt.slice(head.length).trim() || head,
    _wiIntent: wi, _intentSrc: wi ? 'the With Intelligence intention' + (wiIntentDateText(wi.date) ? ' (' + wiIntentDateText(wi.date) + ')' : '') : ALLOC_FILE_SUMMARY,
    view_investor_url: a.wi_url || null, evidence: { wi_investor_id: a.wi_id || null }, hf_evidence: a.hf_evidence || null,
    created_at: a.created_at || null, alert_date: a.last_run || a.created_at || null, seen_at: a.created_at || null };
}
// The row an allocator is opened with from Search (10 Dec 2026): its Opportunities card's own row when Opportunities is
// loaded (the very object its card opens), else the same allocToRow that Opportunities builds.
function allocSearchRow(a) {
  const card = (OPPS_ROWS || []).find(r => r && r._alloc && String(r._alloc.id) === String(a.id));
  return card || allocToRow(a);
}
function mergeAllocators(rows, allocs) {
  rows = Array.isArray(rows) ? rows : [];
  const stats = { file: 0, onCard: 0, ownCard: 0, outPipeline: 0, personRejected: 0, alertRejected: 0 };
  if (!Array.isArray(allocs) || !allocs.length) { OPPS_ALLOC_STATS = stats; return rows; }
  const byId = new Map(), byWi = new Map(), byName = new Map();
  const cardOf = (m) => m;
  for (const m of rows) {
    for (const x of [m].concat(Array.isArray(m._intentions) ? m._intentions : [])) {
      if (x && x.id != null) byId.set(String(x.id), cardOf(m));
      const wi = x && evidenceObj(x).wi_investor_id; if (wi) byWi.set(String(wi), cardOf(m));
    }
    const k = allocKeyName(m.investor_name || m.organization_name); if (k) byName.set(k, m);
  }
  const out = rows.slice();
  for (const a of allocs) {
    if (!a || a.deleted_at) continue;
    stats.file++;
    const card = (a.mandate_id != null && byId.get(String(a.mandate_id))) || (a.wi_id && byWi.get(String(a.wi_id))) || byName.get(allocKeyName(a.name));
    if (card) { card._allocs = (card._allocs || []).concat(a); stats.onCard++; continue; }
    // Its pipeline row is rejected (or not open): that verdict stands, unless the row was rejected automatically as an
    // item (a news alert, not the investor): then the allocator is its own card, scored from the file (10 Dec 2026,
    // allocAlertRejected).
    if (a.mandate_id != null && !allocAlertRejected(a)) {
      if (a.verdict_source === 'manual') stats.personRejected++; else stats.outPipeline++;
      continue;
    }
    if (a.mandate_id != null) stats.alertRejected++;
    out.push(allocToRow(a)); stats.ownCard++;
  }
  OPPS_ALLOC_STATS = stats;
  return out;
}
/* One Opportunities card for a record (7 Dec 2026), used by Opportunities and Find an Investor. hooks.stay(m, approval)
   returns what a verdict / approval change calls; hooks.redraw redraws the list. An allocator from the file goes through
   the same matchCard as a pipeline mandate (same layout, sections and order); only what does not exist for it yet differs:
   no Qualification / Tech control (it is not a pipeline row), and "View the allocator" opens its record page. */
function opportunityCard(m, hooks) {
  const b = bandOf(m);
  const tone = b === 'rejected' ? 'bad' : scoreBand(m) === 'matched' ? 'good' : 'signal';
  if (m._alloc) {
    return matchCard(m, {
      tone, look: 'alc', extra: contactsLinks(m),
      controls: [el('div', { class: 'alc-muted', style: 'font-size:12.5px' },
        'Qualification and Tech are set once this allocator is a pipeline record (the merge waits for your approval).')],
      actions: [{ label: 'View the allocator', primary: true, run: () => openAllocator(m) }]
    });
  }
  const stay = hooks.stay, redraw = hooks.redraw;
  return matchCard(m, {
    tone, look: 'alc', extra: contactsLinks(m),
    controls: [qualificationControl(m, stay(m)), scoreOverrideControl(m, stay(m)), techControl(m, () => redraw())],
    actions: [
      { label: 'View the mandate', primary: true, run: () => { markSeen(m).catch(() => {}); openMandate(m); } },
      { label: 'Fill a gap', run: () => fillSheet(m) },
      m.seen_at ? null : { label: 'Mark as read', run: async () => {
          try { await markSeen(m); redraw(); } catch (e) { toast(e.message, true); } } },
      m.linkedin_url ? { label: 'Check the network', run: () => act('li.check', { url: m.linkedin_url }, 'Checking') } : null
    ].filter(Boolean).concat(verdictActions(m, stay(m), stay(m, true)))
  });
}
// The card for an allocator from the file: the allocator design, its score line, and where it comes from.
function allocOppCard(m) {
  ensureAllocCss();
  const card = allocListCard(m._alloc);
  card.classList.add('opps-alloc');
  // The three criteria, in the same pills as the pipeline cards, right under the name.
  const head = card.querySelector('.alc-head');
  if (head && head.nextSibling) card.insertBefore(criteriaPills(m), head.nextSibling); else card.appendChild(criteriaPills(m));
  card.appendChild(el('div', { class: 'alc-src' }, 'From the enriched allocator file: not yet a pipeline record. '
    + 'The score is the same table as every card.'));
  card.appendChild(el('div', { class: 'acts', style: 'margin-top:10px' },
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openAllocator(m) }, 'View the allocator')));
  return card;
}

/* The record page's header (4 Dec 2026), in the Allocators card design: the name, the three criteria as pills, the
   verdict and score line, the old "Strong / Tech / Emerging" facts row with Yes / No / Not stated badges, type, place,
   AUM and ticket, and every profile link. Display only; the same for a pipeline mandate and an allocator from the file. */
function recordHeaderCard(row, opts) {
  ensureAllocCss();
  opts = opts || {};
  const card = el('article', { class: 'alc-card md-head' });
  card.appendChild(el('div', { class: 'alc-head' }, el('h4', { class: 'alc-name' }, opts.name || investorLabel(row))));
  // 4 Dec 2026 (simplified): the same block as the Opportunities card (critMeter: criteria, qualification and effective
  // score, latest calculation only when it differs, score parts), then the intention with its sources and the evidence.
  card.append(...critMeter(row, { noButton: true }));
  card.appendChild(intentLine(row, { evidence: true }));
  const crit = row._alloc ? allocCritRows(row) : critRows(row);
  contextRows(crit, row);
  card.appendChild(crit);
  const loc =[row.investor_city, row.investor_country ? countryName(row.investor_country) : null].filter(Boolean).join(', ');
  const aum = aumText(row) ? 'AUM ' + aumText(row) : (row.aum_band ? 'AUM ' + cleanText(row.aum_band) : null);
  const tick = numOrNull(row.ticket_min_usd) > 0 || numOrNull(row.ticket_max_usd) > 0
    ? 'Ticket ' + [money(row.ticket_min_usd), money(row.ticket_max_usd)].filter(Boolean).join(' – ') : null;
  const meta = [row.investor_type ? typeLabel(row.investor_type) : null, loc || null, aum, tick].filter(Boolean);
  // Type, place, AUM and ticket right under the name, as on the card.
  card.insertBefore(el('div', { class: 'alc-meta' }, meta.length ? meta.join('  ·  ') : el('span', { class: 'alc-muted' }, 'Type, place and AUM not stated')), card.children[1] || null);
  const as = row._alloc ? [row._alloc] : (Array.isArray(opts.allocs) ? opts.allocs : []);
  const links = [
    row.view_investor_url ? extLink(row.view_investor_url, 'With Intelligence profile') : null,
    row.view_intention_url ? extLink(row.view_intention_url, 'Intention') : null,
    row.view_article_url ? extLink(row.view_article_url, 'Article') : null,
    ...as.map(a => a.iconn_url ? extLink(a.iconn_url, 'iConnections profile') : null),
    ...as.map(a => a.preqin_url ? extLink(a.preqin_url, 'Preqin profile') : null),
    ...as.map(a => !row.view_investor_url && a.wi_url ? extLink(a.wi_url, 'With Intelligence profile') : null),
    row.linkedin_url ? extLink(row.linkedin_url, 'LinkedIn') : null].filter(uniqHref());
  if (links.length) { const l = el('div', { class: 'md-links' }); links.forEach(x => l.appendChild(x)); card.appendChild(l); }
  if (!row._alloc && as.length) card.appendChild(el('div', { class: 'alc-src' },
    'Also in the enriched allocator file' + (as[0].tier_label ? ' (' + as[0].tier_label + ')' : '') + '.'));
  return card;
}

// An allocator from the file, opened from its Opportunities card: the same page layout as a mandate.
function openAllocator(row) {
  closeSheet();
  const a = row._alloc;
  if (current !== 'mandate') { PROFILE_BACK = current; rememberListPos(current, row.id); }
  current = 'mandate';
  MANDATE_OPEN_ID = row.id;
  NEXT_ON_SHOWN = () => scrollMainTo(0);
  document.querySelectorAll('.navbtn').forEach(b => b.setAttribute('aria-current', 'false'));
  // 10 Dec 2026: the same page whichever list it was opened from (Opportunities, Search): the header shows the Grok Bot
  // launcher as on Opportunities (Search hides it), and the card's styles are loaded here, not by the list.
  syncGrokLauncher('opps');
  { const gl = $('grok-launch'); if (gl) gl.hidden = false; }
  ensureMatchCss(); ensureAllocCss();
  return stagePane(async (body) => {
    ensureAllocCss();
    $('pg-title').textContent = a.name;
    $('pg-sub').textContent = 'Allocator from the enriched file';
    const host = el('div', { style: 'max-width:980px' });
    body.appendChild(host);
    host.appendChild(el('div', { class: 'acts', style: 'margin-bottom:16px' },
      el('button', { class: 'btn btn-sm btn-quiet', onclick: () => goBack(PROFILE_BACK || 'opps') }, '← Back')));
    host.appendChild(recordHeaderCard(row, { name: a.name }));
    const sec = (title, ...kids) => el('section', { class: 'alc-card md-sec' }, el('h5', { class: 'alc-sub-h' }, title), ...kids.filter(Boolean));
    host.appendChild(sec('Score', allocScoreLine(a)));
    // 10 Dec 2026: the latest With Intelligence intention first, with its date; the file's AI-written summary apart.
    const wi = row._wiIntent !== undefined ? row._wiIntent : allocWiIntent(a);
    if (wi) host.appendChild(sec(wiIntentLabel(wi), wiIntentBlock(wi, { noLabel: true })));
    else host.appendChild(sec('With Intelligence intention', el('p', { class: 'alc-muted' },
      'No With Intelligence intention stored for this allocator yet. Open its With Intelligence profile for the latest one.')));
    if (a.intention) host.appendChild(sec('Summary from the enriched file (AI-written)', fileSummaryBlock(a.intention)));
    const people = (Array.isArray(a.contacts) ? a.contacts : []);
    const all = people.concat((Array.isArray(a.iconn_contacts) ? a.iconn_contacts : []).filter(c => !people.some(p => p.name === c.name)));
    const pl = el('div', { class: 'alst-people' });
    if (!all.length) pl.appendChild(el('span', { class: 'alc-muted' }, 'No contacts in the file'));
    for (const c of all) pl.appendChild(contactLine(c));
    host.appendChild(sec('Contacts (' + all.length + ')', pl));
    if (a.iconn_notes || a.iconn_bot_data) host.appendChild(sec('iConnections and Preqin',
      a.iconn_notes ? el('p', { class: 'alc-int2' }, el('span', { class: 'k' }, 'iConnections notes: '), linkText(a.iconn_notes)) : null,
      a.iconn_bot_data ? el('p', { class: 'alc-int2' }, el('span', { class: 'k' }, 'iConnections data: '), linkText(a.iconn_bot_data, { cls: 'alc-pre' })) : null));
    const kv = (k, v) => v ? el('div', { class: 'alc-kv' }, el('span', { class: 'k' }, k), el('div', { class: 'v' }, v)) : null;
    host.appendChild(sec('Source', el('div', { class: 'alc-grid' }, ...[
      kv('Tier in the file', a.tier_label), kv('File', a.source_file), kv('Row', a.source_row != null ? String(a.source_row) : ''),
      kv('First loaded', ymd(a.first_run || a.created_at)), kv('Last loaded', ymd(a.last_run || a.updated_at)),
      kv('With Intelligence id', a.wi_id)].filter(Boolean))));
  });
}
// A pipeline card that the allocator file also lists: the file's extra links and contacts, shown on the card.
function allocOnCardNote(m) {
  const as = Array.isArray(m._allocs) ? m._allocs : [];
  if (!as.length) return null;
  const box = el('div', { class: 'opps-allocnote', style: 'font-size:12.5px;color:var(--ink-2);margin:10px 0 0;padding-top:8px;border-top:1px solid var(--rule)' });
  for (const a of as) {
    const people = (Array.isArray(a.contacts) ? a.contacts.length : 0) + (Array.isArray(a.iconn_contacts) ? a.iconn_contacts.length : 0);
    const links = [a.iconn_url ? extLink(a.iconn_url, 'iConnections') : null, a.preqin_url ? extLink(a.preqin_url, 'Preqin') : null].filter(uniqHref());
    const line = el('div', null, el('b', null, 'Also in the allocator file'), ' · ' + (a.tier_label || 'no tier') + ' · ' + people + ' contact' + (people === 1 ? '' : 's'));
    links.forEach((x) => { line.appendChild(document.createTextNode(' · ')); line.appendChild(x); });
    box.appendChild(line);
  }
  return box;
}
function redrawOpps() { oppsReuse = true; go('opps'); }
// The sort note under Opportunities: n is the number of investors listed (this view, after the filters).
function oppsSortNote(n) { return 'Sorts the ' + n + ' investor' + (n === 1 ? '' : 's') + ' in this view, after the filters'; }
let oppsFocus = null;   // the filter field being typed in, kept focused across a redraw

RENDER.opps = function (body) {
  clear(body);

  const modeRow = el('div', { style: 'display:flex;gap:12px;flex-wrap:wrap;margin-bottom:14px' });
  const filterBar = el('div', { style: 'margin-bottom:14px' });
  const chips = el('div', { class: 'chips', style: 'margin-bottom:14px' });
  const sortBar = el('div');
  const list  = el('div');

  body.appendChild(el('div', { class: 'toolbar', style: 'margin-bottom:12px' },
    el('button', { class: 'btn btn-sm btn-quiet', onclick: () => importSheet(),
      title: 'Adds the investors in a spreadsheet to Opportunities, screened on the way in.' },
      'Import an investor list')));
  // 4 Dec 2026: "Match an iConnections export" (the iConnections contact list) moved to the iConnections tab.
  body.append(modeRow, filterBar, chips, sortBar, list);

  const VIEWS = [
    ['all',      'Everything',    'accent'],
    ['unread',   'Unread',        'signal'],
    ['pending',  'Not approved',  'signal'],
    ['approved', 'Approved',      'good']
  ];
  const seen = (m) => !!m.seen_at;
  const inView = (m, k) =>
      k === 'all'      ? true
    : k === 'unread'   ? !seen(m)
    : k === 'approved' ? isApproved(m)
    :                    !isApproved(m);

  // 4 Dec 2026: Opportunities shows Matched and Under review. Low fit and "no data available on the platform" are not
  // Opportunities; they stay one click away ("other"), so no investor is lost from view.
  // 4 Dec 2026 (user): Low fit and No data available are two separate sections; No data available holds only records
  // with nothing to score (0%, 0/3).
  // 7 Dec 2026: from the calculated category; a record the rule now rejects (e.g. a manual decision the rule no longer
  // supports) leaves the open sections ('rejected' is in none of them). Its stored decision is unchanged in the database.
  const modeOf = oppsModeOf;
  if (oppsMode === 'other') oppsMode = 'low';
  if (!['all', 'matched', 'review', 'low', 'nodata'].includes(oppsMode)) oppsMode = 'all';
  const inMode = (m) => oppsMode === 'all' ? ['matched', 'review'].includes(modeOf(m)) : modeOf(m) === oppsMode;

  const reuse = oppsReuse && OPPS_ROWS;
  oppsReuse = false;
  fill(list, () => reuse ? Promise.resolve(OPPS_ROWS) : loadOpportunities(), (all) => {
    const nMatched = all.filter(m => modeOf(m) === 'matched').length;
    const nReview  = all.filter(m => modeOf(m) === 'review').length;
    const nLow     = all.filter(m => modeOf(m) === 'low').length;
    const nNoData  = all.filter(m => modeOf(m) === 'nodata').length;
    const bigBtn = (mode, label, count, tone) => {
      const on = oppsMode === mode;
      const b = el('button', {
        class: 'btn opps-big' + (on ? '' : ' btn-quiet'),
        style: 'flex:1;min-width:200px;padding:16px 20px;font-size:16px;border-radius:12px;'
             + 'display:flex;flex-direction:column;align-items:flex-start;gap:2px;'
             + (on ? 'background:var(--' + tone + ');border-color:var(--' + tone + ');color:#fff' : ''),
        onclick: () => { oppsMode = mode; redrawOpps(); }
      },
        el('span', { style: 'font-family:var(--font-display);font-weight:600' }, label),
        el('span', { style: 'font-size:12px;opacity:.8;letter-spacing:.02em' },
          count + (mode === 'all' ? ' Matched and Under review, best first' : mode === 'matched' ? ' clear strategy fit (85% and up)' : ' worth a look (84% down to 40%)')));
      return b;
    };
    modeRow.append(
      bigBtn('all',     'All opportunities', nMatched + nReview, 'accent'),
      bigBtn('matched', 'Matched',      nMatched, 'good'),
      bigBtn('review',  'Under review', nReview,  'signal'));
    const sideLink = (mode, label, n, title) => el('button', { class: 'btn btn-sm opps-side' + (oppsMode === mode ? '' : ' btn-quiet'), style: 'align-self:center', title,
      onclick: () => { oppsMode = oppsMode === mode ? 'all' : mode; redrawOpps(); } }, label + ' · ' + n);
    modeRow.appendChild(sideLink('low', 'Low fit', nLow, 'Some signal, below 40%.'));
    modeRow.appendChild(sideLink('nodata', 'No data available', nNoData, 'Nothing to score on the platform: 0%, 0 of 3 criteria.'));
    if (['low', 'nodata'].includes(oppsMode)) modeRow.appendChild(el('button', { class: 'btn btn-sm btn-quiet', style: 'align-self:center',
      onclick: () => { oppsMode = 'all'; redrawOpps(); } }, '← Back to Opportunities'));

    const F = oppsFilters;
    const anyFilter = !!(F.q || F.country || F.type || F.strategy || F.asset || F.tmin || F.emerging || F.tech);
    const toggle = el('button', { class: 'btn btn-sm btn-quiet',
      onclick: () => { oppsFilterOpen = !oppsFilterOpen; redrawOpps(); } },
      (oppsFilterOpen ? '\u25BE ' : '\u25B8 ') + 'Filters' + (anyFilter ? '  \u00B7  on' : ''));
    filterBar.appendChild(toggle);

    if (oppsFilterOpen) {
      const panel = el('div', { class: 'card', style: 'padding:16px;margin-top:10px' });
      const mk = (label, node, key) => {
        node.value = F[key] || '';
        if (node.tagName === 'SELECT') {
          node.addEventListener('change', () => { F[key] = node.value; redrawOpps(); });
        } else {
          node.addEventListener('input', () => {
            clearTimeout(mk._t);
            mk._t = setTimeout(() => { F[key] = node.value; oppsFocus = key; redrawOpps(); }, 200);
          });
          if (oppsFocus === key) {
            oppsFocus = null;
            setTimeout(() => { node.focus(); const n = node.value.length; try { node.setSelectionRange(n, n); } catch (_) {} }, 0);
          }
        }
        return el('label', { class: 'field' }, el('span', null, label), node);
      };
      const sel = (opts) => {
        const s = el('select', { class: 'search' });
        for (const [v, l] of opts) s.appendChild(el('option', { value: v }, l));
        return s;
      };

      // Every count is the number of investors the list shows if that option is
      // picked: the same test as the list (the Matched / Waiting tab, the chip,
      // every other filter and the search), with only this filter changed.
      // Options with none are greyed out at the bottom.
      const shown = all.filter(m => inMode(m) && inView(m, oppsView));
      const countWith = (key, v) => {
        const G = Object.assign({}, F, { [key]: v }, key === 'strategy' ? { asset: '' } : {});
        let n = 0;
        for (const m of shown) if (listPasses(m, G)) n++;
        return n;
      };
      const counted = (key, items) => {
        const s = el('select', { class: 'search' });
        fillCountedSelect(s, items, F[key] || '', (v) => countWith(key, v));
        return s;
      };

      const geoCodes = new Set(['GB', 'CH', 'US']);
      for (const r of all) { const c = String(r.investor_country || '').trim().toUpperCase(); if (c) geoCodes.add(c); }
      const geoItems = [...geoCodes].map(c => [c, OPPS_COUNTRY_NAMES[c] || c, countWith('country', c)])
        .sort((a, b) => b[2] - a[2] || (a[1] < b[1] ? -1 : 1)).map(x => [x[0], x[1]]);
      const fGeo = counted('country', [['', 'Anywhere']].concat(geoItems));

      const typeCodes = new Set();
      for (const r of all) { const t = String(r.investor_type || '').trim().toLowerCase(); if (t) typeCodes.add(t); }
      const typeItems = [...typeCodes].map(t => [t, t.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()), countWith('type', t)])
        .sort((a, b) => b[2] - a[2] || (a[1] < b[1] ? -1 : 1)).map(x => [x[0], x[1]]);
      const fType = counted('type', [['', 'Any investor type']].concat(typeItems));

      // Strategy and asset class are linked: picking a strategy selects its
      // asset classes and lists only those (the mapping table above).
      const fStrat = counted('strategy', STRATEGY_OPTS);
      fStrat.addEventListener('change', () => { F.asset = ''; });
      const fAsset = counted('asset', assetOptsFor(F.strategy));
      const fEm = counted('emerging', EMERGING_OPTS);
      const fTech = counted('tech', TECH_OPTS);
      const fTick = counted('tmin', [['', 'Any ticket'], ['100000', 'USD 100k and up'],
        ['1000000', 'USD 1m and up'], ['5000000', 'USD 5m and up'], ['10000000', 'USD 10m and up']]);
      const fQ = el('input', { class: 'search', type: 'search',
        placeholder: 'Name, organisation or what the alert said\u2026' });

      panel.append(
        mk('Search', fQ, 'q'),
        el('div', { class: 'grid2' }, mk('Geography', fGeo, 'country'), mk('Investor type', fType, 'type')),
        el('div', { class: 'grid2' }, mk('Strategy', fStrat, 'strategy'), mk('Asset class', fAsset, 'asset')),
        el('div', { class: 'grid2' }, mk('Technology focus', fTech, 'tech'), mk('Invests in emerging managers', fEm, 'emerging')),
        el('div', { class: 'grid2' }, mk('Minimum ticket', fTick, 'tmin')));

      const clearBtn = el('button', { class: 'btn btn-sm btn-quiet', style: 'margin-top:10px' }, 'Clear filters');
      clearBtn.addEventListener('click', () => {
        oppsFilters = NO_FILTERS();
        redrawOpps();
      });
      panel.appendChild(clearBtn);
      filterBar.appendChild(panel);
    }

    const scoped = all.filter(m => inMode(m) && oppsPasses(m));
    for (const [k, lbl, tone] of VIEWS) {
      const on = k === oppsView;
      const n  = scoped.filter(m => inView(m, k)).length;
      const c  = el('button', { class: 'chip',
        onclick: () => { oppsView = k; redrawOpps(); } }, lbl + '  ' + n);
      c.style.borderColor = on ? 'var(--' + tone + ')' : '';
      c.style.color       = on ? 'var(--' + tone + ')' : '';
      c.style.fontWeight  = on ? '600' : '';
      c.classList.toggle('chip-zero', !n);
      chips.appendChild(c);
    }

    // 9 Dec 2026: the note counts the investors this view shows after the filters (the list below), not every one in the section.
    const inThisView = scoped.filter(m => inView(m, oppsView));
    sortBar.appendChild(sortControl('opps', () => redrawOpps(), oppsSortNote(inThisView.length)));
    const rows = sortMandates(inThisView, sortModeOf('opps'));
    if (!rows.length) {
      return list.appendChild(all.length
        ? empty('Nothing under these filters',
            anyFilter ? 'Loosen a filter, or switch to Under review.' : 'Try Under review.')
        : empty('No opportunities yet', 'Screened mandates from With Intelligence land here.'));
    }
    const grid = el('div', { class: 'matchgrid' });
    list.appendChild(grid);
    ensureAllocCss();
    // 7 Dec 2026: the card is built by opportunityCard, shared with Find an Investor, so both show the same record the
    // same way (score, verdict, criteria, intention, links, controls).
    for (const m of rows) grid.appendChild(opportunityCard(m, { stay: stayOnList, redraw: () => redrawOpps() }));
    list.appendChild(el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;margin-top:18px' }, 'Showing ' + rows.length));
  });
};

RENDER.notes = function (body) {
  clear(body);

  const title = el('input', { class: 'search', placeholder: 'What was it? e.g. Coffee with Marc Dubois' });
  const date  = el('input', { class: 'search', type: 'date' });
  date.value  = localDay();
  const place = el('input', { class: 'search', placeholder: 'Where? e.g. Zurich, their office, a call' });
  const text  = el('textarea', { class: 'ta', placeholder: 'What was said, what they are after, what you promised to do next.' });

  const look    = el('input', { class: 'search', placeholder: 'Search the contact book by name or firm' });
  const sugg    = el('div', { class: 'chips' });
  const pickBar = el('div');
  let chosen    = null;

  const cName = el('input', { class: 'search', placeholder: 'Name' });
  const cRole = el('input', { class: 'search', placeholder: 'Role' });
  const cComp = el('input', { class: 'search', placeholder: 'Company' });
  const cMail = el('input', { class: 'search', type: 'email', placeholder: 'Email' });
  const cTel  = el('input', { class: 'search', placeholder: 'Phone' });

  const saveBtn = el('button', { class: 'btn', onclick: () => save() }, 'Save the note');

  let lookTimer = null;
  look.addEventListener('input', () => {
    clearTimeout(lookTimer);
    lookTimer = setTimeout(lookup, 250);
  });

  async function lookup() {
    const q = look.value.trim();
    clear(sugg);
    if (q.length < 2) return;
    try {
      const t = lk(q);
      const rows = await readRows('contacts_app',
        'select=id,name,role,company,city,country,email&limit=6'
        + '&or=(name.ilike.' + t + ',company.ilike.' + t + ')',
        'contacts.search', { q: q, filter: 'all' });
      if (!rows.length) {
        sugg.appendChild(el('span', { class: 'mono', style: 'font-size:12px;color:var(--ink-3)' },
          'Nobody by that name. Fill the fields below and the note still saves.'));
        return;
      }
      for (const c of rows) {
        sugg.appendChild(el('button', { class: 'chip', onclick: () => pick(c) },
          c.name + (c.company ? '  \u00B7  ' + c.company : '')));
      }
    } catch (e) {
      clear(sugg);
      sugg.appendChild(el('span', { class: 'mono', style: 'font-size:12px;color:var(--ink-3)' }, e.message));
    }
  }

  function pick(c) {
    chosen = c;
    cName.value = c.name || '';
    cRole.value = c.role || '';
    cComp.value = c.company || '';
    cMail.value = c.email || '';
    look.value = '';
    clear(sugg);
    drawPicked();
  }

  function drawPicked() {
    clear(pickBar);
    if (!chosen) return;
    pickBar.appendChild(el('div', { class: 'picked' },
      el('span', { class: 'nm' }, chosen.name + (chosen.company ? '  \u2014  ' + chosen.company : '')),
      el('button', { class: 'btn btn-sm btn-quiet', onclick: () => { chosen = null; drawPicked(); } },
        'Not this person')));
  }

  function lbl(t, node) {
    return el('label', { class: 'field' }, el('span', null, t), node);
  }

  async function save() {
    if (!title.value.trim() && !text.value.trim()) {
      return toast('Give the note a title, or something to say.', true);
    }
    saveBtn.disabled = true; saveBtn.textContent = 'Saving\u2026';
    try {
      const row = {
        title:           title.value.trim() || 'Untitled note',
        note_date:       date.value || localDay(),
        place:           place.value.trim() || null,
        body:            text.value.trim() || null,
        contact_id:      chosen ? chosen.id : null,
        contact_name:    cName.value.trim() || null,
        contact_role:    cRole.value.trim() || null,
        contact_company: cComp.value.trim() || null,
        contact_email:   cMail.value.trim() || null,
        contact_phone:   cTel.value.trim() || null,
        author:          (session && session.email) || 'console'
      };
      try {
        await supaInsert('notes', row);
      } catch (e) {
        if (e.message === 'NO_SUPABASE') throw e;
        await callGateway('notes.save', {
          title: row.title, note_date: row.note_date, place: row.place || '',
          body: row.body || '', contact_id: row.contact_id ? String(row.contact_id) : '',
          contact_name: row.contact_name || '', contact_role: row.contact_role || '',
          contact_company: row.contact_company || '', contact_email: row.contact_email || '',
          contact_phone: row.contact_phone || ''
        });
      }
      toast('Note saved.');
      title.value = ''; place.value = ''; text.value = '';
      cName.value = ''; cRole.value = ''; cComp.value = ''; cMail.value = ''; cTel.value = '';
      chosen = null; drawPicked();
      run();
    } catch (e) {
      toast(e.message, true);
    } finally {
      saveBtn.disabled = false; saveBtn.textContent = 'Save the note';
    }
  }

  const form = el('div', { style: 'max-width:900px;margin-bottom:22px' },
    el('div', { class: 'grid2' }, lbl('Title', title), lbl('Date', date)),
    lbl('Place', place),
    lbl('The note', text),
    el('div', { style: 'height:8px' }),
    lbl('Who was it with?', look),
    sugg, pickBar,
    el('div', { class: 'grid2' }, lbl('Name', cName), lbl('Role', cRole)),
    el('div', { class: 'grid2' }, lbl('Company', cComp), lbl('Email', cMail)),
    lbl('Phone', cTel),
    saveBtn);

  let open = true;
  const toggle = el('button', { class: 'btn btn-sm btn-quiet',
    onclick: () => { open = !open; form.style.display = open ? '' : 'none'; toggle.textContent = open ? 'Hide the form' : 'Write a note'; } },
    'Hide the form');

  const find = el('input', { class: 'search', placeholder: 'Search notes by title, text, place or person' });
  const out  = el('div');
  let findTimer = null;
  find.addEventListener('input', () => { clearTimeout(findTimer); findTimer = setTimeout(run, 300); });

  function run() {
    busy(out);
    fill(out, async () => {
      const q = find.value.trim();
      let sel = 'select=*&order=note_date.desc,created_at.desc&limit=200';
      if (q) {
        const t = lk(q);
        sel += '&or=(title.ilike.' + t + ',body.ilike.' + t
             + ',place.ilike.' + t + ',contact_name.ilike.' + t + ')';
      }
      try {
        const rows = await supaSelect('notes', sel);
        return rows.map(n => Object.assign({ in_contact_book: n.contact_id !== null }, n));
      } catch (e) {
        if (e.message === 'NO_SUPABASE') throw e;
        const d = await callGateway('notes.list', { q: q });
        return d.rows || [];
      }
    }, (rows) => {
      if (!rows.length) {
        return out.appendChild(empty('No notes yet',
          'Write the first one above \u2014 anything you would otherwise scribble down after a meeting.'));
      }
      for (const n of rows) {
        out.appendChild(entry({
          tone: n.done_at ? 'quiet' : (n.in_contact_book ? 'good' : ''),
          rail: n.note_date ? n.note_date.slice(5).replace('-', '/') : '',
          action: n.title || 'Untitled note',
          who: [n.contact_name, n.contact_company, n.place].filter(Boolean).join('  \u00B7  '),
          evidence: [
            ['on     ', fmtDate(n.note_date)],
            ['where  ', n.place],
            ['role   ', n.contact_role],
            ['email  ', n.contact_email],
            ['phone  ', n.contact_phone],
            ['note   ', n.body],
            ['by     ', n.author]
          ],
          tags: [n.in_contact_book ? ['in the book', 'good'] : ['not linked', 'quiet'],
                 n.done_at ? ['dealt with', 'quiet'] : null].filter(Boolean),
          actions: [
            n.contact_name ? { label: 'View profile', primary: true,
              run: () => openProfile({ name: n.contact_name, email: n.contact_email, id: n.contact_id }) } : null,
            { label: 'Edit', run: () => editNoteSheet(n, run) },
            n.done_at
              ? { label: 'Reopen', run: async () => {
                  try { await supaPatch('notes', 'id=eq.' + encodeURIComponent(n.id), { done_at: null }); run(); }
                  catch (e) { toast(e.message, true); } } }
              : { label: 'Mark as dealt with', run: async () => {
                  try {
                    await supaPatch('notes', 'id=eq.' + encodeURIComponent(n.id),
                      { done_at: new Date().toISOString() });
                    toast('Marked as dealt with.'); run();
                  } catch (e) { toast(e.message, true); } } },
            { label: 'Delete', run: async () => {
                if (!confirm('Delete this note? It cannot be undone.')) return;
                try {
                  await supaDelete('notes', 'id=eq.' + encodeURIComponent(n.id));
                  toast('Deleted.'); run();
                } catch (e) { toast(e.message, true); }
              } }
          ].filter(Boolean)
        }));
      }
    });
  }

  body.append(el('div', { class: 'toolbar' }, find, toggle), form, out);
  run();
};

// The row is marked read here only once the database has it: marking it
// first made a failed save impossible to retry (a second click saw seen_at
// and did nothing) while the card disappeared until the next reload.
async function markSeen(m) {
  if (m.seen_at) return;
  const at = new Date().toISOString();
  await supaPatch('wi_mandates', 'id=eq.' + encodeURIComponent(m.id),
    { seen_at: at, seen_by: (session && session.email) || null });
  m.seen_at = at;
}

/* The hedge fund hard rule (5 Nov 2026). An allocator can only be matched or
   approved when it is confirmed to invest in hedge funds (hf_evidence =
   'confirmed': With Intelligence's "Hedge Funds" asset class plus hedge fund
   evidence from the last 24 months). The database enforces the same rule
   (trigger zz_hf_hard_rule), so every tab shows the same result. A person who
   has their own evidence can record it here; it is kept with their name. */
const HF_LABEL = {
  confirmed: 'Invests in hedge funds: confirmed',
  unconfirmed: 'Hedge fund investing not confirmed',
  manager_allocates: 'Manager that allocates to hedge funds: awaiting a decision',
  no: 'Does not invest in hedge funds',
  not_allocator: 'Not an allocator (runs its own funds)'
};
function hfConfirmed(m) { return String((m && m.hf_evidence) || '') === 'confirmed'; }
async function hfGate(m) {
  const full = await fullMandate(m);
  if (hfConfirmed(full)) return true;
  const cls = String(full.hf_evidence || 'unconfirmed');
  if (cls === 'no' || cls === 'not_allocator') {
    alert((HF_LABEL[cls] || cls) + '.\n\n' + (full.hf_evidence_note || '') + '\n\nIt cannot be matched or approved.');
    return false;
  }
  const ev = prompt((HF_LABEL[cls] || 'Hedge fund investing not confirmed') + '.\n\n'
    + (full.hf_evidence_note || 'No evidence recorded.') + '\n\n'
    + 'It can only be approved once hedge fund investing is confirmed. If you have evidence '
    + '(a hedge fund allocation, mandate or programme in the last 24 months), write it here to confirm it:', '');
  if (!ev || !ev.trim()) return false;
  const patch = { hf_evidence: 'confirmed', hf_evidence_note: 'Confirmed by a person: ' + ev.trim(),
    hf_evidence_source: 'person: ' + ((session && session.email) || 'unknown'), hf_checked_at: new Date().toISOString() };
  await supaPatch('wi_mandates', 'id=eq.' + encodeURIComponent(m.id), patch);
  Object.assign(m, patch);
  return true;
}
function hfLine(m) {
  const cls = String((m && m.hf_evidence) || '');
  if (!cls || !HF_LABEL[cls]) return null;
  const bad = cls === 'no' || cls === 'not_allocator';
  return infoNote(bad ? 'bad' : cls === 'confirmed' ? 'confirmed' : 'pending', bad ? 'x' : cls === 'confirmed' ? 'fund' : 'alert',
    HF_LABEL[cls], String(m.hf_evidence_note || '').trim());
}

async function setApproved(m, on, after) {
  if (on && isApproved(m)) return toast('Already approved.');
  if (!on && !isApproved(m)) return toast('It is not approved.');
  if (on) { try { if (!(await hfGate(m))) return; } catch (e) { return toast(e.message, true); } }
  const ask = on
    ? 'Approve this opportunity? It moves into Approved opportunities and stops asking for a decision.'
    : 'Take the approval back? It returns to Opportunities as not approved.';
  if (!confirm(ask)) return;
  const patch = on
    ? { approved_at: new Date().toISOString(), approved_by: (session && session.email) || null }
    : { approved_at: null, approved_by: null };
  try {
    // Approving a rejected row brings it back for review. Only the verdict
    // decides that (new_qualification where set): a row whose old column says
    // rejected but whose re-score says matched is already in play, and keeps
    // its verdict and score; only the old column is brought into line.
    const nq = String(m.new_qualification || '').trim().toLowerCase();
    const oldQ = String(m.qualification || '').trim().toLowerCase();
    if (on && (nq || oldQ) === 'rejected') {
      patch.qualification = 'uncertain';
      Object.assign(patch, verdictPatch(await fullMandate(m), 'uncertain'), manualVerdict());
    } else if (on && oldQ === 'rejected') {
      patch.qualification = legacyQual(nq);
    }
    await supaPatch('wi_mandates', 'id=eq.' + encodeURIComponent(m.id), patch);
    Object.assign(m, patch);
    toast(on ? 'Approved.' : 'Approval withdrawn.');
    if (typeof after === 'function') after(on ? 'approved' : 'opps');
  } catch (e) {
    toast(e.message, true);
  }
}

// ---- Notes and comments on an allocator (schema 19) ------------------------
// Comments live in allocator_comments, never on the wi_mandates row, so WI 01,
// re-scoring and repairs cannot change them (a database guard refuses any
// write that is not a signed-in person's). One allocator, one thread: a comment
// shows on every card, on every tab, whose allocator has the same With
// Intelligence id or the same name key (investorKey). Newest first; a person
// edits and deletes only their own, and a delete is a soft delete.
const COMMENTS = { list: [], loaded: false, at: 0, loading: null };
const COMMENT_OPEN = new Set();
function commentWiIds(m) {
  const ids = new Set();
  for (const r of [m].concat(Array.isArray(m && m._intentions) ? m._intentions : [])) {
    let ev = r && (r.evidence_scored || r.evidence);
    if (typeof ev === 'string') { try { ev = JSON.parse(ev); } catch (_) { ev = null; } }
    const id = ev && typeof ev === 'object' ? String(ev.wi_investor_id || '').trim() : '';
    if (id) ids.add(id);
    const u = /\/investors\/(-?\d+)/.exec(String((r && r.view_investor_url) || ''));
    if (u) ids.add(u[1]);
  }
  return ids;
}
function commentsFor(m) {
  if (!m) return [];
  const key = investorKey(m), wis = commentWiIds(m);
  return COMMENTS.list.filter(c => (c.wi_investor_id && wis.has(String(c.wi_investor_id))) || (key && c.allocator_key === key));
}
function commentsText(m) { return commentsFor(m).map(c => c.body).join(' '); }
async function loadComments(force) {
  if (DEMO) { COMMENTS.loaded = true; return COMMENTS.list; }
  if (!force && COMMENTS.loaded && Date.now() - COMMENTS.at < 60000) return COMMENTS.list;
  if (COMMENTS.loading) return COMMENTS.loading;
  COMMENTS.loading = (async () => {
    try {
      const rows = await supaSelect('allocator_comments',
        'select=id,allocator_key,wi_investor_id,investor_name,mandate_id,body,author_email,created_at,updated_at'
        + '&deleted_at=is.null&order=created_at.desc&limit=5000');
      COMMENTS.list = Array.isArray(rows) ? rows : [];
      COMMENTS.loaded = true; COMMENTS.at = Date.now();
    } catch (_) { /* the cards still draw; the count shows once a read works */ }
    COMMENTS.loading = null;
    document.querySelectorAll('.cmt').forEach(n => { if (typeof n._paint === 'function') n._paint(); });
    return COMMENTS.list;
  })();
  return COMMENTS.loading;
}
function commentWhen(c) {
  const d = new Date(c.created_at);
  const t = isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return t + (c.updated_at ? '  ·  edited' : '');
}
function ensureCommentCss() {
  if (document.getElementById('cmt-css')) return;
  const st = document.createElement('style'); st.id = 'cmt-css';
  st.textContent = ''
    + '.cmt{margin-top:14px;border-top:1px solid var(--rule);padding-top:10px}'
    + '.cmt-h{display:inline-flex;align-items:center;gap:8px;background:none;border:0;padding:4px 0;cursor:pointer;font:inherit;font-weight:600;color:var(--ink-2)}'
    + '.cmt-h:hover{color:var(--accent)}'
    + '.cmt-ic{width:16px;height:16px;flex:none}'
    + '.cmt-n{box-sizing:border-box;min-width:24px;height:20px;padding:0 7px;border-radius:10px;background:#EBF1F3;color:#3D5560;font:600 11.5px/20px var(--font-data,inherit);text-align:center}'
    + '.cmt.has .cmt-n{background:var(--accent);color:#fff}'
    + '.cmt-arr{font-size:11px;color:var(--ink-3)}'
    + '.cmt-body{margin-top:8px}'
    + '.cmt-in{width:100%;box-sizing:border-box;min-height:64px;padding:9px 12px;border:1px solid var(--rule);border-radius:6px;background:var(--card);color:var(--ink);font:inherit;resize:vertical}'
    + '.cmt-in:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}'
    + '.cmt-list{list-style:none;margin:12px 0 0;padding:0}'
    + '.cmt-li{padding:9px 0;border-top:1px dashed var(--rule)}'
    + '.cmt-li:first-child{border-top:0}'
    + '.cmt-txt{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.5;color:var(--ink)}'
    + '.cmt-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-top:4px;font-size:12px;color:var(--ink-3)}'
    + '.cmt-link{background:none;border:0;padding:0;font:inherit;font-size:12px;color:var(--accent);cursor:pointer;text-decoration:underline}'
    + '.cmt-link.bad{color:var(--bad)}'
    + '@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .cmt-n{background:#123B46;color:#B7D3DA}'
    + ':root:not([data-theme="light"]) .cmt.has .cmt-n{background:var(--accent);color:#032027}}';
  document.head.appendChild(st);
}
// The comments box for an allocator's card or page. opts.open: start open.
function commentsBlock(m, opts) {
  ensureCommentCss();
  opts = opts || {};
  const key = investorKey(m);
  const box = el('div', { class: 'cmt' });
  box.addEventListener('click', (e) => e.stopPropagation());
  const me = String((session && session.email) || '').toLowerCase();
  if (opts.open) COMMENT_OPEN.add(key);
  let editing = null;
  box._paint = () => {
    const list = commentsFor(m);
    const open = COMMENT_OPEN.has(key);
    clear(box);
    box.classList.toggle('has', list.length > 0);
    const ic = el('span', { class: 'cmt-ic', 'aria-hidden': 'true' });
    ic.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
    const head = el('button', { type: 'button', class: 'cmt-h', 'aria-expanded': open ? 'true' : 'false',
      title: list.length ? list.length + ' comment' + (list.length === 1 ? '' : 's') : 'Add a note or comment' },
      ic, 'Comments', el('span', { class: 'cmt-n' }, String(list.length)), el('span', { class: 'cmt-arr' }, open ? '▴' : '▾'));
    head.addEventListener('click', () => { open ? COMMENT_OPEN.delete(key) : COMMENT_OPEN.add(key); box._paint(); });
    box.appendChild(head);
    if (!open) return;
    const body = el('div', { class: 'cmt-body' });
    const input = el('textarea', { class: 'cmt-in', placeholder: 'Write a note or comment…', maxlength: '5000', 'aria-label': 'New comment' });
    const save = el('button', { type: 'button', class: 'btn btn-sm' }, 'Save comment');
    save.addEventListener('click', async () => {
      const text = input.value.trim();
      if (!text) return toast('Write something first.');
      if (DEMO) return toast('Comments are saved when signed in to the live console.');
      save.disabled = true;
      try {
        const ids = [...commentWiIds(m)];
        const row = await supaInsert('allocator_comments', { allocator_key: key, wi_investor_id: ids[0] || null,
          investor_name: investorLabel(m), mandate_id: Number(m.id) || null, body: text });
        if (row) COMMENTS.list.unshift(row);
        input.value = '';
        toast('Comment saved.');
        document.querySelectorAll('.cmt').forEach(n => { if (typeof n._paint === 'function') n._paint(); });
      } catch (e) { toast(e.message, true); save.disabled = false; }
    });
    body.append(input, el('div', { class: 'acts', style: 'margin-top:8px' }, save));
    if (!COMMENTS.loaded) body.appendChild(el('p', { class: 'cmt-meta' }, 'Loading comments…'));
    if (list.length) {
      const ul = el('ul', { class: 'cmt-list' });
      for (const c of list) {
        const mine = me && String(c.author_email || '').toLowerCase() === me;
        const li = el('li', { class: 'cmt-li' });
        if (editing === c.id) {
          const ed = el('textarea', { class: 'cmt-in', maxlength: '5000', 'aria-label': 'Edit comment' });
          ed.value = c.body;
          const ok = el('button', { type: 'button', class: 'btn btn-sm' }, 'Save');
          ok.addEventListener('click', async () => {
            const text = ed.value.trim();
            if (!text) return toast('A comment cannot be empty. Delete it instead.');
            ok.disabled = true;
            try {
              const back = await supaPatch('allocator_comments', 'id=eq.' + encodeURIComponent(c.id), { body: text }, { returnRows: true });
              if (!back || !back.length) throw new Error('Only the person who wrote a comment can change it.');
              Object.assign(c, back[0]); editing = null; toast('Comment updated.');
              document.querySelectorAll('.cmt').forEach(n => { if (typeof n._paint === 'function') n._paint(); });
            } catch (e) { toast(e.message, true); ok.disabled = false; }
          });
          const cancel = el('button', { type: 'button', class: 'btn btn-sm btn-quiet' }, 'Cancel');
          cancel.addEventListener('click', () => { editing = null; box._paint(); });
          li.append(ed, el('div', { class: 'acts', style: 'margin-top:6px' }, ok, cancel));
        } else {
          const meta = el('div', { class: 'cmt-meta' },
            el('span', null, c.author_email || 'Unknown'), el('span', null, commentWhen(c)));
          if (mine) {
            const eb = el('button', { type: 'button', class: 'cmt-link' }, 'Edit');
            eb.addEventListener('click', () => { editing = c.id; box._paint(); });
            const db = el('button', { type: 'button', class: 'cmt-link bad' }, 'Delete');
            db.addEventListener('click', async () => {
              if (!confirm('Delete this comment? It disappears from every tab.')) return;
              try {
                const back = await supaPatch('allocator_comments', 'id=eq.' + encodeURIComponent(c.id),
                  { deleted_at: new Date().toISOString() }, { returnRows: true });
                if (!back || !back.length) throw new Error('Only the person who wrote a comment can delete it.');
                COMMENTS.list = COMMENTS.list.filter(x => x.id !== c.id); toast('Comment deleted.');
                document.querySelectorAll('.cmt').forEach(n => { if (typeof n._paint === 'function') n._paint(); });
              } catch (e) { toast(e.message, true); }
            });
            meta.append(eb, db);
          }
          li.append(el('div', { class: 'cmt-txt' }, c.body), meta);
        }
        ul.appendChild(li);
      }
      body.appendChild(ul);
    }
    box.appendChild(body);
  };
  box._paint();
  if (!COMMENTS.loaded) loadComments();
  return box;
}

// A card is one investor: the rows of every alert folded into it (_intentions),
// or the row itself. A verdict chosen on the card applies to all of them, so
// rejecting an investor takes every one of its alerts off the list.
function cardRows(m) {
  return Array.isArray(m && m._intentions) && m._intentions.length ? m._intentions : [m];
}

// The database hides an allocator's I-Connections firms when a person rejects it
// (schema-20, trigger zz_iconn_wi_sync) and shows them again on un-reject. Say so.
async function iconnWiNotice(rows) {
  const ids = rows.map(r => Number(r && r.id)).filter(Boolean);
  if (!ids.length) return;
  try {
    const since = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const got = await supaSelect('iconn_wi_rejections', 'select=firm_name,status&mandate_ids=ov.{' + ids.join(',') + '}'
      + '&updated_at=gte.' + encodeURIComponent(since));
    const hid = (got || []).filter(x => x.status === 'hidden').map(x => x.firm_name);
    const back = (got || []).filter(x => x.status === 'restored').map(x => x.firm_name);
    if (hid.length) toast('Also hidden from I-Connections: ' + hid.join(', ') + '.');
    else if (back.length) toast('Back in I-Connections: ' + back.join(', ') + '.');
  } catch (_) { /* schema-20 not applied, or no session: nothing to say */ }
}

async function setQualification(m, to, said, after) {
  const rows = cardRows(m).filter(r => verdictGroup(r) !== to);
  if (!rows.length) return toast('It is already there.');
  if (to === 'matched') { try { if (!(await hfGate(m))) return; } catch (e) { return toast(e.message, true); } }
  const who = String(m.investor_name || m.organization_name || 'this investor').trim();
  const n = rows.length;
  const ask = to === 'rejected'
    ? (n > 1 ? 'Reject ' + who + '? All ' + n + ' of its alerts move to the Rejected list. You can still change your mind.'
             : 'Reject this mandate? It moves to the Rejected list and you can still change your mind.')
    : to === 'matched'
      ? (n > 1 ? 'Mark ' + who + ' as matched? All ' + n + ' of its alerts are marked matched and stop asking for a decision.'
               : 'Approve this mandate? It is marked matched, leaves your approvals queue, '
                 + 'and stops asking for a decision.')
      : (n > 1 ? 'Move ' + who + ' back to Opportunities for a decision? All ' + n + ' of its alerts move.'
               : 'Move this back to Opportunities for a decision?');
  if (!confirm(ask)) return;
  try {
    let first = null;
    for (const r of rows) {
      const full = await fullMandate(r);
      const patch = Object.assign({ qualification: to }, verdictPatch(full, to), manualVerdict());
      if (to === 'rejected') { patch.approved_at = null; patch.approved_by = null; }
      const saved = await saveVerdict(r, patch);
      if (!first || String(r.id) === String(m.id)) first = saved;
    }
    Object.assign(m, first);
    toast(n > 1 ? said.replace(/\.$/, '') + ' (' + n + ' alerts).' : said);
    iconnWiNotice(rows);
    if (typeof after === 'function') after(to);
  } catch (e) {
    toast(e.message, true);
  }
}

function verdictActions(m, after, afterApproval) {
  const q = verdictGroup(m);
  const acts = [];
  const ap = afterApproval || after;
  acts.push(isApproved(m)
    ? { label: 'Withdraw approval', run: () => setApproved(m, false, ap) }
    : { label: 'Approve',           run: () => setApproved(m, true,  ap) });
  if (q !== 'matched') {
    acts.push({ label: 'Mark as matched', run: () => setQualification(m, 'matched', 'Marked as matched.', after) });
  }
  if (q !== 'uncertain') {
    acts.push({ label: q === 'rejected' ? 'Reconsider' : 'Send to review',
      run: () => setQualification(m, 'uncertain', 'Sent to review.', after) });
  }
  if (q !== 'rejected') {
    acts.push({ label: 'Reject', run: () => setQualification(m, 'rejected', 'Rejected.', after) });
  }
  return acts;
}

// 17 Dec 2026: the Rejected filters (Geography, Strategy, Asset class, Technology, Emerging) are kept for the session
// (sessionStorage), so they survive a refresh. The console's tabs have no URL of their own, so neither do these filters.
const REJ_FILTERS_KEY = 'taranis.rejected.filters';
function readRejFilters(store) {
  const F = NO_FILTERS();
  try {
    const got = JSON.parse((store || sessionStorage).getItem(REJ_FILTERS_KEY) || 'null');
    if (got && typeof got === 'object') for (const k of Object.keys(F)) if (typeof got[k] === 'string') F[k] = got[k];
  } catch (_) { /* no storage, or an old value: start clear */ }
  return F;
}
function saveRejFilters(F, store) {
  try { (store || sessionStorage).setItem(REJ_FILTERS_KEY, JSON.stringify(F)); } catch (_) { /* private mode: not kept */ }
}
let rejFilters = readRejFilters();
RENDER.rejected = function (body) {
  clear(body);
  ensureSearchCss();   // the status pill on a person's reject

  let all = null, tone = 'all';
  const out = el('div');
  const find = el('input', { class: 'search', type: 'search',
    placeholder: 'Name, firm, country or reason\u2026' });
  find.addEventListener('input', () => { clearTimeout(find._t); find._t = setTimeout(() => { paintChips(); paint(); }, 250); });

  // Strategy, asset class and emerging managers, the same filters as
  // Opportunities, applied with the chips, the search and the sort.
  const rejSel = (key, opts, label) => {
    const s = el('select', { class: 'search', 'aria-label': label });
    for (const [v, l] of opts) s.appendChild(el('option', { value: v }, l));
    s.value = rejFilters[key] || '';
    s.addEventListener('change', () => {
      rejFilters[key] = s.value;
      // A new strategy selects its own asset classes (the mapping table).
      if (key === 'strategy') rejFilters.asset = '';
      saveRejFilters(rejFilters);
      paintChips(); paint();
    });
    return el('label', { class: 'field', style: 'flex:1 1 200px;min-width:180px;margin:0' }, el('span', null, label), s);
  };
  // Geography (17 Dec 2026): the Opportunities control (investor_country, counted options), plus "Country not stated".
  const rejGeo = rejSel('country', [['', 'Anywhere']].concat(rejFilters.country ? [[rejFilters.country, rejFilters.country === GEO_NONE ? 'Country not stated' : geoLabel(rejFilters.country)]] : []), 'Geography');
  const rejEm = rejSel('emerging', EMERGING_OPTS, 'Invests in emerging managers');
  const rejStrat = rejSel('strategy', STRATEGY_OPTS, 'Strategy');
  const rejAsset = rejSel('asset', ASSET_OPTS, 'Asset class');
  const rejTech = rejSel('tech', TECH_OPTS, 'Technology focus');
  const rejFilterRow = el('div', { style: 'display:flex;gap:12px;flex-wrap:wrap;margin:12px 0 4px;align-items:flex-end' },
    rejGeo, rejStrat, rejAsset, rejTech, rejEm,
    el('button', { class: 'btn btn-sm btn-quiet', onclick: () => {
      rejFilters = NO_FILTERS();
      saveRejFilters(rejFilters);
      for (const s of rejFilterRow.querySelectorAll('select')) s.value = '';
      paintChips(); paint();
    } }, 'Clear filters'));
  const rejPasses = (m, skip) => listPasses(m, rejFilters, skip);

  const CHIPS = [
    ['all',       'Everything',            'x'],
    ['one',       'Missed by one',         'x'],
    ['none',      'Rejected on score',     'x'],
    ['news',      'Not a mandate',         'x'],
    ['tech',      'Technology',            'x'],
    ['strategy',  'Strategy',              'r'],
    ['asset',     'Asset class',           'r'],
    ['type',      'Investor type',         'r'],
    ['emerging',  'No emerging managers',  'r'],
    ['parse',     'Failed parse',          'r']
  ];

  const chips = el('div');
  const btns = {};
  const groupLabel = (t) => el('p', { class: 'mono',
    style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin:10px 0 5px' }, t);

  const rowX = el('div', { class: 'chips' });
  const rowR = el('div', { class: 'chips' });
  for (const [k, lbl, grp] of CHIPS) {
    btns[k] = el('button', { class: 'chip', onclick: () => { tone = k; paintChips(); paint(); } }, lbl);
    (grp === 'r' ? rowR : rowX).appendChild(btns[k]);
  }
  chips.append(rowX, groupLabel('Turned away for'), rowR);
  function paintChips() {
    const mand = all ? all.filter(m => rejectedKind(m) === 'mandate') : [], news = all ? all.filter(m => rejectedKind(m) === 'news') : [];
    for (const [k, lbl] of CHIPS) {
      const b = btns[k];
      b.style.borderColor = (k === tone) ? 'var(--bad)' : '';
      b.style.color       = (k === tone) ? 'var(--bad)' : '';
      b.style.fontWeight  = (k === tone) ? '600' : '';
      if (all) {
        // Rows are folded to one card per investor after they are picked, as
        // paint() does, so the counts are the cards each filter shows.
        const kept = (rows) => dedupeInvestors(rows).filter(m => rejPasses(m)).length;
        const n = k === 'news' ? kept(news)
                : k === 'all'  ? kept(mand)
                : kept(mand.filter(m => passes(m, k)));
        b.textContent = lbl + '  ' + n;
        b.classList.toggle('chip-zero', !n);
      } else {
        b.textContent = lbl;
      }
    }
    if (all) {
      // Each dropdown count is the number of cards the list shows when that
      // option is picked: the chip, the search box and the other dropdowns
      // applied, only this filter changed. The asset list is the strategy's
      // own classes, "All for <strategy>" selecting every one of them.
      const picked = tone === 'news' ? news : mand.filter(m => passes(m, tone));
      const cards = dedupeInvestors(picked).filter(rejQ);
      const F = rejFilters;
      const countWith = (key, v) => {
        const G = Object.assign({}, F, { [key]: v }, key === 'strategy' ? { asset: '' } : {});
        let n = 0;
        for (const m of cards) if (listPasses(m, G)) n++;
        return n;
      };
      // Geography: every country on the rejected and set-aside rows; each count is the cards shown when it is picked.
      fillCountedSelect(rejGeo.querySelector('select'), geoOptions(all, (v) => countWith('country', v), F.country), F.country || '', (v) => countWith('country', v));
      fillCountedSelect(rejEm.querySelector('select'), EMERGING_OPTS, F.emerging || '', (v) => countWith('emerging', v));
      fillCountedSelect(rejStrat.querySelector('select'), STRATEGY_OPTS, F.strategy || '', (v) => countWith('strategy', v));
      fillCountedSelect(rejAsset.querySelector('select'), assetOptsFor(F.strategy), F.asset || '', (v) => countWith('asset', v));
      fillCountedSelect(rejTech.querySelector('select'), TECH_OPTS, F.tech || '', (v) => countWith('tech', v));
    }
  }

  const sortBar = sortControl('rejected', () => paint(),
    'Sorts every rejected investor, after the filters');
  body.append(el('div', { class: 'toolbar' }, find), rejFilterRow, chips, sortBar, out);
  paintChips();

  const reasons = (m) => {
    let w = m.hard_fail_reasons;
    for (let i = 0; i < 2 && typeof w === 'string'; i++) {
      try { w = JSON.parse(w); } catch (_) { w = []; }
    }
    if (!Array.isArray(w)) return [];
    const out = [], seen = {};
    for (const r of w) {
      const s = String(r == null ? '' : r).trim();
      if (!s) continue;
      const k = s.toLowerCase().replace(/\s+/g, ' ');
      if (seen[k]) continue;
      seen[k] = true;
      out.push(s);
    }
    return out;
  };

  const missCount = (n) =>
    n === 0 ? 'no reason was recorded'
    : n === 1 ? 'one criterion only'
    : n === 2 ? 'two criteria missed'
    : n === 3 ? 'three criteria missed'
    : n + ' criteria missed';

  const strOf = (v) => asText(v).toLowerCase();

  const TESTS = {
    tech: (m) => techOf(m),
    one:  (m, why) => why.length === 1,
    none: (m, why) => why.length === 0,

    strategy: (m, why) => /eligible strategy/i.test(why.join(' '))
      || (strOf(m.strategies) !== '' &&
          !/equity|equities|long short|market neutral|quant|systematic|cta|managed future|macro|multi.?strategy|alternative/i
            .test(strOf(m.strategies))),

    asset: (m, why) => /asset class/i.test(why.join(' '))
      || (strOf(m.asset_classes) !== '' &&
          !/hedge|alternative|absolute return|liquid alts/i.test(strOf(m.asset_classes))),

    type: (m, why) => /ineligible type/i.test(why.join(' '))
      || /private equity|venture|\bvc\b|service provider|placement agent|law firm|real estate|infrastructure/i
           .test(strOf(m.investor_type)),

    emerging: (m, why) => /emerging managers/i.test(why.join(' '))
      || m.open_to_emerging_managers === false,

    parse: (m, why) => /failed parse/i.test(why.join(' '))
      || (!String(m.investor_country || '').trim()
          && !String(m.investor_type || '').trim()
          && strOf(m.asset_classes) === '')
  };

  const passes = (m, k) => k === 'all' || (TESTS[k] ? TESTS[k](m, reasons(m)) : true);
  // The search box, as the list applies it.
  function rejQ(m) {
    const q = find.value.trim().toLowerCase();
    return !q || [m.investor_name, m.organization_name, m.investor_country,
      m.investor_type, reasons(m).join(' '), asText(m.strategies), commentsText(m)]
      .filter(Boolean).join(' ').toLowerCase().indexOf(q) > -1;
  }

  function paint() {
    clear(out);
    if (!all) return;
    const q = find.value.trim().toLowerCase();
    // Pick the rejected rows first, then fold to one card per investor. Folding
    // first let an investor's open (reclaimed) row front its card, which this
    // list then dropped, and its rejected row showed nowhere.
    const picked = all.filter(m => rejectedKind(m) === (tone === 'news' ? 'news' : 'mandate'));
    const pool = dedupeInvestors(picked);
    let rows = dedupeInvestors(picked.filter(m => passes(m, tone))).filter(m => rejPasses(m));

    if (q) rows = rows.filter(rejQ);

    rows = sortMandates(rows, sortModeOf('rejected'));

    if (tone === 'news') {
      out.appendChild(el('div', { class: 'banner' },
        el('b', null, 'These were never mandates. '),
        'WI files them as launches, market trends or service-provider pieces, or they are staff news '
        + 'about an investor (a hire, a departure). They were set aside automatically, not by a person. They are kept because the '
        + 'reading is often useful \u2014 the reports themselves live under Newsletters.'));
    }

    if (!rows.length) {
      if (q || Object.keys(rejFilters).some(k => rejFilters[k])) {
        return out.appendChild(empty('Nothing under these filters', 'Loosen a filter or the search, or pick another chip.'));
      }
      return out.appendChild(empty('Nothing here',
        tone === 'one'    ? 'No mandate was turned away on a single criterion.'
        : tone === 'none' ? 'Every rejected mandate failed a hard criterion \u2014 none were rejected on the score alone.'
        : tone === 'news'   ? 'No launches or industry pieces have been set aside yet.'
        : 'No mandate was turned away for that reason.'));
    }

    const grid = el('div', { class: 'matchgrid' });
    out.appendChild(grid);
    for (const m of rows) {
      const news = tone === 'news', byPerson = String(m.verdict_source || '') === 'manual';
      grid.appendChild(matchCard(m, {
        // the same heading as Search for a news alert; a person's reject says so under the name (the Search pill)
        tone: news ? 'quiet' : 'bad', reject: news ? newsRejectWhy(m) : null, rejectHead: news ? NEWS_REJECT_HEAD : null,
        status: byPerson ? el('div', { class: 'srch-card-status' }, searchStatusPill({ key: 'rejected', manual: true })) : null,
        controls: [qualificationControl(m, stayOnList(m)),
          techControl(m, () => { all = null; load(); })],
        actions: [
          { label: 'View the mandate', primary: true, run: () => openMandate(m) }
        ].concat(verdictActions(m, stayOnList(m), stayOnList(m, true)))
      }));
    }
    out.appendChild(el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;margin-top:18px' },
      'Showing ' + rows.length + ' of ' + pool.length
      + (tone === 'news' ? ' set aside' : ' rejected mandates')
      + (tone === 'all' ? '. The counts on the filters overlap \u2014 a mandate that missed on three criteria is counted under all three.' : '')));
  }

  function load() {
    clear(out);
    fill(out, () => readAllRows('wi_mandates',
      'select=' + MANDATE_LIST_COLS + '&' + VERDICT_REJECTED + '&order=id.desc',
      'wi.mandates.list', {}), (rows) => {
      all = rows;
      paintChips();
      if (!rows.length) {
        return out.appendChild(empty('Nothing rejected', 'Everything screened is still in play.'));
      }
      paint();
    });
  }
  load();
};

/* ---- the hedge funds the alerts write about ---- */
// Manager news, not mandates: what WI files under Shutter or Manager
// information, Hedge Fund Alert items that are not about an allocator,
// anything typed as a hedge fund, and what the screen set aside as a
// manager's news or a manager raising capital. The same rows
// sit in Rejected as "not a mandate"; here they are read as market news.
// A Hedge Fund Alert item about an allocator (a family office, a seeder) is
// not one: isManagerNews decides, the same test the screen applies.
function isHedgeFundItem(m) {
  return isManagerNews(m, sigText(m))
    || /manager news|raises capital rather than placing/i.test(wiReasonsOf(m).join(' '))
    || KNOWN_MANAGERS.test(String(m.investor_name || ''));
}
// The fund an item is about. The intake often takes a headline's first words
// as the name ("Qigota", "Xemosa recoups $4xedotu after court battle"); the
// firm the text names (evidence.other_firm_named) is better when there is one.
// Otherwise the stored name counts only when it reads like a firm's: every
// word capitalised (or a number, or of / & / and / the / for / de).
const HF_NAME_WORD = /^([A-Z0-9$][^\s]*|of|and|&|the|for|de|du|la|von|van)$/;
function hedgeFundName(m) {
  let ev = m.evidence;
  for (let i = 0; i < 2 && typeof ev === 'string'; i++) { try { ev = JSON.parse(ev); } catch (_) { ev = {}; } }
  const other = ev && typeof ev === 'object' ? String(ev.other_firm_named || '').trim() : '';
  if (other) return { name: other, named: true };
  const nm = String(m.investor_name || m.organization_name || '').trim();
  const firmLike = nm && !/^(ex-|former|alums?\b)/i.test(nm) && nm.split(/\s+/).every(w => HF_NAME_WORD.test(w));
  return firmLike ? { name: nm, named: true } : { name: '', named: false };
}
const HF_KIND = [
  ['launch',  'Launches & new firms', /launch|debut|\bforms?\b|start(s|ed|ing)? |spin.?out|new (fund|firm|shop)|plots|maps|begins trading|seed/i],
  ['people',  'Hires & departures',   /\bhires?\b|\btaps\b|joins|departs|exits|\bex-|former|alums?\b|recruit|bolsters/i],
  ['perf',    'Performance & assets', /gain|return|outpac|slump|stumble|loss|\bup \d|\bdown \d|\$\d|assets|aum|record/i],
  ['closing', 'Closures & trouble',   /shut|clos(e|es|ing|ure)|liquidat|wind(s|ing)? down|ditch|abandon|fraud|court|lawsuit/i]
];
function hedgeFundKind(m) {
  const t = String(m.intention_summary || '') + ' ' + String(m.investor_name || '');
  if (String(m.investor_tag || '').trim().toLowerCase() === 'shutter') return 'closing';
  for (const [k, , re] of HF_KIND) if (re.test(t)) return k;
  return 'other';
}

/* Hedge funds page (7 Dec 2026): cards instead of the table. Same rows, same order, same categories, search and
   links; only the presentation changed. The search and the category are kept while you move between pages. */
const HF_VIEW = { kind: 'all', q: '', sort: 'new', strat: 'any' };
const HF_SORTS = [['new', 'Newest first'], ['old', 'Oldest first'], ['az', 'Fund A to Z'], ['kind', 'By category']];
const HF_TONE = { launch: 'launch', people: 'people', perf: 'perf', closing: 'closing', other: 'other' };
function hfKindLabel(k) { return (HF_KIND.find(x => x[0] === k) || [, 'Other news'])[1]; }
// What the card shows as the fund and the headline. When the stored "name" is really the start of the headline
// (the intake took a headline's first words), the card shows the headline alone, so the same words are not printed twice.
function hfCardText(m) {
  const f = hedgeFundName(m);
  const headline = String(m.intention_summary || m.investor_name || '').replace(/\s+/g, ' ').trim();
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const nameIsHeadline = f.named && headline && norm(headline).startsWith(norm(f.name)) && norm(f.name).split(' ').length > 3;
  const fund = f.named && !nameIsHeadline ? f.name : '';
  // A summary only when the record has one that says more than the headline (21 of the 455 on 7 Dec); never made up.
  const sum = [m.requirements_raw, m.appetite_raw].map(s => String(s || '').replace(/\s+/g, ' ').trim())
    .find(s => s && norm(s) !== norm(headline) && !norm(headline).includes(norm(s))) || '';
  return { fund, headline, summary: sum };
}
function hfStrategies(m) { return jsonArr(m.strategies).map(x => String(x).replace(/_/g, ' ').trim()).filter(Boolean); }
function hfCard(m) {
  const k = hedgeFundKind(m), t = hfCardText(m), strat = hfStrategies(m);
  const when = m.alert_date || m.source_email_date;
  const title = t.fund || t.headline || 'Untitled alert';
  const card = el('article', { class: 'hf-card hf-' + HF_TONE[k], 'data-mid': String(m.id), 'data-kind': k, 'aria-label': title });
  card.appendChild(el('div', { class: 'hf-top' },
    el('span', { class: 'hf-kind' }, el('span', { class: 'hf-dot', 'aria-hidden': 'true' }), hfKindLabel(k)),
    when ? el('time', { class: 'hf-date', datetime: String(when).slice(0, 10) }, fmtDate(when)) : null));
  card.appendChild(el('h3', { class: 'hf-name' }, title));
  if (!t.fund) card.appendChild(el('div', { class: 'hf-unnamed' }, 'Fund not named in the alert'));
  else if (t.headline) card.appendChild(el('p', { class: 'hf-head' }, t.headline));
  if (t.summary) card.appendChild(el('p', { class: 'hf-sum' }, t.summary));
  const meta = el('div', { class: 'hf-meta' });
  if (strat.length) {
    meta.appendChild(el('span', { class: 'hf-meta-k' }, 'Strategy'));
    for (const s of strat.slice(0, 3)) meta.appendChild(el('span', { class: 'cbox-pill' }, s));
    if (strat.length > 3) meta.appendChild(el('span', { class: 'cbox-pill', title: strat.slice(3).join(', ') }, '+' + (strat.length - 3)));
  }
  if (meta.childNodes.length) card.appendChild(meta);
  const acts = el('div', { class: 'hf-acts' },
    el('button', { type: 'button', class: 'cbox-btn primary hf-open', onclick: () => openMandate(m) }, 'Open record'));
  if (m.view_article_url) acts.appendChild(el('a', { class: 'cbox-btn', href: m.view_article_url, target: '_blank', rel: 'noopener noreferrer' },
    'View article', el('span', { 'aria-hidden': 'true' }, ' ↗')));
  if (m.investor_tag) acts.appendChild(el('span', { class: 'hf-src', title: 'The With Intelligence alert this came in' }, 'Alert: ' + m.investor_tag));
  card.appendChild(acts);
  return card;
}

RENDER.hedgefunds = function (body) {
  clear(body);
  let all = null;
  const out = el('div');
  const find = el('input', { class: 'search', type: 'search', placeholder: 'Fund, headline or strategy', value: HF_VIEW.q, 'aria-label': 'Search hedge-fund alerts' });
  find.addEventListener('input', () => { clearTimeout(find._t); find._t = setTimeout(() => { HF_VIEW.q = find.value; chips(); paint(); }, 200); });
  const chipRow = el('div', { class: 'hf-chips', role: 'group', 'aria-label': 'Alert category' });
  const count = el('div', { class: 'find-count hf-count', role: 'status', 'aria-live': 'polite' });
  const sortSel = el('select', { class: 'search', 'data-hf': 'sort', 'aria-label': 'Sort alerts' });
  for (const [v, t] of HF_SORTS) sortSel.appendChild(el('option', { value: v }, t));
  sortSel.value = HF_VIEW.sort;
  sortSel.addEventListener('change', () => { HF_VIEW.sort = sortSel.value; paint(); });
  const stratSel = el('select', { class: 'search', 'data-hf': 'strat', 'aria-label': 'Strategy' });
  stratSel.addEventListener('change', () => { HF_VIEW.strat = stratSel.value; chips(); paint(); });
  body.append(el('div', { class: 'card find-panel hf-panel' },
    el('div', { class: 'hf-tools' },
      el('label', { class: 'field find-field hf-search' }, el('span', { class: 'find-lab' }, 'Search'), find),
      el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, 'Strategy'), stratSel),
      el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, 'Sort'), sortSel)),
    chipRow), count, out);
  // Strategy list with counts, from the alerts within the chosen category and search (the same test as the list).
  function strats() {
    const q = String(HF_VIEW.q || '').trim().toLowerCase();
    const base = all.filter(m => (HF_VIEW.kind === 'all' || hedgeFundKind(m) === HF_VIEW.kind) && hfMatchQ(m, q));
    const n = {}; for (const m of base) for (const s of new Set(hfStrategies(m))) n[s] = (n[s] || 0) + 1;
    const none = base.filter(m => !hfStrategies(m).length).length;
    clear(stratSel);
    stratSel.appendChild(el('option', { value: 'any' }, 'Any strategy (' + base.length + ')'));
    for (const s of Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b))) stratSel.appendChild(el('option', { value: s }, s + ' (' + n[s] + ')'));
    if (none) stratSel.appendChild(el('option', { value: 'none' }, 'Not stated (' + none + ')'));
    if (![...stratSel.options].some(o => o.value === HF_VIEW.strat)) HF_VIEW.strat = 'any';
    stratSel.value = HF_VIEW.strat;
  }
  const hfMatchQ = (m, q) => !q || [hedgeFundName(m).name, m.investor_name, m.intention_summary, asText(m.strategies), m.investor_tag]
    .filter(Boolean).join(' ').toLowerCase().indexOf(q) > -1;
  const hfMatchStrat = (m) => HF_VIEW.strat === 'any' || (HF_VIEW.strat === 'none' ? !hfStrategies(m).length : hfStrategies(m).includes(HF_VIEW.strat));

  function chips() {
    clear(chipRow);
    strats();
    // A chip's count is what picking it shows: within the chosen strategy and the search.
    const q = String(HF_VIEW.q || '').trim().toLowerCase();
    const base = all.filter(m => hfMatchStrat(m) && hfMatchQ(m, q));
    const n = (k) => k === 'all' ? base.length : base.filter(m => hedgeFundKind(m) === k).length;
    const list = [['all', 'Everything']].concat(HF_KIND.map(x => [x[0], x[1]]), [['other', 'Other news']]);
    for (const [k, label] of list) {
      const c = n(k);
      if (k !== 'all' && !c && HF_VIEW.kind !== k) continue;
      chipRow.appendChild(el('button', { type: 'button', class: 'hf-chip hf-' + (HF_TONE[k] || 'all') + (HF_VIEW.kind === k ? ' on' : ''), 'data-hfk': k,
        'aria-pressed': String(HF_VIEW.kind === k), onclick: () => { HF_VIEW.kind = k; chips(); paint(); } },
        k === 'all' ? null : el('span', { class: 'hf-dot', 'aria-hidden': 'true' }), label, el('span', { class: 'hf-chip-n' }, String(c))));
    }
  }

  function paint() {
    clear(out);
    if (!all) return;
    const kind = HF_VIEW.kind;
    const q = String(HF_VIEW.q || '').trim().toLowerCase();
    const rows = all.filter(m => (kind === 'all' || hedgeFundKind(m) === kind) && hfMatchQ(m, q) && hfMatchStrat(m));
    // Sort: newest first is the stored order; the others are stable re-sorts of it (ties keep newest first).
    const KORDER = HF_KIND.map(x => x[0]).concat(['other']);
    const fundKey = (m) => (hfCardText(m).fund || hfCardText(m).headline || '').toLowerCase();
    if (HF_VIEW.sort === 'old') rows.reverse();
    else if (HF_VIEW.sort === 'az') rows.sort((a, b) => fundKey(a).localeCompare(fundKey(b)));
    else if (HF_VIEW.sort === 'kind') rows.sort((a, b) => KORDER.indexOf(hedgeFundKind(a)) - KORDER.indexOf(hedgeFundKind(b)));
    clear(count);
    const sname = HF_VIEW.strat === 'none' ? 'no stated strategy' : HF_VIEW.strat;
    count.append(el('span', { class: 'find-count-n' }, rows.length + ' of ' + all.length),
      el('span', null, ' alerts' + (kind !== 'all' ? ' in ' + hfKindLabel(kind) : '') + (HF_VIEW.strat !== 'any' ? ', ' + sname : '')
        + (q ? ' matching “' + HF_VIEW.q.trim() + '”' : '') + ' · ' + HF_SORTS.find(s => s[0] === HF_VIEW.sort)[1].toLowerCase()));
    if (!all.length) return out.appendChild(empty('No hedge-fund news yet', 'Launches, hires, closures and performance news from the With Intelligence alerts appear here as they arrive.'));
    if (!rows.length) {
      const reset = el('button', { type: 'button', class: 'cbox-btn primary', onclick: () => { HF_VIEW.kind = 'all'; HF_VIEW.q = ''; HF_VIEW.strat = 'any'; find.value = ''; chips(); paint(); find.focus(); } }, 'Clear search and filters');
      return out.appendChild(el('div', { class: 'empty hf-noresults' }, el('div', { class: 'big' }, 'No alert matches'),
        el('p', null, (q ? 'Nothing for “' + HF_VIEW.q.trim() + '”' : 'Nothing') + (kind !== 'all' ? ' in ' + hfKindLabel(kind) : '') + (HF_VIEW.strat !== 'any' ? ' with ' + sname : '') + '. The ' + all.length + ' alerts are all still here.'), reset));
    }
    // A heading for each month when sorted by date, for each category when sorted by category; none for A to Z.
    const grid = el('div', { class: 'hf-grid' });
    let month = null;
    for (const m of rows) {
      if (HF_VIEW.sort === 'az') { grid.appendChild(hfCard(m)); continue; }
      if (HF_VIEW.sort === 'kind') {
        const k = hedgeFundKind(m);
        if (k !== month) { month = k; grid.appendChild(el('h2', { class: 'hf-month' }, hfKindLabel(k))); }
        grid.appendChild(hfCard(m)); continue;
      }
      const d = m.alert_date || m.source_email_date;
      const mk = d ? String(d).slice(0, 7) : 'none';
      if (mk !== month) {
        month = mk;
        grid.appendChild(el('h2', { class: 'hf-month' }, d ? new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'No date'));
      }
      grid.appendChild(hfCard(m));
    }
    out.appendChild(grid);
    out.appendChild(el('p', { class: 'hf-foot' },
      'The same story sent in several alerts is listed once. None of these is an investor: they stay out of Opportunities, Find and Ask.'));
  }

  fill(out, () => readAllRows('wi_mandates',
    'select=' + MANDATE_LIST_COLS + '&' + NOT_PENDING
    + '&or=(investor_tag.in.("Hedge Fund Alert",Shutter,"Manager information"),investor_type.ilike.hedge%20fund,'
    + 'new_qualification.eq.rejected,qualification.eq.rejected)'
    + '&order=alert_date.desc.nullslast,id.desc', 'wi.mandates.list', {}), (rows) => {
    // Newest first; one row per story (the same item comes in several emails).
    const seen = new Set();
    all = [];
    for (const m of rows.filter(isHedgeFundItem)) {
      const k = (hedgeFundName(m).name + '|' + String(m.intention_summary || m.investor_name || '')).toLowerCase().replace(/\s+/g, ' ');
      if (seen.has(k)) continue;
      seen.add(k); all.push(m);
    }
    chips(); paint();
  });
};

/* Taranis's Peers (7 Dec 2026): hedge funds that compete with Taranis, sent by a workflow the user is building. It reads only its
   own table, peer_funds (schema-44, docs/peer-funds-contract.md), never wi_mandates, so peers and alerts cannot mix or overwrite each
   other. Every field but fund_name, source and the record key is optional: a field that did not arrive is left out, never shown as 0.
   Returns are fractions (0.052 = 5.2%). Until the table exists and the workflow sends rows, the page says so; no sample rows. */
const PEER_PERIODS = [['return_mtd', 'MTD'], ['return_qtd', 'QTD'], ['return_ytd', 'YTD'], ['return_1y', '1 year'],
  ['return_3y_ann', '3 years a.a.'], ['return_5y_ann', '5 years a.a.'], ['return_itd_ann', 'Since inception a.a.']];
const PEER_RISK = [['volatility_ann', 'Volatility a.a.', 'level'], ['max_drawdown', 'Max drawdown', 'pct'], ['sharpe', 'Sharpe', 'x'], ['sortino', 'Sortino', 'x'], ['beta', 'Beta', 'x'], ['correlation_sp500', 'Correlation to S&P 500', 'x']];
const PEER_VIEW = { group: 'any', strategy: 'any', q: '' };
const peerNum = (v) => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
const peerPct = (v) => { const n = peerNum(v); return n === null ? null : (n > 0 ? '+' : '') + (n * 100).toFixed(1) + '%'; };
function peerMoney(v) { const n = peerNum(v); if (n === null || n <= 0) return null;
  return n >= 1e9 ? '$' + (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + 'bn' : n >= 1e6 ? '$' + Math.round(n / 1e6) + 'm' : '$' + Math.round(n).toLocaleString('en-US'); }
function peerCard(p) {
  const card = el('article', { class: 'hf-card peer-card', 'data-peer': String(p.id), 'aria-label': p.fund_name || 'Peer fund' });
  const top = el('div', { class: 'hf-top' });
  if (p.peer_group) top.appendChild(el('span', { class: 'hf-kind' }, el('span', { class: 'hf-dot', 'aria-hidden': 'true' }), p.peer_group));
  if (p.source_date) top.appendChild(el('time', { class: 'hf-date', datetime: String(p.source_date).slice(0, 10) }, 'As of ' + fmtDate(p.source_date)));
  if (top.childNodes.length) card.appendChild(top);
  card.appendChild(el('h3', { class: 'hf-name' }, p.fund_name || 'Unnamed fund'));
  if (p.manager_name && p.manager_name !== p.fund_name) card.appendChild(el('div', { class: 'hf-unnamed' }, p.manager_name));
  const dl = el('dl', { class: 'cbox-lines' });
  const line = (k, v) => { if (v !== null && v !== undefined && String(v).trim() !== '') dl.append(el('dt', null, k), el('dd', null, String(v))); };
  line('Strategy', [p.strategy, p.sub_strategy].filter(Boolean).join(' · '));
  line('Geography', p.geography);
  line('Classification', p.classification);
  // 17 Dec 2026 (AUM -> YTD): no AUM line on the card; the YTD is in the performance row below (this card is the fallback that
  // peers.js replaces)
  if (dl.childNodes.length) card.appendChild(dl);
  const perf = PEER_PERIODS.filter(([k]) => peerNum(p[k]) !== null);
  if (perf.length) {
    const row = el('div', { class: 'peer-perf', role: 'list', 'aria-label': 'Performance' + (p.perf_as_of ? ' as of ' + fmtDate(p.perf_as_of) : '') });
    for (const [k, lab] of perf) row.appendChild(el('div', { class: 'peer-stat ' + (peerNum(p[k]) < 0 ? 'neg' : 'pos'), role: 'listitem' },
      el('span', { class: 'peer-stat-k' }, lab), el('span', { class: 'peer-stat-v' }, peerPct(p[k]))));
    card.appendChild(row);
    if (p.perf_as_of) card.appendChild(el('div', { class: 'cbox-sub' }, 'Returns as of ' + fmtDate(p.perf_as_of)));
  }
  const risk = PEER_RISK.filter(([k]) => peerNum(p[k]) !== null);
  if (risk.length) {
    const rl = el('dl', { class: 'cbox-lines peer-risk' });
    for (const [k, lab, f] of risk) rl.append(el('dt', null, lab), el('dd', null, f === 'pct' ? peerPct(p[k]) : f === 'level' ? (peerNum(p[k]) * 100).toFixed(1) + '%' : peerNum(p[k]).toFixed(2)));
    card.appendChild(rl);
  }
  const acts = el('div', { class: 'hf-acts' });
  if (p.source_url) acts.appendChild(el('a', { class: 'cbox-btn', href: p.source_url, target: '_blank', rel: 'noopener noreferrer' }, 'Source', el('span', { 'aria-hidden': 'true' }, ' ↗')));
  acts.appendChild(el('span', { class: 'hf-src' }, 'Source: ' + (p.source || 'not stated')));
  card.appendChild(acts);
  return card;
}
function peersWaiting(body, why) {
  body.appendChild(el('div', { class: 'empty peer-empty' },
    el('div', { class: 'big' }, 'No peer data yet'),
    el('p', null, 'Hedge funds that compete with Taranis will appear here when the peers workflow starts sending them. '
      + 'Nothing is shown until then: there are no sample or placeholder funds.'),
    why ? el('p', { class: 'peer-why' }, why) : null,
    el('details', { class: 'peer-contract' }, el('summary', null, 'What the workflow will send'),
      el('p', null, 'One record per fund, kept apart from the hedge-fund alerts. Required: fund name, source, and the source’s own id for the record. '
        + 'Everything else is optional and is left out of the card when it is missing, never shown as zero: manager, strategy, geography, AUM (in dollars) '
        + 'and its date, returns for MTD, QTD, YTD, 1, 3 and 5 years and since inception with their date, volatility, drawdown, Sharpe, Sortino, beta, '
        + 'peer group, classification, source link and source date.'))));
}
RENDER.peers = function (body) {
  clear(body);
  fill(body, async () => {
    try { return { rows: await readAllRows('peer_funds', 'select=*&deleted_at=is.null&order=fund_name.asc', 'peers.list', {}), missing: false }; }
    catch (e) { if (/PGRST205|could not find the table|does not exist|relation .*peer_funds/i.test(String(e && e.message))) return { rows: [], missing: true }; throw e; }
  }, (d) => {
    const all = (d.rows || []).filter(p => p && p.fund_name);
    if (!all.length) return peersWaiting(body, d.missing ? 'The peers table has not been set up in the database yet; it will be before the workflow is connected.' : '');
    const groups = [...new Set(all.map(p => p.peer_group).filter(Boolean))].sort();
    const strats = [...new Set(all.map(p => p.strategy).filter(Boolean))].sort();
    const out = el('div');
    const find = el('input', { class: 'search', type: 'search', placeholder: 'Fund or manager', value: PEER_VIEW.q, 'aria-label': 'Search peers' });
    const sel = (key, label, vals) => { const s = el('select', { class: 'search', 'aria-label': label });
      s.appendChild(el('option', { value: 'any' }, 'Any')); for (const v of vals) s.appendChild(el('option', { value: v }, v));
      s.value = vals.includes(PEER_VIEW[key]) ? PEER_VIEW[key] : 'any'; PEER_VIEW[key] = s.value;
      s.addEventListener('change', () => { PEER_VIEW[key] = s.value; paint(); });
      return el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, label), s); };
    const grid = el('div', { class: 'find-grid' });
    if (groups.length > 1) grid.appendChild(sel('group', 'Peer group', groups));
    if (strats.length > 1) grid.appendChild(sel('strategy', 'Strategy', strats));
    find.addEventListener('input', () => { PEER_VIEW.q = find.value; paint(); });
    const count = el('div', { class: 'find-count', role: 'status', 'aria-live': 'polite' });
    body.append(el('div', { class: 'card find-panel' }, el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, 'Search'), find), grid.childNodes.length ? grid : null), count, out);
    function paint() {
      clear(out); clear(count);
      const q = PEER_VIEW.q.trim().toLowerCase();
      const rows = all.filter(p => (PEER_VIEW.group === 'any' || p.peer_group === PEER_VIEW.group) && (PEER_VIEW.strategy === 'any' || p.strategy === PEER_VIEW.strategy)
        && (!q || [p.fund_name, p.manager_name].filter(Boolean).join(' ').toLowerCase().includes(q)));
      count.append(el('span', { class: 'find-count-n' }, rows.length + ' of ' + all.length), el('span', null, ' peer funds'));
      if (!rows.length) return out.appendChild(el('div', { class: 'empty' }, el('div', { class: 'big' }, 'No peer matches'),
        el('p', null, 'Change the search or the filters; all ' + all.length + ' peer funds are still here.')));
      const g = el('div', { class: 'hf-grid' });
      for (const p of rows) g.appendChild(peerCard(p));
      out.appendChild(g);
    }
    paint();
  });
};

RENDER.meetings = function (body) {
  clear(body);

  // "Book a Zoom" on a contact opens the form with that person as the recipient (8 Dec 2026).
  const prefillFor = PENDING.meet; PENDING.meet = null;
  let filter = prefillFor ? 'new' : 'live';
  const VIEWS = [['new', 'Schedule a meeting'], ['live', 'Upcoming'],
                 ['scheduled', 'Scheduled'], ['pending', 'Not issued yet'],
                 ['cancelled', 'Cancelled'], ['all', 'Everything']];
  const chips = el('div', { class: 'chips' });
  function drawChips() {
    clear(chips);
    for (const [k, lbl] of VIEWS) {
      chips.appendChild(el('button', {
        class: 'chip' + (filter === k ? ' on' : ''),
        onclick: () => { filter = k; drawChips(); run(); }
      }, lbl));
    }
  }
  drawChips();
  body.appendChild(chips);

  const mTitle = el('input', { class: 'search', placeholder: 'What is the meeting? e.g. TMS review with Pictet' });
  const mWhen  = el('input', { class: 'search', type: 'datetime-local' });
  const mMins  = el('input', { class: 'search', type: 'number', value: '30', min: '15', step: '15' });
  const mTz = el('select', { class: 'search' });
  for (const [v] of ZOOM_TIMEZONES) mTz.appendChild(el('option', { value: v }, timezoneLabel(v)));
  mTz.value = isZoomTimezone('Europe/Zurich') ? 'Europe/Zurich' : defaultTimezone();   // Geneva time by default
  const mTzNote = el('div', { style: 'font-size:12px;color:var(--ink-3);margin:-4px 0 10px;line-height:1.5' });
  // Says which zone the picker's time is in, then the same moment in Geneva,
  // Cairo and London, so nobody books an hour out. Display only: the booking
  // still uses the Timezone chosen above.
  function drawTzNote() {
    const tz = mTz.value || 'UTC';
    const n = teamZonesNote(mWhen.value, tz);
    clear(mTzNote);
    mTzNote.appendChild(el('b', { style: 'font-weight:600;color:var(--ink-2)' }, n.label));
    mTzNote.appendChild(document.createTextNode(n.line ? '  \u00B7  ' + n.line
      : '  \u00B7  pick a date and time to see it in Geneva, Cairo and London.'));
  }
  mTz.addEventListener('change', drawTzNote);
  mWhen.addEventListener('input', drawTzNote);
  mWhen.addEventListener('change', drawTzNote);
  drawTzNote();

  // 8 Dec 2026: a switch with its explanation (same checkbox underneath, same id, same behaviour).
  const firefliesBox = (id) => {
    const box = el('input', { type: 'checkbox', id, class: 'mtg-switch-in', role: 'switch' });
    const label = el('label', { for: id, class: 'mtg-switch' },
      box, el('span', { class: 'mtg-switch-ui', 'aria-hidden': 'true' }),
      el('span', { class: 'mtg-switch-txt' }, el('b', null, 'Add Fireflies notetaker'),
        el('span', null, 'Records and transcribes the meeting')));
    return { box, label };
  };
  const firefliesText = (st) => st === 'on' ? 'Fireflies: on'
    : st && st.startsWith('not invited') ? 'Fireflies: not invited \u2014 ' + st.replace(/^not invited:\s*/, '')
    : 'Fireflies: off';
  const { box: mFireflies, label: mFirefliesLbl } = firefliesBox('mtg-fireflies');

  const mProv  = el('select', { class: 'search' });
  for (const [v, l] of MEETING_PROVIDERS) mProv.appendChild(el('option', { value: v }, l));
  mProv.value = meetingProvider;
  mProv.addEventListener('change', () => { meetingProvider = mProv.value; });

  const mLang = el('select', { class: 'search' });
  for (const [v, l] of MEETING_LANGUAGES) mLang.appendChild(el('option', { value: v }, l));
  mLang.value = meetingLanguage;
  mLang.addEventListener('change', () => { meetingLanguage = mLang.value; });

  // 8 Dec 2026: segmented choices for platform and language. The selects stay the source of truth (hidden), so
  // every path that reads mProv.value / mLang.value is unchanged.
  const segmented = (sel, label, opts) => {
    const g = el('div', { class: 'mtg-seg', role: 'radiogroup', 'aria-label': label });
    const draw = () => { for (const b of g.children) { const on = b.dataset.v === sel.value; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); } };
    for (const [v, l, sub] of opts) {
      g.appendChild(el('button', { type: 'button', class: 'mtg-seg-btn', role: 'radio', 'data-v': v,
        onclick: () => { sel.value = v; sel.dispatchEvent(new Event('change')); } },
        el('span', { class: 'mtg-seg-l' }, l), sub ? el('span', { class: 'mtg-seg-sub' }, sub) : null));
    }
    sel.addEventListener('change', draw); draw();
    sel.style.display = 'none';
    return el('div', null, g, sel);
  };

  // The recipient: typed freely, or picked from the contact book (then their address is known for the email).
  const mFor = el('input', { class: 'search', autocomplete: 'off',
    placeholder: 'Search a contact, or type an external name or address' });
  const mForSugg = el('div', { class: 'mtg-sugg', role: 'listbox', 'aria-label': 'Contacts' });
  const mForCard = el('div', { class: 'mtg-who' });
  let mForPick = null;   // { name, email, company } when chosen from the book
  function drawWho() {
    clear(mForCard);
    const typed = mFor.value.trim();
    const p = mForPick || (typed ? { name: /@/.test(typed) ? '' : typed, email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typed) ? typed.toLowerCase() : '' } : null);
    if (!p) { mForCard.style.display = 'none'; return; }
    mForCard.style.display = '';
    const fn = firstNameOf(p.name || p.email);
    const ini = (p.name || p.email || '?').split(/[\s.@]+/).filter(Boolean).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('');
    mForCard.append(el('span', { class: 'mtg-who-av', 'aria-hidden': 'true' }, ini),
      el('span', { class: 'mtg-who-txt' },
        el('b', null, p.name || p.email),
        el('span', null, [p.company, p.email && p.name ? p.email : '', mForPick ? '' : 'not in the contact book'].filter(Boolean).join('  \u00B7  ')),
        el('span', { class: 'mtg-who-greet' }, 'Greeting: ' + inviteGreeting(mLang.value || 'en', p.name || p.email))),
      el('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => { mFor.value = ''; mForPick = null; drawWho(); refresh(); mFor.focus(); } }, 'Change'));
  }

  let ft = null;
  mFor.addEventListener('input', () => { mForPick = null; drawWho(); refresh(); clearTimeout(ft); ft = setTimeout(nameLookup, 250); });
  mFor.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && mForSugg.firstChild && mForSugg.firstChild.tagName === 'BUTTON') { e.preventDefault(); mForSugg.firstChild.click(); }
    else if (e.key === 'Escape') clear(mForSugg);
  });

  async function nameLookup() {
    const q = mFor.value.trim();
    clear(mForSugg);
    if (q.length < 2 || DEMO) return;
    try {
      const t = lk(q);
      const rows = await readRows('contacts_app',
        'select=id,name,company,email&limit=6&or=(name.ilike.' + t + ',company.ilike.' + t + ')',
        'contacts.search', { q: q, filter: 'all' });
      if (mFor.value.trim() !== q) return;
      for (const c of rows) {
        if (!c.name) continue;
        mForSugg.appendChild(el('button', { type: 'button', class: 'mtg-sugg-item', role: 'option',
          onclick: () => { mFor.value = c.name; mForPick = { name: c.name, email: c.email ? String(c.email).toLowerCase().trim() : '', company: c.company || '' };
            clear(mForSugg); drawWho(); refresh(); } },
          el('b', null, c.name), el('span', null, [c.company, c.email].filter(Boolean).join('  \u00B7  '))));
      }
    } catch (_) { /* suggestions are a convenience; typing still works */ }
  }
  const mLook  = el('input', { class: 'search',
    placeholder: 'Type a name or an address \u2014 anyone added here is emailed the invitation' });
  const mSugg  = el('div', { class: 'chips' });
  const mList  = el('div');
  let invited  = [];

  let lt = null;
  mLook.addEventListener('input', () => { clearTimeout(lt); lt = setTimeout(lookup, 250); });

  async function lookup() {
    const q = mLook.value.trim();
    clear(mSugg);
    if (q.length < 2) return;
    try {
      const t = lk(q);
      const rows = await readRows('contacts_app',
        'select=id,name,company,email&limit=6&or=(name.ilike.' + t + ',company.ilike.' + t + ')',
        'contacts.search', { q: q, filter: 'all' });
      if (!rows.length) {
        return mSugg.appendChild(el('span', { style: 'font-size:12px;color:var(--ink-3)' },
          'Nobody by that name. Type the address itself and press Add.'));
      }
      let offered = 0;
      for (const c of rows) {
        if (!c.email) continue;
        offered++;
        mSugg.appendChild(el('button', { class: 'chip', onclick: () => add(c) },
          c.email + (c.name ? '  \u00B7  ' + c.name : '')));
      }
      if (!offered) {
        mSugg.appendChild(el('span', { style: 'font-size:12px;color:var(--ink-3)' },
          'Nobody by that name has an address on file. Type the address itself and press Add.'));
      }
    } catch (e) {
      mSugg.appendChild(el('span', { class: 'mono', style: 'font-size:12px;color:var(--ink-3)' }, e.message));
    }
  }

  function add(c) {
    const mail = String(c.email || '').toLowerCase().trim();
    if (!mail || invited.some(x => x.email === mail)) return;
    invited.push({ contact_id: c.id || null, name: c.name || mail, email: mail });
    mLook.value = ''; clear(mSugg); drawInvited();
  }

  function drawInvited() {
    clear(mList);
    for (const p of invited) {
      mList.appendChild(el('div', { class: 'picked' },
        el('span', { class: 'nm' }, p.name + '  \u00B7  ' + p.email),
        el('button', { class: 'btn btn-sm btn-quiet', style: 'flex:none',
          onclick: () => { invited = invited.filter(x => x !== p); drawInvited(); } }, 'Remove')));
    }
  }

  const addTyped = el('button', { class: 'btn btn-sm btn-quiet', onclick: () => {
    const v = mLook.value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return toast('That is not an email address.', true);
    add({ id: null, name: v, email: v });
  } }, 'Add');

  const bookBtn = el('button', { class: 'btn', onclick: () => book(true) },
    'Schedule and send the invitation');
  const linkBtn = el('button', { class: 'btn btn-quiet', onclick: () => book(false) },
    'Just get me a link');
  const emailBtn = el('button', { class: 'btn', onclick: () => book(false, { openEmail: true }) },
    '\u2709 Send an email');
  const issued = el('div');

  async function book(sendInvites, opts) {
    if (!mTitle.value.trim()) return toast('Give the meeting a title.', true);
    if (!mWhen.value) return toast('Pick a date and time.', true);

    const provider = mProv.value || 'zoom';
    const label = (MEETING_PROVIDERS.find(p => p[0] === provider) || ['', provider])[1];
    const payload = {
      provider:     provider,
      title:        mTitle.value.trim(),
      start_utc:    zonedTimeToUtc(mWhen.value, mTz.value || 'UTC'),
      duration_min: Number(mMins.value) || 30,
      tz:           mTz.value || 'UTC',
      to_people:    invited,
      send_invitations: sendInvites !== false && invited.length > 0,
      language:     mLang.value || 'en',
      invitee_name: mFor.value.trim(),
      add_fireflies: mFireflies.checked === true
    };

    // Who the suggested email is addressed to, and in which language (kept before the form is cleared).
    const typedFor = mFor.value.trim();
    const recip = mForPick ? Object.assign({}, mForPick)
      : { name: /@/.test(typedFor) ? '' : typedFor, email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typedFor) ? typedFor.toLowerCase() : '' };
    const pressed = (opts && opts.openEmail) ? emailBtn
                  : (sendInvites === false ? linkBtn : bookBtn);
    const pressedLabel = pressed.textContent;
    bookBtn.disabled = true; linkBtn.disabled = true; emailBtn.disabled = true;
    pressed.textContent = 'Creating the meeting\u2026';
    clear(issued);
    try {
      const r = await createMeeting(payload) || {};
      const url = r.join_url || r.meet_url || r.url || null;
      if (url) {
        showLink(label, url, r.passcode, r.message, r.invited,
          buildGcalUrl(payload.title, payload.start_utc, payload.duration_min, url),
          { meeting_id: r.meeting_id || r.id, title: payload.title, start_utc: payload.start_utc,
            duration_min: payload.duration_min, tz: payload.tz, provider: payload.provider,
            fireflies: r.fireflies || 'off', language: payload.language, recipient: recip, label: label },
          opts && opts.openEmail);
        if (r.time_warning) toast(r.time_warning, true);
        else if (payload.add_fireflies && r.fireflies !== 'on') toast('Meeting created, but ' + firefliesText(r.fireflies || 'not invited: no answer from the server'), true);
        else toast(label + ' meeting created.');
      } else {
        showPending(label, r.message || 'The gateway did not return a join link.');
        toast('Booked, but no link came back.', true);
      }
      mTitle.value = ''; mWhen.value = ''; mFor.value = ''; mFireflies.checked = false; mForPick = null;
      clear(mForSugg); invited = []; drawInvited(); drawTzNote(); drawWho(); refresh();
      run();
    } catch (e) {
      // Refused: nothing was booked, so nothing to keep. Timed out: the server
      // may still be creating it (and writes its own row), so a second row
      // here would offer "Issue the link" for a meeting that already exists.
      if (e.refused || e.timedOut) {
        toast(e.message, true);
        if (e.timedOut) run();
        return;
      }
      try {
        await supaInsert('crm_meetings', {
          title:        payload.title,
          start_utc:    payload.start_utc,
          duration_min: payload.duration_min,
          tz:           payload.tz,
          to_people:    payload.to_people,
          provider:     payload.provider,
          status:       'pending'
        });
        showPending(label, e.message);
        toast('Saved without a link \u2014 ' + e.message, true);
        mTitle.value = ''; mWhen.value = ''; mFireflies.checked = false; invited = []; drawInvited(); drawTzNote(); refresh();
        run();
      } catch (e2) {
        toast(e2.message, true);
      }
    } finally {
      bookBtn.disabled = false; linkBtn.disabled = false; emailBtn.disabled = false;
      pressed.textContent = pressedLabel;
    }
  }

  function buildGcalUrl(title, startIso, minutes, joinUrl) {
    const s = new Date(startIso);
    if (isNaN(s.getTime())) return '';
    const e = new Date(s.getTime() + (Number(minutes) || 30) * 60000);
    const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE'
      + '&text=' + encodeURIComponent(title || 'Meeting')
      + '&dates=' + z(s) + '/' + z(e)
      + '&details=' + encodeURIComponent('Join: ' + (joinUrl || ''))
      + '&location=' + encodeURIComponent(joinUrl || '');
  }

  function showLink(label, url, passcode, message, invited, calUrl, meta, autoEmail) {
    clear(issued);
    issued.appendChild(el('div', { class: 'callout good', style: 'margin-top:14px' },
      el('span', { class: 'callout-k' }, label),
      el('span', { class: 'callout-v', style: 'word-break:break-all' }, url)));
    const ffLine = el('span', null, firefliesText(meta && meta.fireflies));
    if (meta && meta.start_utc) {
      issued.appendChild(el('p', { style: 'margin:6px 0 0;font-size:13px;color:var(--ink-2)' },
        'Starts ' + fmtInZone(meta.start_utc, meta.tz) + '  \u00B7  ', ffLine));
    }
    if (passcode) {
      issued.appendChild(el('p', { style: 'margin:6px 0 0;font-size:13px;color:var(--ink-2)' },
        'Passcode ' + passcode));
    }
    issued.appendChild(el('div', { class: 'acts' },
      el('button', { class: 'btn btn-sm', onclick: () => copy(url, 'Link') }, 'Copy the link'),
      el('button', { class: 'btn btn-sm btn-quiet',
        onclick: () => openExternal(url) }, 'Open it'),
      calUrl ? el('button', { class: 'btn btn-sm', style: 'background:#1a73e8;border-color:#1a73e8;color:#fff',
        onclick: () => openExternal(calUrl) }, 'Add to Google Calendar') : null));

    // 8 Dec 2026: the suggested invitation is written here from the form's real values and the issued link,
    // addressed to the chosen recipient, in the chosen language. It is only a draft: nothing is sent until the
    // person presses Send below. When the server already emailed the invitation (invited), its text is shown as sent.
    const recip = (meta && meta.recipient) || { name: '', email: '' };
    const suggest = (name) => meetingInvitation({ lang: (meta && meta.language) || 'en', name: name,
      title: meta && meta.title, startUtc: meta && meta.start_utc, tz: meta && meta.tz, minutes: meta && meta.duration_min,
      platform: label, url: url, passcode: passcode });
    const suggested = suggest(recip.name || recip.email);
    let draftBox = null;
    if (message || !invited) {
      issued.appendChild(el('div', { class: 'mtg-draft-head' },
        el('span', { class: 'mtg-k' }, invited ? 'Sent to ' + invited : 'Suggested invitation'),
        invited ? null : el('span', { class: 'mtg-draft-note' }, 'Review and edit it. Nothing is sent until you press Send.')));
      draftBox = el('textarea', { class: 'mtg-draft', 'aria-label': 'Invitation message', spellcheck: 'true' });
      draftBox.value = invited && message ? message : suggested.body;
      issued.appendChild(draftBox);
      issued.appendChild(el('div', { class: 'acts' },
        el('button', { class: 'btn btn-sm', onclick: () => copy(draftBox.value, 'Message') },
          'Copy the message'),
        el('button', { class: 'btn btn-sm btn-quiet',
          onclick: () => { draftBox.value = invited && message ? message : suggest(currentName()).body; lastGreeting = ''; toast('Back to the suggested text.'); } }, 'Reset')));
    }
    // The name the greeting uses: the first To recipient once the email panel has one, otherwise the chosen recipient.
    let currentName = () => recip.name || recip.email;
    let lastGreeting = '';

    if (meta && meta.meeting_id) {
      const contactNames = {};
      const nameToEmail = {};
      const book = [];
      const learn = (r) => {
        if (!r || !r.email) return;
        const em = String(r.email).toLowerCase().trim();
        if (!book.some((b) => b.email === em)) book.push({ email: em, name: r.name || '' });
        if (r.name) {
          contactNames[em] = r.name;
          nameToEmail[String(r.name).toLowerCase().replace(/\s+/g, ' ').trim()] = em;
        }
      };
      readRows('contacts_app', 'select=email,name&email=not.is.null&order=name.asc&limit=800', 'contacts.emails', {})
        .then((rows) => { (rows || []).forEach(learn); })
        .catch(() => {});

      const wrap = el('div', { class: 'mtg-send-wrap' });
      const panel = el('div', { class: 'mtg-sec mtg-send', style: 'display:none' },
        el('header', { class: 'mtg-sec-h' }, el('span', { class: 'mtg-sec-n', 'aria-hidden': 'true' }, '\u2709'),
          el('div', null, el('h3', null, 'Send the invitation'), el('p', null, 'Check the recipients and subject. The message is the one above.'))));
      const toggle = el('button', { class: 'btn btn-sm', onclick: () => {
        panel.style.display = (panel.style.display === 'none') ? '' : 'none';
        toggle.style.display = panel.style.display === 'none' ? '' : 'none';
      } }, '\u2709 Send an email');
      wrap.appendChild(toggle);
      if (autoEmail) toggle.style.display = 'none';
      wrap.appendChild(panel);
      issued.appendChild(wrap);
      if (autoEmail) { panel.style.display = ''; setTimeout(() => { try { wrap.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {} }, 60); }

      const field = (ph) => {
        const input = el('input', { class: 'search', placeholder: ph, style: 'margin:0', autocomplete: 'off' });
        const sugg = el('div', { class: 'chips', style: 'margin:6px 0 0' });
        let t = null, seq = 0;
        const current = () => {
          const v = input.value;
          const cut = Math.max(v.lastIndexOf(','), v.lastIndexOf(';'), v.lastIndexOf('\n'));
          return { head: v.slice(0, cut + 1), term: v.slice(cut + 1).trim() };
        };
        const pick = (email) => {
          const { head } = current();
          input.value = (head ? head.replace(/\s*$/, ' ') : '') + email + ', ';
          clear(sugg); input.focus();
          input.dispatchEvent(new Event('change'));
        };
        const draw = (term, extra) => {
          clear(sugg);
          if (!term) return;
          const q = term.toLowerCase();
          const already = input.value.toLowerCase();
          const hits = [];
          for (const c of book.concat(extra || [])) {
            if (hits.length >= 6) break;
            if (!c.email || hits.some((h) => h.email === c.email)) continue;
            if (already.includes(c.email + ',')) continue;
            if (c.email.includes(q) || String(c.name || '').toLowerCase().includes(q)) hits.push(c);
          }
          for (const c of hits) {
            sugg.appendChild(el('button', { class: 'chip', type: 'button',
              onclick: () => pick(c.email) },
              c.email + (c.name ? '  \u00B7  ' + c.name : '')));
          }
        };
        const suggest = () => {
          const { term } = current();
          draw(term);
          clearTimeout(t);
          if (term.length < 2 || DEMO) return;
          const mine = ++seq;
          t = setTimeout(async () => {
            try {
              const k = lk(term);
              const rows = await readRows('contacts_app',
                'select=email,name&email=not.is.null&limit=8&or=(name.ilike.' + k + ',email.ilike.' + k + ',company.ilike.' + k + ')',
                'contacts.search', { q: term, filter: 'all' });
              (rows || []).forEach(learn);
              if (mine === seq) draw(current().term);
            } catch (_) { /* suggestions are a convenience; typing still works */ }
          }, 250);
        };
        input.addEventListener('input', suggest);
        input.addEventListener('focus', suggest);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && sugg.firstChild) { e.preventDefault(); sugg.firstChild.click(); }
          else if (e.key === 'Escape') clear(sugg);
        });
        input.sugg = sugg;
        return input;
      };
      const toI = field('To \u2014 names or emails, comma-separated');
      const ccI = field('CC (optional)');
      const bccI = field('BCC (optional)');
      if (invited) toI.value = invited + ', ';
      else if (recip.email) { toI.value = recip.email + ', '; if (recip.name) learn({ email: recip.email, name: recip.name }); }
      const subjI = el('input', { class: 'search', style: 'margin:0', value: suggested.subject });
      const lbl = (t, n) => el('div', null,
        el('label', { class: 'field mtg-field', style: 'margin:8px 0 6px' }, el('span', null, t), n), n.sugg || null);
      const resolveList = (s) => {
        const emails = [], unresolved = [], seen = {};
        for (const raw of String(s || '').split(/[,;\n]+/)) {
          const e = raw.trim();
          if (!e) continue;
          if (/.+@.+\..+/.test(e)) {
            const em = e.toLowerCase();
            if (!seen[em]) { seen[em] = 1; emails.push(em); }
          } else {
            const hit = nameToEmail[e.toLowerCase().replace(/\s+/g, ' ').trim()];
            if (hit) { if (!seen[hit]) { seen[hit] = 1; emails.push(hit); } }
            else unresolved.push(e);
          }
        }
        return { emails, unresolved };
      };
      const parse = (s) => resolveList(s).emails;

      // The first To recipient's name: from the contact book, else the chosen recipient, else the address itself.
      const toName = () => {
        const first = (parse(toI.value)[0] || '').toLowerCase();
        if (!first) return recip.name || recip.email || '';
        return contactNames[first] || (recip.email === first && recip.name) || first;
      };
      currentName = toName;
      const firstName = () => firstNameOf(toName());
      // The greeting follows the To field while the person has not rewritten it themselves.
      const personalise = () => {
        if (!draftBox || invited) return;
        const lines = draftBox.value.split('\n');
        const opener = (lines[0] || '').trim();
        const auto = /^(Dear\b.*|Bonjour\b.*|Madame, Monsieur),$/.test(opener);
        if (!auto || (lastGreeting && opener !== lastGreeting && opener !== inviteGreeting((meta && meta.language) || 'en', recip.name || recip.email))) return;
        lines[0] = inviteGreeting((meta && meta.language) || 'en', toName());
        lastGreeting = lines[0];
        draftBox.value = lines.join('\n');
      };
      toI.addEventListener('change', personalise);
      toI.addEventListener('blur', personalise);

      panel.appendChild(lbl('To', toI));
      panel.appendChild(lbl('CC', ccI));
      panel.appendChild(lbl('BCC', bccI));
      panel.appendChild(lbl('Subject', subjI));
      const ffNote = el('div', { style: 'font-size:12px;color:var(--ink-3);margin:10px 0 0' });
      const ff = firefliesBox('mtg-email-fireflies');
      const drawFf = () => {
        const on = meta.fireflies === 'on';
        ff.label.style.display = on ? 'none' : 'flex';
        ffNote.textContent = on ? 'Fireflies: on \u2014 already invited to this meeting.' : '';
        ffLine.textContent = firefliesText(meta.fireflies);
      };
      drawFf();
      panel.appendChild(ff.label);
      panel.appendChild(ffNote);
      panel.appendChild(el('div', { style: 'font-size:12px;color:var(--ink-3);margin:10px 0 2px' },
        draftBox ? 'The message above is what will be sent \u2014 edit it there before sending.'
                 : 'A short invitation will be sent.'));
      panel.appendChild(el('div', { style: 'font-size:12px;color:var(--ink-3);margin:0 0 4px' },
        '\uD83D\uDCC5 A calendar invite (.ics) is attached, so it lands in their calendar.'));

      const sendNow = el('button', { class: 'btn mtg-act-mail', style: 'border-radius:10px;font-weight:600' }, sendFromLabel());
      sendNow.onclick = async () => {
        const toR = resolveList(toI.value), ccR = resolveList(ccI.value), bccR = resolveList(bccI.value);
        const to = toR.emails, cc = ccR.emails, bcc = bccR.emails;
        const unresolved = toR.unresolved.concat(ccR.unresolved, bccR.unresolved);
        if (unresolved.length) {
          toast('No email found for: ' + unresolved.join(', ') + '. Pick them from the suggestions or type their address.', true);
          return;
        }
        if (!to.length && !cc.length && !bcc.length) { toast('Add at least one recipient.', true); return; }
        personalise();
        sendNow.disabled = true; sendNow.textContent = 'Sending\u2026';
        try {
          const r = await createMeeting({
            meeting_id: String(meta.meeting_id), provider: meta.provider,
            title: meta.title, start_utc: meta.start_utc, duration_min: meta.duration_min, tz: meta.tz,
            to_people: to.map((e) => ({ email: e })), cc: cc, bcc: bcc,
            invitee_name: firstName(),
            subject: subjI.value, body: draftBox ? draftBox.value : (message || ''),
            attach_ics: true, send_invitations: true,
            add_fireflies: ff.box.checked === true
          }) || {};
          const askedFf = ff.box.checked;
          if (r.fireflies) meta.fireflies = r.fireflies === 'on' ? 'on' : meta.fireflies;
          ff.box.checked = false; drawFf();
          if (askedFf && r.fireflies !== 'on') toast('Sent, but ' + firefliesText(r.fireflies || 'not invited: no answer from the server'), true);
          for (const e of to.concat(cc, bcc)) { try { await supaInsert('contacts', { email: e }); } catch (_) {} }
          if (r.emailed === false && r.email_status) {
            toast('Meeting saved, but the email did not send: ' + r.email_status, true);
            sendNow.disabled = false; sendNow.textContent = sendFromLabel();
          } else if (askedFf && r.fireflies !== 'on') {
            panel.style.display = 'none'; toggle.style.display = '';
          } else {
            toast('Sent, with the calendar invite attached.');
            panel.style.display = 'none'; toggle.style.display = '';
          }
        } catch (err) { toast(err.message, true); sendNow.disabled = false; sendNow.textContent = sendFromLabel(); }
      };
      panel.appendChild(el('div', { class: 'acts', style: 'margin-top:12px' }, sendNow));
    }
  }

  function showPending(label, why) {
    clear(issued);
    issued.appendChild(el('div', { class: 'callout signal', style: 'margin-top:14px' },
      el('span', { class: 'callout-k' }, 'No link yet'),
      el('span', { class: 'callout-v' },
        'The meeting is in the diary, but ' + label + ' did not issue a link. ' + (why || ''))));
  }

  // 8 Dec 2026: the form as three sections (details, setup, participants) beside a live summary of the meeting.
  // Same inputs, same values, same two actions.
  const lbl = (t, n, hint) => el('label', { class: 'field mtg-field' }, el('span', null, t), n, hint ? el('small', { class: 'mtg-hint' }, hint) : null);
  const grp = (t, n) => el('div', { class: 'field mtg-field', role: 'group', 'aria-label': t }, el('span', null, t), n);
  const section = (n, title, sub, ...kids) => el('section', { class: 'mtg-sec', 'aria-label': title },
    el('header', { class: 'mtg-sec-h' }, el('span', { class: 'mtg-sec-n', 'aria-hidden': 'true' }, n),
      el('div', null, el('h3', null, title), el('p', null, sub))), ...kids);

  mTitle.placeholder = 'e.g. TMS review with Pictet';
  const durChips = el('div', { class: 'mtg-quick', role: 'group', 'aria-label': 'Common lengths' });
  for (const n of [15, 30, 45, 60, 90]) durChips.appendChild(el('button', { type: 'button', class: 'mtg-q', 'data-v': String(n),
    onclick: () => { mMins.value = String(n); refresh(); } }, n + ' min'));
  const tzChips = el('div', { class: 'mtg-quick', role: 'group', 'aria-label': 'Team time zones' });
  for (const [z, name] of TEAM_ZONES) if (isZoomTimezone(z)) tzChips.appendChild(el('button', { type: 'button', class: 'mtg-q', 'data-v': z,
    onclick: () => { mTz.value = z; mTz.dispatchEvent(new Event('change')); } }, name));
  mTzNote.removeAttribute('style'); mTzNote.className = 'mtg-tznote';

  const sum = el('aside', { class: 'mtg-sum', 'aria-label': 'Meeting summary', 'aria-live': 'polite' });
  function refresh() {
    for (const b of durChips.children) b.classList.toggle('on', b.dataset.v === String(Number(mMins.value) || ''));
    for (const b of tzChips.children) b.classList.toggle('on', b.dataset.v === mTz.value);
    clear(sum);
    const tz = mTz.value || 'UTC';
    const iso = mWhen.value ? zonedTimeToUtc(mWhen.value, tz) : '';
    const okWhen = iso && !isNaN(new Date(iso).getTime());
    const row = (k, v, muted) => el('div', { class: 'mtg-sum-row' + (muted ? ' muted' : '') }, el('dt', null, k), el('dd', null, v));
    const who = mForPick ? mForPick.name : mFor.value.trim();
    const note = teamZonesNote(mWhen.value, tz);
    sum.append(el('div', { class: 'mtg-k' }, 'Summary'),
      el('h4', { class: 'mtg-sum-t' + (mTitle.value.trim() ? '' : ' muted') }, mTitle.value.trim() || 'Untitled meeting'),
      el('dl', null,
        row('When', okWhen ? fmtInZone(iso, tz).replace(/ \(.*\)$/, '') : 'Pick a date and time', !okWhen),
        row('Time zone', zoneShortName(tz) + ' · ' + utcOffsetLabel(okWhen ? iso : undefined, tz)),
        okWhen && note.line ? row('Team clocks', note.line) : null,
        row('Length', (Number(mMins.value) || 30) + ' minutes'),
        row('Platform', providerLabel(mProv.value)),
        row('Language', (MEETING_LANGUAGES.find(l => l[0] === mLang.value) || ['', 'English'])[1]),
        row('Notetaker', mFireflies.checked ? 'Fireflies joins' : 'None'),
        row('To', who || 'No recipient yet', !who),
        who ? row('Greeting', inviteGreeting(mLang.value || 'en', (mForPick && (mForPick.name || mForPick.email)) || who)) : null));
  }
  for (const n of [mTitle, mWhen, mMins]) { n.addEventListener('input', refresh); n.addEventListener('change', refresh); }
  for (const n of [mTz, mProv, mLang, mFireflies]) n.addEventListener('change', () => { refresh(); drawWho(); });

  linkBtn.className = 'btn btn-quiet mtg-act-link';
  emailBtn.className = 'btn mtg-act-mail';
  emailBtn.textContent = 'Send an email';
  const form = el('div', { class: 'mtg-form' },
    el('div', { class: 'mtg-main' },
      section('1', 'Meeting details', 'What it is about and when it starts.',
        lbl('Title', mTitle),
        el('div', { class: 'mtg-row' },
          lbl('Date and time', mWhen),
          el('div', { class: 'field mtg-field' }, el('span', null, 'Duration'),
            el('div', { class: 'mtg-dur' }, mMins, el('span', { class: 'mtg-unit' }, 'min')), durChips))),
      section('2', 'Meeting setup', 'Where it happens and how the invitation reads.',
        el('div', { class: 'field mtg-field' }, el('span', null, 'Time zone'), tzChips, mTz, mTzNote),
        grp('Platform', segmented(mProv, 'Platform', MEETING_PROVIDERS.map(([v, l]) => [v, l]))),
        grp('Invitation language', segmented(mLang, 'Invitation language', MEETING_LANGUAGES.map(([v, l]) => [v, l]))),
        mFirefliesLbl),
      section('3', 'Participants', 'Who the invitation is addressed to.',
        lbl('Address the message to', mFor, 'Pick someone from the contact book, or type an external name or email address.'),
        mForSugg, mForCard),
      el('div', { class: 'mtg-actions' },
        el('div', { class: 'mtg-act' }, linkBtn, el('small', null, 'Creates the meeting link. No email is sent.')),
        el('div', { class: 'mtg-act' }, emailBtn, el('small', null, 'Creates the link and opens a personalised invitation for you to review, edit and send.'))),
      issued),
    sum);
  body.appendChild(form);
  if (prefillFor) { mFor.value = prefillFor; nameLookup(); }
  drawWho(); refresh();

  const out = el('div');
  body.appendChild(out);

  function people(m) {
    let p = m.to_people;
    if (typeof p === 'string') { try { p = JSON.parse(p); } catch (_) { p = []; } }
    if (!Array.isArray(p)) return '';
    return p.map(x => (x && (x.name || x.email)) || x).filter(Boolean).join(', ');
  }

  function run() {
    form.style.display = filter === 'new' ? '' : 'none';
    out.style.display  = filter === 'new' ? 'none' : '';
    if (filter === 'new') { clear(out); return; }

    busy(out);

    let sel = 'select=*&order=start_utc.desc&limit=200';
    if (filter === 'live')          sel += '&status=eq.scheduled&start_utc=gte.' + new Date(Date.now() - 36e5).toISOString();
    else if (filter !== 'all')      sel += '&status=eq.' + filter;

    fill(out, () => readRows('crm_meetings', sel, 'zoom.upcoming', {}), (rows) => {
      if (!rows.length) {
        return out.appendChild(empty(
          filter === 'pending' ? 'Nothing waiting'
            : filter === 'cancelled' ? 'Nothing cancelled' : 'Nothing booked',
          filter === 'live'
            ? 'Meetings already scheduled and still ahead of you appear here. '
              + 'Press Schedule a meeting to book one.'
            : 'Meetings booked from Telegram or from here land in this list.'));
      }
      // 6 Dec 2026: compact boxes in a grid (compactBox); the same details and the same actions as before.
      const grid = el('div', { class: 'cbox-grid' });
      out.appendChild(grid);
      const ccOf = (m) => { let p = m.cc_people; if (typeof p === 'string') { try { p = JSON.parse(p); } catch (_) { p = []; } }
        return Array.isArray(p) ? p.map(x => (x && (x.name || x.email)) || x).filter(Boolean).join(', ') : ''; };
      for (const m of rows) {
        const past = m.start_utc && new Date(m.start_utc) < new Date();
        const st = String(m.status || '').toLowerCase();
        const stLabel = { scheduled: past ? 'Held' : 'Scheduled', pending: 'Not issued yet', cancelled: 'Cancelled' }[st] || (st || 'Unknown');
        grid.appendChild(compactBox({
          tone: st === 'cancelled' ? '' : st === 'pending' ? 'signal' : past ? '' : 'good',
          attrs: { 'data-meeting': String(m.id) },
          title: m.title || 'Meeting',
          sub: m.start_utc ? fmtInZone(m.start_utc, m.tz) : 'No time set',
          pills: [[stLabel, st === 'scheduled' && !past ? 'good' : st === 'pending' ? 'signal' : ''],
            m.provider ? [providerLabel(m.provider), 'accent'] : null, m.fireflies === true ? ['Fireflies notes', ''] : null],
          lines: [
            ['With', people(m) || null],
            ['Copy to', ccOf(m) || null],
            ['Length', m.duration_min ? m.duration_min + ' min' : null],
            ['Time zone', m.tz ? timezoneLabel(m.tz, m.start_utc) : null],
            ['Join', m.meet_url ? cutWords(m.meet_url.replace(/^https?:\/\//, ''), 42) : null],
            ['Passcode', m.passcode || null],
            ['Reminder', m.reminder_sent_at ? 'Sent ' + fmtDate(m.reminder_sent_at) : null]
          ],
          actions: [
            m.meet_url ? { label: 'Join the meeting', primary: true,
              run: () => openExternal(m.meet_url) } : null,
            m.meet_url ? { label: 'Copy the link', run: () => copy(m.meet_url, 'Link') } : null,
            m.invitation_body ? { label: 'Invitation',
              run: () => invitationSheet(Object.assign({}, m, { to_csv_display: people(m) })) } : null,
            st !== 'cancelled' ? { label: 'Cancel it',
              run: async () => {
                const label = providerLabel(m.provider) || 'the meeting';
                if (!confirm('Cancel this meeting? It is removed from ' + label
                  + ' as well, so the join link stops working.')) return;
                toast('Cancelling\u2026');
                try {
                  const r = await createMeeting({ action: 'cancel', meeting_id: String(m.id) }) || {};
                  toast(r.ok ? 'Cancelled.'
                             : (r.message || 'Cancelled here, but the platform refused.'),
                        !r.ok);
                  run();
                } catch (e) { toast(e.message, true); run(); }
              } } : null,
            st !== 'cancelled' && (st === 'pending' || !m.meet_url) ? { label: 'Issue the link', primary: true,
              run: () => {
                const label = providerLabel(m.provider) || 'the meeting';
                const ff = firefliesBox('mtg-issue-fireflies');
                const go = el('button', { class: 'btn btn-sm', onclick: async () => {
                  closeSheet();
                  toast('Creating\u2026');
                  try {
                    const r = await createMeeting({
                      meeting_id: String(m.id), provider: m.provider || meetingProvider,
                      title: m.title, start_utc: m.start_utc,
                      duration_min: m.duration_min, tz: m.tz,
                      to_people: m.to_people || [],
                      add_fireflies: ff.box.checked === true }) || {};
                    const url = r.join_url || r.meet_url || r.url;
                    if (url && ff.box.checked && r.fireflies !== 'on') {
                      toast('Created, but ' + firefliesText(r.fireflies || 'not invited: no answer from the server'), true);
                    } else {
                      toast(url ? 'Created. The invitation is on its way.'
                                : 'Booked, but no link came back.', !url);
                    }
                    run();
                  } catch (e) { toast(e.message, true); }
                } }, 'Create and send');
                sheet('Issue the link', [
                  el('p', { style: 'margin:0 0 10px;font-size:14px' },
                    'Create ' + label + ' and email the invitation to everyone on it?'),
                  ff.label
                ], [
                  el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Cancel'),
                  go
                ]);
              } } : null
          ].filter(Boolean)
        }));
      }
      out.appendChild(el('p', { class: 'mono',
        style: 'color:var(--ink-3);font-size:12px;margin-top:18px' }, 'Showing ' + rows.length));
    });
  }
  run();
};

RENDER.docs = function (body) {
  clear(body);

  let picked = null;

  const input = el('input', { type: 'file', id: 'doc-file',
    accept: '.pdf,.pptx,.ppt,.docx,.doc,.xlsx,.xls,.png,.jpg,.jpeg' });
  const drop = upZone('doc-file', input, 'Add a document',
    'Drop a deck or report here, or click to choose one. Up to 50 MB.');

  const chosen = el('div');
  const title = el('input', { class: 'search', placeholder: 'Title, e.g. Taranis Market Sentiment' });
  const kind = el('select', { class: 'search' });
  for (const [v, l] of [['tms', 'TMS presentation'], ['gdn', 'GDN monthly report'],
                        ['deck', 'Pitch deck'], ['note', 'Weekly note'], ['other', 'Other']])
    kind.appendChild(el('option', { value: v }, l));
  const period = el('input', { class: 'search', type: 'month' });
  const version = el('input', { class: 'search', placeholder: 'Version, e.g. v15' });
  const current = el('input', { type: 'checkbox', id: 'doc-current', checked: 'checked' });
  const replace = el('input', { type: 'checkbox', id: 'doc-replace' });
  const send = el('button', { class: 'btn' }, 'Upload and announce');
  const prog = el('div', { class: 'bar' }, el('i'));
  prog.style.display = 'none';

  // 6 Dec 2026: one compact upload form (drop zone beside the fields on a wide screen), then the library as tiles.
  const fld = (label, node) => el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, label), node);
  body.append(el('section', { class: 'card doc-upload' },
    el('h3', { class: 'doc-h' }, 'Add a document'),
    el('div', { class: 'doc-up-grid' },
      el('div', { class: 'doc-drop' }, drop, chosen),
      el('div', { class: 'doc-fields' },
        fld('Document title', title), fld('Category', kind), fld('Document date', period), fld('Version', version),
        el('div', { class: 'doc-opts' },
          el('label', { class: 'doc-check' }, current, 'Make this the current version'),
          el('label', { class: 'doc-check' }, replace, 'Replace what is there')),
        el('div', { class: 'doc-send' }, send))),
    prog));

  function show(f) {
    picked = f;
    clear(chosen);
    if (!f) return;
    chosen.appendChild(el('div', { class: 'picked' },
      el('span', { class: 'nm' }, f.name),
      el('span', { class: 'sz' }, (f.size / 1048576).toFixed(1) + ' MB')));
    if (!title.value) title.value = f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
  }
  input.addEventListener('change', () => show(input.files[0]));
  ['dragenter', 'dragover'].forEach(ev =>
    drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev =>
    drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => {
    if (e.dataTransfer.files && e.dataTransfer.files[0]) show(e.dataTransfer.files[0]);
  });

  send.addEventListener('click', async () => {
    if (!picked) return toast('Choose a file first.', true);
    if (!title.value.trim()) return toast('Give it a title.', true);
    if (picked.size > 50 * 1048576) return toast('That is over 50 MB. Ask for the limit to be raised.', true);
    if (DEMO) return toast('Sample data — connect Supabase to upload for real.', true);

    // The form stays editable during the upload, so everything is read once
    // here: changing the type or ticking Current mid-upload must not file the
    // document under different details from the path it was stored at.
    const safe = picked.name.replace(/[^A-Za-z0-9._-]+/g, '-');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    const label = version.value.trim();
    const docKey = kind.value, docTitle = title.value.trim(), makeCurrent = !!current.checked;
    const month = period.value || localDay().slice(0, 7);
    const path = docKey + '/' + month + '/' + (storageSafe(label) || stamp) + '-' + safe;
    const file = picked, overwrite = replace.checked;

    send.disabled = true; send.textContent = 'Uploading…';
    prog.style.display = 'block';
    try {
      await uploadToStorage(file, path, (pc) => { prog.firstChild.style.width = pc + '%'; },
        overwrite);
      send.textContent = 'Filing…';
      const pub = CFG.supabaseUrl + '/storage/v1/object/public/documents/' + storageUrlPath(path);
      const row = {
        doc_key:       docKey,
        title:         docTitle,
        version_label: label || null,
        period_date:   month + '-01',
        storage_path:  path,
        public_url:    pub,
        is_current:    makeCurrent
      };
      try {
        if (makeCurrent) {
          await supaPatch('documents', 'doc_key=eq.' + encodeURIComponent(docKey)
            + '&is_current=is.true', { is_current: false });
        }
        await supaInsert('documents', row);
      } catch (err) {
        if (err.message === 'NO_SUPABASE') throw err;
        await callGateway('docs.upload', {
          storage_path: path,
          doc_key: docKey,
          title: docTitle,
          version_label: label || null,
          period_date: row.period_date,
          make_current: makeCurrent
        });
      }
      toast('Uploaded. The team has been told.');
      go('docs');
    } catch (e) {
      toast(e.message, true);
    } finally {
      send.disabled = false; send.textContent = 'Upload and announce';
      prog.style.display = 'none'; prog.firstChild.style.width = '0';
    }
  });

  const list = el('div', { style: 'margin-top:20px' });
  body.appendChild(el('h3', { class: 'doc-h', style: 'margin-top:22px' }, 'Library'));
  body.appendChild(list);
  list.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px' }, 'Loading…'));

  // The library (6 Dec 2026): one tile per document (its current version, else its newest), with its earlier versions
  // listed inside the tile. Every document is still listed and opens as before; nothing in storage changes.
  const KIND_LABEL = { tms: 'TMS presentation', gdn: 'GDN monthly report', deck: 'Pitch deck', note: 'Weekly note', other: 'Other' };
  fill(list, () => readRows('documents',
      'select=doc_key,title,version_label,period_date,public_url,is_current,uploaded_at&order=uploaded_at.desc&limit=200',
      'docs.list', {}), (rows) => {
    if (!rows.length) return list.appendChild(empty('The archive is empty', 'Whatever you upload above appears here.'));
    // A document is its category plus its title; the "other" category keeps each title apart.
    const famKey = (x) => (x.doc_key || 'other') + '|' + (x.doc_key === 'other' ? String(x.title || '').toLowerCase().trim() : '');
    const fams = new Map();
    for (const x of rows) { const k = famKey(x); if (!fams.has(k)) fams.set(k, []); fams.get(k).push(x); }
    const grid = el('div', { class: 'cbox-grid' });
    list.appendChild(grid);
    for (const [, xs] of fams) {
      const lead = xs.find(x => x.is_current) || xs[0];
      const prev = xs.filter(x => x !== lead);
      const box = compactBox({
        tone: lead.is_current ? 'good' : '',
        title: lead.title,
        pills: [[KIND_LABEL[lead.doc_key] || lead.doc_key || 'Document', 'accent'], lead.is_current ? ['Current', 'good'] : ['Previous', ''],
          lead.version_label ? [lead.version_label, ''] : null],
        lines: [
          ['Document date', lead.month_label || (lead.period_date ? fmtDate(lead.period_date) : null)],
          ['Uploaded', fmtDate(lead.added_on || lead.uploaded_at)],
          ['Versions', xs.length > 1 ? xs.length + ' on file' : null]
        ],
        actions: lead.public_url ? [
          { label: 'View the report', primary: true, run: () => openExternal(lead.public_url) },
          { label: 'Copy the link', run: () => copy(lead.public_url) }
        ] : []
      });
      if (prev.length) {
        const d = el('details', { class: 'doc-prev' }, el('summary', null, 'Previous versions (' + prev.length + ')'));
        for (const x of prev) d.appendChild(el('div', { class: 'doc-prev-row' },
          el('span', null, (x.version_label ? x.version_label + ' · ' : '') + (x.period_date ? fmtDate(x.period_date) : fmtDate(x.uploaded_at))
            + (x.is_current ? ' · current' : '')),
          x.public_url ? el('span', { class: 'doc-prev-acts' },
            el('button', { type: 'button', class: 'cbox-btn', onclick: () => openExternal(x.public_url) }, 'View'),
            el('button', { type: 'button', class: 'cbox-btn', onclick: () => copy(x.public_url) }, 'Copy link')) : null));
        box.appendChild(d);
      }
      grid.appendChild(box);
    }
    list.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px;margin-top:12px' },
      rows.length + ' file' + (rows.length === 1 ? '' : 's') + ' in ' + fams.size + ' document' + (fams.size === 1 ? '' : 's') + '.'));
  });
};

/* ------------------------------------------------------------ To validate */

// A report is the least-trusted source, so what HFN 02 reads out of one waits
// here: mandates (wi_mandates, validation_status pending) and prospects with no
// mandate (report_leads). Confirm sends a mandate into the pipeline, placed by
// the same rescore() rule as every other row; Not an allocator rejects it; Fix
// details corrects the fields and then confirms.
async function validationQueue() {
  // Every pending row, paged (a capped read hid the oldest and made the
  // badge disagree with the exact count).
  const [mandates, leads] = await Promise.all([
    readAllRows('wi_mandates', 'select=*&validation_status=eq.pending&order=id.desc', 'x', {}),
    readAllRows('report_leads', 'select=*&validation_status=eq.pending&order=id.desc', 'x', {})
  ]);
  return { mandates: mandates || [], leads: leads || [] };
}

// The To validate badge: how many are pending, counted, not downloaded.
async function validationCount() {
  try {
    const [a, b] = await Promise.all([
      supaCount('wi_mandates', 'validation_status=eq.pending'),
      supaCount('report_leads', 'validation_status=eq.pending')
    ]);
    return a + b;
  } catch (_) {
    const w = await validationQueue();
    return w.mandates.length + w.leads.length;
  }
}

// A prospect has no mandate row; read it the way rescore() reads one.
function leadAsMandate(l) {
  return { investor_name: l.investor_name, investor_type: l.investor_type,
    investor_country: l.investor_country, intention_summary: l.summary,
    evidence: { signal: l.signal }, strategies: l.strategies, asset_classes: l.asset_classes };
}

// The PDF, opened at the page the passage came from.
function reportPageUrl(url, page) {
  const u = String(url || '').trim();
  if (!u) return '';
  return page ? u.replace(/#.*$/, '') + '#page=' + encodeURIComponent(page) : u;
}

const SUGGEST_LABEL = { matched: 'Matched', uncertain: 'Review', strong_tech: 'Matched', strong: 'Matched', tech: 'Review (technology)',
  hire: 'Review (an allocator\u2019s hire)', low: 'Low fit', needs_data: 'No data available on the platform', rejected: 'Rejected' };

// The To validate sections, strongest first, keyed by rescore()'s verdict.
const VALIDATE_GROUPS = [
  { q: 'matched',    tone: 'good',   open: true, label: 'Strong fit',   note: 'Would be matched: a hedge-fund allocator with a long/short or quant signal.' },
  { q: 'uncertain',  tone: 'signal', open: true, label: 'Worth a look', note: 'Would go to review: technology interest, or an allocator\u2019s hire.' },
  { q: 'low',        tone: 'muted',  label: 'Low fit',      note: 'CTA, macro or market-neutral only.' },
  { q: 'needs_data', tone: 'muted',  label: 'No data available on the platform',   note: 'No long/short, technology, space or emerging-manager signal in what the report said.' },
  { q: 'rejected',   tone: 'bad',    label: 'Rule would reject', note: 'A manager, news, or not a hedge-fund allocator. Confirm still files it as rejected.' }
];

const VALIDATE_PROSPECTS = { tone: 'muted', open: true, label: 'Prospects',
  note: 'Named in a report with no mandate stated.' };
const VALIDATE_OPEN = {};
const VALIDATE_DECIDED = { q: null, tone: 'muted', label: 'Already decided',
  note: 'A person already set the verdict. Keep it to take the row off this list; the rule\u2019s suggestion is shown for reference only.' };

function validationStamp(to) {
  return { validation_status: to, validated_by: (session && session.email) || 'console',
    validated_at: new Date().toISOString() };
}

// What Confirm writes for a mandate: confirmed, and placed by the rule.
function confirmPatch(m) {
  const r = rescore(m);
  return Object.assign(validationStamp('confirmed'),
    { qualification: legacyQual(r.q), new_qualification: r.q, new_fit_score: r.s });
}

function notAllocatorPatch() {
  const why = 'Not an allocator - checked against the report by a person';
  return Object.assign(validationStamp('not_an_allocator'), manualVerdict(),
    { qualification: 'rejected', new_qualification: 'rejected', new_fit_score: 0,
      fit_reason: why, hard_fail_reasons: [why], approved_at: null, approved_by: null });
}

const VALIDATE_FIELDS = [
  ['investor_name',    'Investor'],
  ['investor_type',    'Type'],
  ['investor_city',    'City'],
  ['investor_country', 'Country'],
  ['contact_name',     'Contact'],
  ['intention_summary', 'What they are doing', 'long']
];
const LEAD_FIELDS = [
  ['investor_name',    'Investor'],
  ['investor_type',    'Type'],
  ['investor_city',    'City'],
  ['investor_country', 'Country'],
  ['contact_name',     'Contact'],
  ['summary',          'What the report says', 'long']
];

RENDER.validate = function (body) {
  const out = el('div');
  body.appendChild(out);

  const decide = async (table, row, patch, said) => {
    try {
      // Only a row still pending is changed; if someone else decided it in
      // the meantime nothing is, and saying "Confirmed" would be untrue.
      const changed = await supaPatch(table, 'id=eq.' + encodeURIComponent(row.id)
        + '&validation_status=eq.pending', patch, { returnRows: true });
      if (Array.isArray(changed) && !changed.length) toast('Someone already decided this one. The list is up to date now.', true);
      else toast(said);
      load();
      poll();
    } catch (e) {
      toast(e.message, true);
    }
  };

  function fixDetails(table, row) {
    const fields = table === 'report_leads' ? LEAD_FIELDS : VALIDATE_FIELDS;
    const F = {};
    const FIT = 'width:100%;box-sizing:border-box;min-width:0';
    const rows = fields.map(([key, label, kind]) => {
      const input = kind === 'long'
        ? el('textarea', { class: 'search', rows: '4', style: FIT + ';min-height:92px;resize:vertical;font:inherit;line-height:1.5' })
        : el('input', { class: 'search', type: 'text', style: FIT });
      input.value = row[key] == null ? '' : String(row[key]);
      F[key] = input;
      return el('label', { class: 'field' }, el('span', null, label), input);
    });
    // Short fields two to a row; the description takes the full width.
    const short = rows.slice(0, -1), long = rows[rows.length - 1];
    const grid = [];
    for (let i = 0; i < short.length; i += 2) grid.push(el('div', { class: 'grid2' }, short[i], short[i + 1] || el('div')));
    const save = el('button', { class: 'btn btn-sm' }, 'Save and confirm');
    save.addEventListener('click', async () => {
      const edits = {};
      for (const [key] of fields) {
        const v = F[key].value.trim();
        edits[key] = v === '' ? null : v;
      }
      if (!edits.investor_name) return toast('The investor needs a name.', true);
      const patch = table === 'report_leads'
        ? Object.assign(edits, validationStamp('confirmed'))
        : Object.assign(edits, confirmPatch(Object.assign({}, row, edits)));
      save.setAttribute('disabled', '');
      closeSheet();
      await decide(table, row, patch, 'Corrected and confirmed.');
    });
    sheet('Fix details \u2014 ' + (row.investor_name || 'unnamed'),
      [el('div', { style: 'width:100%' },
        el('p', { style: 'margin:0 0 14px;font-size:13px;color:var(--ink-2);line-height:1.55' },
          'Correct what the report got wrong. Saving confirms it, and the rule places it in the pipeline.'),
        ...grid, long)],
      [save, el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Cancel')]);
  }

  function card(table, row) {
    const isLead = table === 'report_leads';
    const m = isLead ? leadAsMandate(row) : row;
    const ev = isLead ? {} : (() => {
      let x = row.evidence;
      for (let i = 0; i < 2 && typeof x === 'string'; i++) { try { x = JSON.parse(x); } catch (_) { x = {}; } }
      return x && typeof x === 'object' ? x : {};
    })();
    const passage = String((isLead ? row.passage : ev.passage) || '').replace(/\s*\n\s*/g, ' ').trim();
    const page = isLead ? row.source_page : (row.source_page || ev.page);
    const pdf = reportPageUrl(isLead ? row.report_url : row.view_article_url, page);
    const from = isLead ? 'Report' : (ev.from_report || 'Report');
    const r = rescore(m);
    // A verdict a person already set (schema 11) is shown as theirs, not the rule's.
    const decided = !isLead && row.verdict_source === 'manual';
    const handVerdict = BAND_LABEL[bandOf(row)] || bandOf(row);
    const suggest = isLead ? 'Prospect \u2014 no mandate stated'
      : (SUGGEST_LABEL[r.q] || r.q) + (r.s === null ? '' : '  \u00B7  ' + num(r.s));
    const where = [row.investor_city, row.investor_country].filter(Boolean).join(', ');

    const actions = decided ? [
      // Keeps the person's verdict: only the validation stamp is written.
      { label: 'Keep as ' + handVerdict, primary: true, run: () => decide(table, row,
          validationStamp('confirmed'), 'Kept as ' + handVerdict + ' \u2014 it leaves this list.') }
    ] : [
      { label: 'Confirm', primary: true, run: () => decide(table, row,
          isLead ? validationStamp('confirmed') : confirmPatch(row),
          isLead ? 'Confirmed as a prospect.' : 'Confirmed \u2014 it is in the pipeline as ' + (SUGGEST_LABEL[r.q] || r.q).toLowerCase() + '.') },
      { label: 'Not an allocator', run: () => {
          if (!confirm('Mark ' + (row.investor_name || 'this') + ' as not an allocator? It is rejected and leaves this list.')) return;
          decide(table, row, isLead ? validationStamp('not_an_allocator') : notAllocatorPatch(), 'Marked as not an allocator.');
        } },
      { label: 'Fix details', run: () => fixDetails(table, row) }
    ];
    if (decided) actions.push({ label: 'Fix details', run: () => fixDetails(table, row) });
    if (pdf) actions.push({ label: 'Open the PDF' + (page ? '  \u00B7  p.' + page : ''),
      run: () => openExternal(pdf) });

    // The Opportunities card. A row still waiting is drawn with the verdict the
    // rule suggests (a display copy; nothing is written); a row a person already
    // ruled on is drawn with that verdict.
    const shown = decided ? row
      : Object.assign({}, m, { new_qualification: r.q, new_fit_score: r.s,
          qualification: legacyQual(r.q), id: row.id });
    const kv = (k, v) => v ? el('div', { class: 'vcard-kv' }, el('span', null, k), el('b', null, v)) : null;
    const extra = el('div', { class: 'vcard-x' },
      el('div', { class: 'vcard-tags' },
        el('span', { class: 'vcard-tag' }, isLead ? 'Prospect' : 'Mandate'),
        el('span', { class: 'vcard-tag' }, from + (page ? ', p.' + page : '')),
        el('span', { class: 'vcard-who' }, [row.investor_type || 'type not stated', where || 'geography not stated'].join('  \u00B7  '))),
      passage ? el('blockquote', { class: 'vcard-q' },
        el('span', null, 'In the report'),
        '\u201C' + (passage.length > 480 ? passage.slice(0, 480) + '\u2026' : passage) + '\u201D') : null,
      el('div', { class: 'vcard-kvs' },
        decided ? kv('decided by hand', handVerdict + (handReason(row) ? ' \u2014 ' + handReason(row) : '')) : null,
        decided ? kv('by', [row.verdict_set_by, row.verdict_set_at ? fmtDate(row.verdict_set_at) : null].filter(Boolean).join(', ')) : null,
        kv(decided ? 'rule alone would say' : 'rule suggests', suggest),
        kv('signal', isLead ? (row.signal || row.summary) : (ev.signal || row.intention_summary)),
        kv('contact', row.contact_name)));

    return matchCard(shown, {
      tone: isLead ? 'signal' : decided ? bandTone(bandOf(row)) : undefined,
      extra: extra,
      actions: actions
    });
  }

  // A section: a header with its count that opens and closes. Whether it is
  // open is remembered for the session, so a decision (which reloads the
  // list) does not fold away the section being worked through.
  function vgroup(g, cards) {
    ensureMatchCss();
    const d = el('details', { class: 'vgroup vgroup-' + g.tone });
    const open = g.label in VALIDATE_OPEN ? VALIDATE_OPEN[g.label] : !!g.open;
    if (open) d.setAttribute('open', '');
    d.addEventListener('toggle', () => { VALIDATE_OPEN[g.label] = d.open; });
    d.append(
      el('summary', null,
        el('span', { class: 'vgroup-chev', 'aria-hidden': 'true' }, '\u25B8'),
        el('span', { class: 'vgroup-t' }, g.label),
        el('span', { class: 'vgroup-n' }, String(cards.length)),
        el('span', { class: 'vgroup-note' }, g.note)),
      el('div', { class: 'matchgrid vgroup-body' }, cards));
    return d;
  }

  function load() {
    busy(out);
    fill(out, validationQueue, (q) => {
      counts.validate = q.mandates.length + q.leads.length;
      paintCounts();
      if (!counts.validate) {
        return out.appendChild(empty('Nothing to validate',
          'Every investor read out of a report has been checked. New ones arrive after HFN 02 reads a report.'));
      }
      out.appendChild(el('div', { class: 'banner' },
        el('b', null, counts.validate + ' waiting. '),
        'Each came out of a report, the least-trusted source. Check the name against the passage, '
        + 'then Confirm (the rule places it in the pipeline), mark it Not an allocator, or Fix the details first.'));
      // Mandates grouped by what the rule suggests (the same rescore() the card
      // shows), strongest first. Display only: what is pending and what Confirm
      // writes are unchanged. An empty group is not shown.
      const groups = VALIDATE_GROUPS.map(g => ({ g: g, rows: [] }));
      const decidedRows = q.mandates.filter(m => m.verdict_source === 'manual');
      for (const m of q.mandates) {
        if (m.verdict_source === 'manual') continue;
        const v = rescore(m).q;
        (groups.find(x => x.g.q === v) || groups[groups.length - 1]).rows.push(m);
      }
      // A row a person already ruled on sits apart, just above Rule would reject.
      groups.splice(groups.length - 1, 0, { g: VALIDATE_DECIDED, rows: decidedRows });
      for (const { g, rows } of groups) {
        if (!rows.length) continue;
        out.appendChild(vgroup(g, rows.map(m => card('wi_mandates', m))));
      }
      if (q.leads.length) {
        out.appendChild(vgroup(VALIDATE_PROSPECTS, q.leads.map(l => card('report_leads', l))));
      }
    });
  }
  load();
};

let hfnRefreshTimer = null;
RENDER.hfn = function (body) {
  clear(body);

  let picked = null;

  const input = el('input', { type: 'file', id: 'hfn-file', accept: '.pdf' });
  const drop = upZone('hfn-file', input, 'File a report',
    'Drop a PDF here, or click to choose one. Up to 50 MB. '
      + 'It is filed under the folder selected above.');

  const folders = el('div', { class: 'chips', style: 'margin-bottom:14px' });
  const fBtn = {};
  for (const [key, label] of HFN_FOLDERS) {
    fBtn[key] = el('button', { class: 'chip',
      onclick: () => { hfnFolder = key; go('hfn'); } }, label);
    folders.appendChild(fBtn[key]);
  }
  body.appendChild(folders);

  const chosen  = el('div');
  const title   = el('input', { class: 'search', placeholder: 'Title, e.g. Hedge Fund Alert — August 2026' });
  const pubName = el('input', { class: 'search', placeholder: 'Publisher, e.g. With Intelligence' });
  const issue   = el('input', { class: 'search', type: 'date' });
  issue.value = localDay();
  const send    = el('button', { class: 'btn' }, 'File it');
  const prog    = el('div', { class: 'bar' }, el('i'));
  prog.style.display = 'none';

  body.append(
    drop, chosen,
    el('div', { class: 'grid2', style: 'margin-top:12px' }, title, pubName),
    el('div', { class: 'grid2', style: 'margin-top:10px' }, issue, send),
    prog);

  function show(f) {
    picked = f;
    clear(chosen);
    if (!f) return;
    chosen.appendChild(el('div', { class: 'picked' },
      el('span', { class: 'nm' }, f.name),
      el('span', { class: 'sz' }, (f.size / 1048576).toFixed(1) + ' MB')));
    if (!title.value) title.value = f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
  }
  input.addEventListener('change', () => show(input.files[0]));
  ['dragenter', 'dragover'].forEach(ev =>
    drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev =>
    drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => {
    if (e.dataTransfer.files && e.dataTransfer.files[0]) show(e.dataTransfer.files[0]);
  });

  send.addEventListener('click', async () => {
    if (!picked) return toast('Choose a file first.', true);
    if (!title.value.trim()) return toast('Give it a title.', true);
    if (picked.size > 50 * 1048576) return toast('That is over 50 MB. Ask for the limit to be raised.', true);
    if (DEMO) return toast('Sample data - connect Supabase to file a newsletter.', true);

    // Read once: clicking another folder chip during the upload changes
    // hfnFolder, and the row must be filed where the PDF was stored.
    const folder = hfnFolder, file = picked;
    const fTitle = title.value.trim(), fPublisher = pubName.value.trim() || null, fIssue = issue.value || null;
    const safe  = picked.name.replace(/[^A-Za-z0-9._-]+/g, '-');
    const when  = issue.value || localDay();
    const stamp = Date.now().toString(36);
    const slug  = (HFN_FOLDERS.find(f => f[0] === folder) || HFN_FOLDERS[0])[2];
    const path  = 'newsletters/' + slug + '/' + when.slice(0, 7)
                + '/' + when + '-' + stamp + '-' + safe;

    send.disabled = true; send.textContent = 'Uploading…';
    prog.style.display = 'block';
    try {
      await uploadToStorage(file, path, (pc) => { prog.firstChild.style.width = pc + '%'; }, false);
      send.textContent = 'Filing…';
      await supaInsert('hf_newsletters', {
        title:        fTitle,
        publisher:    fPublisher,
        issue_date:   fIssue,
        report_type:  folder,
        storage_path: path,
        public_url:   CFG.supabaseUrl + '/storage/v1/object/public/documents/' + storageUrlPath(path),
        filename:     file.name,
        size_bytes:   file.size,
        mime:         file.type || 'application/pdf',
        uploaded_by:  (session && session.email) || null
      });
      toast('Filed. The summary appears here once it has been read.');
      go('hfn');
    } catch (e) {
      toast(e.message, true);
    } finally {
      send.disabled = false; send.textContent = 'File it';
      prog.style.display = 'none'; prog.firstChild.style.width = '0';
    }
  });

  const list = el('div', { style: 'margin-top:26px' });
  body.appendChild(list);
  list.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px' }, 'Loading…'));

  fill(list, async () => {
    if (DEMO) return [];
    return await supaSelect('hf_newsletters',
      'select=id,title,publisher,issue_date,public_url,summary,key_points,allocator_signals,'
      + 'managers_mentioned,relevance,summary_status,summary_error,summary_attempts,'
      + 'uploaded_at,storage_path,was_truncated,report_type'
      + '&report_type=eq.' + encodeURIComponent(hfnFolder)
      + '&order=issue_date.desc.nullslast,uploaded_at.desc&limit=40');
  }, (rows) => {
    for (const [key, label] of HFN_FOLDERS) {
      const on = key === hfnFolder;
      fBtn[key].style.borderColor = on ? 'var(--accent)' : '';
      fBtn[key].style.color       = on ? 'var(--accent)' : '';
      fBtn[key].style.fontWeight  = on ? '600' : '';
      fBtn[key].textContent = on ? label + '  ' + rows.length : label;
    }
    if (!rows.length) {
      return list.appendChild(empty('Nothing in this folder yet',
        'Whatever you file above appears here, with its summary beside it.'));
    }

    const jarr = (v) => {
      let x = v;
      for (let i = 0; i < 2 && typeof x === 'string'; i++) { try { x = JSON.parse(x); } catch (_) { x = []; } }
      return Array.isArray(x) ? x.map(s => String(s).trim()).filter(Boolean) : [];
    };

    rows = rows.slice().sort((a, b) => {
      const da = a.issue_date || '', db = b.issue_date || '';
      if (da !== db) return da < db ? 1 : -1;
      return String(b.uploaded_at || '').localeCompare(String(a.uploaded_at || ''));
    });

    const heading = (t) => el('p', { class: 'mono',
      style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;'
           + 'color:var(--ink-3);margin:20px 0 8px' }, t);
    const bullets = (arr) => {
      const d = el('div', { class: 'ev' });
      for (const x of arr) {
        d.appendChild(el('div', null,
          el('span', { class: 'k' }, '\u2014  '), document.createTextNode(x)));
      }
      return d;
    };

    function summarySheet(r) {
      const signals  = jarr(r.allocator_signals);
      const points   = jarr(r.key_points);
      const managers = jarr(r.managers_mentioned);
      const inner = el('div', { style: 'min-width:min(720px,74vw)' });

      const meta = [r.publisher,
                    r.issue_date ? fmtDate(r.issue_date) : null,
                    r.relevance ? r.relevance + ' relevance' : null,
                    r.was_truncated ? 'long issue, front section only' : null]
        .filter(Boolean).join('   \u00B7   ');
      if (meta) {
        inner.appendChild(el('p', { class: 'mono',
          style: 'font-size:12px;color:var(--ink-3);margin:0 0 18px' }, meta));
      }

      for (const p of String(r.summary || '').split(/\n{2,}/).map(s => s.trim()).filter(Boolean)) {
        inner.appendChild(el('p', { style: 'margin:0 0 13px;line-height:1.6' }, p));
      }

      const fo = (r.report_type || 'hedge_fund') === 'family_office';
      if (signals.length)  { inner.appendChild(heading(fo ? 'Offices worth approaching' : 'Someone is allocating'));
                             inner.appendChild(bullets(signals)); }
      if (points.length)   { inner.appendChild(heading(fo ? 'Who they are' : 'Key points'));
                             inner.appendChild(bullets(points)); }
      if (managers.length) { inner.appendChild(heading(fo ? 'Managers they already use' : 'Managers named'));
                             inner.appendChild(bullets([managers.join(', ')])); }

      const foot = [el('button', { class: 'btn btn-quiet', onclick: closeSheet }, 'Close')];
      if (r.public_url) {
        foot.push(el('button', { class: 'btn',
          onclick: () => openExternal(r.public_url) }, 'Open the PDF'));
      }
      sheet(r.title || 'Summary', [inner], foot);
    }

    function newsletterSheet(r) {
      const t = el('input', { class: 'search', value: r.title || '' });
      const p = el('input', { class: 'search', value: r.publisher || '' });
      const d = el('input', { class: 'search', type: 'date', value: r.issue_date || '' });
      const fold = el('select', { class: 'search' });
      for (const [key, label] of HFN_FOLDERS) {
        const o = el('option', { value: key }, label);
        if ((r.report_type || 'hedge_fund') === key) o.selected = true;
        fold.appendChild(o);
      }
      const again = el('input', { type: 'checkbox' });

      const inner = el('div', { style: 'min-width:min(560px,74vw)' },
        el('label', { class: 'field' }, el('span', null, 'Title'), t),
        el('label', { class: 'field' }, el('span', null, 'Publisher'), p),
        el('label', { class: 'field' }, el('span', null, 'Issue date'), d),
        el('label', { class: 'field' }, el('span', null, 'Folder'), fold),
        el('p', { class: 'mono', style: 'font-size:12px;color:var(--ink-3);margin:10px 0 0' },
          'The issue date is what orders this list. It defaults to the day you filed '
          + 'the report, which is right for the current issue and wrong for a back one.'),
        el('label', { style: 'display:flex;gap:8px;align-items:center;margin-top:16px;'
             + 'font-size:13.5px;color:var(--ink-2)' },
          again, 'Read it again after saving'));

      const del = el('button', { class: 'btn btn-sm btn-quiet',
        style: 'color:var(--bad);border-color:var(--bad)' }, 'Delete');
      del.addEventListener('click', async () => {
        if (!confirm('Delete "' + (r.title || 'this report') + '"? The summary goes with '
          + 'it and the PDF is removed from storage. This cannot be undone.')) return;
        try {
          await supaDelete('hf_newsletters', 'id=eq.' + encodeURIComponent(r.id));
          let orphan = false;
          if (r.storage_path) {
            try { await deleteFromStorage(r.storage_path); } catch (_) { orphan = true; }
          }
          closeSheet();
          toast(orphan
            ? 'Deleted, but the PDF could not be removed from storage. It can be deleted from the Supabase Storage browser (documents bucket).'
            : 'Deleted.', orphan);
          go('hfn');
        } catch (e) { toast(e.message, true); }
      });

      const save = el('button', { class: 'btn btn-sm' }, 'Save changes');
      save.addEventListener('click', async () => {
        const patch = {
          title: t.value.trim() || r.title,
          publisher: p.value.trim() || null,
          issue_date: d.value || null,
          report_type: fold.value
        };
        if (again.checked) {
          patch.summary_status = 'pending';
          patch.summary_attempts = 0;
          patch.summary_error = null;
        }
        try {
          await supaPatch('hf_newsletters', 'id=eq.' + encodeURIComponent(r.id), patch);
          closeSheet();
          toast(again.checked ? 'Saved. It will be read again within the half hour.' : 'Saved.');
          go('hfn');
        } catch (e) { toast(e.message, true); }
      });

      sheet('Edit ' + (r.title || 'report'), [inner],
        [del, el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Cancel'), save]);
    }

    counts.hfn = rows.filter(r => r.summary_status === 'failed').length;
    paintCounts();

    const waiting = rows.some(r =>
      r.summary_status === 'pending' || r.summary_status === 'running');
    // One timer at a time (each render used to add another), and a refresh
    // never wipes a half-filled upload form: it waits for the next minute.
    clearTimeout(hfnRefreshTimer);
    if (waiting) {
      const tick = () => {
        if (current !== 'hfn') return;
        if (picked || title.value.trim() || pubName.value.trim()) { hfnRefreshTimer = setTimeout(tick, 60000); return; }
        go('hfn');
      };
      hfnRefreshTimer = setTimeout(tick, 60000);
    }

    for (const r of rows) {
      const st       = String(r.summary_status || 'pending');
      const signals  = jarr(r.allocator_signals);
      const points   = jarr(r.key_points);
      const managers = jarr(r.managers_mentioned);

      let call, callLabel, callTone;
      if (st === 'done' && signals.length) {
        call = signals.join('   \u00B7   ');
        callLabel = signals.length === 1 ? 'Someone is allocating' : signals.length + ' allocators moving';
        callTone = 'good';
      } else if (st === 'failed') {
        call = r.summary_error || 'It could not be read.';
        callLabel = 'Not summarised';
        callTone = 'bad';
      } else if (st === 'pending' || st === 'running') {
        call = st === 'running' ? 'Being read now.' : 'Waiting to be read. HFN 01 picks it up within the half hour.';
        callLabel = 'No summary yet';
        callTone = 'signal';
      } else if (st === 'done') {
        call = 'Nothing in this issue names an investor who could be approached.';
        callLabel = 'No allocator signal';
        callTone = '';
      }

      const evidence = [
        ['publisher', asText(r.publisher)],
        ['issue    ', r.issue_date ? fmtDate(r.issue_date) : null],
        ['relevance', st === 'done' ? asText(r.relevance) : null],
        ['points   ', (st === 'done' && points.length)
            ? points.length + (points.length === 1 ? ' point' : ' points')
              + (managers.length ? ', ' + managers.length + ' managers named' : '')
            : null],
        ['filed    ', fmtDate(r.uploaded_at)]
      ];

      const actions = [];
      if (st === 'done') {
        actions.push({ label: 'View summary', primary: true, run: () => summarySheet(r) });
      }
      if (r.public_url) {
        actions.push({ label: 'Open the PDF', primary: st !== 'done',
          run: () => openExternal(r.public_url) });
        actions.push({ label: 'Copy the link', run: () => copy(r.public_url) });
      }
      actions.push({ label: 'Edit or delete', run: () => newsletterSheet(r) });
      if (st === 'failed') {
        actions.push({ label: 'Summarise again', run: async () => {
          try {
            await supaPatch('hf_newsletters', 'id=eq.' + encodeURIComponent(r.id),
              { summary_status: 'pending', summary_attempts: 0, summary_error: null });
            toast('Queued. It will be read within the half hour.');
            go('hfn');
          } catch (e) { toast(e.message, true); }
        } });
      }

      list.appendChild(entry({
        tone: st === 'failed' ? 'bad' : st === 'done' ? 'good' : 'signal',
        rail: '#' + r.id,
        action: r.title,
        who: st === 'done' ? (() => {
          const s = asText(r.summary);
          return s.length > 200 ? s.slice(0, 200).replace(/\s+\S*$/, '') + '\u2026' : s;
        })() : '',
        callout: call,
        calloutLabel: callLabel,
        calloutTone: callTone,
        evidence: evidence,
        tags: [[st, st === 'failed' ? 'bad' : st === 'done' ? 'good' : 'signal']],
        actions: actions
      }));
    }

    list.appendChild(el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;margin-top:18px' }, 'Showing ' + rows.length));
  });
};

const RPT_CSS = `
.rpt-c1{--c:#00A1C4} .rpt-c2{--c:#C48500} .rpt-c3{--c:#9FDCE9} .rpt-c4{--c:#00657B} .rpt-cbad{--c:var(--bad)}
.rpt-kpi .v.rpt-c1,.rpt-kpi .v.rpt-c2,.rpt-kpi .v.rpt-c4,.rpt-kpi .v.rpt-cbad{color:var(--c)}
@media (prefers-color-scheme: dark){ .rpt-kpi .v.rpt-c4{color:#9FDCE9} }
.rpt-cap{font-size:12.5px;color:var(--ink-3);margin:2px 0 16px}
.rpt-kpis{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:0;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);margin:2px 0 6px}
.rpt-kpi{padding:15px 15px 13px;border-left:1px solid var(--rule)}
.rpt-kpi:first-child{border-left:0}
.rpt-kpi .l{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3)}
.rpt-kpi .v{font-size:26px;font-weight:600;color:var(--ink);line-height:1.05;margin-top:8px;letter-spacing:.01em}
.rpt-kpi .d{font-size:11px;margin-top:5px;color:var(--ink-3)}
.rpt-kpi .d.up{color:var(--good)} .rpt-kpi .d.down{color:var(--bad)}
.rpt-h{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin:28px 0 12px;display:flex;align-items:center;gap:12px}
.rpt-h::after{content:"";flex:1;height:1px;background:var(--rule)}
.rpt-funnel{display:flex;flex-direction:column;gap:9px}
.rpt-stage{display:flex;align-items:center;gap:13px}
.rpt-stage .bar{height:34px;border-radius:6px;display:flex;align-items:center;padding:0 13px;color:#fff;font-weight:600;min-width:52px}
.rpt-stage .meta{font-size:12.5px;color:var(--ink-2)}
.rpt-cols{display:grid;grid-template-columns:1fr 1fr;gap:30px}
.rpt-bar{display:grid;grid-template-columns:154px 1fr 44px;align-items:center;gap:11px;margin:0 0 10px}
.rpt-bar .k{font-size:12.5px;color:var(--ink-2);text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rpt-bar .t{background:rgba(0,161,196,.10);border-radius:5px;height:18px;overflow:hidden}
.rpt-bar .f{height:100%;border-radius:5px}
.rpt-bar .n{font-size:12.5px;color:var(--ink);text-align:right;font-weight:600}
.rpt-tag{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;padding:2px 6px;border-radius:4px;background:rgba(0,161,196,.14);color:var(--accent);margin-left:6px}
.rpt-rows{border-top:1px solid var(--rule)}
.rpt-row{display:flex;justify-content:space-between;gap:16px;padding:10px 2px;border-bottom:1px solid var(--rule);font-size:13px}
.rpt-row .k{color:var(--ink-3)} .rpt-row .v{color:var(--ink);font-weight:500}
.rpt-opps{display:grid;grid-template-columns:repeat(3,1fr);gap:0;border-top:1px solid var(--rule)}
.rpt-oc{border-bottom:1px solid var(--rule);border-right:1px solid var(--rule);padding:18px 20px;display:flex;flex-direction:column}
.rpt-oc:nth-child(3n){border-right:0}
.rpt-oc h4{margin:0 0 3px;font-size:15px;font-weight:500;color:var(--ink);line-height:1.28}
.rpt-oc .sub{font-size:11.5px;color:var(--ink-3);margin-bottom:13px}
.rpt-oc .sc{display:flex;justify-content:space-between;align-items:baseline;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin-bottom:7px}
.rpt-oc .sc b{font-size:14px;color:var(--accent)}
.rpt-oc .seg{display:flex;gap:4px;margin-bottom:14px}
.rpt-oc .seg i{height:8px;flex:1;border-radius:3px;background:rgba(0,168,208,.14)}
.rpt-oc .seg i.on{background:var(--accent)}
.rpt-oc.q-matched .seg i.on{background:#00A1C4}
.rpt-oc.q-matched .sc b,.rpt-oc.q-matched .sc span{color:#00A1C4}
.rpt-oc.q-rejected .seg i.on{background:var(--bad)}
.rpt-oc.q-rejected .sc b,.rpt-oc.q-rejected .sc span{color:var(--bad)}
.rpt-oc .cr{display:grid;grid-template-columns:1fr 1fr;gap:9px 14px;font-size:12.5px;margin-bottom:15px}
.rpt-oc .cr .c{display:flex;align-items:center;gap:8px;color:var(--ink-2)}
.rpt-oc .cr .mk{width:16px;height:16px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;flex:none}
.rpt-oc .cr .y{background:rgba(0,168,208,.14);color:var(--accent)} .rpt-oc .cr .no{background:#EEF2F6;color:#aab6c2}
.rpt-oc .btns{margin-top:auto;display:flex;gap:8px}
.rpt-ob{font-family:inherit;font-size:12.5px;padding:8px 14px;border-radius:6px;border:1px solid var(--rule);background:#fff;color:var(--ink-2);cursor:pointer}
.rpt-ob.prim{border-color:var(--accent);color:var(--accent)} .rpt-ob:hover{background:rgba(0,168,208,.06)}
.rpt-ob[disabled]{opacity:.6;cursor:default}
@media (max-width:860px){.rpt-kpis{grid-template-columns:repeat(3,1fr)}.rpt-cols{grid-template-columns:1fr}.rpt-opps{grid-template-columns:1fr}}
/* 7 Dec 2026 (UI/UX Behaves, chart + passive): the same figures, laid out to be read. Period and as-of time under the picker;
   four main figures large and three secondary ones smaller; changes say what they compare with; section headings ask the
   question the chart answers; bar labels wrap above the bar instead of being cut off; no text under 12 px. */
.wr-head{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 18px;margin:0 0 14px}
.wr-head .search{max-width:280px;min-height:40px}
.wr-asof{font-size:13px;color:var(--ink-3);line-height:1.5}
.wr-asof b{color:var(--ink);font-weight:600}
.wr-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:0 0 10px}
.wr-kpis2{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:0 0 6px}
.wr-kpi{background:var(--card);border:1px solid var(--rule);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:4px;min-width:0}
.wr-kpi .l{font-size:13px;color:var(--ink-2);font-weight:600;line-height:1.3}
.wr-kpi .v{font-family:var(--font-display);font-size:32px;font-weight:500;color:var(--ink);line-height:1.1;font-variant-numeric:tabular-nums}
.wr-kpis2 .wr-kpi{padding:10px 14px;display:grid;grid-template-columns:1fr auto;align-items:center;gap:2px 12px}
.wr-kpis2 .wr-kpi .v{font-size:22px;grid-column:2;grid-row:1 / span 2;text-align:right}
.wr-kpis2 .wr-kpi .l{grid-column:1;grid-row:1}
.wr-kpis2 .wr-kpi .d,.wr-kpis2 .wr-kpi .note{grid-column:1;grid-row:2}
.wr-kpi .v.na{font-family:var(--font-body);font-size:13px;color:var(--ink-3)}
.wr-kpi .d{font-size:12px;color:var(--ink-3);line-height:1.4}
.wr-kpi .d.up{color:var(--good)} .wr-kpi .d.down{color:var(--bad)}
.wr-kpi .note{font-size:12px;color:var(--ink-3);line-height:1.4}
.wr-kpi.rpt-c1 .v,.wr-kpi.rpt-c2 .v,.wr-kpi.rpt-c4 .v,.wr-kpi.rpt-cbad .v{color:var(--c)}
@media (prefers-color-scheme: dark){ .wr-kpi.rpt-c4 .v{color:#9FDCE9} }
.wr-h{margin:30px 0 4px;font-family:var(--font-display);font-size:19px;font-weight:500;color:var(--ink);line-height:1.3}
.wr-hsub{margin:0 0 14px;font-size:13px;color:var(--ink-3);line-height:1.5;max-width:70ch}
.wr-sec{background:var(--card);border:1px solid var(--rule);border-radius:12px;padding:16px 18px}
.wr-stage{display:grid;grid-template-columns:minmax(120px,190px) 1fr minmax(110px,max-content);align-items:center;gap:12px;margin:0 0 10px}
.wr-stage .k{font-size:13.5px;color:var(--ink);font-weight:600}
.wr-stage .t{height:22px;background:var(--rule-2);border-radius:6px;overflow:hidden}
.wr-stage .f{height:100%;border-radius:6px}
.wr-stage .n{font-size:13px;color:var(--ink-2);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
.wr-stage .n b{color:var(--ink);font-size:14px}
.wr-bar{margin:0 0 12px}
.wr-bar .k{font-size:13px;color:var(--ink);line-height:1.4;overflow-wrap:anywhere;display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.wr-bar .row{display:grid;grid-template-columns:1fr 48px;align-items:center;gap:10px;margin-top:4px}
.wr-bar .t{height:12px;background:var(--rule-2);border-radius:4px;overflow:hidden}
.wr-bar .f{height:100%;border-radius:4px}
.wr-bar .n{font-size:13px;font-weight:600;color:var(--ink);text-align:right;font-variant-numeric:tabular-nums}
.wr-cols{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
.wr-cols > div > .wr-h{margin-top:30px}
.wr-note{font-size:12.5px;color:var(--ink-3);margin:10px 0 0;line-height:1.5}
.rpt-oc .sub{font-size:12px}
.rpt-oc .cr .mk{font-size:10px}
@media (max-width:1100px){.wr-cols{grid-template-columns:1fr}}
@media (max-width:860px){.wr-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.wr-kpis2{grid-template-columns:1fr}}
@media (max-width:520px){.wr-kpi .v{font-size:28px}.wr-stage{grid-template-columns:1fr auto;gap:4px 10px}.wr-stage .t{grid-column:1/-1;grid-row:2}
  .wr-sec{padding:14px}.wr-head .search{max-width:none;width:100%}.rpt-oc{padding:16px}}
`;

function wiJobj(v) { let x = v; for (let i = 0; i < 2 && typeof x === 'string'; i++) { try { x = JSON.parse(x); } catch (_) { x = {}; } } return (x && typeof x === 'object' && !Array.isArray(x)) ? x : {}; }

function renderOpenOpps(host) {
  host.appendChild(el('p', { class: 'rpt-h' }, 'Open opportunities'));
  host.appendChild(el('p', { class: 'rpt-cap', style: 'margin:-4px 0 14px' },
    'Still awaiting a decision. Open one to read it, or mark it read to clear it from here.'));
  const grid = el('div', { class: 'rpt-opps' });
  host.appendChild(grid);
  grid.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px;padding:12px 2px' }, 'Loading\u2026'));

  const emptyOut = () => { grid.className = ''; clear(grid);
    grid.appendChild(empty('Nothing open', 'Every screened opportunity has been read or actioned.')); };

  fill(grid, () => supaSelect('wi_mandates',
    'select=id,investor_name,organization_name,investor_country,investor_city,investor_type,open_to_emerging_managers,strategies,asset_classes,aum_usd,aum_band,'
    + 'qualification,fit_score,new_qualification,new_fit_score,intention_summary,requirements_raw,appetite_raw,'
    + 'view_investor_url,linkedin_url,contact_name,evidence,seen_at,approved_at,alert_date'
    // 7 Dec 2026: the current verdict column (new_qualification); the old qualification column still says "uncertain" on
    // 421 rows the rule has since moved to No data, Low fit or Matched.
    + '&new_qualification=in.(matched,uncertain)&approved_at=is.null&seen_at=is.null&' + NOT_PENDING
    + '&order=new_fit_score.desc.nullslast,fit_score.desc.nullslast&limit=24'), (rows) => {

    if (!rows.length) return emptyOut();
    grid.className = 'rpt-opps';

    for (const m of rows) {
      const crit = critOf(m);
      const score = crit.filter(Boolean).length;
      const card = el('div', { class: 'rpt-oc q-' + (m.new_qualification || m.qualification || 'open') });
      card.appendChild(el('h4', {}, m.investor_name || m.organization_name || 'Investor'));
      card.appendChild(el('div', { class: 'sub' },
        [m.investor_country, m.aum_band].filter(Boolean).join('  \u00B7  ') || '\u00A0'));
      const sc = el('div', { class: 'sc' });
      const band = bandOf(m);
      sc.append(el('span', {}, BAND_LABEL[band] || band.replace(/_/g, ' ')), el('b', {}, score + '/' + crit.length));
      card.appendChild(sc);
      const seg = el('div', { class: 'seg' });
      for (let i = 0; i < crit.length; i++) seg.appendChild(el('i', { class: i < score ? 'on' : '' }));
      card.appendChild(seg);
      const cr = el('div', { class: 'cr' });
      const rstat = critStatus(m);
      MATCH_CRITERIA.forEach((name, i) => {
        const st   = crit[i] ? 'yes' : (rstat[i] === 'unknown' ? 'unknown' : 'no');
        const mark = st === 'yes' ? '\u2713' : st === 'unknown' ? '?' : '\u2717';
        const cls  = st === 'yes' ? 'y' : st === 'unknown' ? 'no' : 'no';
        const row  = el('div', { class: 'c' },
          el('span', { class: 'mk ' + cls, style: st === 'unknown' ? 'background:rgba(90,110,130,.14);color:var(--ink-3)' : '' }, mark),
          el('span', null, name));
        if (st === 'unknown') row.appendChild(el('span', {
          style: 'margin-left:auto;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3)' }, 'unknown'));
        cr.appendChild(row);
      });
      for (const [k, v] of contextLines(m)) {
        cr.appendChild(el('div', { class: 'c', style: 'color:var(--ink-3)' },
          el('span', { style: 'width:16px;text-align:center' }, '\u00B7'), el('span', null, k + ' \u2014 ' + v)));
      }
      card.appendChild(cr);
      const btns = el('div', { class: 'btns' });
      const readBtn = el('button', { class: 'rpt-ob' }, 'Mark as read');
      btns.append(
        el('button', { class: 'rpt-ob prim', onclick: () => openMandate(m) }, 'Open'),
        readBtn);
      readBtn.addEventListener('click', async () => {
        readBtn.setAttribute('disabled', ''); readBtn.textContent = 'Clearing\u2026';
        try {
          await markSeen(m);
          card.remove();
          if (!grid.querySelector('.rpt-oc')) emptyOut();
        } catch (e) {
          readBtn.removeAttribute('disabled'); readBtn.textContent = 'Mark as read';
          toast(e.message, true);
        }
      });
      card.appendChild(btns);
      grid.appendChild(card);
    }
  });
}

/* Weekly report, "Where the flow comes from" (21 Dec 2026, user request): "make it clickable like when I click on US all
   the screened profiles appears below and with categorization that it's matched, under review, low or rejected
   especially for switzerland and london". Each country bar opens a panel under the chart with every screened profile
   from that investor country, all weeks (the chart's basis), in the categories the console already gives them:
   - the Opportunities cards (loadOpportunities: open rows, reclaimed rows and allocator-file cards, one per investor),
     placed by oppsModeOf, the same as the Opportunities tab (Matched, Under review, Low fit, No data);
   - the rejected rows as the Rejected tab reads them (VERDICT_REJECTED, rejectedKind), one per investor
     (dedupeInvestors), leaving out an investor who already has an Opportunities card (that card's verdict stands).
   No new rule. Read only: nothing is written. The country is the stored investor_country as the snapshot keys it
   (trimmed, upper-cased, "UK" read as GB; blank = "unknown", "Country not stated"). United Kingdom has a "London only"
   switch (investor_city London). The choice is kept while the console is open (WR_GEO), so Back from a record reopens it. */
const WR_GEO = { sel: null, london: false };
let WR_GEO_DATA = null;   // { at, rows } or a promise in flight: the list is the same for every week shown
const WR_GEO_ORDER = [['matched', 'Matched'], ['review', 'Under review'], ['low', 'Low fit'],
  ['nodata', 'No data available on the platform'], ['rejected', 'Rejected'], ['news', 'Not a mandate (news)']];
// 21 Dec 2026: an investor whose only records are news alerts (staff moves, launches, market items) is listed under
// "Not a mandate (news)", not under Rejected: a news item is not a verdict on the investor. Shown only when used.
function geoFlowKey(m) {
  const c = String((m && m.investor_country) || '').trim().toUpperCase();
  return !c ? 'unknown' : c === 'UK' ? 'GB' : c;
}
function geoFlowIsLondon(m) { return /\blondon\b/i.test(String((m && m.investor_city) || '')); }
// cards: the Opportunities rows (mergeAllocators output); rej: rows read with VERDICT_REJECTED.
// Returns [{ row, key, label }], key one of WR_GEO_ORDER.
function geoFlowProfiles(cards, rej) {
  const out = [], ids = new Set(), keys = new Set();
  for (const c of cards || []) {
    if (!c) continue;
    for (const x of rowsOf(c)) if (x && x.id != null) ids.add(String(x.id));
    const k = investorKey(c); if (k) keys.add(k);
    const mode = oppsModeOf(c);
    const key = WR_GEO_ORDER.some(o => o[0] === mode) ? mode : 'review';
    out.push({ row: c, key, label: key === 'rejected' ? 'Rejected' : NET_VERDICT_LABEL[key] || 'Under review' });
  }
  const left = (rej || []).filter(m => m && rejectedKind(m) && !ids.has(String(m.id)) && !keys.has(investorKey(m)));
  for (const m of dedupeInvestors(left)) {
    const kind = rejectedKind(m);
    if (kind === 'news') { out.push({ row: m, key: 'news', label: 'News alert, not a mandate' }); continue; }
    out.push({ row: m, key: 'rejected', label: m.verdict_source === 'manual' ? 'Rejected by a person' : 'Rejected' });
  }
  return out;
}
function geoFlowPick(list, country, londonOnly) {
  return (list || []).filter(p => geoFlowKey(p.row) === country && (!londonOnly || geoFlowIsLondon(p.row)));
}
const geoFlowDate = (m) => (m && (m.alert_date || m.source_email_date || m.created_at)) || '';
// The groups in order, newest alert first in each. Every group of the four is kept (empty or not); No data only when used.
function geoFlowGroups(list) {
  return WR_GEO_ORDER.map(([key, label]) => ({ key, label,
    rows: list.filter(p => p.key === key).sort((a, b) => String(geoFlowDate(b.row)).localeCompare(String(geoFlowDate(a.row)))) }))
    .filter(g => (g.key !== 'nodata' && g.key !== 'news') || g.rows.length);
}
const geoFlowName = (c) => c === 'unknown' ? 'Country not stated' : (countryName(c) && countryName(c) !== c ? countryName(c) : c);
function loadGeoFlow(force) {
  if (!force && WR_GEO_DATA && WR_GEO_DATA.rows && Date.now() - WR_GEO_DATA.at < 120000) return Promise.resolve(WR_GEO_DATA.rows);
  if (!force && WR_GEO_DATA && WR_GEO_DATA.then) return WR_GEO_DATA;
  const p = Promise.all([loadOpportunities(),
    readAllRows('wi_mandates', 'select=' + MANDATE_LIST_COLS + '&' + VERDICT_REJECTED + '&order=id.desc', 'wi.mandates.list', {})])
    .then(([cards, rej]) => { const rows = geoFlowProfiles(cards, rej); WR_GEO_DATA = { at: Date.now(), rows }; return rows; })
    .catch((e) => { WR_GEO_DATA = null; throw e; });
  WR_GEO_DATA = p;
  return p;
}
// The panel under the chart. host is kept across the report's redraws; barCount(c) is the snapshot's stored count.
function paintGeoPanel(host, barCount, onClose) {
  clear(host);
  const c = WR_GEO.sel;
  host._for = (c || '') + '|' + (WR_GEO.london ? 1 : 0);
  host.hidden = !c;
  if (!c) return;
  const name = geoFlowName(c);
  const gb = c === 'GB';
  const london = gb && WR_GEO.london;
  const title = london ? 'Screened profiles from London' : 'Screened profiles from ' + name + (c !== 'unknown' && name !== c ? ' (' + c + ')' : '');
  const head = el('div', { class: 'wg-head' },
    el('h3', { class: 'wg-title', id: 'wr-geo-title' }, title),
    el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: onClose }, 'Close'));
  host.appendChild(head);
  if (gb) {
    const cb = el('input', { type: 'checkbox' });
    cb.checked = !!WR_GEO.london;
    cb.addEventListener('change', () => { WR_GEO.london = cb.checked; paintGeoPanel(host, barCount, onClose);
      const again = host.querySelector('.wg-london input'); if (again) again.focus(); });
    host.appendChild(el('label', { class: 'wg-london' }, cb, el('span', null, 'London only')));
  }
  const body = el('div', { class: 'wg-body', role: 'status', 'aria-live': 'polite' });
  host.appendChild(body);
  const show = (rows) => {
    clear(body);
    const list = geoFlowPick(rows, c, london);
    if (!list.length) {
      body.appendChild(empty(c === 'unknown' ? 'No screened profiles without a stated country' : 'No screened profiles from ' + (london ? 'London' : name),
        'Nothing in Opportunities or Rejected has this investor country' + (london ? ' and city' : '') + '.'));
      return;
    }
    const groups = geoFlowGroups(list);
    const bar = barCount(c);
    body.appendChild(el('p', { class: 'wg-note' }, 'Live list: ' + list.length + (list.length === 1 ? ' profile' : ' profiles')
      + ', one per investor' + (london ? ', London only' : '') + '.'
      + (!london && bar != null && bar !== list.length ? ' The bar (' + bar + ') is the stored count of alerts from the snapshot.' : '')));
    body.appendChild(el('div', { class: 'wg-sum' }, ...groups.map(g =>
      el('span', { class: 'wg-chip wg-' + g.key }, g.label + ' ', el('b', null, String(g.rows.length))))));
    for (const g of groups) {
      const sec = el('section', { class: 'wg-sec wg-' + g.key, 'aria-label': g.label + ', ' + g.rows.length });
      sec.appendChild(el('h4', { class: 'wg-h' }, g.label, el('span', { class: 'wg-n' }, String(g.rows.length))));
      if (!g.rows.length) { sec.appendChild(el('p', { class: 'wg-none' }, 'None')); body.appendChild(sec); continue; }
      const ul = el('ul', { class: 'wg-list' });
      for (const p of g.rows) {
        const m = p.row;
        const org = orgLabel(m);
        const d = geoFlowDate(m);
        const meta = [m.investor_type ? typeLabel(m.investor_type) : 'Type not stated', m.investor_city || 'City not stated',
          d ? fmtDate(d) : 'Date not stated'];
        ul.appendChild(el('li', null, el('button', { class: 'wg-row', type: 'button', 'data-id': String(m.id),
          onclick: () => openNetworkOpportunity(m) },
          el('span', { class: 'wg-nm' }, investorLabel(m), org ? el('span', { class: 'wg-org' }, org) : null),
          el('span', { class: 'wg-meta' }, meta.join('  \u00B7  ')),
          el('span', { class: 'wg-v wg-' + p.key }, p.label))));
      }
      sec.appendChild(ul);
      body.appendChild(sec);
    }
  };
  if (WR_GEO_DATA && WR_GEO_DATA.rows) return show(WR_GEO_DATA.rows);
  body.appendChild(el('p', { class: 'wg-loading' }, 'Loading the screened profiles\u2026'));
  const sel = c;
  loadGeoFlow().then((rows) => { if (WR_GEO.sel === sel && host.isConnected) show(rows); }, (e) => {
    if (WR_GEO.sel !== sel) return;
    clear(body);
    body.appendChild(el('div', { class: 'banner' }, el('b', null, 'Could not load the profiles. '), (e && e.message) || '',
      ' ', el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { WR_GEO_DATA = null; paintGeoPanel(host, barCount, onClose); } }, 'Try again')));
  });
}
const WR_GEO_CSS = `
.wr-geo-btn{display:block;width:100%;text-align:left;font:inherit;color:inherit;background:none;border:0;border-radius:8px;padding:6px 8px;margin:0 -8px 6px;width:calc(100% + 16px);cursor:pointer}
.wr-geo-btn:hover{background:var(--rule-2)}
.wr-geo-btn[aria-expanded="true"]{background:var(--accent-soft);box-shadow:inset 3px 0 0 var(--accent)}
.wr-geo-btn .wr-bar{margin:0}
.wr-geo-btn .wg-open{font-size:12px;color:var(--accent);margin-left:auto}
.wr-geo{background:var(--card);border:1px solid var(--rule);border-radius:12px;padding:16px 18px;margin:16px 0 0}
.wg-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.wg-title{margin:0;font-family:var(--font-display);font-size:18px;font-weight:500;color:var(--ink);line-height:1.3}
.wg-london{display:inline-flex;align-items:center;gap:8px;margin:10px 0 0;font-size:13.5px;color:var(--ink);cursor:pointer;min-height:32px}
.wg-london input{width:18px;height:18px;accent-color:var(--accent)}
.wg-note{font-size:12.5px;color:var(--ink-3);margin:10px 0 8px;line-height:1.5}
.wg-loading{font-size:13px;color:var(--ink-3);margin:12px 0}
.wg-sum{display:flex;flex-wrap:wrap;gap:6px 8px;margin:0 0 6px}
.wg-chip{font-size:12.5px;padding:3px 9px;border-radius:999px;border:1px solid var(--rule);color:var(--ink-2)}
.wg-chip b{color:var(--ink)}
.wg-sec{margin:14px 0 0}
.wg-h{display:flex;align-items:center;gap:8px;margin:0 0 6px;font-size:14px;font-weight:600;color:var(--ink)}
.wg-n{font-size:12px;font-weight:600;padding:1px 8px;border-radius:999px;background:var(--rule-2);color:var(--ink-2)}
.wg-none{font-size:13px;color:var(--ink-3);margin:0 0 4px}
.wg-list{list-style:none;margin:0;padding:0;border-top:1px solid var(--rule)}
.wg-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.6fr) auto;gap:4px 14px;align-items:center;width:100%;text-align:left;font:inherit;color:inherit;background:none;border:0;border-bottom:1px solid var(--rule);padding:9px 4px;cursor:pointer}
.wg-row:hover{background:var(--rule-2)}
.wg-nm{font-size:13.5px;font-weight:600;color:var(--ink);overflow-wrap:anywhere}
.wg-org{display:block;font-weight:400;font-size:12px;color:var(--ink-3)}
.wg-meta{font-size:12.5px;color:var(--ink-2);overflow-wrap:anywhere}
.wg-v{font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;white-space:nowrap;justify-self:end;border:1px solid currentColor}
.wg-v.wg-matched{color:var(--good)} .wg-v.wg-review{color:var(--accent)} .wg-v.wg-low,.wg-v.wg-nodata{color:var(--ink-3)} .wg-v.wg-rejected{color:var(--bad)} .wg-v.wg-news{color:var(--ink-3)}
@media (max-width:640px){.wg-row{grid-template-columns:1fr auto}.wg-meta{grid-column:1/-1;grid-row:2}.wr-geo{padding:14px}}
`;

const REPORT_FIRST_WEEK = '2026-08-26';

RENDER.reports = function (body) {
  clear(body);

  if (!$('rpt-css')) document.head.appendChild(el('style', { id: 'rpt-css' }, RPT_CSS));
  if (!$('wr-geo-css')) document.head.appendChild(el('style', { id: 'wr-geo-css' }, WR_GEO_CSS));

  fill(body, async () => {
    // Sample mode has no database: say so in words instead of the internal code (helpful feedback: what happened, what to do).
    try { return await supaSelect('weekly_snapshots', 'select=taken_at,metrics&order=taken_at.desc&limit=60'); }
    catch (e) { if (e && e.message === 'NO_SUPABASE') return { sample: true }; throw e; }
  }, (rows) => {
    if (rows && rows.sample) {
      return body.appendChild(empty('The weekly report needs the database',
        'It is read from the snapshot OPS 02 stores every Friday at 19:00 Cairo, and sample mode does not connect to the database. Sign in with your account to see the stored weeks.'));
    }

    // Snapshots before 26 Aug 2026 are hidden from the week picker only; the rows
    // stay in the database and in `rows`, so the first shown week still compares
    // against the week before it.
    const shown = rows.map((r, i) => i).filter((i) => String(rows[i].taken_at || '').slice(0, 10) >= REPORT_FIRST_WEEK);
    if (!shown.length) {
      return body.appendChild(empty('No report stored yet',
        'OPS 02 runs Friday at 19:00 Cairo and saves a snapshot. Nothing has been saved so far.'));
    }

    const J = (v) => { if (typeof v === 'string') { try { return JSON.parse(v); } catch (_) { return {}; } } return v || {}; };
    const A = (v) => { const x = J(v); return Array.isArray(x) ? x : []; };
    const n = (v) => Number(v || 0);
    const shortMoney = (v) => { const x = n(v); return x >= 1e6 ? '$' + (x / 1e6).toFixed(1) + 'm'
                                    : x >= 1e3 ? '$' + Math.round(x / 1e3) + 'k' : '$' + x; };

    let at = shown[0];
    let liCount = null;
    const host = el('div');

    const pick = el('select', { class: 'search wr-week', 'aria-label': 'Week' });
    for (const i of shown) pick.appendChild(el('option', { value: String(i) },
      'Week to ' + fmtDate(rows[i].taken_at)));
    pick.addEventListener('change', () => { at = Number(pick.value) || 0; draw(); });
    const asof = el('div', { class: 'wr-asof', role: 'status', 'aria-live': 'polite' });
    body.append(el('div', { class: 'wr-head' }, el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, 'Week'), pick), asof), host);
    const when = (t) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    const oppsWrap = el('div');
    body.appendChild(oppsWrap);
    renderOpenOpps(oppsWrap);

    // The country panel under the chart (21 Dec 2026): kept across redraws (week change, LinkedIn count).
    const geoPanel = el('section', { class: 'wr-geo', id: 'wr-geo-panel', 'aria-labelledby': 'wr-geo-title', hidden: '' });
    let geoBars = {};
    const geoCount = (c) => { const r = A(J(rows[at].metrics).wi_by_country).find(x => String(x.k) === c); return r ? n(r.n) : null; };
    const geoSelect = (c) => {
      WR_GEO.sel = c && WR_GEO.sel !== c ? c : null;
      if (WR_GEO.sel !== 'GB') WR_GEO.london = false;
      for (const k of Object.keys(geoBars)) geoBars[k].setAttribute('aria-expanded', String(k === WR_GEO.sel));
      paintGeoPanel(geoPanel, geoCount, geoClose);
      if (WR_GEO.sel && geoPanel.scrollIntoView) geoPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const geoClose = () => { const was = WR_GEO.sel; geoSelect(null); if (was && geoBars[was]) geoBars[was].focus(); };

    function draw() {
      clear(host);
      const m = J(rows[at].metrics);
      const p = rows[at + 1] ? J(rows[at + 1].metrics) : null;
      clear(asof);
      asof.append('Snapshot taken ', el('b', null, when(rows[at].taken_at)),
        p ? '. Changes are against the week to ' + fmtDate(rows[at + 1].taken_at) + '.' : '. The first snapshot: changes appear once there are two.');
      const d = (k) => p && p[k] !== undefined ? n(m[k]) - n(p[k]) : null;
      // The change says what it compares with, in words, not only an arrow (never colour alone).
      const delta = (k) => {
        const x = d(k); if (x === null) return null;
        const cls = x > 0 ? 'up' : x < 0 ? 'down' : '';
        const s = x > 0 ? '\u25B2 ' + x + ' more than last week' : x < 0 ? '\u25BC ' + Math.abs(x) + ' fewer than last week' : 'Same as last week';
        return el('div', { class: 'd ' + cls }, s);
      };
      const H = (t, sub) => [el('h2', { class: 'wr-h' }, t), sub ? el('p', { class: 'wr-hsub' }, sub) : null].filter(Boolean);

      // Snapshots from 16 Oct 2026 count investors, as the Opportunities Waiting button
      // does; older ones counted rows, so their label says so.
      const awaitLbl = m.wi_awaiting_basis === 'investors' ? 'Investors awaiting you' : 'Rows awaiting you';
      // Brand palette: Primary #00A1C4 (rpt-c1), Secondary #C48500 (rpt-c2),
      // Accent #9FDCE9 (rpt-c3), Accent-dark #00657B (rpt-c4); Rejected keeps
      // the app's brick (--bad) so it still reads as a stop.
      const kpi = (lbl, val, key, tone, note) => el('div', { class: 'wr-kpi ' + tone },
        el('div', { class: 'l' }, lbl), el('div', { class: 'v' + (val === 'Not available' ? ' na' : '') }, String(val)), key ? delta(key) : null, note ? el('div', { class: 'note' }, note) : null);
      // The four figures of the week first, large; the three others below, smaller.
      host.append(el('div', { class: 'wr-kpis' },
        kpi('Screened', n(m.wi_new), 'wi_new', 'rpt-c4'),
        kpi('Matched', n(m.wi_matched), 'wi_matched', 'rpt-c1'),
        kpi('Rejected', n(m.wi_rejected), 'wi_rejected', 'rpt-cbad'),
        // Not a weekly count: everything still waiting for a decision, from every week.
        kpi(awaitLbl, n(m.wi_awaiting), null, 'rpt-c2', 'Still to decide, from every week')),
        el('div', { class: 'wr-kpis2' },
          kpi('Matched value', shortMoney(m.wi_ticket_value), null, 'rpt-c1'),
          kpi('Emails', n(m.crm_week), 'crm_week', 'rpt-c4'),
          // A running total of contacts with a LinkedIn profile, not a weekly
          // figure: the label says so, as no snapshot holds it per week.
          kpi('LinkedIn on file', liCount == null ? 'Not available' : String(liCount), null, 'rpt-c4', 'Running total')));

      // One base for every bar: the alerts screened this week. The awaiting figure is not part of this week's
      // screening (it counts every week), so it is not drawn as a share of it; it stays a key figure above.
      const scr = n(m.wi_new);
      const stage = (lbl, val, color) => el('div', { class: 'wr-stage' },
        el('div', { class: 'k' }, lbl),
        el('div', { class: 't', role: 'img', 'aria-label': lbl + ': ' + val + (scr ? ', ' + Math.round(val / scr * 100) + '% of screened' : '') },
          el('div', { class: 'f', style: 'width:' + (scr ? Math.max(val ? 1.5 : 0, val / scr * 100) : 0) + '%;background:' + color })),
        el('div', { class: 'n' }, el('b', null, String(val)), scr ? '  \u00B7  ' + Math.round(val / scr * 100) + '%' : ''));
      host.append(...H('How this week\u2019s alerts were screened', 'Each bar is a share of the ' + scr + ' alerts screened this week.'));
      host.appendChild(el('div', { class: 'wr-sec' },
        stage('Screened', n(m.wi_new), '#00657B'),
        stage('Matched', n(m.wi_matched), '#00A1C4'),
        stage('Rejected', n(m.wi_rejected), '#A6402E')));   // the light theme's --bad

      // Labels wrap above their bar, so a long reason is read in full instead of cut off.
      const bar = (label, value, max, color, tagAddr) => {
        const k = el('div', { class: 'k' }, el('span', null, label));
        if (tagAddr) k.appendChild(el('span', { class: 'rpt-tag', style: 'margin-left:0' }, 'addressable'));
        return el('div', { class: 'wr-bar' }, k, el('div', { class: 'row' },
          el('div', { class: 't', 'aria-hidden': 'true' }, el('div', { class: 'f', style: 'width:' + Math.max(2, value / max * 100) + '%;background:' + color })),
          el('div', { class: 'n' }, String(value))));
      };
      const rej = A(m.wi_reject_reasons);
      const cty = A(m.wi_by_country);
      const cols = el('div', { class: 'wr-cols' });

      const cA = el('div');
      if (rej.length) {
        cA.append(...H('Why opportunities were rejected', 'The most common reasons in this snapshot.'));
        const box = el('div', { class: 'wr-sec' });
        const max = Math.max.apply(null, rej.map((r) => n(r.n)).concat([1]));
        for (const r of rej) box.appendChild(bar(String(r.k), n(r.n), max, '#00657B'));
        cA.appendChild(box);
      }
      const cB = el('div');
      if (cty.length) {
        cB.append(...H('Where the flow comes from', 'Alerts by the investor\u2019s country, all weeks; the countries Taranis can approach are marked addressable.'));
        const box = el('div', { class: 'wr-sec' });
        const ADDR = ['GB', 'CH', 'US'];
        const max = Math.max.apply(null, cty.map((c) => n(c.n)).concat([1]));
        geoBars = {};
        for (const c of cty.slice(0, 8)) {
          const addr = ADDR.indexOf(String(c.k)) > -1;
          const nm = String(c.k) === 'unknown' ? '' : countryName(c.k);
          const name = String(c.k) === 'unknown' ? 'Country not stated' : nm && nm !== String(c.k) ? nm + ' (' + c.k + ')' : String(c.k);
          // Each bar is a button: it opens the screened profiles from that country under the chart.
          const k = String(c.k);
          const b = bar(name, n(c.n), max, addr ? '#00A1C4' : '#9FDCE9', addr);
          b.querySelector('.k').appendChild(el('span', { class: 'wg-open', 'aria-hidden': 'true' }, 'Show profiles'));
          const btn = el('button', { class: 'wr-geo-btn', type: 'button', 'data-geo': k, 'aria-expanded': String(WR_GEO.sel === k),
            'aria-controls': 'wr-geo-panel', 'aria-label': name + ': ' + n(c.n) + ' alerts. Show the screened profiles' },
            b);
          btn.addEventListener('click', () => geoSelect(k));
          geoBars[k] = btn;
          box.appendChild(btn);
        }
        cB.appendChild(box);
        cB.appendChild(el('p', { class: 'wr-note' }, 'Select a country to list its screened profiles below, by verdict.'));
      }
      cols.append(cA, cB);
      host.appendChild(cols);
      host.appendChild(geoPanel);
      // A country no longer among the bars of this week's chart closes the panel.
      if (WR_GEO.sel && !geoBars[WR_GEO.sel]) { WR_GEO.sel = null; WR_GEO.london = false; }
      // Painted again only when the choice changed (a redraw for the LinkedIn count keeps the list and the focus in it).
      if (geoPanel._for !== (WR_GEO.sel || '') + '|' + (WR_GEO.london ? 1 : 0) || geoPanel._at !== at) { geoPanel._at = at; paintGeoPanel(geoPanel, geoCount, geoClose); }
    }
    draw();

    (async () => {
      try {
        liCount = await supaCount('contacts', 'linkedin_url=not.is.null');
        draw();
      } catch (_) { /* leave the em dash */ }
    })();
  });
};

/* The Network tab (10 Dec 2026, user request): "it is supposed to show the people names that we have LinkedIn URLs for,
   and this URL is connected to these opportunities, so we show the people names firstly in the card and from the card we
   can open the opportunity."
   One card per PERSON (one LinkedIn profile handle) tied to an Opportunities card: the person's name first, then their
   title, the opportunity they belong to (its verdict), how we are connected (linkedin_mutual) and the profile link;
   "Open opportunity" opens that record (openMandate for an alert record, openAllocator for an allocator from the file).
   Built in the browser from what the console already reads with the user's session (networkPeople): the Opportunities
   rows (loadOpportunities, allocator-file cards included; rejected cards left out), the contact book (contacts with a
   LinkedIn URL, matched to an opportunity by its organisation name) and the synced connection list (linkedin_mutual).
   Nothing is written. The connection-list lookup (a name or a pasted profile URL, also reached from "Open in Network")
   is kept: "Look up in the connection list" shows its results above the people. */
const NET = { q: '', verdict: 'open', route: '', sort: 'best', limit: 300 };
const NET_VERDICTS = [['open', 'Matched and Under review'], ['matched', 'Matched'], ['review', 'Under review'],
  ['low', 'Low fit'], ['nodata', 'No data available on the platform'], ['all', 'Every opportunity']];
const NET_VERDICT_LABEL = { matched: 'Matched', review: 'Under review', low: 'Low fit', nodata: 'No data available on the platform' };

// A name read from a profile address when nothing else names the person: "jane-q-doe-1a2b3c" -> "Jane Q Doe".
function nameFromLiHandle(h) {
  const parts = String(h || '').split(/[-_]+/).filter(Boolean);
  while (parts.length > 1 && /\d/.test(parts[parts.length - 1])) parts.pop();
  const s = parts.filter(p => !/^\d+$/.test(p)).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  return s || String(h || '');
}

// Every person with a LinkedIn profile tied to an opportunity, one per profile handle, best opportunity first.
// opps: the Opportunities rows (mergeAllocators output); book: contacts rows; mutual: linkedin_mutual rows.
function networkPeople(opps, book, mutual) {
  const mut = new Map();
  for (const r of mutual || []) {
    const h = liHandle(r && r.profile_url) || (r && r.slug ? String(r.slug).toLowerCase() : null);
    if (h && !mut.has(h)) mut.set(h, r);
  }
  const bookByFirm = new Map();
  for (const c of book || []) {
    if (!c || c.is_employee === true || !liHandle(c.linkedin_url)) continue;
    const k = allocKeyName(c.company);
    if (!k) continue;
    if (!bookByFirm.has(k)) bookByFirm.set(k, []);
    bookByFirm.get(k).push(c);
  }
  const ranked = sortMandates((opps || []).filter(m => m && oppsModeOf(m) !== 'rejected'), 'best');
  const people = new Map();
  ranked.forEach((m, rank) => {
    const add = (name, title, url, source, c) => {
      const h = liHandle(url);
      if (!h) return;
      let p = people.get(h);
      if (!p) {
        p = { handle: h, url: String(url).trim(), name: null, nameFromLink: false, title: null, email: null,
              sources: [], opps: [], rank: rank };
        people.set(h, p);
      }
      const nm = String(name || '').trim();
      if (!p.name && nm) p.name = cleanText(nm);
      if (!p.title && title) p.title = cleanText(title);
      if (!p.email && c && c.email) p.email = c.email;
      if (p.sources.indexOf(source) < 0) p.sources.push(source);
      if (p.opps.indexOf(m) < 0) p.opps.push(m);
    };
    const recs = [m].concat(Array.isArray(m._intentions) ? m._intentions : []).filter(Boolean);
    for (const x of recs) {
      add(x.contact_name, null, x.linkedin_url, 'With Intelligence alert');
      for (const u of jsonArr(x.linkedin_urls)) add(null, null, typeof u === 'string' ? u : u && (u.url || u.linkedin), 'With Intelligence alert');
    }
    const as = m._alloc ? [m._alloc] : (Array.isArray(m._allocs) ? m._allocs : []);
    for (const a of as) {
      for (const c of [].concat(Array.isArray(a.contacts) ? a.contacts : [], Array.isArray(a.iconn_contacts) ? a.iconn_contacts : [])) {
        if (c) add(c.name, c.title, c.linkedin, 'Allocator file', c);
      }
    }
    const firms = new Set(recs.flatMap(x => [x.investor_name, x.organization_name]).concat(as.map(a => a.name))
      .map(allocKeyName).filter(Boolean));
    for (const k of firms) for (const c of bookByFirm.get(k) || []) {
      add(c.name || [c.first_name, c.last_name].filter(Boolean).join(' '), c.title || c.role, c.linkedin_url, 'Contact book', c);
    }
  });
  const seen = connSeen();
  const out = [];
  for (const p of people.values()) {
    const hit = mut.get(p.handle);
    if (!p.name && hit && hit.full_name) p.name = cleanText(hit.full_name);
    if (!p.name) { p.name = nameFromLiHandle(p.handle); p.nameFromLink = true; }
    p.via = hit ? (Array.isArray(hit.mutual_to) ? hit.mutual_to.filter(Boolean) : (hit.mutual_to ? [hit.mutual_to] : [])) : [];
    p.mutualCount = hit ? (Number(hit.mutual_count) || p.via.length) : 0;
    p.opp = p.opps[0];
    p.mode = oppsModeOf(p.opp);
    p.isNew = seen ? !seen.has(p.handle) : false;
    out.push(p);
  }
  out.sort((a, b) => a.rank - b.rank || TEXT_ORDER(a.name, b.name));
  return out;
}

// Opens the opportunity a person belongs to: an allocator from the file on its allocator page (the row is its own
// Opportunities card, allocToRow), an alert record on its record page (openMandate re-reads the whole row, as
// openMandateById does). Back returns to Network.
function openNetworkOpportunity(m) {
  if (!m) return;
  if (m._alloc) return openAllocator(m);
  return openMandate(m);
}

let NET_CACHE = null;   // { at, people, book }: filters and sorting redraw without reading again (two minutes)
async function loadNetworkPeople(force) {
  if (!force && NET_CACHE && Date.now() - NET_CACHE.at < 120000) return NET_CACHE;
  const opps = (!force && OPPS_ROWS && Date.now() - OPPS_AT < 120000) ? OPPS_ROWS : await loadOpportunities();
  const [book, mutual] = await Promise.all([
    readAllRows('contacts', 'select=id,name,first_name,last_name,company,role,title,email,linkedin_url,is_employee'
      + '&linkedin_url=not.is.null&order=id.asc', 'contacts.list', {}, 50000).catch(() => []),
    readAllRows('linkedin_mutual', 'select=slug,full_name,profile_url,mutual_to,mutual_count&order=profile_url.asc',
      'linkedin.mutual', {}, 50000).catch(() => [])
  ]);
  NET_CACHE = { at: Date.now(), people: networkPeople(opps, book, mutual), book: book || [] };
  return NET_CACHE;
}

RENDER.network = function (body) {
  clear(body);
  const q = el('input', { class: 'search', type: 'search', 'aria-label': 'Filter people',
    placeholder: 'A name, title, organisation or LinkedIn profile URL\u2026' });
  q.value = NET.q;
  const sel = (opts, val, label) => {
    const s = el('select', { class: 'search', 'aria-label': label });
    for (const [v, l] of opts) s.appendChild(el('option', { value: v }, l));
    s.value = val;
    return s;
  };
  const fVerdict = sel(NET_VERDICTS, NET.verdict, 'Opportunity verdict');
  const fRoute = sel([['', 'Any connection'], ['mutual', 'Mutual connection'], ['none', 'No mutual connection']], NET.route, 'Connection');
  const fSort = sel([['best', 'Best opportunity first'], ['name', 'Name A\u2013Z'], ['org', 'Organisation A\u2013Z']], NET.sort, 'Sort');
  const lookBtn = el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => run() }, 'Look up in the connection list');
  body.appendChild(el('div', { class: 'toolbar net-toolbar' }, q, fVerdict, fRoute, fSort, lookBtn));
  const look = el('div', { class: 'net-lookup' });
  const out = el('div', { class: 'net-people' });
  body.append(look, out);

  let people = null;
  const redraw = () => { NET.limit = 300; draw(); };
  q.addEventListener('input', () => { clearTimeout(q._t); q._t = setTimeout(() => { NET.q = q.value; redraw(); }, 150); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { NET.q = q.value; redraw(); } });
  fVerdict.addEventListener('change', () => { NET.verdict = fVerdict.value; redraw(); });
  fRoute.addEventListener('change', () => { NET.route = fRoute.value; redraw(); });
  fSort.addEventListener('change', () => { NET.sort = fSort.value; redraw(); });

  const modeIn = (mode, v) => v === 'all' ? true : v === 'open' ? (mode === 'matched' || mode === 'review') : mode === v;
  const textOf = (p) => [p.name, p.title, p.handle, p.url, ...p.opps.map(investorLabel)].join(' ').toLowerCase();

  function draw() {
    clear(out);
    if (!people) return;
    if (!people.length) {
      return out.appendChild(empty('No people with a LinkedIn profile on an opportunity',
        'People appear here when an opportunity has a contact with a LinkedIn profile: from the enriched allocator file, '
        + 'the contact book (matched by organisation name) or a With Intelligence alert.'));
    }
    const term = String(NET.q || '').trim().toLowerCase();
    const h = liHandle(term);
    const inView = people.filter(p => modeIn(p.mode, NET.verdict)
      && (!NET.route || (NET.route === 'mutual' ? p.via.length > 0 : !p.via.length))
      && (!term || (h ? p.handle === h : textOf(p).indexOf(term) > -1)));
    if (NET.sort === 'name') inView.sort((a, b) => TEXT_ORDER(a.name, b.name) || a.rank - b.rank);
    else if (NET.sort === 'org') inView.sort((a, b) => TEXT_ORDER(investorLabel(a.opp), investorLabel(b.opp)) || TEXT_ORDER(a.name, b.name));

    const nOpps = new Set(people.flatMap(p => p.opps)).size;
    const reach = people.filter(p => p.via.length).length;
    // The verdict filter shows how many people each choice holds.
    for (const o of fVerdict.options) {
      const n = people.filter(p => modeIn(p.mode, o.value)).length;
      o.textContent = NET_VERDICTS.find(v => v[0] === o.value)[1] + '  (' + n + ')';
    }
    out.appendChild(el('div', { class: 'callout ' + (reach ? 'good' : 'signal'), style: 'margin-bottom:16px' },
      el('span', { class: 'callout-k' }, inView.length + ' of ' + people.length),
      el('span', { class: 'callout-v net-count' },
        people.length + ' people with a LinkedIn profile across ' + nOpps + ' opportunit' + (nOpps === 1 ? 'y' : 'ies')
        + ', ' + reach + ' with a mutual connection here. Showing ' + inView.length + '.')));
    if (!inView.length) {
      out.appendChild(empty('Nobody matches', term
        ? 'No person on an opportunity matches \u201C' + NET.q + '\u201D. Try part of a surname, or look it up in the connection list.'
        : 'Widen the verdict or connection filter.'));
      return;
    }
    const grid = el('div', { class: 'cbox-grid' });
    out.appendChild(grid);
    for (const p of inView.slice(0, NET.limit)) grid.appendChild(personCard(p));
    if (inView.length > NET.limit) {
      out.appendChild(el('div', { class: 'acts', style: 'margin-top:14px' },
        el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { NET.limit += 300; draw(); } },
          'Show more (' + (inView.length - NET.limit) + ' more)')));
    }
  }

  function personCard(p) {
    const m = p.opp;
    const tone = p.mode === 'matched' ? 'good' : p.mode === 'review' ? 'signal' : '';
    const oppBtn = (x) => el('button', { type: 'button', class: 'linkish net-opp', onclick: (e) => { e.stopPropagation(); openNetworkOpportunity(x); } },
      investorLabel(x) + (p.opps.length > 1 ? ' (' + (NET_VERDICT_LABEL[oppsModeOf(x)] || '') + ')' : ''));
    const opps = el('span', { class: 'cbox-opps' }, ...p.opps.flatMap((x, i) => [i ? ', ' : null, oppBtn(x)]).filter(Boolean));
    const li = el('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', class: 'linkish net-li' }, 'LinkedIn profile');
    return compactBox({
      tone: tone,
      attrs: { 'data-handle': p.handle, 'data-opp': String(m.id) },
      title: p.name,
      sub: p.title || (p.nameFromLink ? 'Name read from the profile link' : null),
      pills: [[NET_VERDICT_LABEL[p.mode] || p.mode, p.mode === 'matched' ? 'good' : p.mode === 'review' ? 'signal' : ''],
        !m._alloc && isApproved(m) ? ['Approved', 'good'] : null,
        p.via.length ? [p.via.length > 1 || p.mutualCount > 1 ? 'Mutual \u00D7' + Math.max(p.mutualCount, p.via.length) : 'Mutual', 'good'] : null,
        p.isNew ? ['New', 'accent'] : null],
      lines: [
        [p.opps.length > 1 ? 'Opportunities' : 'Opportunity', opps],
        ['Connection', p.via.length ? 'Mutual connection with ' + p.via.join(', ') : 'No mutual connection on file'],
        ['From', p.sources.join(', ') + (m._alloc ? ' (allocator not yet a pipeline record)' : '')],
        ['LinkedIn', li],
        ['Email', p.email || null]
      ],
      actions: [
        { label: 'Open opportunity', primary: true, run: () => openNetworkOpportunity(m) },
        { label: 'LinkedIn profile', href: p.url }
      ]
    });
  }

  out.appendChild(el('p', { style: 'color:var(--ink-3);font-size:12px' }, 'Reading the people on the opportunities\u2026'));
  loadNetworkPeople().then((cache) => {
    if (current !== 'network') return;
    people = cache.people;
    draw();
    // Everyone listed (and every contact-book profile) is now seen: the nav badge counts only what arrives later.
    const prev = connSeen() || new Set();
    markConnSeen(new Set([...prev, ...people.map(p => p.handle), ...cache.book.map(c => liHandle(c.linkedin_url)).filter(Boolean)]));
  }).catch((e) => { clear(out); out.appendChild(empty('Could not read the people', e.message)); });

  // ---- The connection-list lookup (kept from before): a name or a pasted profile URL. ----

  function asHandle(v) {
    const m = String(v || '').match(/linkedin\.com\/in\/([^/?#\s]+)/i);
    return m ? safeDecode(m[1]).toLowerCase() : null;
  }

  if (networkPrefill) { q.value = networkPrefill; NET.q = networkPrefill; networkPrefill = ''; setTimeout(() => run(), 0); }

  let mutualIndex = null;

  async function buildIndex() {
    if (mutualIndex) return mutualIndex;
    mutualIndex = {};
    try {
      const rows = await readRows('linkedin_mutual',
        'select=full_name,profile_url,mutual_to,mutual_count&limit=2000', 'li.mutual', { q: '' });
      for (const r of rows) {
        const h = asHandle(r.profile_url);
        if (h) mutualIndex[h] = r;
      }
    } catch (_) { /* the tab still works on names alone */ }
    return mutualIndex;
  }

  function run() {
    const raw = q.value.trim();
    clear(look);
    if (!raw) return;
    const handle = asHandle(raw);
    const term = handle || raw;
    const box = el('div', { class: 'net-lookup-box', style: 'margin-bottom:18px' });
    look.appendChild(el('div', { class: 'acts', style: 'justify-content:space-between;align-items:center;margin-bottom:8px' },
      el('b', { style: 'font-size:13px' }, 'In the LinkedIn connection list: “' + raw + '”'),
      el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => clear(look) }, 'Close')));
    look.appendChild(box);

    fill(box, async () => {
      const idx = await buildIndex();

      const conns = await readRows('linkedin_mutual',
        'select=*&or=(full_name.ilike.' + lk(term) + ',profile_url.ilike.' + lk(term) + ')'
        + '&order=mutual_count.desc&limit=60',
        'li.mutual', { q: raw });

      let mand = [];
      try {
        // The term is matched in the database, not in the first 400 rows an
        // unordered read happened to return.
        mand = await readRows('wi_mandates',
          'select=id,investor_name,organization_name,linkedin_url,qualification,investor_country'
          + '&linkedin_url=not.is.null&' + NOT_PENDING
          + '&or=(investor_name.ilike.' + lk(term) + ',organization_name.ilike.' + lk(term) + ',linkedin_url.ilike.' + lk(term) + ')'
          + '&order=id.desc&limit=200', 'wi.mandates.list', {});
      } catch (_) {}

      const seen = {};
      for (const c of conns) { const h = asHandle(c.profile_url); if (h) seen[h] = true; }

      const extra = mand.filter(m => {
        const h = asHandle(m.linkedin_url);
        if (h && seen[h]) return false;
        const hay = [m.investor_name, m.organization_name, h].filter(Boolean).join(' ').toLowerCase();
        return hay.indexOf(String(term).toLowerCase()) > -1;
      }).map(m => {
        const h = asHandle(m.linkedin_url);
        const known = h ? idx[h] : null;
        return {
          from_mandate: true,
          mandate: m,
          full_name: m.investor_name || m.organization_name || h,
          profile_url: m.linkedin_url,
          mutual_to: known ? known.mutual_to : null,
          mutual_count: known ? known.mutual_count : 0,
          in_contact_book: false
        };
      });

      return conns.concat(extra);
    }, (rows) => {
      if (!rows.length) {
        return box.appendChild(empty('Not a first-degree connection',
          asHandle(q.value)
            ? 'That profile is not in the cached connection list. They may still be in the contact book — check Contacts.'
            : 'No connection by that name. Try a surname on its own, or paste their profile URL.'));
      }
      for (const p of rows) {
        const who = Array.isArray(p.mutual_to) ? p.mutual_to.join(', ') : (p.mutual_to || '');
        const fromMandate = !!p.from_mandate;
        box.appendChild(entry({
          tone: fromMandate ? (who ? 'good' : 'signal') : (p.in_contact_book ? 'good' : 'accent'),
          rail: fromMandate ? 'wi' : ((p.mutual_count || 1) + '\u00D7'),
          action: p.full_name,
          who: who
            ? 'Mutual to ' + who
            : (fromMandate
                ? 'From a mandate \u2014 nobody at Taranis is connected to them'
                : 'Mutual to someone at Taranis'),
          evidence: [['profile ', p.profile_url], ['synced  ', fmtDate(p.last_synced)]],
          tags: (fromMandate
            ? [['from a mandate', 'signal'],
               who ? ['already connected', 'good'] : ['no connection yet', 'quiet']]
            : (p.in_contact_book ? [['in the book', 'good']] : [['not in the book', 'quiet']])),
          actions: p.profile_url ? [
            { label: 'View LinkedIn profile', primary: true,
              run: () => openExternal(p.profile_url) },
            fromMandate
              ? { label: 'View the mandate', run: () => openMandate(p.mandate) }
              : { label: 'View profile', run: () => openProfile({ name: p.full_name }) },
            { label: 'Copy the link', run: () => copy(p.profile_url) },
            { label: 'History', run: () => askAbout('What do we know about ' + p.full_name
                + ', and have we ever been in contact?') }
          ] : []
        }));
      }
    });
  }
};

/* ------------------------------------------------------------------- find */

let findState = { from: '', to: '', type: '', country: '', asset: '', strategy: '',
                  tmin: '', status: '', q: '' };
// 6 Dec 2026: the filters are kept in this browser, so a refresh shows the same search.
try { const s = JSON.parse(localStorage.getItem('taranis.findState') || 'null'); if (s && typeof s === 'object') for (const k in findState) if (typeof s[k] === 'string') findState[k] = s[k]; } catch (_) {}
function saveFindState() { try { localStorage.setItem('taranis.findState', JSON.stringify(findState)); } catch (_) {} }

const FIND_REJ = { rows: null, at: 0 };   // rejected investors for Find's Rejected outcome (7 Dec 2026), reused for 2 minutes
RENDER.find = function (body) {
  clear(body);

  const F = findState;
  const fields = [];
  const mk = (label, node, key) => {
    node.value = F[key] || '';
    fields.push([node, key]);
    if (node.tagName === 'SELECT' || node.type === 'date') {
      node.addEventListener('change', () => { F[key] = node.value; run(); });
    } else {
      node.addEventListener('input', () => {
        clearTimeout(mk._t);
        mk._t = setTimeout(() => { F[key] = node.value; run(); }, 150);
      });
    }
    return el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, label), node);
  };
  const sel = (opts) => {
    const s = el('select', { class: 'search' });
    for (const [v, l] of opts) s.appendChild(el('option', { value: v }, l));
    return s;
  };

  // 6 Dec 2026: the Opportunities look: one compact panel, small labels, rounded fields in a grid, the active filters as
  // removable chips, the result count as a pill. The investor cards below are unchanged.
  const panel = el('div', { class: 'card find-panel' });
  const findScope = el('span');
  const sortBar = sortControl('find', () => run(), findScope);
  const out   = el('div');
  body.append(panel, sortBar, out);

  const fFrom = el('input', { class: 'search', type: 'date' });
  const fTo   = el('input', { class: 'search', type: 'date' });
  const fType = sel([['', 'Any investor type']]);
  const fGeo  = sel([['', 'Anywhere']]);
  const COUNTRY_NAMES = { GB: 'United Kingdom', US: 'United States', CH: 'Switzerland',
    SG: 'Singapore', AE: 'UAE', SA: 'Saudi Arabia', DE: 'Germany', FR: 'France',
    HK: 'Hong Kong', CA: 'Canada', AU: 'Australia', IE: 'Ireland', NL: 'Netherlands',
    SE: 'Sweden', NO: 'Norway', DK: 'Denmark', IT: 'Italy', ES: 'Spain', LU: 'Luxembourg',
    IL: 'Israel', JP: 'Japan', CN: 'China', IN: 'India' };

  // Type and country are read in one normal form by both the facet counts and
  // the filter, so a count can never promise rows the filter will not return.
  // "Multi-Family Office", "multi-family office" and "multi_family_office" are
  // one type; "family office" is its own type, not a prefix of the others.
  const typeKey = (m) => String(m.investor_type || '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  const geoKey  = (m) => String(m.investor_country || '').trim().toUpperCase();

  // Each facet counts investors (one per investor, as the list shows them)
  // among the rows that pass every OTHER filter, so "(113)" is exactly what
  // selecting it returns.
  function fillFacets() {
    const facet = (node, key, getKey, label) => {
      const keep = findState[key] || '';
      // 7 Dec 2026: every value found on any alert of a card the other filters leave in; each count is the cards that
      // choosing that value shows (the filter is set to it and the list's own test is run), so a count always matches.
      const groups = new Map(), spell = new Map();
      for (const m of all) {
        if (!matches(m, key)) continue;
        for (const x of rowsOf(m)) {
          const k = getKey(x);
          if (!k) continue;
          if (!groups.has(k)) { groups.set(k, 0); spell.set(k, new Map()); }
          const sp = spell.get(k), raw = String(key === 'type' ? x.investor_type : x.investor_country).trim();
          sp.set(raw, (sp.get(raw) || 0) + 1);
        }
      }
      while (node.options.length > 1) node.remove(1);
      const counts = [...groups.keys()].map(k => { const was = findState[key]; findState[key] = k; const n = all.filter(m => matches(m)).length; findState[key] = was; return [k, n]; });
      if (keep && !groups.has(keep)) counts.push([keep, 0]);
      for (const [k, n] of counts.sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))) {
        const sp = spell.get(k);
        const raw = sp ? [...sp].sort((a, b) => b[1] - a[1])[0][0] : k;
        node.appendChild(el('option', { value: k }, label(k, raw) + '  (' + n + ')'));
      }
      node.value = keep;
    };
    facet(fType, 'type', typeKey, (k, raw) => raw.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()));
    facet(fGeo, 'country', geoKey, (k) => COUNTRY_NAMES[k] || k);
    // The fixed lists, counted the same way: the investors the list shows if
    // that option is picked, every other filter applied.
    const countWith = (key, v) => {
      const keep = findState[key];
      findState[key] = v;
      const rows = all.filter(m => matches(m));
      findState[key] = keep;
      return rows.length;   // cards are already one per investor
    };
    fillCountedSelect(fAsset, FIND_ASSETS, findState.asset || '', (v) => countWith('asset', v));
    fillCountedSelect(fStrat, FIND_STRATEGIES, findState.strategy || '', (v) => countWith('strategy', v));
    fillCountedSelect(fTick, FIND_TICKETS, findState.tmin || '', (v) => countWith('tmin', v));
    fillCountedSelect(fStat, FIND_OUTCOMES, findState.status || '', (v) => countWith('status', v));
  }
  const FIND_ASSETS = [['', 'Any asset class'], ['hedge', 'Hedge funds'], ['equit', 'Equities'],
    ['credit', 'Credit'], ['private', 'Private markets'], ['real', 'Real assets'],
    ['multi', 'Multi-asset']];
  const FIND_STRATEGIES = [['', 'Any strategy'], ['equity_long_short', 'Equity long/short'],
    ['macro', 'Macro'], ['cta', 'CTA / managed futures'], ['market_neutral', 'Market neutral'],
    ['quant', 'Quant / systematic'], ['multi_strategy', 'Multi-strategy'], ['event', 'Event driven'],
    ['__tech', 'Technology']];
  const FIND_TICKETS = [['', 'Any ticket'], ['100000', 'USD 100k and up'],
    ['1000000', 'USD 1m and up'], ['5000000', 'USD 5m and up'], ['10000000', 'USD 10m and up']];
  /* EDIT 9 — Outcome dropdown on the fine-grained re-score bands. */
  const FIND_OUTCOMES = [['', 'Any outcome'], ['matched', 'Matched'],
    ['uncertain', 'Review / tech-only'], ['low', 'Low fit (macro / CTA)'],
    ['needs_data', 'No data available on the platform'], ['rejected', 'Rejected'],
    ['approved', 'Approved by a person'], ['notapproved', 'Not approved yet'],
    ['unread', 'Unread']];
  const fAsset = sel(FIND_ASSETS);
  const fStrat = sel(FIND_STRATEGIES);
  const fTick = sel(FIND_TICKETS);
  const fStat = sel(FIND_OUTCOMES);
  const fQ    = el('input', { class: 'search', type: 'search',
    placeholder: 'Name, organisation or what the alert said\u2026' });

  const activeRow = el('div', { class: 'find-active' });
  const clearBtn = el('button', { class: 'find-clear', type: 'button' }, 'Clear all');
  panel.append(
    el('div', { class: 'find-top' }, mk('Name, wording or With Intelligence ID', fQ, 'q'), clearBtn),
    el('div', { class: 'find-grid' },
      mk('Alert dated from', fFrom, 'from'), mk('Alert dated to', fTo, 'to'),
      mk('Investor type', fType, 'type'), mk('Geography', fGeo, 'country'),
      mk('Asset class', fAsset, 'asset'), mk('Strategy', fStrat, 'strategy'),
      mk('Minimum ticket', fTick, 'tmin'), mk('Outcome', fStat, 'status')),
    activeRow);

  clearBtn.addEventListener('click', () => {
    // Clear the fields in place (the inputs write into this same object) and
    // redraw from the rows already loaded.
    for (const k of ['from', 'to', 'type', 'country', 'asset', 'strategy', 'tmin', 'status', 'q']) F[k] = '';
    for (const [node] of fields) { node.value = ''; if (node._dd) ddSync(node); }
    run();
  });
  // The active filters as chips; × removes one.
  const FIND_LABELS = { q: 'Search', from: 'From', to: 'To', type: 'Type', country: 'Geography', asset: 'Asset class', strategy: 'Strategy', tmin: 'Ticket', status: 'Outcome' };
  function paintActive() {
    clear(activeRow);
    for (const [node, key] of fields) {
      if (!F[key]) continue;
      const txt = node.tagName === 'SELECT' ? String((node.options[node.selectedIndex] || {}).textContent || F[key]).replace(/\s+\(\d+\)$/, '') : F[key];
      activeRow.appendChild(el('button', { type: 'button', class: 'find-chip', title: 'Remove this filter',
        onclick: () => { F[key] = ''; node.value = ''; if (node._dd) ddSync(node); run(); } }, FIND_LABELS[key] + ': ' + txt, el('span', { 'aria-hidden': 'true' }, ' ×')));
    }
    activeRow.hidden = !activeRow.childNodes.length;
    clearBtn.disabled = !Object.values(F).some(v => v);
  }

  let all = null, allInvestors = 0;
  const jarr = (v) => {
    let x = v;
    for (let i = 0; i < 2 && typeof x === 'string'; i++) { try { x = JSON.parse(x); } catch (_) { x = []; } }
    return Array.isArray(x) ? x.map(s => String(s).toLowerCase()) : [];
  };

  // skip names one filter to leave out, for that facet's own counts.
  // 7 Dec 2026: a card is one investor with its alerts folded in (_intentions). The alert-level filters (date, type,
  // country, asset class, strategy, ticket, search) pass when ANY of its alerts passes them, as Find did before; the
  // outcome filters read the card's own (calculated) verdict, the one Opportunities shows.
  const rowsOf = (m) => [m].concat(Array.isArray(m._intentions) ? m._intentions.filter(x => x && x !== m) : []);
  const alertsIn = (cards) => cards.reduce((n, m) => n + (m._alertCount || (Array.isArray(m._intentions) ? m._intentions.length : 1)), 0);
  function rowPasses(x, skip) {
    const F = findState;
    const d = x.alert_date || (x.source_email_date || '').slice(0, 10) || (x.created_at || '').slice(0, 10);
    if (F.from && (!d || d < F.from)) return false;
    if (F.to   && (!d || d > F.to))   return false;
    if (F.type && skip !== 'type' && typeKey(x) !== F.type) return false;
    if (F.country && skip !== 'country' && geoKey(x) !== F.country) return false;
    if (F.asset    && !assetMatches(jarr(x.asset_classes), F.asset))            return false;
    if (F.strategy === '__tech' && !techOf(x))                                  return false;
    if (F.strategy && F.strategy !== '__tech' && !jarr(x.strategies).some(s => s.includes(F.strategy))) return false;
    if (F.tmin) {
      const t = Number(x.ticket_max_usd || x.ticket_min_usd || 0);
      if (!(t >= Number(F.tmin))) return false;
    }
    if (F.q) {
      // 6 Dec 2026: also the With Intelligence investor id and the record number ("3951" finds TRS).
      const q = F.q.toLowerCase().trim();
      const wi = String((evidenceObj(x) || {}).wi_investor_id || '');
      const hay = [x.investor_name, x.organization_name, x.contact_name,
                   x.intention_summary, x.investor_city, commentsText(x)].join(' ').toLowerCase();
      if (!hay.includes(q) && !(wi && wi === q) && String(x.id) !== q.replace(/^#/, '')) return false;
    }
    return true;
  }
  function matches(m, skip) {
    const F = findState;
    if (!rowsOf(m).some(x => rowPasses(x, skip))) return false;
    /* EDIT 9 — status filter on new_qualification bands, falling back to qualification. */
    const nq = String(m.new_qualification || '').toLowerCase();
    if (F.status === 'unread')           { if (m.seen_at) return false; }
    else if (F.status === 'approved')    { if (!isApproved(m)) return false; }
    else if (F.status === 'notapproved') { if (isApproved(m)) return false; }
    else if (['matched','uncertain','low','needs_data','rejected'].indexOf(F.status) >= 0) {
      // bandOf, as the card's tag reads it: a row with neither column set is
      // "uncertain", and is found under that filter.
      if (bandOf(m) !== F.status) return false;
    }
    else if (F.status && m.qualification !== F.status) return false;
    return true;
  }

  // One card per investor, as on every other mandate tab. The card is the
  // investor's best verdict among the rows that matched; all of those rows are
  // folded into its intentions list (_intentions).
  const VERDICT_RANK = { matched: 0, uncertain: 1, low: 2, needs_data: 3, rejected: 4 };
  function bestOf(rows) {
    const rank = (m) => { const q = bandOf(m); return q in VERDICT_RANK ? VERDICT_RANK[q] : 5; };
    const fit = (m) => { const n = Number(m.new_fit_score); return isFinite(n) && m.new_fit_score !== null ? n : -1; };
    return rows.slice().sort((a, b) => rank(a) - rank(b)
      || (isApproved(b) ? 1 : 0) - (isApproved(a) ? 1 : 0)
      || fit(b) - fit(a) || (Number(b.id) || 0) - (Number(a.id) || 0))[0];
  }
  function investorCards(rows) {
    return dedupeInvestors(rows).map(c => c._intentions
      ? Object.assign({}, bestOf(c._intentions), { _intentions: c._intentions, _alertCount: c._alertCount }) : c);
  }

  function run() {
    if (!all) return;
    clear(out);
    saveFindState();
    fillFacets();
    paintActive();
    // The records are already one card per investor (the Opportunities loader folds repeat alerts into _intentions).
    const matched = all.filter(m => matches(m));
    const rows = sortMandates(matched, sortModeOf('find'));
    findScope.textContent = 'Sorts all ' + allInvestors + ' investors';
    const anyFilter = Object.values(findState).some(v => v);

    out.appendChild(el('div', { class: 'find-count' },
      el('span', { class: 'find-count-n' }, anyFilter ? rows.length + ' of ' + allInvestors : String(allInvestors)),
      // Alerts: the distinct alerts folded into the cards (_alertCount), not the number of cards.
      el('span', null, anyFilter ? ' investors match \u00B7 ' + alertsIn(matched) + ' alert' + (alertsIn(matched) === 1 ? '' : 's')
        : ' investors \u00B7 ' + alertsIn(all) + ' alerts \u2014 narrow them above')));

    if (!rows.length) {
      return out.appendChild(empty('Nothing matches',
        'Widen a filter. Geography and asset class are the two that most often exclude everything.'));
    }

    // 7 Dec 2026: the Opportunities card itself (opportunityCard), from the same records Opportunities loads.
    ensureAllocCss();
    const grid = el('div', { class: 'matchgrid' });
    out.appendChild(grid);
    const back = () => () => { OPPS_ROWS = null; go('find'); };
    for (const m of rows.slice(0, 200)) grid.appendChild(opportunityCard(m, { stay: back, redraw: () => run() }));
    if (rows.length > 200) {
      out.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px;margin-top:14px' },
        'Showing the first 200. Narrow the filters to see the rest.'));
    }
  }

  out.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px' }, 'Loading\u2026'));
  // 7 Dec 2026: the same records Opportunities shows (loadOpportunities: the pipeline, one card per investor, with the
  // allocator file merged in), plus the rejected investors so the Rejected outcome still finds them. One source: no
  // second copy or transformation of an investor that Opportunities shows.
  fill(out, async () => {
    if (DEMO) return [];
    // Reuse what Opportunities loaded in the last 2 minutes (Refresh reloads); otherwise load it the same way.
    const fresh = (at) => at && Date.now() - at < 120000;
    const open = OPPS_ROWS && fresh(OPPS_AT) ? OPPS_ROWS : await loadOpportunities();
    let rej = [];
    if (FIND_REJ.rows && fresh(FIND_REJ.at)) rej = FIND_REJ.rows;
    else {
      try { rej = dedupeInvestors(await readAllRows('wi_mandates', 'select=' + MANDATE_LIST_COLS + '&' + VERDICT_REJECTED + '&order=id.desc')); FIND_REJ.rows = rej; FIND_REJ.at = Date.now(); }
      catch (_) { rej = []; }
    }
    const keys = new Set(open.map(m => investorKey(m)).filter(Boolean));
    return open.concat(rej.filter(m => { const k = investorKey(m); return !k || !keys.has(k); }));
  }, (rows) => { all = rows; allInvestors = rows.length; run(); });
};

/* ------------------------------------------------------------- search */

// Type part of a company's name and pick it from what we already hold.
// Suggestions come from console_search_suggest (schema-13): investor and
// organisation names on mandates and the companies in the contact book, merged
// case-insensitively and matched on any part of a word or a close spelling.
// Picking one loads console_search_company: its mandates, contacts, documents
// and LinkedIn network. Both read straight from Supabase like the other tabs
// and fall back to the gateway's search.suggest / search.company actions.
// Everything from the database is written with textContent (el()), never HTML.
let SEARCH_BACK = null;                    // a page to return to, when Search was opened from one
let searchLast = '';                       // the company on screen, kept across visits
const SEARCH_MIN = 2, SEARCH_WAIT_MS = 200, SEARCH_LIMIT = 10;
// 10 Dec 2026 (schema-45): 'allocator' is the enriched allocator file, shown apart from the alert records.
const SEARCH_KIND = { mandate: 'WI mandate', contact: 'Contact book', comment: 'Comments', allocator: 'Allocator file' };

async function searchSuggest(q) {
  if (DEMO) {
    const d = await demoResponse('search.suggest');
    const lq = q.toLowerCase();
    return searchGroup((d.suggestions || []).filter(s => s.name.toLowerCase().includes(lq)), null);
  }
  let r;
  // 8 Dec 2026: more names than are shown, so the variants of one investor can be grouped before the list is cut.
  try { r = await supaRpc('console_search_suggest', { p_q: q, p_limit: SEARCH_LIMIT * 3 }); }
  catch (e) {
    if (e.message !== 'NO_SUPABASE') throw e;
    r = await callGateway('search.suggest', { q, limit: SEARCH_LIMIT * 3 });
  }
  const rows = Array.isArray(r) ? r : ((r && r.suggestions) || []);
  let ids = null;
  try { ids = await searchIdentities(rows.map(s => String(s.name || ''))); } catch (_) { /* grouped by exact name only */ }
  return searchGroup(rows, ids);
}

/* One Search result per investor (8 Dec 2026). The database suggests names grouped by their exact lowercase spelling, so
   "Example Retirement System (ERS)" (the investor name) and "Example Retirement System" (the
   organisation name on one of its rows) came back as two investors. Names are now grouped when they share a name key
   (searchKey: an abbreviation in brackets, punctuation, apostrophes, "&"/"and", a leading "the" and legal suffixes do not
   count) AND do not point at two different With Intelligence investors: the WI id is the identity, the name only a key.
   A name seen only as the organisation name of another investor's rows keeps that investor's WI id only when its key
   is the same as that investor's own name (so "Harbor Investments" on another firm's rows stays apart from
   "Harbor Investments (HIM)"). Names with no WI id (contact book) join a group only when it has at most one WI id.
   Nothing is changed in the database: this is how the list is drawn and what a pick opens. */
const SEARCH_SUFFIX = /\s+(llc|ltd|limited|inc|incorporated|plc|pte|lp|llp|sa|ag|gmbh|corp|corporation|co)$/;
function searchKey(name) {
  let s = String(name || '').replace(/&#34;|&quot;/g, '"').replace(/[‘’´`]/g, "'");
  // A bracketed abbreviation ("(ERS)", "(CalERS)") or a quoted short name ("(\"Example\")") is not part of the
  // name; a bracket with ordinary words ("(Minnesota)", "(Lu)", "(infrastructure)") is.
  s = s.replace(/\s*\(\s*(?:[A-Z0-9&.\-\s]{2,}|[A-Z][a-z]*[A-Z][A-Za-z0-9]*|["'][^)]*["']?)\s*\)/g, ' ');
  s = s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the\s+/, '');
  for (let i = 0; i < 2; i++) s = s.replace(SEARCH_SUFFIX, '');
  return s.trim();
}
// 17 Dec 2026: one With Intelligence alert stored several times (one row per email it came in) is one mandate in the
// counts, as Search shows it as one card: the same investor, alert date, alert type and text. A row with no text counts
// on its own.
function searchAlertKey(m, wi) {
  const txt = String((m && m.intention_summary) || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!txt) return 'id:' + (m && m.id);
  const who = wi || String((m && (m.organization_name || m.investor_name)) || '').trim().toLowerCase();
  return [who, String((m && m.alert_date) || '').slice(0, 10), String((m && m.alert_type) || '').toLowerCase(), txt].join('|');
}
// The mandate rows behind each suggested name (read-only; the rows Search counts: pending and merged rows are left out).
// Per name: the rows carrying it as investor name, and the rows carrying it only as organisation name (whose investor
// name, and WI id, are another's).
async function searchIdentities(names) {
  const uniq = [...new Set(names.filter(Boolean))].slice(0, 60);
  if (!uniq.length) return null;
  const list = uniq.map(n => '"' + n.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"').join(',');
  const rows = (await supaSelect('wi_mandates', 'select=id,investor_name,organization_name,validation_status,alert_date,alert_type,intention_summary,wi:evidence->>wi_investor_id'
    + '&or=' + encodeURIComponent('(investor_name.in.(' + list + '),organization_name.in.(' + list + '))') + '&limit=3000'))
    .filter(x => !['pending', 'merged'].includes(x.validation_status));
  const byName = new Map();   // lowercase name -> { own:[{id,wi}], viaOrg:[{id,wi,owner}] }
  const slot = (k) => { if (!byName.has(k)) byName.set(k, { own: [], viaOrg: [] }); return byName.get(k); };
  const seen = new Set();
  for (const m of rows) {
    if (seen.has(m.id)) continue; seen.add(m.id);
    const inv = String(m.investor_name || '').trim(), org = String(m.organization_name || '').trim(), wi = m.wi ? String(m.wi) : '';
    const k = searchAlertKey(m, wi);
    if (inv) slot(inv.toLowerCase()).own.push({ id: m.id, wi, k });
    if (org && org.toLowerCase() !== inv.toLowerCase()) slot(org.toLowerCase()).viaOrg.push({ id: m.id, wi, owner: inv, k });
  }
  for (const s of byName.values()) {
    s.wi = new Set(s.own.map(r => r.wi).filter(Boolean));
    s.ownerNames = new Set(s.viaOrg.map(r => r.owner));
    s.ownerWi = new Set(s.viaOrg.map(r => r.wi).filter(Boolean));
  }
  return byName;
}
function searchGroup(rows, ids) {
  const info = (s) => (ids && ids.get(String(s.name || '').trim().toLowerCase())) || null;
  // A name that is never an investor name, only the organisation name on one investor's rows (a short form, or a
  // headline stored as a name), belongs with that investor: it is folded into that investor's result when it is listed.
  const orgOnly = (s) => { const i = info(s); return !!(i && !i.own.length && i.viaOrg.length && (i.ownerWi.size === 1 || (!i.ownerWi.size && i.ownerNames.size === 1))); };
  const keyed = new Map(), later = [];
  for (const s of rows) {
    if (orgOnly(s)) { later.push(s); continue; }
    const k = searchKey(s.name) || String(s.name || '').toLowerCase();
    if (!keyed.has(k)) keyed.set(k, []);
    keyed.get(k).push(s);
  }
  const groups = [];
  for (const members of keyed.values()) {
    const wiOf = (s) => { const i = info(s); return i ? [...i.wi] : []; };
    const all = new Set(members.flatMap(wiOf));
    if (all.size <= 1) { groups.push(members); continue; }
    // Different WI investors behind one name key: one result per WI id; a name with no WI id, or with several, stays
    // on its own rather than being given to one of them.
    const by = new Map();
    for (const s of members) {
      const w = wiOf(s);
      if (w.length === 1) { if (!by.has(w[0])) by.set(w[0], []); by.get(w[0]).push(s); }
      else groups.push([s]);
    }
    groups.push(...by.values());
  }
  for (const s of later) {
    const i = info(s), w = [...i.ownerWi][0], owner = [...i.ownerNames][0];
    const home = groups.find(g => g.some(m => { const j = info(m); return (w && j && j.wi.size === 1 && j.wi.has(w)) || (!w && String(m.name || '').toLowerCase() === String(owner).toLowerCase()); }));
    if (home) home.push(s); else groups.push([s]);
  }
  const out = groups.map(g => searchMerge(g, info));
  // Keep the database's order (best match first): a result sits where its first name was.
  const pos = new Map(rows.map((s, i) => [s, i]));
  out.sort((a, b) => Math.min(...a._src.map(s => pos.get(s))) - Math.min(...b._src.map(s => pos.get(s))));
  return out;
}
function searchMerge(members, info) {
  const kinds = new Set(), wi = new Set();
  let contacts = 0, known = true;
  for (const s of members) { const i = info(s); if (i) (i.own.length ? i.wi : i.ownerWi).forEach(x => wi.add(x)); }
  // Rows of another WI investor that only carry the name as their organisation name are not this investor's records.
  const mine = (r) => !wi.size || !r.wi || wi.has(r.wi);
  const mandates = new Set(), wiById = {};
  for (const s of members) {
    String(s.kind || '').split(',').filter(Boolean).forEach(k => kinds.add(k));
    const i = info(s);
    if (i) {
      for (const r of i.own.concat(i.viaOrg)) { wiById[r.id] = r.wi; if (mine(r)) mandates.add(r.k || r.id); }
      // The database counts one per source name: investor names, other organisation names, then contacts.
      if (String(s.kind || '').includes('contact')) contacts += Math.max(0, (Number(s.count) || 0) - i.own.length - i.viaOrg.length);
    } else if (String(s.kind || '').split(',').includes('contact') && !String(s.kind || '').includes('mandate')) contacts += Number(s.count) || 1;
    else if (String(s.kind || '') === 'allocator') { /* only in the allocator file: no mandates or contacts to count */ }
    else known = false;
  }
  // The name shown: the one most of the investor's own rows carry; then the longest (it usually keeps the abbreviation).
  const score = (s) => { const i = info(s); return [(i && i.own.length) || 0, String(s.name || '').length]; };
  const best = members.slice().sort((a, b) => { const x = score(a), y = score(b); return y[0] - x[0] || y[1] - x[1]; })[0];
  const names = [...new Set(members.map(s => String(s.name || '')))];
  const only = members.length === 1 ? info(members[0]) : null;
  // A name left on its own that is only another investor's organisation name says whose records it is on.
  const onRecordsOf = only && !only.own.length && only.ownerNames.size ? [...only.ownerNames].join('; ') : null;
  return { name: best.name, names, kind: [...kinds].join(','), count: members.reduce((a, s) => a + (Number(s.count) || 0), 0),
    mandates: known ? mandates.size : null, contacts: known ? contacts : null, wi: [...wi], wiById, onRecordsOf, _src: members };
}

async function searchCompany(name) {
  if (DEMO) return demoResponse(/eastbrook/i.test(String(name || '')) ? 'search.company.eastbrook' : 'search.company');
  try { return await supaRpc('console_search_company', { p_name: name }); }
  catch (e) {
    if (e.message !== 'NO_SUPABASE') throw e;
    return await callGateway('search.company', { name });
  }
}

function ensureSearchCss() {
  if (document.getElementById('taranis-search-css')) return;
  const s = document.createElement('style');
  s.id = 'taranis-search-css';
  s.textContent =
    ".srch{position:relative;max-width:640px}"
  + ".srch .search{width:100%;box-sizing:border-box;font-size:15px;padding:12px 14px}"
  + ".srch-list{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:20;margin:0;padding:4px;list-style:none;background:var(--card);border:1px solid var(--rule);border-radius:8px;box-shadow:var(--shadow);max-height:360px;overflow:auto}"
  + ".srch-list[hidden]{display:none}"
  + ".srch-opt{display:flex;justify-content:space-between;gap:12px;align-items:baseline;padding:8px 10px;border-radius:6px;cursor:pointer}"
  + ".srch-opt[aria-selected=true]{background:var(--accent-soft)}"
  + ".srch-opt .nm{color:var(--ink);display:flex;flex-direction:column;min-width:0}"
  + ".srch-opt .aka{font-size:11.5px;color:var(--ink-3);margin-top:1px}"
  + ".srch-aka{font-size:12.5px;color:var(--ink-3);margin:0 0 4px}"
  + "@media (max-width:640px){.srch-opt{flex-direction:column;align-items:flex-start;gap:2px}.srch-opt .kd{white-space:normal}}"
  + ".srch-opt .kd{font-size:11px;color:var(--ink-3);white-space:nowrap}"
  + ".srch-status{font-size:12.5px;color:var(--ink-3);margin:8px 2px 0;min-height:1.2em}"
  + ".srch-h{font-family:var(--font-display);font-size:22px;font-weight:400;margin:22px 0 4px;color:var(--ink)}"
  + ".srch-sec{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin:22px 0 8px}"
  + ".srch-none{font-size:13px;color:var(--ink-3);margin:0}"
  // 17 Dec 2026: the Search results are Opportunities cards (matchCard) in the same grid; Search adds the status under the
  // name, the tags and the source line. The line under the investor name says where the investor sits.
  + ".srch-sum{font-size:12.5px;color:var(--ink-3);margin:-4px 0 10px}"
  + ".srch-lead{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:13px;color:var(--ink-2);margin:6px 0 4px}"
  // 21 Dec 2026: an investor's news alerts as a short list (date, headline, alert number, links), not investor cards.
  + ".srch-news{list-style:none;margin:0;padding:0;max-width:820px;border-top:1px solid var(--rule)}"
  + ".srch-news-item{display:grid;grid-template-columns:96px minmax(0,1fr);gap:2px 14px;padding:10px 2px;border-bottom:1px solid var(--rule);font-size:13.5px;line-height:1.45}"
  + ".srch-news-date{color:var(--ink-3);font-size:12.5px;white-space:nowrap}"
  + ".srch-news-head{color:var(--ink);overflow-wrap:anywhere}"
  + ".srch-news-src{grid-column:2;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;font-size:12.5px;color:var(--ink-3)}"
  + "@media (max-width:640px){.srch-news-item{grid-template-columns:minmax(0,1fr)}.srch-news-src{grid-column:1}}"
  + ".srch-card-status{display:flex;flex-direction:column;align-items:flex-start;gap:6px;margin:6px 0 8px}"
  + ".srch-pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;line-height:1.2;padding:4px 10px;border-radius:999px;border:1px solid var(--rule);color:var(--ink-2);background:var(--card);white-space:normal}"
  + ".srch-pill::before{content:'';flex:none;width:7px;height:7px;border-radius:50%;background:currentColor}"
  + ".srch-pill.good{color:var(--good);background:var(--good-soft);border-color:transparent}"
  + ".srch-pill.signal{color:var(--signal);background:var(--signal-soft);border-color:transparent}"
  + ".srch-pill.bad{color:var(--bad);background:var(--bad-soft);border-color:transparent}"
  + ".srch-card-where{font-size:12.5px;color:var(--ink-3)}"
  + ".srch-card-quote{margin:12px 0 0;font-size:13.5px;line-height:1.5;color:var(--ink)}.srch-card-quote .k{display:block;font-size:11.5px;color:var(--ink-3)}.srch-card-quote p{margin:2px 0 0;overflow-wrap:anywhere}"
  + ".srch-card-tags{display:flex;gap:6px;flex-wrap:wrap}"
  + ".srch-card-tags .tag{margin:0}"
  + ".srch-card-src{font-size:12.5px;color:var(--ink-3);display:flex;gap:6px 12px;flex-wrap:wrap;align-items:center;min-width:0;margin-top:12px;padding-top:10px;border-top:1px solid var(--rule)}";
  document.head.appendChild(s);
}

/* Search shows the same status as the other tabs (16 Dec 2026). The search RPC returns a short row (no strategies,
   asset classes, evidence, old qualification, validation status...), and the verdict used to be recalculated from that
   short row: on 16 Dec 2026, 65 of 358 mandate results showed another category than Opportunities (Matched cards as
   "Uncertain" or "Needs data"). Search now reads the same list columns as Opportunities for those ids (read-only) and
   says where each record sits: its Opportunities card's category when it is on one (the same oppsModeOf, so a record
   folded into another card shows that card's category), otherwise its own verdict.
   17 Dec 2026 (user: a university's two staff-news alerts showed "Rejected" while the university is Matched): a record
   on no Opportunities card was called Rejected whatever it was. Now (recordStatus):
   - Rejected only for a record with a rejection verdict: stored (new_qualification / qualification, as the Rejected
     page reads it) or the current rule's (oppsModeOf, as Opportunities leaves it out). A person's reject is Rejected.
   - An alert rejected automatically that is news, not a mandate (WI's "not a mandate" tags as on the Rejected page's
     "Not a mandate" chip, manager news, or a people move: hires, departures, appointments) is "Not a mandate (news
     alert)": the same item-level reject that lets the investor's allocator have its own Opportunities card
     (allocAlertRejected). It is never counted as rejected. A reject of the investor itself (entityRejected, hedge funds
     checked as not bought) stays Rejected.
   - A record with no rejection of its own that is on no card (usually another record rejects the investor as a whole) is
     "Not listed in Opportunities", not "Rejected". */
const SEARCH_PLACE = {
  matched:  ['Opportunities · Matched', 'good'],
  review:   ['Opportunities · Under review', 'signal'],
  low:      ['Low fit', 'signal'],
  nodata:   ['No data available on the platform', ''],
  news:     ['Not a mandate (news alert)', ''],
  unlisted: ['Not listed in Opportunities', ''],
  rejected: ['Rejected', 'bad'],
  validate: ['To validate', 'signal']
};
const SEARCH_PLACE_ORDER = ['matched', 'review', 'low', 'nodata', 'validate', 'news', 'unlisted', 'rejected'];
// Staff news about an allocator (hires, departures, appointments). With Intelligence files these under "People": such an
// item is staff news unless it speaks of placing money (RE_PEOPLE_PLACES, as isManagerNews reads it) or of the portfolio.
// Without a tag the headline itself must name a move and a person's role; "hires first OCIO" or "hires three managers"
// is a mandate, not a person, and stays what its verdict says.
const RE_PEOPLE_PLAN = /\bplans? to\b|\bintends? to\b|\broster\b|\bmandates?\b|\brfps?\b|\btickets?\b/i;
const RE_STAFF_MOVE = /\b(re)?hir(es|ed|ing)\b|\bappoint(s|ed|ment)?\b|\bnam(es|ed)\b|\bjoin(s|ed)\b|\bpromot(es|ed|ion)\b|\bdepart(s|ed|ing|ure)?\b|\bleav(es|ing)\b|\bstep(s|ped|ping)? down\b|\bretir(es?|ed|ing|ement)\b|\bresign(s|ed|ation)?\b|\bexits?\b|\btaps\b|\badds\b|\brecruits\b|\bsucce(eds?|ssor)\b/i;
const RE_STAFF_ROLE = /\b(d?cio|ceo|coo|cfo|chief|chair(man|woman)?|president|head|director|officer|partner|associates?|analysts?|portfolio manager|veteran|vet|executive|trustee)\b/i;
const RE_STAFF_NOT = /allocat|\bcommit(s|ted|ting|ments?)?\b|\bsearch(es|ing)?\b|\bseed(s|ed|ing|ers?)?\b|\bseeks?\b|\blook(s|ing)? (for|to)\b|\binvests? in\b|\bo?cio (mandate|provider|search)\b|\bocio\b|\boutsourc/i;
function alertHeadline(m) {
  const labels = jsonArr(m && m.source_links).map(l => String((l && l.label) || '').replace(/\s+/g, ' ').trim()).filter(l => l && !/^view /i.test(l));
  return [labels.join(' | '), String((m && m.intention_summary) || '')].join(' | ');
}
function isNewsAlert(m) {
  if (!m || m._alloc) return false;
  if (isNotMandate(m)) return true;
  try { if (isManagerNews(m, sigText(m))) return true; } catch (_) { /* judged on the headline below */ }
  const tag = String(m.investor_tag || '').trim().toLowerCase();
  const h = [alertHeadline(m), m.requirements_raw, m.appetite_raw].map(x => String(x || '')).join(' | ').replace(RE_NEGATED, ' ');
  if (RE_PEOPLE_PLAN.test(h)) return false;
  if (tag === 'people') return !RE_PEOPLE_PLACES.test(h.toLowerCase());
  return !tag && RE_STAFF_MOVE.test(h) && RE_STAFF_ROLE.test(h) && !RE_STAFF_NOT.test(h);
}
// Rejected as an item (a news alert), not as the investor: the condition allocAlertRejected applies to a rejected row.
function newsReject(m) {
  if (!m || String(m.verdict_source || '') === 'manual') return false;
  if (isNotMandate(m)) return true;   // the Rejected page's own "Not a mandate" chip
  if (['no', 'not_allocator'].includes(String(m.hf_evidence || ''))) return false;
  return isNewsAlert(m) && !entityRejected(m);
}
// Where a row of the Rejected page's list belongs (20 Dec 2026): 'news' = the "Not a mandate" chip: a news alert set aside
// automatically (newsReject, the same rule as Search: staff news included); 'mandate' = a rejected mandate, a person's
// reject always here; null = not rejected (an open row the list reads with them). An item filed as "not a mandate" stays
// under that chip whatever its verdict reads, as before; staff news only when the row is really rejected.
function rejectedKind(m) {
  if (newsReject(m) && (isNotMandate(m) || effectivelyRejected(m))) return 'news';
  return effectivelyRejected(m) ? 'mandate' : null;
}
// What a news alert's card says it was set aside for, and its heading: the same words on Search and on Rejected.
const NEWS_REJECT_HEAD = ['Not a mandate', 'News alert, not an investor mandate'];
// 21 Dec 2026 (user: a university's news alerts under its approved card read "Asset classes do not include hedge funds",
// "No long/short or quant"): those are the screen's hard-criteria checks run on the news item's own text, which names no
// asset class or strategy. Shown on the card they read as a verdict on the investor and contradict its approved card. A
// news alert now says only why it is news, and that it says nothing about the investor's fit.
function newsRejectWhy(m) {
  let why;
  try {
    const h = alertHeadline(m), tag = String(m.investor_tag || '').trim().toLowerCase();
    why = isNotMandate(m) ? 'With Intelligence files it as not an investor mandate'
      : tag === 'people' || (RE_STAFF_MOVE.test(h) && RE_STAFF_ROLE.test(h)) ? 'Staff news: a hire, a departure or an appointment'
      : isManagerNews(m, sigText(m)) ? 'Manager news: about a fund manager, not money being placed'
      : 'News, not money being placed';
  } catch (_) { why = 'News, not money being placed'; }
  return ['Set aside automatically as news. ' + why + '.', 'It says nothing about whether the investor fits.'];
}
// The Related news alerts list on Search (21 Dec 2026): one line per news item, not a full investor card. Copies of one
// item (one row per email, or the same headline on the same day filed under another type) are one line; the sources add
// up. Each: { m (newest copy), date, headline, copies }.
function searchNewsItems(news) {
  const by = new Map();
  for (const p of news || []) {
    const m = p && p.m; if (!m) continue;
    const head = String(m.intention_summary || '').replace(/\s+/g, ' ').trim() || alertHeadline(m).replace(/^\s*\|\s*|\s*\|\s*$/g, '').trim();
    const k = head ? String(m.alert_date || '').slice(0, 10) + '|' + head.toLowerCase() : Symbol();
    const had = by.get(k), n = Number(m.source_count) || 1;
    if (!had) by.set(k, { m, date: m.alert_date || null, headline: head, copies: n });
    else had.copies += n;
  }
  return [...by.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}
function searchNewsList(items, open) {
  const ul = el('ul', { class: 'srch-news', 'aria-label': 'Related news alerts' });
  for (const it of items) {
    const m = it.m, id = Number(m.id) > 0 ? m.id : null;
    const links = [m.view_article_url ? extLink(m.view_article_url, 'Article') : null,
      m.view_intention_url ? extLink(m.view_intention_url, 'With Intelligence alert') : null].filter(uniqHref());
    ul.appendChild(el('li', { class: 'srch-news-item' },
      el('span', { class: 'srch-news-date' }, it.date ? fmtDate(it.date) : 'No date'),
      el('span', { class: 'srch-news-head' }, it.headline ? cutWords(it.headline, 200) : 'No headline on file'),
      el('span', { class: 'srch-news-src' },
        el('span', null, (id ? 'With Intelligence alert #' + id : 'With Intelligence alert') + (it.copies > 1 ? ' · ' + it.copies + ' sources' : '')),
        ...links,
        id && open ? el('button', { type: 'button', class: 'btn btn-sm btn-quiet', 'aria-label': 'Open alert #' + id + ': ' + (it.headline || 'news alert'), onclick: () => open(id) }, 'Open') : null)));
  }
  return ul;
}
// The Opportunities card a record is on: its own card, or the card its row is folded into (_intentions), or for an
// allocator from the file its own card or the pipeline card it is shown on (_allocs).
function searchCardOf(cards, rec) {
  if (!Array.isArray(cards) || !rec) return null;
  if (rec._allocId != null) {
    const id = String(rec._allocId);
    return cards.find(c => c && c._alloc && String(c._alloc.id) === id)
      || cards.find(c => c && Array.isArray(c._allocs) && c._allocs.some(a => a && String(a.id) === id)) || null;
  }
  const id = String(rec.id);
  return cards.find(c => c && !c._alloc && rowsOf(c).some(x => x && String(x.id) === id)) || null;
}
// A record's own status, from the functions Opportunities (oppsModeOf) and Rejected (effectivelyRejected, isNotMandate)
// use. { key, manual? }.
function recordStatus(m) {
  if (!m) return { key: 'nodata' };
  if (String(m.validation_status || '') === 'pending') return { key: 'validate' };
  const mode = oppsModeOf(m);
  const stored = String(m.new_qualification || m.qualification || '').trim().toLowerCase() === 'rejected';
  if (mode === 'rejected' || (stored && effectivelyRejected(m))) {
    if (String(m.verdict_source || '') === 'manual') return { key: 'rejected', manual: true };
    if (newsReject(m)) return { key: 'news' };
    return { key: 'rejected' };
  }
  return { key: mode };
}
// Where a record sits. cards: the Opportunities rows when loaded (OPPS_ROWS), else null (decided from the row itself).
function searchPlacement(rec, cards) {
  if (!rec) return { key: 'nodata' };
  if (String(rec.validation_status || '') === 'pending') return { key: 'validate' };
  const card = searchCardOf(cards, rec);
  if (card) {
    const k = oppsModeOf(card);
    const own = rec._allocId != null ? !!(card._alloc && String(card._alloc.id) === String(rec._allocId)) : String(card.id) === String(rec.id);
    return { key: k, card, folded: !own };
  }
  if (rec._allocId != null) {
    // An allocator from the file on no card while the file is merged in: its pipeline record's verdict stands (the record
    // is placed as any record); else its own row.
    const a = rec._alloc || (rec._row && rec._row._alloc) || null;
    if (Array.isArray(cards) && cards.some(c => c && c._alloc)) {
      const pipe = a && a.mandate_id != null ? ALLOC_PIPE.get(String(a.mandate_id)) : null;
      const s = pipe ? recordStatus(pipe) : { key: a && String(a.verdict || '').toLowerCase() === 'rejected' ? 'rejected' : 'unlisted' };
      return ['rejected', 'validate'].includes(s.key) ? s : { key: 'unlisted' };
    }
    return rec._row ? recordStatus(rec._row) : { key: 'nodata' };
  }
  const own = recordStatus(rec);
  // On no card while the list is loaded, with no verdict that keeps it out: usually another record rejects the investor
  // as a whole (openOpportunities' rejectedKeys). (Sample rows without a database id are placed from the row.)
  if (Array.isArray(cards) && Number(rec.id) > 0 && ['matched', 'review', 'low', 'nodata'].includes(own.key)) return { key: 'unlisted' };
  return own;
}
// The list columns of the mandates a search returned, merged onto its rows (the search's own match / source_count kept).
async function searchFullRows(mandates) {
  const ids = [...new Set((mandates || []).map(m => m && m.id).filter(id => id != null && /^\d+$/.test(String(id))))];
  if (DEMO || !ids.length) return mandates || [];
  const byId = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    const rows = await supaSelect('wi_mandates', 'select=' + MANDATE_LIST_COLS + '&id=in.(' + part.join(',') + ')&limit=' + part.length);
    for (const r of rows || []) byId.set(String(r.id), r);
  }
  return mandates.map(m => {
    const full = byId.get(String(m.id));
    return full ? Object.assign({}, full, { match: m.match, source_count: m.source_count }) : m;
  });
}
// A suggestion's status (17 Dec 2026): the category of the investor's Opportunities card when it has one (matched by its
// With Intelligence id, or by name for an allocator from the file), from the loaded Opportunities list; else nothing is
// claimed (the records' own statuses show once it is opened).
function searchSuggestStatus(s, cards) {
  if (!s || !Array.isArray(cards)) return null;
  const wi = new Set((s.wi || []).map(String));
  const keys = new Set((s.names || [s.name]).map(n => searchKey(n)).filter(Boolean));
  const card = cards.find(c => c && (rowsOf(c).some(x => { const w = x && (x._alloc ? x._alloc.wi_id : evidenceObj(x).wi_investor_id); return w && wi.has(String(w)); })
    || (c._alloc && keys.has(searchKey(c._alloc.name)))
    || (!wi.size && keys.has(searchKey(investorLabel(c))))));
  return card ? { key: oppsModeOf(card), card } : null;
}
function searchStatusPill(place) {
  const key = (place && place.key) || 'nodata';
  const [label, tone] = SEARCH_PLACE[key] || SEARCH_PLACE.nodata;
  return el('span', { class: 'srch-pill' + (tone ? ' ' + tone : ''), title: 'Where this record sits in the console' },
    label + (key === 'rejected' && place.manual ? ' by a person' : ''));
}
/* The Search result card (17 Dec 2026, user: "the cards' shape didn't change"): the Opportunities card itself (matchCard,
   in its allocator look, in the same grid), so a result has the same layout, sections and size as on Opportunities.
   Search adds only where the record sits (a pill under the name), the tags it had (sources, similar name, another
   investor's record) and its source line: "With Intelligence alert #…", the profile / intention / article links, Open. */
function searchResultCard(m, place, o) {
  o = o || {};
  const key = (place && place.key) || 'nodata';
  const tone = (SEARCH_PLACE[key] || SEARCH_PLACE.nodata)[1];
  const head = el('div', { class: 'srch-card-status' }, searchStatusPill(place));
  if (place && place.folded && place.card) head.appendChild(el('span', { class: 'srch-card-where' }, 'Shown in Opportunities on the card of ' + investorLabel(place.card) + '.'));
  if (key === 'unlisted') head.appendChild(el('span', { class: 'srch-card-where' }, 'It has no rejection of its own. Usually another record rejects the investor as a whole.'));
  if (o.tags && o.tags.length) {
    const t = el('div', { class: 'srch-card-tags' });
    for (const [l, c] of o.tags) t.appendChild(el('span', { class: 'tag ' + (c || '') }, l));
    head.appendChild(t);
  }
  // The contacts block of the Opportunities card; its links go to the Search source line, so each link shows once.
  const people = contactsLinks(m);
  const links = (o.links || []).concat([...people.querySelectorAll('.alst-links a')]).filter(uniqHref());
  people.querySelectorAll('.alst-links').forEach(n => n.remove());
  const src = el('div', { class: 'srch-card-src' }, o.source ? el('span', null, o.source) : null, ...links);
  const quote = o.quote ? el('div', { class: 'srch-card-quote' }, el('span', { class: 'k' }, 'What the alert said'), el('p', null, cutWords(String(o.quote), 320))) : null;
  return matchCard(m, {
    tone: tone || 'quiet', look: 'alc', place: key, title: o.title, status: head,
    reject: key === 'news' ? newsRejectWhy(m) : key === 'rejected',
    rejectHead: key === 'news' ? NEWS_REJECT_HEAD : null,
    noIntel: key === 'news', extra: [quote, people, src], actions: o.actions || []
  });
}
// One With Intelligence alert is one card: copies the search returned apart (the RPC also splits by email subject) are
// folded when they say the same and sit in the same place; the sources add up. The first one (newest) is kept.
function searchFoldCopies(placed) {
  const by = new Map();
  for (const p of placed) {
    const k = Number(p.m.id) > 0 ? searchAlertKey(p.m, String(evidenceObj(p.m).wi_investor_id || '')) + '|' + p.place.key + '|' + !!p.place.manual : Symbol();
    const had = by.get(k);
    if (!had) by.set(k, p);
    else had.m = Object.assign({}, had.m, { source_count: (Number(had.m.source_count) || 1) + (Number(p.m.source_count) || 1) });
  }
  return [...by.values()];
}
// The summary line of a result section: where the results sit, each kind counted once (news alerts never as rejected).
function searchPlaceSummary(list) {
  const n = {}; let byPerson = 0;
  for (const p of list) { n[p.place.key] = (n[p.place.key] || 0) + 1; if (p.place.key === 'rejected' && p.place.manual) byPerson++; }
  const inOpps = (n.matched || 0) + (n.review || 0);
  return [inOpps ? inOpps + ' in Opportunities' : '', n.low ? n.low + ' low fit' : '', n.nodata ? n.nodata + ' with no data' : '',
    n.validate ? n.validate + ' to validate' : '', n.news ? n.news + ' not a mandate (news alert' + (n.news > 1 ? 's' : '') + ')' : '',
    n.unlisted ? n.unlisted + ' not listed in Opportunities' : '',
    n.rejected ? n.rejected + ' rejected' + (byPerson ? ' (' + (byPerson === n.rejected ? 'by a person' : byPerson + ' by a person') + ')' : '') : '']
    .filter(Boolean).join('  ·  ');
}
// The line under the investor's name: where the investor sits, the allocator file first when it is in Opportunities
// through it; its news alerts are related alerts, not its status.
function searchLeadLine(placed, placedA) {
  const inOpps = (p) => ['matched', 'review'].includes(p.place.key);
  const best = (list) => list.filter(inOpps).sort((a, b) => SEARCH_PLACE_ORDER.indexOf(a.place.key) - SEARCH_PLACE_ORDER.indexOf(b.place.key))[0];
  const a = best(placedA), m = best(placed);
  const lead = a && (!m || SEARCH_PLACE_ORDER.indexOf(a.place.key) <= SEARCH_PLACE_ORDER.indexOf(m.place.key)) ? a : m;
  const news = searchNewsItems(placed.filter(p => p.place.key === 'news')).length;
  if (!lead && !news) return null;
  const bits = [];
  if (lead) bits.push(lead === a ? 'through the allocator file' : 'through a With Intelligence alert');
  if (news) bits.push(news + (news === 1 ? ' related news alert' : ' related news alerts') + ', not mandates');
  return { via: lead ? (lead === a ? 'allocator' : 'mandate') : null, key: lead ? lead.place.key : null,
    node: el('p', { class: 'srch-lead' }, lead ? searchStatusPill(lead.place) : null, el('span', null, bits.join('  ·  '))) };
}

RENDER.search = function (body) {
  clear(body);
  ensureSearchCss();
  // Opened from another page (the iConnections results): offer the way back.
  if (SEARCH_BACK) {
    const back = SEARCH_BACK;
    SEARCH_BACK = null;
    body.appendChild(el('div', { class: 'acts', style: 'margin-bottom:14px' },
      el('button', { class: 'btn btn-sm btn-quiet', onclick: () => go(back) }, '\u2190 Back to the iConnections results')));
  }

  const LIST_ID = 'srch-list';
  const input = el('input', {
    class: 'search', type: 'search', autocomplete: 'off', spellcheck: 'false',
    placeholder: 'Company name — e.g. mirab, pictet',
    role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false',
    'aria-controls': LIST_ID, 'aria-label': 'Search companies'
  });
  const list = el('ul', { class: 'srch-list', id: LIST_ID, role: 'listbox', hidden: '' });
  const status = el('p', { class: 'srch-status', 'aria-live': 'polite' });
  const detail = el('div');
  body.append(el('div', { class: 'srch' }, input, list), status, detail);

  let items = [], active = -1, timer = null, seq = 0;

  function closeList() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }
  function setActive(i) {
    const opts = list.querySelectorAll('[role=option]');
    opts.forEach((o, k) => o.setAttribute('aria-selected', k === i ? 'true' : 'false'));
    active = i;
    if (i >= 0 && opts[i]) {
      input.setAttribute('aria-activedescendant', opts[i].id);
      opts[i].scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }
  function drawList(q) {
    clear(list);
    if (!items.length) {
      closeList();
      status.textContent = 'No company matches “' + q + '”. Try fewer letters or another word in the name.';
      return;
    }
    status.textContent = items.length + (items.length === 1 ? ' match' : ' matches')
      + ' — arrow keys to move, Enter to open.';
    items.forEach((s, i) => {
      const kinds = String(s.kind || '').split(',').filter(Boolean)
        .map(k => SEARCH_KIND[k] || k).join(' · ');
      const n = Number(s.count) || 0;
      // What sits behind the result: mandates and contacts counted separately when the rows are known (8 Dec 2026).
      const parts = [];
      if (s.mandates != null || s.contacts != null) {
        if (s.mandates) parts.push(s.mandates + (s.mandates === 1 ? ' mandate' : ' mandates'));
        if (s.contacts) parts.push(s.contacts + (s.contacts === 1 ? ' contact' : ' contacts'));
      } else if (n > 1) parts.push(n + ' records');
      const others = (s.names || []).filter(x => x !== s.name);
      const st = searchSuggestStatus(s, OPPS_ROWS);
      if (st) parts.unshift((SEARCH_PLACE[st.key] || SEARCH_PLACE.nodata)[0]);
      const opt = el('li', { class: 'srch-opt', role: 'option', id: LIST_ID + '-' + i, 'aria-selected': 'false' },
        el('span', { class: 'nm' }, String(s.name || ''),
          others.length ? el('span', { class: 'aka' }, 'also listed as ' + others.join('; ')) : null,
          s.onRecordsOf ? el('span', { class: 'aka' }, 'organisation name on the records of ' + s.onRecordsOf) : null),
        el('span', { class: 'kd' }, [kinds].concat(parts).filter(Boolean).join('  ·  ')));
      // mousedown, not click: picking must happen before the input's blur closes the list.
      opt.addEventListener('mousedown', (e) => { e.preventDefault(); pick(s); });
      opt.addEventListener('mousemove', () => { if (active !== i) setActive(i); });
      list.appendChild(opt);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    setActive(-1);
  }

  async function suggest(q) {
    const my = ++seq;
    status.textContent = 'Searching…';
    try {
      const rows = await searchSuggest(q);
      // Allocators whose notes or comments mention the words, added to the
      // company names (or marked on the one already listed).
      try {
        await loadComments();
        const needle = q.toLowerCase(), byName = new Map();
        for (const c of COMMENTS.list) {
          if (String(c.body || '').toLowerCase().indexOf(needle) < 0 && String(c.investor_name || '').toLowerCase().indexOf(needle) < 0) continue;
          byName.set(c.investor_name, (byName.get(c.investor_name) || 0) + 1);
        }
        for (const [nm, n] of byName) {
          const k = searchKey(nm);
          const hit = rows.find(r => (r.names || [r.name]).some(x => String(x || '').toLowerCase() === String(nm).toLowerCase()))
            || rows.find(r => (r.names || [r.name]).some(x => searchKey(x) === k) && (r.wi || []).length <= 1);
          if (hit) hit.kind = String(hit.kind || '') + ',comment';
          else rows.push({ name: nm, names: [nm], kind: 'comment', count: n });
        }
      } catch (_) { /* names still come back without the comments */ }
      if (my !== seq) return;              // a newer keystroke has taken over
      items = rows.slice(0, SEARCH_LIMIT);
      drawList(q);
      // The statuses come from the Opportunities list (the shared load): drawn again once it is in.
      if (!OPPS_ROWS) (OPPS_LOADING || loadOpportunities()).then(() => { if (my === seq && !list.hidden) drawList(q); }, () => {});
    } catch (e) {
      if (my !== seq) return;
      items = []; closeList();
      status.textContent = 'Search failed: ' + e.message;
    }
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < SEARCH_MIN) {
      seq++; items = []; closeList();
      status.textContent = q.length ? 'Keep typing — two letters or more.' : '';
      return;
    }
    timer = setTimeout(() => suggest(q), SEARCH_WAIT_MS);
  });
  input.addEventListener('keydown', (e) => {
    const open = !list.hidden && items.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (open) setActive(active < items.length - 1 ? active + 1 : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open) setActive(active > 0 ? active - 1 : items.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open) pick(items[active >= 0 ? active : 0]);
    } else if (e.key === 'Escape') {
      if (!list.hidden) { e.preventDefault(); closeList(); }
    }
  });
  input.addEventListener('blur', closeList);
  input.addEventListener('focus', () => { if (items.length && input.value.trim().length >= SEARCH_MIN) drawList(input.value.trim()); });

  // A pick is a whole result: its shown name and every spelling grouped under it.
  function pick(s) {
    const target = typeof s === 'string' ? { name: s, names: [s] } : { name: s.name, names: s.names || [s.name], wi: s.wi || [], wiById: s.wiById || {} };
    clearTimeout(timer);
    seq++;
    input.value = target.name;
    closeList();
    status.textContent = '';
    searchLast = target;
    showCompany(target);
  }

  // summary (16 Dec 2026): a line under the heading saying where the results sit; given for the card sections only.
  function section(title, rows, draw, summary) {
    detail.appendChild(el('p', { class: 'srch-sec' }, title + '  ' + rows.length));
    if (!rows.length) { detail.appendChild(el('p', { class: 'srch-none' }, 'None on file.')); return; }
    if (summary) detail.appendChild(el('p', { class: 'srch-sum' }, summary));
    const stack = el('div', summary !== undefined ? { class: 'matchgrid srch-grid' } : null);
    for (const r of rows) stack.appendChild(draw(r));
    detail.appendChild(stack);
  }
  const https = (u) => /^https:\/\//i.test(String(u || '')) ? String(u) : null;
  const similar = (r) => r.match === 'partial' ? [['Similar name', 'quiet']] : [];

  // One investor, every spelling (8 Dec 2026): each name grouped under the result is looked up and the records are
  // combined, each record once (by its id; LinkedIn profiles by their URL). An exact-name match wins over a similar one.
  async function searchCompanyAll(names) {
    const res = await Promise.all(names.map(n => searchCompany(n)));
    const merge = (key, idOf) => {
      const m = new Map();
      for (const d of res) for (const r of ((d && d[key]) || [])) {
        const id = idOf(r); if (id == null) { m.set(Symbol(), r); continue; }
        const had = m.get(id);
        if (!had || (had.match === 'partial' && r.match !== 'partial')) m.set(id, r);
      }
      return [...m.values()];
    };
    return { mandates: merge('mandates', r => r.id), allocators: merge('allocators', r => r.id), contacts: merge('contacts', r => r.id),
      documents: merge('documents', r => r.id || r.doc_key), network: merge('network', r => r.profile_url || null) };
  }
  function showCompany(target) {
    const t = typeof target === 'string' ? { name: target, names: [target] } : target;
    const name = t.name, names = t.names && t.names.length ? t.names : [name];
    fill(detail, async () => {
      await loadComments().catch(() => {});
      let d = await (names.length > 1 ? searchCompanyAll(names) : searchCompany(name));
      // 10 Dec 2026: an allocator from the file is drawn from its full row (score, With Intelligence intention), the
      // same row Opportunities uses; without it the entry still shows what Search returned.
      if (d && Array.isArray(d.allocators) && d.allocators.length) await ensureAllocators().catch(() => null);
      // 16 Dec 2026: the mandates' full list rows and the Opportunities list (the shared load, joined when in flight), so
      // every result shows the category it has on the other tabs. Without them a result is placed from its own row.
      if (d && ((Array.isArray(d.mandates) && d.mandates.length) || (Array.isArray(d.allocators) && d.allocators.length))) {
        const [full, cards] = await Promise.all([
          searchFullRows(d.mandates || []).catch(() => d.mandates || []),
          (OPPS_ROWS ? Promise.resolve(OPPS_ROWS) : loadOpportunities()).catch(() => null)
        ]);
        d = Object.assign({}, d, { mandates: full, _cards: Array.isArray(cards) ? cards : null });
      }
      return d;
    }, (d) => {
      const mand = d.mandates || [], allocs = d.allocators || [], cont = d.contacts || [], docs = d.documents || [], net = d.network || [];
      const lower = new Set(names.map(n => String(n || '').toLowerCase()));
      const nks = new Set(names.map(n => String(n || '').toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim()));
      const cmts = COMMENTS.list.filter(c => nks.has(c.allocator_key) || lower.has(String(c.investor_name || '').toLowerCase()));
      detail.appendChild(el('h3', { class: 'srch-h' }, name));
      const others = names.filter(n => n !== name);
      if (others.length) detail.appendChild(el('p', { class: 'srch-aka' }, 'Also listed as: ' + others.join('; ')));
      if (cmts.length) section('Comments', cmts, (c) => entry({
        action: c.body, who: (c.author_email || 'Unknown') + '  \u00B7  ' + commentWhen(c),
        actions: (DEMO || !c.mandate_id) ? [] : [{ label: 'Open', primary: true, run: () => openMandateById(c.mandate_id, 'search') }]
      }));
      if (!mand.length && !allocs.length && !cont.length && !docs.length && !net.length && !cmts.length) {
        detail.appendChild(empty('Nothing on file', 'No mandate, allocator, contact, document or LinkedIn profile carries that name.'));
        return;
      }
      // 16 Dec 2026: each result says where it sits in the console (the same category as Opportunities, Rejected and
      // To validate), from its full list row; results are listed Opportunities first, then Low fit / No data, then
      // Rejected. A summary line counts them. 17 Dec 2026: news alerts (not mandates) are their own section, "Related
      // news alerts", never counted as rejected; when the investor is in Opportunities through the allocator file, the
      // line under its name and the Allocator file section come first.
      const cards = Array.isArray(d._cards) ? d._cards : null;
      const placed = searchFoldCopies(mand.map(m => ({ m, place: searchPlacement(m, cards) })));
      const rank = (p) => { const i = SEARCH_PLACE_ORDER.indexOf(p.place.key); return i < 0 ? 99 : i; };
      placed.sort((a, b) => rank(a) - rank(b));
      const mandCard = (p) => {
        const m = p.m;
        const tags = similar(m);
        if (isApproved(m)) tags.push(['Approved', 'good']);
        // schema-14 folds copies of one WI alert (same alert in several emails)
        // into one card; source_count says how many. Absent on older data.
        const copies = Number(m.source_count) || 1;
        if (copies > 1) tags.push([copies + ' sources', '']);
        // 8 Dec 2026: a row of a different With Intelligence investor that only carries this name as its organisation
        // name is shown, but marked as another investor's.
        const rowWi = t.wiById && t.wiById[m.id];
        if (rowWi && t.wi && t.wi.length && !t.wi.includes(rowWi)) tags.push(['Another investor’s record', 'warn']);
        return searchResultCard(m, p.place, {
          tags, quote: m.intention_summary,
          source: (m.id ? 'With Intelligence alert #' + m.id : 'With Intelligence alert') + (m.alert_date ? ', ' + fmtDate(m.alert_date) : ''),
          links: [m.view_investor_url ? extLink(m.view_investor_url, 'With Intelligence profile') : null,
            m.view_intention_url ? extLink(m.view_intention_url, 'Intention') : null,
            m.view_article_url ? extLink(m.view_article_url, 'Article') : null],
          actions: (DEMO || !(Number(m.id) > 0)) ? [] : [{ label: 'Open', primary: true, run: () => openMandateById(m.id, 'search') }]
        });
      };
      // 10 Dec 2026 (schema-45): the enriched allocator file, its own section apart from the alert records. Opening it
      // shows the allocator page (scored as in its tab). Where it sits comes from its Opportunities card (its own, or the
      // pipeline card it is shown on); the card is that Opportunities card's row.
      const placedA = allocs.map(a => {
        const full = (ALLOC.rows || []).find(x => x && String(x.id) === String(a.id)) || null;
        const row = full ? allocSearchRow(full) : null;
        return { a, full, row, place: searchPlacement({ id: 'alloc-' + a.id, _allocId: a.id, _alloc: full || a, _row: row }, cards) };
      });
      placedA.sort((x, y) => rank(x) - rank(y));
      const allocCard = (p) => {
        const a = p.a;
        const own = p.place.card && p.place.card._alloc && String(p.place.card._alloc.id) === String(a.id) ? p.place.card : null;
        const row = own || p.row || allocToRow(Object.assign({}, a));
        const tags = [[a.tier_label ? 'File tier: ' + a.tier_label : ('Tier ' + (a.tier || '?')), '']].concat(similar(a));
        return searchResultCard(row, p.place, {
          title: a.name || 'Allocator', tags,
          source: 'Enriched allocator file' + (a.wi_id ? ' · With Intelligence id ' + a.wi_id : ''),
          links: [a.wi_url, a.iconn_url, a.preqin_url].filter(u => https(u)).map(u => extLink(https(u), platformLabel(u) || 'Link')),
          actions: [{ label: 'Open', primary: true, run: async () => {
            const rows = await ensureAllocators();
            const f = (rows || []).find(x => String(x.id) === String(a.id));
            if (f) openAllocator(allocSearchRow(f)); else toast('This allocator is not in the loaded file.', true);
          } }]
        });
      };
      const lead = searchLeadLine(placed, placedA);
      if (lead) detail.appendChild(lead.node);
      const own = placed.filter(p => p.place.key !== 'news'), news = placed.filter(p => p.place.key === 'news');
      const mandSec = () => { if (own.length || !news.length) section('Mandates', own, mandCard, searchPlaceSummary(own)); };
      // 21 Dec 2026 (user: a university's news alerts showed as full cards under its approved card, with the screen's
      // reject checks): the investor's news alerts are a short list, one line per item, under a plain note.
      const newsSec = () => {
        const items = searchNewsItems(news);
        if (!items.length) return;
        detail.appendChild(el('p', { class: 'srch-sec' }, 'Related news alerts  ' + items.length));
        detail.appendChild(el('p', { class: 'srch-sum' }, 'News about this investor (staff moves, launches, market items), not investor mandates. '
          + 'They were set aside automatically and do not change where the investor sits.'));
        detail.appendChild(searchNewsList(items, (DEMO ? null : (id) => openMandateById(id, 'search'))));
      };
      const allocSec = () => section('Allocator file', placedA, allocCard, searchPlaceSummary(placedA));
      if (lead && lead.via === 'allocator') { allocSec(); mandSec(); newsSec(); } else { mandSec(); newsSec(); allocSec(); }
      section('Contacts', cont, (c) => entry({
        action: c.name || 'Unnamed contact',
        who: [c.title || c.role, c.company].filter(Boolean).join(' · '),
        tags: similar(c),
        evidence: [['email', c.email], ['where', [c.city, c.country].filter(Boolean).join(', ')],
                   ['last contact', c.last_contact_at ? fmtDate(c.last_contact_at) : '']]
      }));
      section('Documents', docs, (x) => entry({
        action: x.title || x.doc_key || 'Document',
        who: [x.version_label, x.period_date ? fmtDate(x.period_date) : ''].filter(Boolean).join(' · '),
        actions: https(x.public_url) ? [{ label: 'Open', run: () => openExternal(https(x.public_url)) }] : []
      }));
      section('LinkedIn network', net, (p) => {
        const via = Array.isArray(p.mutual_to) ? p.mutual_to.filter(Boolean) : [];
        return entry({
          action: p.full_name || 'LinkedIn profile',
          who: via.length ? 'Reachable through ' + via.join(', ') : 'No one here is connected yet',
          tags: [[p.via === 'mandate' ? 'From a mandate' : 'From the contact book', '']],
          actions: https(p.profile_url) ? [{ label: 'Profile', run: () => openExternal(https(p.profile_url)) }] : []
        });
      });
    });
  }

  if (searchLast) { input.value = typeof searchLast === 'string' ? searchLast : searchLast.name; showCompany(searchLast); }
  setTimeout(() => input.focus(), 0);
};

// The Ask conversation, kept while the console is open so the thread survives
// a trip to another tab, and so the agent sees what was said before: each
// agent question carries the last ASK_TURNS turns, which is what lets "yes",
// "show more" or "only the UK ones" follow on from the previous answer.
const ASK_THREAD = [];
const ASK_TURNS = 10;
// Which conversation a reply belongs to (Start a new conversation moves it
// on), and whether a reply is still on its way (so a redrawn tab shows it).
let askEpoch = 0, askBusy = false;

// The search context rides after the (trimmed) text, so a long answer cannot
// push it out: it is what lets "show more" continue from the right row.
function askHistory() {
  // 7 Dec 2026: Grok Bot answers stay in the conversation on screen but are not sent to the agent as its own turns.
  return ASK_THREAD.filter(t => t.role !== 'grok').slice(-ASK_TURNS).map(t => ({ role: t.role,
    text: String(t.text || '').slice(0, 1500) + (t.context ? '\n' + t.context : '') }));
}

/* Ask Grok Bot (5 Dec 2026). The question, the database's answer and what that answer leaves open are stored for
   Grok Bot (console_grok_ask, schema-41). Grok Bot, the outside research agent, takes them through its gateway
   (ask_todo), researches with its own browser and research logins, and posts its answer with sources (ask_answer).
   The app shows it under the database answer, labelled as new research with its sources and dates. No key or URL is
   in the app: it goes through Supabase with the person's sign-in. Grok Bot cannot change any record this way. */
function askGrokOn() { try { return localStorage.getItem('taranis.askGrok') === '1'; } catch (_) { return false; } }
function askGrokPending() { try { const v = JSON.parse(localStorage.getItem('taranis.askGrokPending') || '[]'); return Array.isArray(v) ? v.slice(-10) : []; } catch (_) { return []; } }
function askGrokKeep(id, q, done, from) {
  try {
    const list = askGrokPending().filter(p => String(p.id) !== String(id));
    if (!done) list.push(from ? { id, q, from } : { id, q });
    localStorage.setItem('taranis.askGrokPending', JSON.stringify(list.slice(-10)));
  } catch (_) {}
}
/* Where a Grok question was asked (7 Dec 2026): 'ask' (the Ask page toggle) or the launcher panel. Answers open where
   they were asked: an Ask question in its Ask conversation, a launcher question in the panel. Kept per request id in this
   browser (the last 50), so a notification clicked later still knows. Older entries without an origin: a launcher
   question carries the "[Asked from the Taranis app, … tab]" prefix; anything else came from Ask. */
const GROK_FROM_KEY = 'taranis.grokFrom';
function grokFromMap() { try { const v = JSON.parse(localStorage.getItem(GROK_FROM_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } }
function grokSetFrom(id, from, q) {
  try { const m = grokFromMap(); m[String(id)] = { from, q: String(q || '').slice(0, 500) };
    const keys = Object.keys(m); for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete m[k];
    localStorage.setItem(GROK_FROM_KEY, JSON.stringify(m)); } catch (_) {}
}
function grokIsAsk(x) { return !!x && (x.from === 'ask' || (!x.from && !/^\[Asked from the Taranis app/.test(String(x.q || '')))); }
function grokOrigin(id) {
  const k = String(id), m = grokFromMap()[k];
  const p = [...askGrokPending(), ...askGrokUnread()].find(x => String(x.id) === k);
  const from = (m && m.from) || (p && p.from) || (p && (grokIsAsk(p) ? 'ask' : 'panel')) || 'panel';
  return { from, q: (p && p.q) || (m && m.q) || '' };
}
/* One delivery step for every Grok answer, whoever sees it first (an open bubble's own check or the background check):
   it acts only while the request is still pending in this browser, so an answer is delivered once. If the person is
   looking at that answer right now (page in front and focused, its bubble on screen), it is simply shown; otherwise it
   becomes unread (badge) and is returned for the pop-up and the system notification. */
function grokOnScreen(id) {
  if (document.hidden || !document.hasFocus()) return false;
  const sel = '.grok-bub[data-req="' + String(id).replace(/[^0-9]/g, '') + '"]';
  for (const host of [$('grok-panel'), $('ask-log')]) {
    const b = host && host.isConnected ? host.querySelector(sel) : null;
    if (!b) continue;
    const r = b.getBoundingClientRect();
    if (r.bottom > 0 && r.top < innerHeight && r.width > 0) return true;
  }
  return false;
}
function grokDeliver(id, r) {
  const p = askGrokPending().find(x => String(x.id) === String(id));
  if (!p) return null;
  askGrokKeep(p.id, p.q, true);
  const from = p.from || (grokIsAsk(p) ? 'ask' : 'panel');
  grokSetFrom(p.id, from, p.q);
  if (grokOnScreen(p.id)) return null;
  const unread = askGrokUnread();
  if (unread.some(u => String(u.id) === String(p.id))) return null;
  unread.push({ id: p.id, q: p.q, status: r.status, from });
  setAskGrokUnread(unread);
  return { id: p.id, q: p.q, status: r.status, answer: r.answer, error: r.error, from };
}
function grokAnnounce(fresh) {
  if (!fresh.length) return;
  grokNotify(fresh, askGrokUnread().length);
  grokSystemNotify(fresh);
}
function askGrokGaps(dbText) {
  const t = String(dbText || '').trim();
  if (!t || t.length < 60 || /^(no |nothing|could not|none)/i.test(t))
    return 'The Taranis database has no answer to this: research the whole question.';
  return 'Research only what the Taranis database answer leaves open: recent developments, current investment intentions, '
    + 'team and contact changes, AUM, strategy, geography and investment focus. Give a source and date for each new fact.';
}
/* Grok Bot answer rendering (7 Dec 2026). The answer is external text: it is never parsed as HTML. Everything is built
   with text nodes and el(); the only elements made from the answer are <p>, <br>, <ul>/<ol>/<li>, <strong> and <a>.
   An anchor is made only for a URL that parses as http: or https: (safeHref), with target _blank and
   rel "noopener noreferrer". Markdown-style [label](https://...) links and **bold** are understood; nothing else. */
function safeHref(u) {
  try { const x = new URL(String(u || '').trim()); return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : null; } catch (_) { return null; }
}
function safeLink(u, label) {
  const h = safeHref(u);
  if (h && platformKind(h)) return platformLink(h, String(label || h));   // 9 Dec 2026: the platform's icon and correct label
  return h ? el('a', { href: h, target: '_blank', rel: 'noopener noreferrer' }, String(label || h)) : document.createTextNode(String(label || u || ''));
}
function grokInline(text, hrefs) {
  const out = [];
  const re = /\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"'`]+)|\*\*([^*\n]{1,300})\*\*/gi;
  let last = 0, m;
  const s = String(text);
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(...grokText(s.slice(last, m.index)));
    if (m[2]) { const h = safeHref(m[2]); if (h) hrefs.add(h); out.push(safeLink(m[2], m[1])); last = re.lastIndex; }
    else if (m[3]) {
      // Trailing punctuation belongs to the sentence, not the URL (a closing bracket only when the URL has no opening one).
      let u = m[3], tail = '';
      while (/[.,;:!?'")\]]$/.test(u) && !(u.endsWith(')') && u.includes('('))) { tail = u.slice(-1) + tail; u = u.slice(0, -1); }
      const h = safeHref(u); if (h) hrefs.add(h);
      out.push(safeLink(u, u)); if (tail) out.push(document.createTextNode(tail));
      last = re.lastIndex;
    } else { out.push(el('strong', null, m[4])); last = re.lastIndex; }
  }
  if (last < s.length) out.push(...grokText(s.slice(last)));
  return out;
}
/* HTML in a Grok answer (8 Dec 2026). If the answer contains HTML tags, they are read in an inert document (DOMParser:
   no script runs, no image or other resource loads, no handler fires) and turned into the plain Markdown-style text the
   renderer below already understands: headings, paragraphs, line breaks, lists, bold and http(s) links. Scripts, styles,
   images, frames, forms and any other active element are dropped with their content; every attribute is ignored except an
   anchor's href, and only an http(s) href survives. Links to javascript:, data: or vbscript: lose the link and keep their
   words. Nothing from the answer is ever inserted as HTML: the result is text, rendered with text nodes as before. */
const GROK_DROP = new Set(['script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'img', 'picture', 'svg', 'math',
  'video', 'audio', 'source', 'track', 'canvas', 'link', 'meta', 'base', 'head', 'title', 'form', 'input', 'button', 'textarea',
  'select', 'option', 'noscript', 'template', 'applet', 'map', 'area', 'dialog']);
// 8 Dec 2026: malformed and nested tags. A partial tag opener that runs straight into another tag ("<scr<script>ipt>",
// "<sc<scr<script>", "<<script>") is removed, repeatedly, so the real tag behind it is read as what it is and dropped with
// its content; markup that only appears after decoding (&lt;script&gt;) gets a further pass. Up to three passes; text
// that holds no tag is returned as it is. Nothing here inserts HTML: the result is still plain text.
const GROK_TAG = /<\/?[a-z][a-z0-9-]*(\s[^<>]*)?\/?>/i;
// HTML element names: an opener of one of these that never closes (at the end of a line or of the answer) is a broken tag.
const GROK_HTML_NAMES = 'a|abbr|applet|area|article|aside|audio|b|base|blockquote|body|br|button|canvas|code|dialog|details|div|em|embed|font|'
  + 'form|frame|frameset|h[1-6]|head|html|i|iframe|img|input|li|link|map|marquee|math|meta|noscript|object|ol|option|p|picture|plaintext|pre|'
  + 's|script|section|select|source|span|strong|style|summary|svg|table|td|template|textarea|th|title|tr|track|u|ul|video|xmp';
const GROK_DANGLING = new RegExp('<\\/?(?:' + GROK_HTML_NAMES + ')\\b[^<>\\n]*(?=\\n|$)', 'gi');
const GROK_ENCODED_TAG = /&(?:amp;)*(?:lt|#0*60|#x0*3c);\s*\/?\s*[a-z!?]/i;
// Entity decoding in an inert document: a <textarea> holds text only, so setting its content decodes &lt; and friends and
// can never create an element or run anything.
function grokDecodeEntities(s) {
  try { const t = document.implementation.createHTMLDocument('').createElement('textarea'); t.innerHTML = s; return t.value; } catch (_) { return s; }
}
function grokCleanHtml(text) {
  let s = String(text || '');
  for (let pass = 0; pass < 5; pass++) {
    // Markdown-style links to a non-web address keep their words only; bare script addresses are removed.
    s = s.replace(/\[([^\]\n]{1,300})\]\(\s*(?:javascript|vbscript|data):[^\s]*\)/gi, '$1')
         .replace(/\b(?:javascript|vbscript):[^\s<>"']*/gi, '');
    // Comments and CDATA are never content; an opener of a known tag that never closes is dropped up to the line's end.
    s = s.replace(/<!--[\s\S]*?(?:-->|$)/g, '').replace(/<!\[CDATA\[[\s\S]*?(?:\]\]>|$)/gi, '').replace(GROK_DANGLING, '');
    let prev;
    do { prev = s; s = s.replace(/<\/?[a-z][a-z0-9-]*\s*(?=<)/gi, '').replace(/<(?=<)/g, ''); } while (s !== prev);
    if (GROK_TAG.test(s)) { s = grokHtmlPass(s); continue; }
    // Markup written as entities (&lt;script&gt;, also double-encoded): decode, then clean it like any other markup.
    if (GROK_ENCODED_TAG.test(s)) { s = grokDecodeEntities(s); continue; }
    return s;
  }
  // Still markup after five passes (deliberately layered input): keep the words, never the tags.
  return s.replace(/<[^<>]*>/g, '').replace(GROK_DANGLING, '').trim();
}
function grokHtmlPass(s) {
  let doc;
  try { doc = new DOMParser().parseFromString('<!doctype html><body>' + s, 'text/html'); } catch (_) { return s.replace(/<[^>]*>/g, ''); }
  const out = [];
  const walk = (n, ctx) => {
    if (n.nodeType === 3) { out.push(n.nodeValue); return; }
    if (n.nodeType !== 1) return;
    const t = n.tagName.toLowerCase();
    if (GROK_DROP.has(t)) return;
    const kids = (c) => { for (const k of n.childNodes) walk(k, c || ctx); };
    const inner = () => { const save = out.length; kids(); return out.splice(save).join('').replace(/\s+/g, ' ').trim(); };
    if (t === 'br') { out.push('\n'); return; }
    if (/^h[1-6]$/.test(t)) { const x = inner(); if (x) out.push('\n\n## ' + x + '\n\n'); return; }
    if (t === 'b' || t === 'strong') { const x = inner(); if (x) out.push(/\*\*/.test(x) ? x : '**' + x + '**'); return; }
    if (t === 'a') {
      // A link label is plain words: bold inside a link is not kept (the link itself is the emphasis).
      const x = inner().replace(/\*\*/g, ''), h = safeHref(n.getAttribute('href'));
      out.push(h ? (x && x !== h ? '[' + x.replace(/[\[\]]/g, '') + '](' + h + ')' : h) : x);
      return;
    }
    if (t === 'ul' || t === 'ol') { out.push('\n\n'); kids({ list: t, n: 0 }); out.push('\n\n'); return; }
    if (t === 'li') {
      const x = inner(); if (!x) return;
      const num = ctx && ctx.list === 'ol' ? (++ctx.n) + '. ' : '- ';
      out.push('\n' + num + x); return;
    }
    if (['p', 'div', 'section', 'article', 'blockquote', 'table', 'tr', 'header', 'footer', 'main', 'aside', 'figure', 'pre'].includes(t)) {
      out.push('\n\n'); kids(); out.push('\n\n'); return;
    }
    if (t === 'td' || t === 'th') { kids(); out.push('  '); return; }
    kids();
  };
  for (const k of doc.body.childNodes) walk(k, null);
  return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
/* Research-process remarks (14 Dec 2026, user). Grok Bot sometimes ends with "Caveats:" written as research notes
   ("fewer than 5 clearly qualify", "the full list was not reviewed, so others may exist", "opening lines are
   suggestions only and have not been sent"). In the answer those process remarks are left out; what is left of the
   caveats (a real limitation, e.g. "X is equity market-neutral rather than long/short equity") is shown briefly as a
   "Verification note". A remark that an investor's ID was not re-verified moves to that investor's profile link.
   The answer stored in the database is never changed. */
const GROK_PROCESS = [
  /\b(?:has|have)\s+not\s+been\s+sent\b|\bsuggestions?\s+only\b|\bnot\s+(?:yet\s+)?sent\b/i,
  /\b(?:was|were|is|are)\s+not\s+(?:fully\s+|exhaustively\s+)?reviewed\b|\bothers\s+may\s+exist\b|\bnot\s+exhaustive\b/i,
  /\b(?:reviewed|checked|read)\s+by\s+hand\b/i];
const GROK_FEWER = /^(?:only\s+)?fewer\s+than\s+\d+\s+(?:investors?\s+)?(?:clearly\s+)?(?:qualify|match)/i;
const GROK_IDNOTE = /,?\s*(?:and\s+)?(?:its|the)\s+(?:WI|With Intelligence)\s+(?:investor\s+)?ID\s+(?:was|is)\s+not\s+re-?verified/i;
function grokIsProcess(s, inCaveats) { return GROK_PROCESS.some(re => re.test(s)) || (inCaveats && GROK_FEWER.test(s.trim())); }
function grokSplitSentences(t) { return String(t || '').split(/(?<=[.;!?])\s+/).map(s => s.trim()).filter(Boolean); }
// The caveats with the process remarks taken out, as one short paragraph ('' when nothing material is left).
function grokVerifyText(t) {
  const keep = [];
  for (let s of grokSplitSentences(t)) {
    s = s.replace(GROK_IDNOTE, '').trim();
    if (!s || grokIsProcess(s, true)) continue;
    s = s.replace(/;$/, '.').replace(/^[a-z]/, c => c.toUpperCase());
    keep.push(/[.!?…]["'”)]?$/.test(s) ? s : s + '.');
  }
  return keep.join(' ');
}
function grokVerifyNote(t, hrefs) {
  const x = grokVerifyText(t);
  return x ? el('aside', { class: 'grok-verify', 'aria-label': 'Verification note' },
    el('div', { class: 'grok-verify-h' }, 'Verification note'), el('p', null, grokInline(x, hrefs))) : null;
}
// A source line "Title (https://…) (2026-11-17)" becomes a link named by its title, then its date.
function grokSourceItem(t, hrefs) {
  const m = /^(.*?)\s*\((https?:\/\/[^\s)]+)\)\s*(?:\(([^()]{1,40})\))?\s*\.?$/.exec(String(t || '').trim());
  if (!m || !m[1].trim() || !safeHref(m[2])) return grokInline(t, hrefs);
  hrefs.add(safeHref(m[2]));
  return [safeLink(m[2], m[1].trim().replace(/\s*[-–—:]\s*$/, '')), m[3] ? el('span', { class: 'grok-date' }, ' · ' + m[3]) : null].filter(Boolean);
}
// raw: the answer exactly as written (the "Full answer as received" fold): no remark is left out.
function grokAnswerNodes(answer, raw) {
  answer = grokCleanHtml(answer);
  const hrefs = new Set(), nodes = []; let hasSources = false;
  const ITEM = /^\s*(?:[-*•]|(\d{1,3})[.)])\s+(.*)$/;
  const CAVEAT = /^\s*\**(caveats?|limitations?|notes? on (?:the )?research)\**\s*:\s*/i;
  for (const block of String(answer || '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    let lines = block.split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
    if (!lines.length) continue;
    // A heading line ("Sources:", "## Summary", "**Key points**") becomes a small label, as the Sources label already is.
    const l0 = lines[0].trim();
    const isHead = /^#{1,6}\s+\S/.test(l0) || /^\*\*[^*]{1,80}\*\*:?$/.test(l0) || (lines.length > 1 && l0.length <= 60 && /:$/.test(l0) && !ITEM.test(l0));
    const headLabel = isHead ? l0.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '').replace(/:$/, '').trim() : '';
    // 14 Dec 2026: caveats become a short verification note (process remarks left out).
    if (!raw && ((isHead && /^(caveats?|limitations?)$/i.test(headLabel)) || (!isHead && CAVEAT.test(l0)))) {
      const t = (isHead ? lines.slice(1) : lines).map(l => l.replace(CAVEAT, '').replace(ITEM, '$2')).join(' ');
      const n = grokVerifyNote(t, hrefs); if (n) nodes.push(n);
      continue;
    }
    let srcList = false;
    if (isHead) {
      const label = headLabel;
      if (/^sources?$/i.test(label)) { hasSources = true; srcList = true; }
      nodes.push(el('div', { class: 'grok-sh' }, label));
      lines = lines.slice(1);
      if (!lines.length) continue;
    }
    if (!raw && !srcList) lines = lines.filter(l => !grokIsProcess(l, false) || l.length > 220);
    if (!lines.length) continue;
    if (lines.every(l => ITEM.test(l))) {
      const ordered = lines.every(l => ITEM.exec(l)[1]);
      const list = el(ordered ? 'ol' : 'ul', { class: srcList ? 'grok-srcs' : 'grok-list' });
      for (const l of lines) list.appendChild(el('li', null, srcList && !raw ? grokSourceItem(ITEM.exec(l)[2], hrefs) : grokInline(ITEM.exec(l)[2], hrefs)));
      nodes.push(list);
    } else {
      // 8 Dec 2026: an opening "Summary:" / "Short answer:" paragraph is set apart as the summary.
      const lead = /^\s*\**(executive summary|summary|short answer|in short|bottom line|key finding)\**\s*:\s*/i.exec(lines[0]);
      const p = el('p');
      lines.forEach((l, i) => { if (i) p.appendChild(el('br')); for (const n of grokInline((i === 0 && lead ? l.slice(lead[0].length) : l).trim(), hrefs)) p.appendChild(n); });
      nodes.push(lead && !nodes.length ? el('div', { class: 'grok-summary' }, el('div', { class: 'grok-summary-l' }, lead[1].replace(/^./, c => c.toUpperCase())), p) : p);
    }
  }
  return { nodes, hrefs, hasSources };
}
/* Grok Bot visual identity (8 Dec 2026): one set of shared pieces used by every Grok Bot surface (the launcher, its panel,
   the Ask page, the answer pop-up), so the bot looks the same everywhere.
   - grokMark(): the one Grok Bot mark, an inline SVG (sharp at any size; colours from the theme), sized by CSS class.
   - grokSource(): where a question was asked, read from the "[Asked from the Taranis app, … tab]" prefix the question
     carries to Grok Bot (or the Ask page). The prefix itself still travels with the question unchanged; it is only not shown.
   - grokSrcBadge(): that source as a small icon with a tooltip and an accessible name.
   - grokSetStatus(): the live state of a request: working (mark + typing dots + short text), done, failed or a plain note. */
const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs, kids) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
  for (const c of kids || []) n.appendChild(c);
  return n;
}
// 9 Dec 2026: the mark is Grok's own icon (sourceIcon 'grok', assets/src-grok.svg) instead of a drawn star; it always sits
// next to the words "Grok Bot", so screen readers skip it. Sizes stay on the grok-mark classes.
function grokMark(size) {
  return sourceIcon('grok', { decorative: true, cls: 'grok-mark' + (size ? ' gm-' + size : '') });
}
// Small line icons for where a question came from (16-unit grid, drawn with the current text colour).
const GROK_SRC_ICONS = {
  opps: ['M2.5 3.5h11l-4.3 5v4l-2.4 1.2V8.5z'],
  approvals: ['M8 2.25a5.75 5.75 0 1 1 0 11.5 5.75 5.75 0 0 1 0-11.5z', 'M5.4 8.2l1.8 1.8 3.4-3.6'],
  oppsiconn: ['M3 5.5h9.5M10 3l2.5 2.5L10 8', 'M13 10.5H3.5M6 8l-2.5 2.5L6 13'],
  preqin: ['M8 2.5l5.5 3-5.5 3-5.5-3z', 'M2.5 8.5l5.5 3 5.5-3', 'M2.5 11.2l5.5 3 5.5-3'],
  hedgefunds: ['M2.5 12.5l3.5-4 2.5 2.5 5-6', 'M10.5 5h3v3'],
  peers: ['M6 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4z', 'M2.5 13c.4-2.2 1.8-3.5 3.5-3.5s3.1 1.3 3.5 3.5', 'M11 4.8a1.6 1.6 0 1 1 0 3.2', 'M11.2 9.6c1.3.2 2.1 1.3 2.4 3'],
  find: ['M7 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z', 'M10 10l3.5 3.5'],
  ask: ['M2.75 3.5h10.5v7.25H7.2L4.25 13v-2.25h-1.5z'],
  meetings: ['M2.75 4h10.5v9.25H2.75z', 'M2.75 7h10.5', 'M5.5 2.5v3M10.5 2.5v3'],
  other: ['M8 2.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z', 'M10.3 5.7L9 9 5.7 10.3 7 7z']
};
function grokSrcIcon(key) {
  return svgEl('svg', { class: 'grok-src-ic', viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' },
    (GROK_SRC_ICONS[key] || GROK_SRC_ICONS.other).map(d => svgEl('path', { d })));
}
const GROK_PREFIX = /^\s*\[Asked from the Taranis app, (.*?) tab\]\s*/;
// { text: the question as the person wrote it, src: { key, label } | null }. fromAsk: asked on the Ask page.
function grokSource(q, fromAsk) {
  const s = String(q || ''), m = GROK_PREFIX.exec(s);
  if (m) {
    const t = TABS.find(x => x.title === m[1] || x.label === m[1]);
    const key = t && GROK_SRC_ICONS[t.id] ? t.id : 'other';
    return { text: s.slice(m[0].length), src: { key, label: (t && t.label) || m[1] } };
  }
  return { text: s, src: fromAsk ? { key: 'ask', label: 'Ask' } : null };
}
function grokSrcBadge(src) {
  if (!src) return null;
  const tip = 'Asked from ' + src.label;
  return el('span', { class: 'grok-src', title: tip, role: 'img', 'aria-label': tip, tabindex: '0' }, grokSrcIcon(src.key));
}
// The live state of one request. kind: 'work' (animated), 'done', 'fail' or 'note'. Redrawn only when it changes, so the
// animation runs on smoothly between checks and a screen reader hears each change once.
function grokSetStatus(node, kind, text, sub) {
  const key = kind + '|' + text + '|' + (sub || '');
  if (node._k === key) return;
  node._k = key;
  clear(node);
  node.className = 'grok-status gs-' + kind;
  if (kind === 'work') {
    node.append(grokMark('s'), el('span', { class: 'grok-dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
      el('span', { class: 'gs-txt' }, el('b', null, text), sub ? el('span', { class: 'gs-sub' }, sub) : null));
  } else if (kind === 'done' || kind === 'fail') {
    node.append(svgEl('svg', { class: 'gs-ic', viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' },
      kind === 'done' ? [svgEl('path', { d: 'M3.5 8.4l2.9 2.9 6.1-6.6' })]
        : [svgEl('path', { d: 'M8 2.2l6.2 11H1.8z' }), svgEl('path', { d: 'M8 6.5v3M8 11.3v.2' })]),
      el('span', { class: 'gs-txt' }, text, sub ? el('span', { class: 'gs-sub' }, sub) : null));
  } else node.append(el('span', { class: 'gs-txt' }, text, sub ? el('span', { class: 'gs-sub' }, sub) : null));
}
function grokQIcon() {
  return svgEl('svg', { class: 'grok-q-ic', viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' },
    [svgEl('path', { d: 'M8 2.5a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2z' }), svgEl('path', { d: 'M3 13.5c.6-2.6 2.6-4 5-4s4.4 1.4 5 4' })]);
}
function grokWhen(iso) {
  const d = new Date(iso); if (!isFinite(d)) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
/* Grok Bot research layout (8 Dec 2026, user). Allocator research written as numbered investors, each with a status
   (QUALIFIES / PROBABLE / BORDERLINE / EXCLUDED) and "Key: value" lines, is shown as an executive summary, small charts
   built only from values the answer states, a comparison table and one expandable card per investor; the excluded list,
   caveats and sources follow, and the original answer stays available in full at the end. Nothing is inferred: a value
   the answer does not give shows as "Not stated"; a value with a second figure in brackets is marked "Sources differ".
   Everything is built from text nodes (grokInline / grokText); links only through safeHref. Any other answer: null. */
const GROK_ST = { QUALIFIES: 'q', QUALIFIED: 'q', PROBABLE: 'p', BORDERLINE: 'b', EXCLUDED: 'x' };
const GROK_ST_LABEL = { q: 'Qualifies', p: 'Probable', b: 'Borderline', x: 'Excluded' };
function grokStChip(c) { return el('span', { class: 'grok-st st-' + c }, GROK_ST_LABEL[c]); }
const GROK_STRATS = [
  ['Long/short equity', /(?:long\/short|l\/s|long-short)\s+equity|equity\s+long\/short/i],
  ['Technology / AI', /\btech(?:nology)?\b|\bAI\b/],
  ['Equity market neutral', /equity\s+market[- ]neutral/i],
  ['Low net / market neutral', /\blow[- ]net\b|(?<!equity\s)\bmarket[- ]neutral/i],
  ['Quant', /\bquant/i], ['Statistical arbitrage', /\bstat(?:istical)?\.?\s*arb/i],
  ['Arbitrage', /(?<!stat\s)\barbitrage\b/i], ['Macro', /\bmacro\b/i], ['Credit', /\bcredit\b/i], ['CTA', /\bCTA\b/],
  ['Relative value', /relative\s+value/i], ['Multi-strategy', /multi[- ]strateg/i], ['Event driven', /event[- ]driven/i],
  ['ILS / cat bonds', /\bILS\b|cat(?:astrophe)?\s+bond/i]];
// Amount in a phrase: "USD 5.3bn", "about $4bn", "USD 1-2.5bn", "USD 370m" -> { lo, hi, approx } in units, or null.
function grokMoney(s) {
  const m = /(\d[\d,]*(?:\.\d+)?)(?:\s?[-–]\s?(\d[\d,]*(?:\.\d+)?))?\s?(bn|billion|B|mn|million|m|M)\b/.exec(String(s || ''));
  if (!m) return null;
  const k = /^(bn|billion|B)$/.test(m[3]) ? 1e9 : 1e6, n = (x) => parseFloat(x.replace(/,/g, '')) * k;
  return { lo: n(m[1]), hi: m[2] ? n(m[2]) : n(m[1]), approx: /\b(about|approx\w*|around|roughly|estimated)\b|~|≈/i.test(String(s).slice(0, m.index + 2)) };
}
function grokMoneyText(v) {
  const f = (x) => x >= 1e9 ? (+(x / 1e9).toFixed(x < 1e10 ? 2 : 1)) + 'bn' : (+(x / 1e6).toFixed(0)) + 'm';
  return (v.approx ? '≈ ' : '') + (v.lo === v.hi ? f(v.lo) : f(v.lo).replace(/bn$|m$/, '') + '–' + f(v.hi));
}
// Words and numbers inside answer text: statuses become small labels, amounts and percentages are emphasised.
const GROK_TEXT_RE = /\b(QUALIFIES|QUALIFIED|PROBABLE|BORDERLINE|EXCLUDED)\b|((?:(?:USD|EUR|GBP|CHF|US\$)\s?|[$€£])\d[\d,]*(?:\.\d+)?(?:\s?[-–]\s?\d[\d,]*(?:\.\d+)?)?\s?(?:bn|billion|mn|million|[BMKbmk])?\b|\b\d[\d,]*(?:\.\d+)?\s?(?:bn|billion|mn|million)\b|\b\d+(?:\.\d+)?%)/g;
function grokText(s) {
  const out = []; let last = 0, m; s = String(s); GROK_TEXT_RE.lastIndex = 0;
  while ((m = GROK_TEXT_RE.exec(s))) {
    if (m.index > last) out.push(document.createTextNode(s.slice(last, m.index)));
    out.push(m[1] ? grokStChip(GROK_ST[m[1]]) : el('span', { class: 'grok-num' }, m[2]));
    last = GROK_TEXT_RE.lastIndex;
  }
  if (last < s.length) out.push(document.createTextNode(s.slice(last)));
  return out;
}
// Names in a sentence of the excluded list: "SCERS (1 Dec 2026) and Qodevi (1 Dec 2026) name no strategy" -> 2 names.
function grokExcludedNames(seg) {
  const words = seg.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().split(' '), names = [];
  let curName = [];
  for (const w of words) {
    if (/^(and|&)$/i.test(w)) { if (curName.length) names.push(curName.join(' ')); curName = []; continue; }
    if (/^(of|the|de|du|la|von|van)$/.test(w) && curName.length) { curName.push(w); continue; }
    if (/^[A-Z0-9"'“]/.test(w)) { curName.push(w.replace(/[,:]$/, '')); if (/[,:]$/.test(w)) break; continue; }
    break;
  }
  if (curName.length) names.push(curName.join(' '));
  return names.filter(n => n.length > 1);
}
// "A (Porto; long-only), B (digital assets) and C (no strategy)": split at top level only (not inside brackets), at
// a semicolon, or at a comma that follows a closing bracket ("A (x) and B (y)" stays one row of two names).
function grokSplitTop(t) {
  const out = []; let depth = 0, cur = '';
  const s = String(t || '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
    if (!depth && (ch === ';' || (ch === ',' && /\)\s*$/.test(cur)))) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}
function grokResearch(answer, meta) {
  const text = grokCleanHtml(answer).replace(/\r\n?/g, '\n');
  const ENTRY = /^\s*(?:#{1,6}\s*)?(?:\*\*)?\s*(\d{1,2})[).]\s+(.+?)\s*$/;
  const STAT = /\s*(?:[-–—:|]|\()\s*\**\s*(QUALIFIES|QUALIFIED|PROBABLE|BORDERLINE|EXCLUDED)\s*\**\)?\s*\**\s*$/i;
  const SECTION = /^\s*(?:#{1,6}\s*)?\**([A-Z][A-Za-z ,/&'-]{2,40}?)\**\s*:\s*(.*)$/;
  const BULLET = /^\s*[-*•]\s+(.*)$/;
  const intro = [], entries = [], sections = [];
  let cur = null, sec = null, m;
  for (const raw of text.split('\n')) {
    const l = raw.replace(/\s+$/, '');
    if ((m = ENTRY.exec(l)) && !sec) {
      const st = STAT.exec(m[2]);
      let name = (st ? m[2].slice(0, st.index) : m[2]).replace(/\*\*/g, '').trim(), desc = '';
      // 14 Dec 2026: "1. Example Family Office - explicit tech long/short equity mandate": the name, then a one-line overview.
      const dm = /^(.{2,80}?)\s+[-–—]\s+(.{3,})$/.exec(name);
      if (dm) { name = dm[1].trim(); desc = dm[2].trim(); }
      cur = { n: +m[1], name, desc, st: st ? GROK_ST[st[1].toUpperCase()] : null, lines: [] };
      entries.push(cur); continue;
    }
    if (cur && (m = BULLET.exec(l))) { cur.lines.push(m[1].trim()); continue; }
    if (!l.trim()) { if (cur) cur.gap = true; if (sec) sec.gap = true; continue; }
    // Right under an investor, a "Key: value" line is one of its fields unless it opens a known closing section.
    const closing = (m = SECTION.exec(l)) && /^(checked|excluded|also (checked|considered)|caveats?|sources?|notes?|limitations?|method)/i.test(m[1]);
    if (cur && !cur.gap && !closing) { cur.lines.push(l.trim()); continue; }
    if (entries.length && (m = SECTION.exec(l)) && !/^https?$/i.test(m[1])) {
      cur = null; sec = { title: m[1].trim(), text: m[2] ? [m[2].trim()] : [], items: [] }; sections.push(sec); continue;
    }
    if (sec) { if ((m = BULLET.exec(l))) sec.items.push(m[1].trim()); else sec.text.push(l.trim()); continue; }
    if (cur && !cur.gap) { cur.lines.push(l.trim()); continue; }
    if (cur) { cur = null; sec = { title: '', text: [l.trim()], items: [] }; sections.push(sec); continue; }
    intro.push(l.trim());
  }
  if (entries.length < 2 || entries.filter(e => e.st || e.lines.length >= 3).length < 2) return null;

  const hrefs = new Set();
  const inl = (s) => grokInline(s, hrefs);
  const KV = /^\**([A-Za-z][A-Za-z /&()'.-]{1,40}?)\**\s*:\s+(.*)$/;
  // 14 Dec 2026: "Intention (Nov 2026; article 17 Nov 2026 "…"): text" is the Intention line, its bracket kept with the text.
  const KVQ = /^\**([A-Za-z][A-Za-z /&'.-]{1,40}?)\s*\(([^()]{1,240})\)\**\s*:\s+(.*)$/;
  for (const e of entries) {
    e.kv = e.lines.map(t => {
      const x = KV.exec(t); if (x && !/^https?$/i.test(x[1])) return { k: x[1].trim(), v: x[2].trim() };
      const y = KVQ.exec(t); if (y) return { k: y[1].trim(), v: y[2].trim() + ': ' + y[3].trim() };
      return { k: '', v: t };
    });
    const get = (re) => e.kv.find(x => re.test(x.k));
    const url = (x) => { const u = x && /https?:\/\/[^\s)<>"']+/.exec(x.v); return u ? safeHref(u[0].replace(/[.,;]+$/, '')) : null; };
    e.f = { aum: get(/^aum\b|assets/i), loc: get(/location|based|headquarter|^hq$/i), type: get(/type/i), ticket: get(/ticket/i),
      intent: get(/intention/i), crit: get(/criteria|requirement/i), wi: get(/with intelligence|^wi$/i),
      // 14 Dec 2026: Grok Bot also writes "I-Connections"; that is the same platform (a linked profile showed "not stated").
      ic: get(/^i-?\s?connections\b/i), pq: get(/preqin|external allocators/i),
      tech: get(/^tech(?:nology)?(?:\s+focus)?$/i), open: get(/opening line|suggested (?:opening|outreach)/i) };
    // An unlabelled first line "Multi-family office, Geneva. AUM USD 1.0bn (as of 1 Jan 2026)." gives the type,
    // the location and the AUM, exactly as written (only when the answer has no labelled line for them).
    const lead = e.kv.find(x => !x.k && /\bAUM\b/.test(x.v));
    if (lead) {
      const i = lead.v.search(/\bAUM\b/), before = lead.v.slice(0, i).trim().replace(/[.;,]\s*$/, ''), after = lead.v.slice(i + 3).trim().replace(/\.$/, '');
      const c = before.indexOf(',');
      if (!e.f.aum && after) e.f.aum = { k: 'AUM', v: after };
      if (c > 1 && c <= 40) {
        if (!e.f.type) e.f.type = { k: 'Type', v: before.slice(0, c).trim() };
        if (!e.f.loc) e.f.loc = { k: 'Location', v: before.slice(c + 1).trim() };
      }
      e.lead = lead;
    }
    if (!e.f.ticket) {
      const t = e.kv.map(x => /\bTicket(?:\s+size)?\s*:\s*(.+)$/i.exec(x.v)).find(Boolean);
      if (t) e.f.ticket = { k: 'Ticket size', v: t[1].trim() };
    }
    // A ticket "not stated / not provided" is a missing value everywhere (card and comparison table).
    if (e.f.ticket && /^\s*(?:not stated|not provided|unknown|n\/a)\b/i.test(e.f.ticket.v)) e.f.ticket = null;
    e.aumMain = e.f.aum ? e.f.aum.v.split('[')[0] : '';
    e.money = grokMoney(e.aumMain);
    e.aumOther = e.f.aum && /\[([^\]]+)\]/.exec(e.f.aum.v) ? /\[([^\]]+)\]/.exec(e.f.aum.v)[1] : '';
    e.country = e.f.loc ? e.f.loc.v.replace(/\([^)]*\)/g, '').split(',').pop().trim().replace(/^(USA|United States(?: of America)?|U\.S\.)$/i, 'US') : '';
    e.typeShort = e.f.type ? e.f.type.v.replace(/\([^)]*\)/g, '').trim() : '';
    const dm = e.f.intent && /^\s*((?:\d{1,2}\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4})(\s*\([^)]{1,40}\))?/i.exec(e.f.intent.v);
    e.intentDate = dm ? (dm[1] + (dm[2] || '')).trim() : '';
    const stratText = (e.f.intent ? e.f.intent.v : '') + ' ' + e.kv.filter(x => /strateg/i.test(x.k)).map(x => x.v).join(' ');
    e.strats = GROK_STRATS.filter(([, re]) => re.test(stratText)).map(([n]) => n);
    const all = e.kv.map(x => x.v).join(' ');
    const emNo = /\bno emerging managers?\b|emerging managers?\s*:\s*no\b/i.test(all), emYes = /open to emerging managers?|emerging managers?\s*:\s*yes\b|emerging managers? welcome/i.test(all);
    e.em = emNo && emYes ? 'Conflicting' : emNo ? 'No' : emYes ? 'Open' : 'Not stated';
    e.wiUrl = url(e.f.wi); e.icUrl = url(e.f.ic);
    e.wiUnverified = !!(e.f.wi && /not\s+re-?verified/i.test(e.f.wi.v)) || e.kv.some(x => GROK_IDNOTE.test(x.v));
    e.ic = e.icUrl ? 'yes' : (e.f.ic && /\bno\b/i.test(e.f.ic.v) ? 'no' : 'unknown');
    const pqText = [e.f.ic && e.f.ic.v, e.f.pq && e.f.pq.v].filter(Boolean).join(' ');
    const pqName = /External Allocators[^"“]*?(?:as|lists)\s+["“]([^"”]+)["”]/i.exec(pqText);
    e.pq = /no (?:results?|match)[^.;]*External Allocators|External Allocators[^.;"]*:\s*no\b/i.test(pqText) ? 'no'
      : pqName || /External Allocators|Preqin/i.test(pqText) ? 'yes' : 'unknown';
    e.pqName = pqName ? pqName[1] : '';
  }
  // Excluded: investors marked so, plus the "checked and excluded" sentences (names counted from each).
  const exSec = sections.find(s => /exclu/i.test(s.title));
  const exRows = exSec ? [...grokSplitTop(exSec.text.join(' ')), ...exSec.items].map(t => t.trim().replace(/\.$/, '')).filter(Boolean)
    .map(t => ({ t, names: grokExcludedNames(t) })) : [];
  // A caveat saying an investor's WI ID was not re-verified marks that investor's With Intelligence link.
  for (const s of sections) if (/caveat|limitation/i.test(s.title))
    for (const sen of grokSplitSentences([...s.text, ...s.items].join(' '))) if (GROK_IDNOTE.test(sen))
      for (const e of entries) if (sen.toLowerCase().includes(e.name.split(/\s+/)[0].toLowerCase())) e.wiUnverified = true;
  const count = { q: 0, p: 0, b: 0, x: 0 };
  for (const e of entries) if (e.st) count[e.st]++;
  count.x += exRows.reduce((a, r) => a + Math.max(1, r.names.length), 0);
  const nodes = [];

  // A. Executive summary.
  // 14 Dec 2026: research-process sentences ("reviewed by hand…") are left out of the summary.
  const summary = intro.join('\n').replace(/^\s*\**(executive summary|summary|short answer|in short)\**\s*:\s*/i, '')
    .split('\n').map(p => grokSplitSentences(p).filter(s => !grokIsProcess(s, false)).join(' ')).join('\n').trim();
  const rated = entries.some(e => e.st);
  const asked = String((meta && meta.asked) || '') + ' ' + summary;
  const win = /last\s+(\d+)\s+days/i.exec(asked), after = /on\/after\s+([^),;]+)/i.exec(asked);
  const total = count.q + count.p + count.b + count.x;
  const tiles = el('div', { class: 'grok-tiles' });
  for (const c of ['q', 'p', 'b', 'x']) tiles.appendChild(el('div', { class: 'grok-tile st-' + c }, el('b', null, String(count[c])), grokStChip(c)));
  const bar = el('div', { class: 'grok-stbar', role: 'img', 'aria-label': ['q', 'p', 'b', 'x'].map(c => count[c] + ' ' + GROK_ST_LABEL[c].toLowerCase()).join(', ') });
  for (const c of ['q', 'p', 'b', 'x']) if (count[c]) bar.appendChild(el('span', { class: 'st-' + c, style: 'flex:' + count[c], title: GROK_ST_LABEL[c] + ': ' + count[c] }));
  const metaLine = [meta && meta.answeredAt ? 'Researched ' + grokWhen(meta.answeredAt).split(',')[0] : '',
    win ? 'Window: last ' + win[1] + ' days' + (after ? ' (on or after ' + after[1].trim() + ')' : '') : ''].filter(Boolean).join(' · ');
  // 14 Dec 2026: an answer that gives no status per investor shows no status counts (they would all read 0).
  const sumBox = el('section', { class: 'grok-exec', 'aria-label': 'Executive summary' },
    el('div', { class: 'grok-sec-h' }, 'Executive summary'), rated ? tiles : null, rated && total ? bar : null,
    metaLine ? el('div', { class: 'grok-meta' }, metaLine) : null);
  for (const para of summary.split(/\n{2,}|\n/).filter(Boolean)) sumBox.appendChild(el('p', null, inl(para)));
  nodes.push(sumBox);

  // C. At a glance: AUM comparison (only stated values), where they are and what they are.
  const withMoney = entries.filter(e => e.money);
  if (withMoney.length >= 2) {
    const max = Math.max(...withMoney.map(e => e.money.hi));
    const fig = el('figure', { class: 'grok-aum' }, el('figcaption', null, 'Assets under management, as stated (the first figure each investor lists)'));
    // Largest first (by the top of a range); investors with no stated AUM last, marked as not stated.
    const byAum = entries.slice().sort((a, b) => (b.money ? b.money.hi : -1) - (a.money ? a.money.hi : -1));
    for (const e of byAum) {
      const v = e.money, row = el('div', { class: 'grok-aum-row', title: e.name + ': ' + (e.f.aum ? e.f.aum.v : 'not stated') });
      const track = el('div', { class: 'grok-aum-track' });
      if (v) {
        if (v.lo !== v.hi) track.appendChild(el('span', { class: 'grok-aum-bar range', style: 'left:' + (v.lo / max * 100).toFixed(1) + '%;width:' + Math.max(1, (v.hi - v.lo) / max * 100).toFixed(1) + '%' }));
        else track.appendChild(el('span', { class: 'grok-aum-bar' + (v.approx ? ' approx' : ''), style: 'width:' + Math.max(1, v.lo / max * 100).toFixed(1) + '%' }));
      }
      row.append(el('span', { class: 'grok-aum-n' }, e.name), track,
        el('span', { class: 'grok-aum-v' }, v ? grokMoneyText(v) : 'Not stated', e.aumOther ? el('span', { class: 'grok-flag', title: 'Other sources: ' + e.aumOther }, 'Sources differ') : null));
      fig.appendChild(row);
    }
    fig.appendChild(el('div', { class: 'grok-note-s' }, '≈ approximate; a light bar is a range. Other sources’ figures are in each investor’s card.'));
    nodes.push(el('section', { class: 'grok-glance', 'aria-label': 'At a glance' }, el('div', { class: 'grok-sec-h' }, 'At a glance'), fig,
      grokDist('Location', entries.map(e => e.country)), grokDist('Investor type', entries.map(e => e.typeShort))));
  }

  // Comparison table and strategies named.
  const order = { q: 0, p: 1, b: 2, x: 3 };
  const ranked = entries.slice().sort((a, b) => (order[a.st] ?? 4) - (order[b.st] ?? 4));
  const na = (s) => s ? s : el('span', { class: 'grok-na' }, 'Not stated');
  const tbl = el('table', { class: 'grok-tbl' }, el('thead', null, el('tr', null, ...['Investor', rated ? 'Status' : null, 'AUM', 'Type', 'Location', 'Ticket', 'Intention', 'Emerging managers'].filter(Boolean).map(h => el('th', { scope: 'col' }, h)))));
  const tb = el('tbody'); tbl.appendChild(tb);
  for (const e of ranked) tb.appendChild(el('tr', null, el('th', { scope: 'row' }, e.name), rated ? el('td', null, e.st ? grokStChip(e.st) : na('')) : null,
    el('td', null, e.money ? grokMoneyText(e.money) : na('')), el('td', null, na(e.typeShort)), el('td', null, na(e.f.loc && e.f.loc.v.replace(/\([^)]*\)/g, '').trim())),
    el('td', null, na(e.f.ticket && e.f.ticket.v)), el('td', null, na(e.intentDate)), el('td', null, grokEm(e.em))));
  const allStrats = GROK_STRATS.map(([n]) => n).filter(n => entries.some(e => e.strats.includes(n)));
  const cmp = el('details', { class: 'grok-fold', open: '' }, el('summary', null, 'Comparison'), el('div', { class: 'grok-scroll' }, tbl));
  if (allStrats.length) {
    const st = el('table', { class: 'grok-tbl grok-matrix' }, el('caption', null, 'Strategies mentioned in each investor’s intention notes'),
      el('thead', null, el('tr', null, el('th', { scope: 'col' }, 'Investor'), ...allStrats.map(s => el('th', { scope: 'col' }, s)))));
    const sb = el('tbody'); st.appendChild(sb);
    for (const e of entries) sb.appendChild(el('tr', null, el('th', { scope: 'row' }, e.name),
      ...allStrats.map(s => e.strats.includes(s) ? el('td', { class: 'yes' }, el('span', { 'aria-label': 'named', title: s }, '●')) : el('td', { class: 'no' }, el('span', { 'aria-label': 'not named' }, '·')))));
    cmp.appendChild(el('div', { class: 'grok-scroll' }, st));
  }
  nodes.push(cmp);

  // B. Investor cards (closed: name, status and the three key facts; open: everything the answer says about it).
  nodes.push(el('div', { class: 'grok-sec-h grok-sec-gap' }, 'Investors (' + entries.length + ')'));
  for (const e of entries) {
    // 14 Dec 2026: "not stated. Timing may be slow…" is a missing value (the rest of the line stays in the evidence).
    const fact = (k, v, flag) => { if (typeof v === 'string' && /^\s*(?:not stated|not provided|unknown|n\/a)\b/i.test(v)) v = '';
      return el('div', { class: 'grok-fact' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v || el('span', { class: 'grok-na' }, 'Not stated'), flag || null)); };
    const tag = (x) => {
      const t = [];
      if (/intention/i.test(x.k)) t.push(['Reported intention', 'rep']);
      if (/not provided|not yet set|cannot be confirmed|not stated|not shown|unknown/i.test(x.v)) t.push(['To confirm', 'conf']);
      if ((/^aum\b|assets/i.test(x.k) && /\[[^\]]*\d/.test(x.v)) || /Preqin says|per WI[^.;]*per Preqin|per Preqin[^.;]*per WI/i.test(x.v)) t.push(['Sources differ', 'diff']);
      return t.map(([l, c]) => el('span', { class: 'grok-ev ev-' + c }, l));
    };
    /* 14 Dec 2026 (user): the card reads as research, in this order: Investor overview, Investor details, Investment
       preferences, Research and evidence, Platform profiles, Suggested opening line. A section with nothing to show is
       left out; a missing value in a section that is shown reads "Not stated". Lines shown in full elsewhere in the card
       (the platform lines, the opening line, the first line read for type / location / AUM) are not repeated. */
    const shown = new Set([e.f.wi, e.f.ic, e.f.pq, e.f.open, e.lead, e.f.loc, e.f.type, e.f.tech].filter(Boolean));
    for (const x of e.kv) if (/^emerging managers?$/i.test(x.k)) shown.add(x);
    if (e.f.ticket && e.f.ticket.k && /^ticket/i.test(e.f.ticket.k)) shown.add(e.f.ticket);
    const ev = el('dl', { class: 'grok-evid' });
    for (const x of e.kv) if (!shown.has(x)) ev.append(el('dt', null, x.k || 'Note', ...tag(x)), el('dd', null, inl(x.v)));
    const sec = (title, ...kids) => el('section', { class: 'grok-isec', 'aria-label': title }, el('h4', { class: 'grok-isec-h' }, title), ...kids);
    // Platform profiles: a link present means the profile is available, whatever the profile itself discloses.
    // An External Allocators (Preqin data) record is never shown as an iConnections profile.
    const icNative = e.icUrl && platformKind(e.icUrl) === 'iconn';
    const links = el('div', { class: 'grok-links' },
      e.wiUrl ? platformLink(e.wiUrl, 'With Intelligence profile available', { cls: 'grok-lk' }) : el('span', { class: 'grok-lk off' }, 'With Intelligence: no profile link given'),
      e.wiUrl && e.wiUnverified ? el('span', { class: 'grok-flag', title: 'Grok Bot did not re-check that this With Intelligence ID is this investor' }, 'WI ID to confirm') : null,
      e.icUrl ? platformLink(e.icUrl, icNative ? 'iConnections profile available' : null, { cls: 'grok-lk' + (isPreqinExt(e.icUrl) ? ' pq' : '') })
        : el('span', { class: 'grok-lk off' }, e.ic === 'no' ? 'No iConnections profile' : 'iConnections: no profile link given'),
      e.icUrl && isPreqinExt(e.icUrl) && e.pq === 'yes' && !e.pqName ? null
        : e.pq === 'yes' ? el('span', { class: 'grok-lk pq' }, sourceIcon('preqin-ext', { decorative: true }), 'External Allocators (Preqin data)' + (e.pqName ? ': “' + e.pqName + '”' : ''))
        : e.pq === 'no' ? el('span', { class: 'grok-lk off' }, 'No External Allocators (Preqin data) record') : null);
    if (e.wiUrl) hrefs.add(e.wiUrl); if (e.icUrl) hrefs.add(e.icUrl);
    // Emerging managers: Open / No / Conflicting when the answer says so plainly; otherwise its own words, or Not stated.
    const emLine = e.kv.find(x => /emerging/i.test(x.k));
    const emVal = e.em !== 'Not stated' ? grokEm(e.em)
      : emLine && !/^(?:not stated|not provided|unknown|n\/a)\b/i.test(emLine.v) ? el('span', null, inl(emLine.v.replace(/\s*\bTicket(?:\s+size)?\s*:.*$/i, ''))) : grokEm('Not stated');
    const opening = e.f.open && e.f.open.v.replace(/^["“]|["”]$/g, '').trim();
    const card = el('details', { class: 'grok-inv' + (e.st ? ' st-' + e.st : '') },
      el('summary', null, el('span', { class: 'grok-inv-n' }, String(e.n)),
        el('span', { class: 'grok-inv-t' }, el('strong', { class: 'grok-inv-name' }, e.name),
          el('span', { class: 'grok-inv-sub' }, [e.money ? 'AUM ' + grokMoneyText(e.money) : '', e.country, e.typeShort].filter(Boolean).join(' · '))),
        e.st ? grokStChip(e.st) : null),
      el('div', { class: 'grok-inv-b' },
        e.desc ? sec('Investor overview', el('p', { class: 'grok-ov' }, inl(e.desc.replace(/^[a-z]/, c => c.toUpperCase())))) : null,
        sec('Investor details', el('div', { class: 'grok-facts' },
          fact('AUM', e.aumMain.trim(), e.aumOther ? el('span', { class: 'grok-sub-v' }, 'Other sources: ' + e.aumOther, ' ', el('span', { class: 'grok-flag' }, 'Sources differ')) : null),
          fact('Location', e.f.loc && e.f.loc.v), fact('Investor type', e.f.type && e.f.type.v), fact('Ticket size', e.f.ticket && e.f.ticket.v))),
        sec('Investment preferences', el('div', { class: 'grok-facts' },
          fact('Hedge fund intention', e.intentDate), fact('Emerging managers', emVal),
          e.f.tech ? el('div', { class: 'grok-fact wide' }, el('span', { class: 'k' }, 'Technology focus'), el('span', { class: 'v' }, inl(e.f.tech.v))) : null),
          e.strats.length ? el('div', { class: 'grok-chips-row' }, el('span', { class: 'k' }, 'Strategies mentioned'), ...e.strats.map(s => el('span', { class: 'grok-chip' }, s))) : null),
        ev.childNodes.length ? sec('Research and evidence', ev) : null,
        sec('Platform profiles', links),
        opening ? sec('Suggested opening line', el('blockquote', { class: 'grok-open' }, inl(opening)),
          el('div', { class: 'grok-open-note' }, 'Suggested outreach wording written by Grok Bot. Not part of the verified investor information, and not sent to anyone.')) : null));
    nodes.push(card);
  }

  // D. The rest: excluded, caveats, sources, anything else; then the original answer in full.
  // 14 Dec 2026: caveats become one short "Verification note" (process remarks left out), and the sources come last,
  // each as a link named by its title with its date.
  let hasSources = false;
  const notes = [], srcNodes = [];
  for (const s of sections) {
    if (s === exSec) {
      const ul = el('ul', { class: 'grok-exl' });
      for (const r of exRows) ul.appendChild(el('li', null, grokStChip('x'), el('span', null, inl(r.t))));
      nodes.push(el('details', { class: 'grok-fold' },el('summary', null, (s.title || 'Excluded') + ' (' + exRows.reduce((a, r) => a + Math.max(1, r.names.length), 0) + ')'), ul));
    } else if (/^sources?$/i.test(s.title)) {
      hasSources = true;
      const ul = el('ul', { class: 'grok-srcs' });
      for (const t of [...s.text, ...s.items]) ul.appendChild(el('li', null, grokSourceItem(t, hrefs)));
      srcNodes.push(el('h4', { class: 'grok-sec-h grok-sec-gap' }, 'Sources'), ul);
    } else if (/caveat|note|limitation|warning/i.test(s.title)) {
      notes.push([...s.text, ...s.items].join(' '));
    } else {
      if (s.title) nodes.push(el('div', { class: 'grok-sec-h grok-sec-gap' }, s.title));
      for (const t of s.text) nodes.push(el('p', null, inl(t)));
      if (s.items.length) nodes.push(el('ul', { class: 'grok-list' }, ...s.items.map(t => el('li', null, inl(t)))));
    }
  }
  const vn = notes.length ? grokVerifyNote(notes.join(' '), hrefs) : null;
  if (vn) nodes.push(vn);
  nodes.push(...srcNodes);
  // The answer exactly as Grok Bot wrote it stays available, folded, for checking.
  const orig = el('details', { class: 'grok-fold grok-orig' }, el('summary', null, 'Full answer as received (unedited)'));
  for (const n of grokAnswerNodes(answer, true).nodes) orig.appendChild(n);
  nodes.push(orig);
  return { nodes, hrefs, hasSources, research: true };
}
function grokEm(v) { return el('span', { class: 'grok-em em-' + v.toLowerCase().replace(/\s+/g, '-') }, v); }
function grokDist(label, values) {
  const counts = new Map();
  for (const v of values) if (v) counts.set(v, (counts.get(v) || 0) + 1);
  if (counts.size < 1) return null;
  return el('div', { class: 'grok-dist' }, el('span', { class: 'k' }, label),
    ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => el('span', { class: 'grok-chip' }, k, el('b', null, ' ' + n))));
}
// 9 Dec 2026: a reason ends with one full stop, not two ("…research.." when the reason already ends a sentence).
const grokStop = (t) => { const x = String(t || '').trim(); return /[.!?…]["'”)]?$/.test(x) ? x : x + '.'; };
const GROK_KEEP_WORKING = 'You can keep working; the answer will appear here.';
const ASK_GROK_POLL_MS = 15000, ASK_GROK_GIVE_UP_MS = 2 * 3600 * 1000;
function askGrokBot(log, q, dbText, existingId, opts) {
  // opts.noDb (7 Dec 2026, the launcher panel): there is no database answer above, so the messages do not mention one.
  const STANDS = opts && opts.noDb ? '' : ' The database answer above stands.';
  const status = el('div', { class: 'grok-status', role: 'status' });
  grokSetStatus(status, 'work', existingId ? 'Checking for Grok Bot’s answer…' : 'Sending to Grok Bot…');
  const body = el('div', { class: 'grok-body' });
  // 8 Dec 2026: the source of the question is a small icon (tooltip "Asked from …"), not the long technical prefix.
  const qs = grokSource(q, (opts && opts.from === 'ask') || !(opts && opts.noDb));
  // 8 Dec 2026 (user): one conversation container with two cards, "Your question" (neutral) and the Grok Bot answer
  // (light blue, the Grok Bot mark first, the date under the name). The question card stays pinned at the top of the
  // conversation while a long answer scrolls under it.
  const qText = el('div', { class: 'grok-qt' }, qs.text);
  const qBox = el('div', { class: 'grok-q' },
    el('div', { class: 'grok-q-h' }, grokQIcon(), el('span', { class: 'grok-q-lbl' }, 'Your question'), grokSrcBadge(qs.src)),
    qText);
  if (qs.text.length > 240) {
    qBox.classList.add('grok-clamp');
    const more = el('button', { type: 'button', class: 'grok-more', 'aria-expanded': 'false' }, 'Show the full question');
    more.addEventListener('click', () => { const open = qBox.classList.toggle('grok-clamp'); more.setAttribute('aria-expanded', open ? 'false' : 'true');
      more.textContent = open ? 'Show the full question' : 'Show less'; });
    qBox.appendChild(more);
  }
  const when = el('div', { class: 'grok-adate' });
  const aCard = el('section', { class: 'grok-a', 'aria-label': 'Grok Bot answer' },
    el('div', { class: 'grok-h' }, grokMark('l'),
      el('div', { class: 'grok-h-t' }, el('span', { class: 'grok-name' }, 'Grok Bot'), when),
      el('span', { class: 'grok-tag', title: 'New research from outside sources, not from the Taranis database' }, 'External research')),
    status, body);
  const bub = el('div', { class: 'grok-bub grok-conv grok-wait', 'data-req': existingId ? String(existingId) : null }, qBox, aCard);
  log.appendChild(el('div', { class: 'msg grok-msg' }, bub));
  log.scrollTop = log.scrollHeight;
  if (DEMO || !session) { grokSetStatus(status, 'note', 'Ask Grok Bot works when signed in.' + STANDS); bub.classList.remove('grok-wait'); return; }
  const started = Date.now();
  let id = existingId || null, stopped = false, dup = '';
  const show = (r) => {
    // 8 Dec 2026: someone reading at the end of the conversation stays at the end when the answer grows the bubble.
    const host = bub.closest('#ask-log, .grok-log');
    const atEnd = host && host.scrollHeight - host.scrollTop - host.clientHeight < 80;
    if (atEnd && r.status !== 'pending' && r.status !== 'taken') requestAnimationFrame(() => { host.scrollTop = host.scrollHeight; });
    clear(body);
    if (r.created_at && !when.textContent) when.textContent = 'Asked ' + grokWhen(r.created_at);
    if (r.status === 'answered') {
      grokSetStatus(status, 'done', 'Answered' + (r.answered_at ? ' ' + fmtDate(r.answered_at) : ''));
      when.textContent = 'Answered ' + (r.answered_at ? grokWhen(r.answered_at) : '');
      // 7 Dec 2026: readable, safe rendering (grokAnswerNodes): text nodes only, detected http(s) links become anchors.
      // 8 Dec 2026: allocator research (numbered investors with a status) gets the research layout (grokResearch).
      const ans = grokResearch(r.answer, { asked: q, answeredAt: r.answered_at }) || grokAnswerNodes(r.answer);
      for (const n of ans.nodes) body.appendChild(n);
      // Sources passed as links that the answer text does not already show.
      const srcs = (Array.isArray(r.sources) ? r.sources : []).filter(s => s && safeHref(s.url) && !ans.hrefs.has(safeHref(s.url)));
      if (srcs.length) {
        const ul = el('ul', { class: 'grok-srcs' });
        for (const s of srcs) ul.appendChild(el('li', null, safeLink(s.url, s.title || s.url),
          s.retrieved_at ? el('span', { class: 'grok-date' }, ' · read ' + s.retrieved_at) : null));
        if (!ans.hasSources) body.appendChild(el('div', { class: 'grok-sh' }, 'Sources'));
        body.appendChild(ul);
      } else if (!ans.hasSources) body.appendChild(el('div', { class: 'grok-date' }, 'Grok Bot gave no sources: treat this as unverified.'));
      bub.classList.remove('grok-wait', 'grok-fail'); bub.classList.add('grok-done', 'grok-arrive');
      grokAnnounce([grokDeliver(id, r)].filter(Boolean)); stopped = true;
    } else if (r.status === 'failed' || r.status === 'expired') {
      grokSetStatus(status, 'fail', r.status === 'expired' ? 'Grok Bot did not pick this up in time.' : 'Grok Bot could not answer: ' + grokStop(r.error || 'no reason given'),
        STANDS.trim() || 'You can ask again, perhaps more narrowly.');
      bub.classList.remove('grok-wait', 'grok-done'); bub.classList.add('grok-fail');
      grokAnnounce([grokDeliver(id, r)].filter(Boolean)); stopped = true;
    } else {
      bub.classList.add('grok-wait');
      // 8 Dec 2026: short states, no polling details. A longer wait gets one calm line of context.
      const t0 = Date.parse((r.status === 'taken' ? r.taken_at : r.created_at) || '');
      const mins = (Date.now() - (isFinite(t0) ? t0 : started)) / 60000;
      if (r.status === 'taken') grokSetStatus(status, 'work', 'Grok Bot is researching…',
        mins > 6 ? 'Still researching: thorough answers can take a few minutes. ' + GROK_KEEP_WORKING : dup || GROK_KEEP_WORKING);
      else grokSetStatus(status, 'work', 'Waiting for Grok Bot…',
        mins > 12 ? 'Still in the queue. Grok Bot works Monday to Friday, 08:00–20:00 Cairo time. ' + GROK_KEEP_WORKING : dup || 'Queued. ' + GROK_KEEP_WORKING);
    }
  };
  // The background check (checkGrokAnswers) hands a finished row straight to a bubble on screen, so it never waits for
  // its own next check to say "Answered".
  bub._grokShow = (r) => { if (!stopped) show(r); };
  const poll = async () => {
    if (stopped || !bub.isConnected) return;
    if (Date.now() - started > ASK_GROK_GIVE_UP_MS) { grokSetStatus(status, 'note', 'Still waiting for Grok Bot.', 'Open Ask again later to see its answer.'); return; }
    try {
      const rows = await supaRpc('console_grok_answers', { p_ids: [Number(id)] });
      const r = Array.isArray(rows) ? rows[0] : null;
      if (!r) { grokSetStatus(status, 'note', 'This Grok Bot question is no longer on file.'); bub.classList.remove('grok-wait'); askGrokKeep(id, q, true); return; }
      show(r);
    } catch (e) { grokSetStatus(status, 'work', 'Reconnecting…', 'Could not reach the database to check on Grok Bot; trying again.'); }
    if (!stopped) setTimeout(poll, ASK_GROK_POLL_MS);
  };
  (async () => {
    if (!id) {
      try {
        const r = await supaRpc('console_grok_ask', { p_question: q, p_db_answer: String(dbText || '').slice(0, 6000), p_gaps: askGrokGaps(dbText), p_mandate: null });
        id = r && r.id;
        if (!id) throw new Error('no request id came back');
        bub.setAttribute('data-req', String(id));
        const from = opts && opts.from === 'ask' ? 'ask' : 'panel';
        askGrokKeep(id, q, false, from); grokSetFrom(id, from, q);
        if (opts && opts.thread) opts.thread.id = id;
        if (r.duplicate) dup = 'You asked Grok Bot this a moment ago: showing that request.';
      } catch (e) {
        // 7 Dec 2026: "not available" only when the channel itself is missing (no such function); a server error says so.
        bub.classList.remove('grok-wait'); bub.classList.add('grok-fail');
        grokSetStatus(status, 'fail', /PGRST202|Could not find the function/i.test(String(e && e.message))
          ? 'Ask Grok Bot is not available right now.'
          : 'Could not send this to Grok Bot: ' + grokStop(String((e && e.message) || e)), STANDS.trim());
        return;
      }
    }
    poll();
  })();
}

RENDER.ask = function (body) {
  const host = body.parentElement;
  host.style.padding = '0';
  clear(body);
  body.style.padding = '0';
  body.style.display = 'flex';
  body.style.flexDirection = 'column';
  // Fill the panel below the header exactly: the conversation scrolls inside
  // and the input sits at the panel's bottom edge.
  body.style.flex = '1 1 0';
  body.style.minHeight = '0';

  const log = el('div', { id: 'ask-log' });

  let mode = 'local';
  // 6 Dec 2026: the composer's own toolbar (inside the rounded input box): a two-way switch, the Grok Bot toggle, send.
  const modeRow = el('div', { class: 'ask-seg', role: 'group', 'aria-label': 'How to answer' });
  const modeBtns = {};
  for (const [k, lbl] of [['local', 'Ask only'], ['agent', 'Ask agent']]) {
    modeBtns[k] = el('button', { type: 'button', class: 'ask-seg-btn', onclick: () => setMode(k) }, lbl);
    modeRow.appendChild(modeBtns[k]);
  }
  const modeNote = el('div', { class: 'ask-hint' });
  // Ask Grok Bot (5 Dec 2026, schema-41): off = Ask exactly as before; on = after the database answer, the question,
  // that answer and what it leaves open go to Grok Bot, whose research comes back below it with its sources.
  const grokBox = el('input', { type: 'checkbox', id: 'ask-grok' });
  grokBox.checked = askGrokOn();
  // 7 Dec 2026: the same system-notification setting as the Grok Bot panel (grokSysLine), shown while the toggle is on.
  const grokSysHost = el('div', { class: 'ask-grok-sys' });
  const paintGrokSys = () => { clear(grokSysHost); if (grokBox.checked) grokSysHost.appendChild(grokSysLine()); };
  grokBox.addEventListener('change', () => { try { localStorage.setItem('taranis.askGrok', grokBox.checked ? '1' : '0'); } catch (_) {} paintGrokSys(); });
  paintGrokSys();
  const grokToggle = el('label', { class: 'ask-grok-toggle', title: 'Also ask Grok Bot. The database answers first; Grok Bot researches what it does not cover and its answer appears below, with sources. Grok Bot cannot change any record.' },
    grokBox, el('span', { class: 'ask-switch', 'aria-hidden': 'true' }), grokMark('xs'), el('span', null, 'Ask Grok Bot'));

  function setMode(k) {
    mode = k;
    for (const id in modeBtns) {
      modeBtns[id].classList.toggle('on', id === k);
      modeBtns[id].setAttribute('aria-pressed', id === k ? 'true' : 'false');
    }
    modeNote.textContent = (k === 'local')
      ? 'reads the database directly — always available'
      : 'runs the workflow and the model — needs n8n executions';
  }

  // Sourcing prompts. Each chip carries the mode it needs: the strategy, tech
  // and emerging-manager questions go to the model (Ask agent), which can read
  // the mandates; the decision queue is answered locally from the database.
  const chips = el('div', { class: 'chips ask-sugg' });
  for (const [s, m] of [
    ['Which investors want long/short equity or quant?', 'agent'],
    ['Show me technology-focused investors',             'agent'],
    ["Who's open to emerging managers?",                 'agent'],
    ["What's waiting on me to decide?",                  'local']
  ]) chips.appendChild(el('button', { class: 'chip ask-pill', onclick: () => { setMode(m); input.value = s; send(); } }, s));

  const input = el('textarea', { id: 'ask-in', rows: '1', placeholder: 'Ask about any investor, opportunity, meeting or document…', 'aria-label': 'Your question' });
  const btn = el('button', { id: 'ask-send', type: 'button', 'aria-label': 'Send', title: 'Send (Enter). Shift+Enter for a new line.', disabled: '' });
  btn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 13V3"/><path d="M3.5 7.5 8 3l4.5 4.5"/></svg>';
  // One composer: the text grows inside a rounded box whose bottom row holds the answer mode, the Grok Bot toggle and
  // the send arrow (ChatGPT-style). The suggestions sit above it; a one-line hint under it says what the mode does.
  const bar = el('div', { id: 'ask-bar' }, el('div', { class: 'ask-wrap' }, chips,
    el('div', { id: 'ask-row', class: 'ask-composer' }, input,
      el('div', { class: 'ask-tools' }, modeRow, grokToggle, el('span', { class: 'ask-tools-gap' }), btn)),
    modeNote, grokSysHost));
  setMode('local');
  body.append(el('div', { style: 'display:flex;flex-direction:column;height:100%;min-height:0' }, log, bar));

  // One line to start; grows with the text up to six lines, then scrolls inside.
  const ASK_MAX_H = 200;
  const fitInput = () => {
    if (!input.value) { input.style.height = ''; input.style.overflowY = ''; btn.disabled = true; return; }
    input.style.height = 'auto';
    const h = input.scrollHeight + 2;
    input.style.height = Math.min(Math.max(h, 28), ASK_MAX_H) + 'px';
    input.style.overflowY = h > ASK_MAX_H ? 'auto' : 'hidden';
    btn.disabled = !input.value.trim();
  };
  input.addEventListener('input', fitInput);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  });
  btn.addEventListener('click', send);

  if (!log.childNodes.length) {
    log.appendChild(el('div', { class: 'msg' },
      el('div', { class: 'from' }, 'Taranis'),
      el('div', { class: 'bub' },
        'Ask about anyone in the book, what was sent and when, opportunities, or the network. ' +
        'Ask only reads the database and shows you the records themselves. ' +
        'Ask agent sends the question to the model, which can weigh things up and answer in your language — ' +
        'that one needs n8n executions available. It remembers the conversation, so you can follow up ' +
        'with \u201Cshow more\u201D or \u201Conly the UK ones\u201D.')));
  }
  // Coming back to Ask: the conversation so far is still there.
  const askShown = new Set();
  for (const t of ASK_THREAD) {
    if (t.role === 'grok') {
      // A Grok Bot question asked here, in its place in the conversation (its answer, or where it stands).
      if (t.id) { askGrokBot(log, t.q, null, t.id, { from: 'ask' }); askShown.add(String(t.id)); }
      continue;
    }
    if (t.role === 'user') {
      log.appendChild(el('div', { class: 'msg me' }, el('div', { class: 'from' }, 'You'), el('div', { class: 'bub' }, t.text)));
    } else {
      const bub = el('div', { class: 'bub' });
      if (t.html) renderAnswer(bub, t.html); else bub.textContent = t.text;
      log.appendChild(el('div', { class: 'msg' }, el('div', { class: 'from' }, 'Taranis'), bub));
    }
  }
  if (ASK_THREAD.length) {
    bar.insertBefore(el('div', { class: 'chips', style: 'margin-bottom:4px' },
      el('button', { class: 'chip', onclick: () => { ASK_THREAD.length = 0; askEpoch++; askBusy = false; go('ask'); } }, 'Start a new conversation')), bar.firstChild);
    setTimeout(() => { log.scrollTop = log.scrollHeight; }, 0);
  }

  if (askBusy) {
    log.appendChild(el('div', { class: 'msg' }, el('div', { class: 'from' }, 'Taranis'),
      el('div', { class: 'bub' }, el('span', { class: 'typing' }, el('i'), el('i'), el('i')))));
  }
  // Grok Bot questions asked here and still open from earlier (also after a refresh) come back with their answers.
  // Questions from the Grok Bot panel on other tabs stay in that panel.
  for (const p of askGrokPending()) if (grokIsAsk(p) && !askShown.has(String(p.id))) { askGrokBot(log, p.q, null, p.id, { from: 'ask' }); askShown.add(String(p.id)); }
  // Answers from Ask that were unread are now on screen here: the count clears for them.
  if (askShown.size) { const u = askGrokUnread(), rest = u.filter(x => !askShown.has(String(x.id))); if (rest.length !== u.length) setAskGrokUnread(rest); }

  // Sends to Grok Bot from Ask: kept in the conversation (role 'grok') so it stays with its question.
  function askGrokHere(q, dbText) {
    const entry = { role: 'grok', id: null, q };
    ASK_THREAD.push(entry);
    // The Ask tab may have been redrawn while the agent was answering: use the log on screen.
    askGrokBot(log.isConnected ? log : ($('ask-log') || log), q, dbText, null, { from: 'ask', thread: entry });
  }

  // The agent's suggested next questions, one tap each.
  function nextChips(list) {
    const row = el('div', { class: 'chips', style: 'margin-top:10px' });
    for (const s of list) {
      row.appendChild(el('button', { class: 'chip', onclick: () => { setMode('agent'); input.value = s; send(); } }, s));
    }
    return row;
  }

  if (PENDING.q) {
    const q = PENDING.q; PENDING.q = null;
    if (PENDING.qmode) { setMode(PENDING.qmode); PENDING.qmode = null; }
    input.value = q;
    setTimeout(send, 40);
  }

  async function send() {
    const q = input.value.trim();
    if (!q) return;
    input.value = ''; fitInput();
    log.appendChild(el('div', { class: 'msg me' },
      el('div', { class: 'from' }, 'You'), el('div', { class: 'bub' }, q)));
    const history = askHistory();
    ASK_THREAD.push({ role: 'user', text: q });
    const wait = el('div', { class: 'msg' },
      el('div', { class: 'from' }, 'Taranis'),
      el('div', { class: 'bub' }, el('span', { class: 'typing' }, el('i'), el('i'), el('i'))));
    log.appendChild(wait);
    log.scrollTop = log.scrollHeight;

    if (mode === 'local') {
      wait.remove();
      const bub = el('div', { class: 'bub' });
      const m = el('div', { class: 'msg' }, el('div', { class: 'from' }, 'Taranis'), bub);
      log.appendChild(m);
      try {
        await answerLocally(bub, q);
      } catch (e) {
        bub.appendChild(el('p', { style: 'color:var(--bad)' }, 'Could not read that from the database: ' + e.message));
      }
      ASK_THREAD.push({ role: 'assistant', text: bub.innerText });
      bub.appendChild(el('div', { class: 'srcs' },
        'From the Taranis database — read directly, no model, nothing invented'));
      if (grokBox.checked) askGrokHere(q, bub.innerText);
      log.scrollTop = log.scrollHeight;
      return;
    }

    const epoch = askEpoch;
    askBusy = true;
    // The person may have left the tab (and come back to a fresh one) while
    // the agent was thinking: the reply goes into the thread either way, and
    // the tab on screen is redrawn to show it. A reply to a conversation that
    // was started over since is dropped.
    const landed = () => {
      askBusy = false;
      if (!log.isConnected && current === 'ask') go('ask');
    };
    try {
      const d = await callGateway('assistant.ask', { question: q, history: history });
      if (epoch !== askEpoch) return;
      wait.remove();
      const bub = el('div', { class: 'bub' });
      // An older gateway returns the follow-ups inside the answer after [[next]].
      const parts = String(d.answer || 'No answer came back.').split('[[next]]');
      const html = parts[0].trim();
      const next = (Array.isArray(d.next) && d.next.length ? d.next : String(parts[1] || '').split('\n'))
        .map(x => String(x).replace(/<[^>]+>/g, '').trim()).filter(Boolean).slice(0, 3);
      renderAnswer(bub, html);
      // d.context records the search behind the answer (filters, where the next
      // page starts). It is never shown; it rides in the history so "show more"
      // continues from the right row.
      ASK_THREAD.push({ role: 'assistant', html: html, text: bub.innerText, context: d.context || '' });
      const m = el('div', { class: 'msg' }, el('div', { class: 'from' }, 'Taranis'), bub);
      if (next.length) bub.appendChild(nextChips(next));
      if (d.sources && d.sources.length) {
        bub.appendChild(el('div', { class: 'srcs' }, 'From the Taranis database — queried: ' + d.sources.join(', ')));
      }
      log.appendChild(m);
      if (grokBox.checked) askGrokHere(q, bub.innerText);
    } catch (e) {
      if (epoch !== askEpoch) return;
      wait.remove();
      // The agent failing must not stop Grok Bot: it still gets the question (with no database answer).
      if (grokBox.checked) askGrokHere(q, '');
      const bad = el('div', { class: 'bub', style: 'border-color:var(--bad);color:var(--bad)' },
        el('div', null, e.message),
        el('div', { class: 'acts', style: 'margin-top:10px' },
          el('button', { class: 'btn btn-sm btn-quiet',
            onclick: () => { setMode('local'); input.value = q; send(); } },
            'Answer it from the database instead')));
      log.appendChild(el('div', { class: 'msg' },
        el('div', { class: 'from' }, 'Taranis'), bad));
    } finally {
      if (epoch === askEpoch) landed();
    }
    log.scrollTop = log.scrollHeight;
  }
};

function renderAnswer(host, html) {
  const ALLOWED = { B: 1, I: 1, U: 1, CODE: 1, PRE: 1, A: 1, BR: 1, STRONG: 1, EM: 1 };
  const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
  const src = doc.body.firstChild;

  (function walk(from, to) {
    for (const n of Array.from(from.childNodes)) {
      if (n.nodeType === 3) { to.appendChild(document.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1) continue;
      if (!ALLOWED[n.tagName]) { to.appendChild(document.createTextNode(n.textContent)); continue; }
      const t = document.createElement(n.tagName.toLowerCase());
      if (n.tagName === 'A') {
        const href = n.getAttribute('href') || '';
        if (/^https?:\/\//i.test(href)) {
          t.setAttribute('href', href);
          t.setAttribute('target', '_blank');
          t.setAttribute('rel', 'noopener noreferrer');
        }
      }
      to.appendChild(t);
      walk(n, t);
    }
  })(src, host);
}

/* --------------------------------------------------------------- actions */

async function act(action, payload, okMsg) {
  try {
    await callGateway(action, payload);
    toast(okMsg);
    go(current);
  } catch (e) { toast(e.message, true); }
}

function copy(text, what) {
  navigator.clipboard.writeText(text || '').then(
    () => toast((what || 'Link') + ' copied'),
    () => toast('Could not copy', true));
}

function invitationSheet(m) {
  const original = String(m.invitation_body || '');
  const subject  = String(m.invitation_subject || m.title || 'Meeting');

  const area = el('textarea', {
    style: 'width:min(720px,80vw);min-height:340px;padding:13px 15px;font:inherit;'
         + 'font-size:13.5px;line-height:1.6;border:1px solid var(--rule);'
         + 'border-radius:6px;background:var(--card);color:var(--ink);resize:vertical'
  });
  area.value = original;

  const head = el('div', { style: 'margin-bottom:10px' },
    el('div', { style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;'
      + 'color:var(--ink-3);margin-bottom:3px' }, 'Subject'),
    el('div', { style: 'font-size:15px;font-weight:600' }, subject));

  const note = el('p', { style: 'margin:9px 0 0;font-size:12.5px;color:var(--ink-3);line-height:1.55' },
    m.to_csv_display
      ? 'This is what was emailed to ' + m.to_csv_display + '. Editing here changes your copy only.'
      : 'Nobody was emailed. Edit it if you like, then copy it and send it yourself.');

  sheet('Invitation' + (m.invitation_language === 'fr' ? '  \u00B7  Français' : ''),
    [el('div', null, head, area, note)],
    [
      el('button', { class: 'btn btn-sm btn-quiet',
        onclick: () => { area.value = original; toast('Back to the original.'); } }, 'Reset'),
      el('button', { class: 'btn btn-sm btn-quiet',
        onclick: () => copy(subject, 'Subject') }, 'Copy the subject'),
      el('button', { class: 'btn btn-sm',
        onclick: () => copy(area.value, 'Message') }, 'Copy the message'),
      el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Close')
    ]);
}

function sheet(title, bodyNodes, footNodes) {
  $('sheet-title').textContent = title;
  const b = $('sheet-body'); clear(b); bodyNodes.forEach(n => b.appendChild(n));
  const f = $('sheet-foot'); clear(f); footNodes.forEach(n => f.appendChild(n));
  $('sheet').classList.add('on');
}

async function readEmail(id, subject) {
  if (!id) return toast('That row has no message stored against it.', true);
  try {
    const rows = await supaSelect('crm_emails',
      'select=subject,from_addr,to_addr,cc_addr,received_at,body,summary,has_attachments,attachments'
      + '&id=eq.' + encodeURIComponent(id) + '&limit=1');
    const m = rows && rows[0];
    if (!m) return toast('That email is no longer stored.', true);

    const line = (k, v) => v
      ? el('div', { class: 'ev' }, el('div', null,
          el('span', { class: 'k' }, k + '  '), String(v)))
      : null;

    sheet(m.subject || subject || '(no subject)', [
      line('from    ', m.from_addr),
      line('to      ', m.to_addr),
      line('cc      ', m.cc_addr),
      line('on      ', fmtDate(m.received_at)),
      line('about   ', m.summary),
      attachmentBlock(m),
      el('pre', {
        style: 'white-space:pre-wrap;word-break:break-word;margin-top:16px;'
             + 'font-family:inherit;font-size:13.5px;line-height:1.65;'
             + 'max-height:52vh;overflow:auto;border-top:1px solid var(--rule-2);padding-top:14px'
      }, m.body || 'No body was stored for this message.')
    ].filter(Boolean), [
      el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Close')
    ]);
  } catch (e) {
    toast(e.message, true);
  }
}

function attachmentBlock(m) {
  let list = m.attachments;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch (_) { list = []; } }
  if (!Array.isArray(list) || !list.length) {
    return m.has_attachments
      ? el('div', { class: 'ev' }, el('div', null,
          el('span', { class: 'k' }, 'files     '),
          'This message had attachments, but the files were never stored.'))
      : null;
  }
  const wrap = el('div', { style: 'margin-top:12px' },
    el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:0 0 6px' },
      list.length === 1 ? 'One attachment' : list.length + ' attachments'));
  for (const f of list) {
    const kb = f.bytes ? (f.bytes > 1048576
      ? (f.bytes / 1048576).toFixed(1) + ' MB'
      : Math.max(1, Math.round(f.bytes / 1024)) + ' KB') : '';
    wrap.appendChild(el('div', { class: 'picked' },
      el('span', { class: 'nm' }, f.name || 'attachment'),
      kb ? el('span', { class: 'sz' }, kb) : null,
      el('button', { class: 'btn btn-sm', style: 'flex:none',
        onclick: () => openExternal(f.url) }, 'Open')));
  }
  return wrap;
}

const TLD_COUNTRY = {
  uk: 'United Kingdom', gb: 'United Kingdom', ch: 'Switzerland', swiss: 'Switzerland',
  fr: 'France', de: 'Germany', it: 'Italy', es: 'Spain', pt: 'Portugal',
  nl: 'Netherlands', be: 'Belgium', lu: 'Luxembourg', ie: 'Ireland', dk: 'Denmark',
  se: 'Sweden', no: 'Norway', fi: 'Finland', at: 'Austria', pl: 'Poland',
  gr: 'Greece', cz: 'Czechia', li: 'Liechtenstein', mc: 'Monaco', mt: 'Malta',
  ae: 'United Arab Emirates', sa: 'Saudi Arabia', qa: 'Qatar', kw: 'Kuwait',
  bh: 'Bahrain', om: 'Oman', eg: 'Egypt', lb: 'Lebanon', jo: 'Jordan',
  il: 'Israel', tr: 'Turkey', za: 'South Africa', ng: 'Nigeria', ke: 'Kenya',
  ma: 'Morocco', tn: 'Tunisia', us: 'United States', ca: 'Canada', mx: 'Mexico',
  br: 'Brazil', ar: 'Argentina', cl: 'Chile', au: 'Australia', nz: 'New Zealand',
  sg: 'Singapore', hk: 'Hong Kong', jp: 'Japan', cn: 'China', in: 'India',
  kr: 'South Korea', my: 'Malaysia', th: 'Thailand', id: 'Indonesia',
  ky: 'Cayman Islands', bm: 'Bermuda', je: 'Jersey', gg: 'Guernsey', im: 'Isle of Man'
};

function countryFromAddress(addr) {
  const m = String(addr || '').toLowerCase().match(/@([a-z0-9.-]+)$/);
  if (!m) return '';
  const bits = m[1].split('.');
  return TLD_COUNTRY[bits[bits.length - 1]] || '';
}

/* ------------------------------------------------- answering without n8n */

const STOPWORDS = new Set(('what when where who whom which why how did do does done was were is are am '
  + 'we our us i me my you your he she they them their it its the a an of to for from with about '
  + 'and or but if then than that this these those on in at by as be been being have has had '
  + 'last latest recent recently send sent sending say said tell told know knows contact contacted '
  + 'email emails mail spoke speak spoken talk talked reply replied answer time times ago please '
  + 'give show find all any some more most any anything everything details detail info information'
  ).split(' '));

function searchTerms(q) {
  const words = String(q || '')
    .replace(/[^\p{L}\p{N}@.\- ]/gu, ' ')
    .split(/\s+/)
    .map(w => w.trim())
    .filter(w => w.length > 1 && !STOPWORDS.has(w.toLowerCase()));
  return words;
}

// An ilike pattern for a PostgREST or=() filter, URL-encoded: every caller
// pastes it into a query string, where a raw "&" ("Smith & Xizona",
// "AT&T") started a new parameter and "#" cut the URL short.
function lk(term) {
  return '"*' + encodeURIComponent(String(term == null ? '' : term)
    .replace(/[\\"(),]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()) + '*"';
}

function ilikeAny(cols, term) {
  const t = lk(term);
  return '&or=(' + cols.map(c => c + '.ilike.' + t).join(',') + ')';
}

async function localDossier(host, person) {
  const addr = String(person.email || '').toLowerCase().trim();
  let mail = [];
  try {
    let sel = 'select=*&order=received_at.desc&limit=12';
    sel += addr
      ? '&or=(counterparty_addr.eq.' + encodeURIComponent(addr)
        + ',counterparty_name.ilike.' + lk(person.name) + ')'
      : ilikeAny(['counterparty_name'], person.name);
    mail = await readRows('crm_emails_app', sel, 'emails.search', { q: person.name, side: 'all' });
  } catch (_) { /* the person still shows without their mail */ }

  const q = daysSince(person.last_contact_at || person.last_interaction);
  host.appendChild(entry({
    tone: person.knows_us === 'yes' ? 'good' : person.knows_us === 'vaguely' ? 'signal' : '',
    rail: lastSpokenRail(q),
    action: person.name,
    who: [person.role, person.company, person.city, person.country].filter(Boolean).join('  \u00B7  '),
    evidence: [
      ['last email ', lastSpoken(person, q)],
      ['email      ', person.email],
      ['about      ', person.last_contact_summary || person.last_contact_note],
      ['next step  ', person.next_step],
      ['status     ', person.status],
      ['ticket     ', person.aum_band],
      ['region     ', person.region],
      ['terms      ', person.introducer_terms],
      ['knows us   ', person.knows_us],
      ['exchanges  ', mail.length ? (mail.length >= 12 ? '12+' : mail.length) : null],
      ['records    ', (person._merged && person._merged.length > 1)
          ? person._merged.length + ' duplicate records shown as one (#'
            + person._merged.join(', #') + ')' : null],
      ['intel      ', person.intelligence_text || person.raw_notes]
    ],
    tags: [
      person.side === 'taranis' ? ['taranis', 'accent'] : null,
      person.category ? [person.category, ''] : null
    ].filter(Boolean),
    actions: [
      { label: 'View profile', primary: true, run: () => openProfile(person) },
      { label: 'Draft an email', run: () => { PENDING.draft = person.name; go('email'); } },
      { label: 'Book a Zoom', run: () => { PENDING.meet = person.name; go('meetings'); } }
    ]
  }));

  if (!mail.length) {
    host.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px;margin:6px 0 0' },
      'No email stored against this person yet.'));
    return;
  }

  host.appendChild(el('p', { class: 'mono',
    style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:16px 0 6px' },
    'Every exchange on record'));

  for (const m of mail) {
    const outbound = String(m.direction || '').toLowerCase().indexOf('out') === 0
      || String(m.direction || '').toLowerCase() === 'sent';
    host.appendChild(entry({
      tone: 'quiet',
      rail: outbound ? 'sent' : 'in',
      action: m.subject || '(no subject)',
      who: fmtDate(m.received_at),
      evidence: [['about   ', m.summary], ['intent  ', m.intent]],
      actions: [{ label: 'Read the email', run: () => readEmail(m.id, m.subject) }]
    }));
  }
}

/* --------------------------------------------------------- one person */

/* Internal plumbing on a mandate: audit stamps, pipeline state, the re-score
   snapshot and verdict columns. They stay in the database and the logic keeps
   reading them (new_qualification / new_fit_score are what the app runs on,
   qualification_old / fit_score_old are the rollback snapshot) -- they are only
   left off anything a person reads. */
const HIDDEN_FIELDS = ['alert_date', 'commercial_status', 'compliance_status', 'intake_stage',
  'intake_missing', 'source_kind', 'seen_at', 'seen_by', 'wi_enriched_at', 'name_reparsed_at',
  'qualification_old', 'fit_score_old', 'new_qualification', 'new_fit_score', 'rescored_at',
  'hard_status', 'matched', 'published_via', 'alert_type'];

/* The investor in plain language, at the top of the mandate page: who they
   are, what they intend, and who to speak to. */
function investorView(full, m) {
  const box = el('div', { style: 'max-width:820px;margin:0 0 22px' });
  const section = (title, ...kids) => el('section', { style: 'margin:0 0 16px' },
    el('h3', { style: 'font-family:var(--font-display);font-weight:500;font-size:17px;margin:0 0 6px;color:var(--ink-2)' }, title),
    ...kids.filter(Boolean));
  const para = (t, muted) => el('p', { style: 'margin:0 0 6px;font-size:14.5px;line-height:1.55'
    + (muted ? ';color:var(--ink-3)' : '') }, t);
  const list = (items) => el('ul', { style: 'margin:4px 0 0;padding-left:18px;font-size:14px;line-height:1.55' },
    ...items.map(t => el('li', null, t)));
  const line = (label, text) => text ? el('div', { style: 'font-size:14px;line-height:1.55;margin:0 0 4px' },
    el('span', { style: 'color:var(--ink-3)' }, label + ' \u2014 '), text) : null;

  // Who they are: the summary the alert gives, then what stands out.
  const who = [typeLabel(full.investor_type), geoText(full) !== 'not stated' ? geoText(full) : '',
    aumText(full) ? 'AUM ' + aumText(full) : (full.aum_band ? 'AUM ' + cleanText(full.aum_band) : '')]
    .filter(Boolean).join('  \u00B7  ');
  const summary = tidyText(asText(full.intention_summary));
  let ev = full.evidence;
  for (let i = 0; i < 2 && typeof ev === 'string'; i++) { try { ev = JSON.parse(ev); } catch (_) { ev = {}; } }
  // WI sends the profile as HTML (<p>, <em>); show its words, not its tags.
  const profile = ev && typeof ev === 'object' ? htmlToText(ev.wi_summary) : '';
  box.appendChild(section('Summary',
    who ? para(who, true) : null,
    summary ? markRestrictive(para(summary)) : para('The alert gave no summary.', true),
    profile && profile !== summary ? profileBlocks(profile) : null));

  // Intentions: every distinct intention when the investor has several,
  // otherwise what this one asks for.
  const seen = {}, ints = [];
  for (const it of ((m && m._intentions) || full._intentions || [])) {
    const t = String(it.intention_summary || '').replace(/\s+/g, ' ').trim();
    if (!t || seen[t.toLowerCase()]) continue;
    seen[t.toLowerCase()] = 1;
    ints.push([it.alert_date ? fmtDate(it.alert_date) : '', t, money(it.ticket_min_usd)]);
  }
  const detail = [line('Looking for', asText(full.requirements_raw)), line('Appetite', asText(full.appetite_raw)),
    line('Timing', asText(full.allocation_timing))].filter(Boolean);
  box.appendChild(section('Intentions',
    ints.length > 1
      ? list(ints.map(([d, t, tk]) => [d, t, tk ? 'Ticket ' + tk : ''].filter(Boolean).join('  \u00B7  ')))
      : (detail.length ? el('div', null, ...detail) : para('Only the summary above was stated.', true))));

  // Contact person.
  const emails = jsonArr(full.emails).map(String).filter(Boolean);
  const links = jsonArr(full.linkedin_urls).map(String).filter(Boolean);
  box.appendChild(section('Contact person',
    para(asText(full.contact_name) || 'No contact named in the alert.', !asText(full.contact_name)),
    emails.length ? el('div', { class: 'md-emails' }, el('span', { style: 'color:var(--ink-3)' }, 'Email: '),
      ...emails.flatMap((e, i) => [i ? ', ' : null, mailLink(e)]).filter(Boolean)) : null,
    links.length ? line('LinkedIn', links.join(', ')) : null));
  return box;
}

let MANDATE_OPEN_ID = null;
async function openMandate(m) {
  closeSheet();
  // Re-drawing the record already open (after a save) keeps its place; any other opening starts
  // at the top, with the investor's name and criteria first.
  const same = current === 'mandate' && MANDATE_OPEN_ID !== null && String(MANDATE_OPEN_ID) === String(m && m.id);
  if (current !== 'mandate') { PROFILE_BACK = current; rememberListPos(current, m && m.id); }
  current = 'mandate';
  MANDATE_OPEN_ID = m && m.id;
  NEXT_ON_SHOWN = same ? null : () => scrollMainTo(0);
  document.querySelectorAll('.navbtn').forEach(b => b.setAttribute('aria-current', 'false'));

  // Built in a staged pane: the page swaps in when its record is drawn.
  return stagePane(async (body) => {
    $('pg-title').textContent = investorLabel(m);
    $('pg-sub').textContent = 'With Intelligence mandate';
    const host = el('div');
    body.appendChild(host);

    let full = m;
    try {
      const rows = await supaSelect('wi_mandates', 'select=*&limit=1&id=eq.' + encodeURIComponent(m.id));
      if (rows && rows[0]) full = rows[0];
    } catch (_) { /* show what we were given */ }

    const q = verdictGroup(full);
    host.appendChild(el('div', { class: 'acts', style: 'margin-bottom:20px' },
      el('button', { class: 'btn btn-sm btn-quiet', onclick: () => goBack(PROFILE_BACK || 'opps') }, '\u2190 Back'),
      full.view_article_url
        ? el('button', { class: 'btn btn-sm',
            onclick: () => openExternal(full.view_article_url) },
            full.source_page ? 'View article  \u00B7  p.' + full.source_page : 'View article')
        : null,
      full.view_intention_url
        ? el('button', { class: 'btn btn-sm btn-quiet',
            onclick: () => openExternal(full.view_intention_url) }, 'View intention')
        : null,
      full.view_investor_url
        ? el('button', { class: 'btn btn-sm btn-quiet',
            onclick: () => openExternal(full.view_investor_url) },
            platformKind(full.view_investor_url) ? sourceIcon(platformKind(full.view_investor_url), { decorative: true }) : null, 'Investor page')
        : null,
      full.linkedin_url
        ? el('button', { class: 'btn btn-sm btn-quiet',
            onclick: () => openExternal(full.linkedin_url) }, 'LinkedIn')
        : null,
      el('button', { class: 'btn btn-sm btn-quiet', onclick: () => fillSheet(full) }, 'Fill a gap'),
      ...verdictActions(full, () => openMandate(full)).map(v =>
        el('button', { class: 'btn btn-sm btn-quiet', onclick: v.run }, v.label))));

    // 4 Dec 2026: the Allocators-style header (name, the three criteria, verdict and score, facts, links).
    ensureAllocCss();
    host.style.maxWidth = '980px';
    host.appendChild(recordHeaderCard(Object.assign({}, full, { _intentions: m._intentions }), { allocs: m._allocs }));

    // 8 Dec 2026: the verdict, the AI opinion fold, the hedge-fund evidence and the link check sit together as notes.
    const notes = el('div', { class: 'inotes' }, verdictNote(q, verdictReason(full)));
    const opinion = aiOpinion(full);
    if (opinion) notes.appendChild(opinion);
    const hfl = hfLine(full);
    if (hfl) notes.appendChild(hfl);
    const wm = wiMatchLine(full);
    if (wm) notes.appendChild(wm);
    host.appendChild(notes);
    host.appendChild(commentsBlock(Object.assign({}, full, { _intentions: m._intentions }), { open: true }));
    host.appendChild(iconnBlock(full));

    if (full.linkedin_url) {
      const handle = String(full.linkedin_url)
        .match(/linkedin\.com\/in\/([^/?#\s]+)/i);
      const who = el('div', { class: 'inote-plain' },
        el('span', { style: 'color:var(--ink-3)' }, 'Checking who knows them\u2026'));
      host.appendChild(who);

      (async () => {
        try {
          if (!handle) {
            clear(who);
            who.appendChild(el('span', { style: 'color:var(--ink-3)' },
              'That LinkedIn address is not a personal profile, so it cannot be matched '
              + 'against the connection list.'));
            return;
          }
          const slug = safeDecode(handle[1]).toLowerCase().replace(/\/$/, '');
          const hits = await readRows('linkedin_mutual',
            'select=full_name,profile_url,mutual_to,mutual_count'
            + '&profile_url=ilike.*' + encodeURIComponent(slug) + '*&limit=5',
            'li.mutual', { q: slug });

          clear(who);
          // The ilike finds "john-smith" inside "john-smith-4a2b1c" too, who is
          // someone else: only the profile with this exact handle counts.
          const hit = (hits || []).find(h => liHandle(h.profile_url) === slug) || null;
          const names = hit && Array.isArray(hit.mutual_to) ? hit.mutual_to
                      : (hit && hit.mutual_to ? [hit.mutual_to] : []);

          if (hit && names.length) {
            who.style.borderColor = 'var(--good)';
            who.appendChild(el('b', null, 'Connected. '));
            who.appendChild(el('span', null,
              names.join(', ') + (names.length === 1 ? ' is' : ' are')
              + ' a first-degree connection of ' + (hit.full_name || 'them') + '.'));
          } else if (hit) {
            who.appendChild(el('b', null, 'On the list, but not connected. '));
            who.appendChild(el('span', null,
              (hit.full_name || 'They') + ' appears in the synced list, but nobody at '
              + 'Taranis is a first-degree connection.'));
          } else {
            who.appendChild(el('b', null, 'Nobody here knows them. '));
            who.appendChild(el('span', null,
              'That profile is not in the synced connection list \u2014 which means '
              + 'no warm introduction, not that the profile is wrong.'));
          }
          who.appendChild(el('div', { class: 'acts' },
            el('button', { class: 'btn btn-sm btn-quiet',
              onclick: () => { networkPrefill = slug; go('network'); } }, 'Open in Network')));
        } catch (e) {
          clear(who);
          who.appendChild(el('span', { style: 'color:var(--ink-3)' },
            'The connection list could not be read: ' + e.message));
        }
      })();
    }

    // Each field as a label / value pair in the Allocators card style (4 Dec 2026); the same fields as before.
    const field = (label, value, big) => {
      const t = asText(value);
      if (!t) return null;
      return el('div', { class: 'alc-kv', style: 'margin-bottom:10px' },
        el('span', { class: 'k' }, label),
        el('div', { class: 'v', style: big ? 'font-weight:600' : '' }, t));
    };

    host.appendChild(el('section', { class: 'alc-card md-sec' }, el('h5', { class: 'alc-sub-h' }, 'The investor and what they want'), investorView(full, m)));
    // What each platform says (schema-42), side by side, with the differences flagged (6 Dec 2026).
    const pf = platformFactsBlock(full);
    if (pf) host.appendChild(pf);

    const grid = el('div', { class: 'alc-grid' });
    const c1 = el('div'), c2 = el('div');
    grid.append(c1, c2);
    c1.append(...[
      field('Investor', investorLabel(full), true),
      field('Organisation', orgLabel(full), true),
      resolvedInvestor(full).corrected
        ? field('Corrected', 'The alert stored ' + resolvedInvestor(full).otherFirm
            + ' as the investor. That firm receives allocations rather than making them, '
            + 'so the organisation is shown as the investor instead.')
        : null,
      field('Location', geoText(full) !== 'not stated' ? geoText(full) : '\u2013', true),
      field('Investor type', typeLabel(full.investor_type) || '\u2013'),
      field('Strategies', tagList(full.strategies) || '\u2013'),
      field('Asset classes', tagList(full.asset_classes) || '\u2013'),
      field('Assets under management', aumText(full) || cleanText(full.aum_band || '') || '\u2013'),
      field('Invests in emerging managers', EMERGING_LABEL[emergingOf(full)])
    ].filter(Boolean));
    c2.append(...[
      field('Minimum ticket', money(full.ticket_min_usd) || '\u2013', true),
      numOrNull(full.ticket_max_usd) > 0 ? field('Maximum ticket', money(full.ticket_max_usd)) : null,
      numOrNull(full.min_manager_aum_usd) > 0 ? field('Minimum manager AUM', money(full.min_manager_aum_usd)) : null,
      el('div', { style: 'margin-bottom:14px' },
        el('div', { style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;'
          + 'color:var(--ink-3);margin-bottom:3px' }, 'Fit score'),
        el('div', { style: 'font-size:16px;font-weight:600;line-height:1.5' },
          scoreChip(matchScore(full), full))),
      el('div', { style: 'margin-bottom:14px' }, qualificationControl(full, () => openMandate(full))),
      el('div', { style: 'margin-bottom:14px' }, scoreOverrideControl(full, () => openMandate(full))),
      field('Approved', full.approved_at
        ? (fmtDate(full.approved_at) + (full.approved_by ? '  by ' + full.approved_by : ''))
        : 'Not approved yet'),
      field('Not stated yet', displayValue('missing_hard_fields', full.missing_hard_fields)),
      field('Why it was turned away', displayValue('hard_fail_reasons', full.hard_fail_reasons)),
      field('Published', full.published_at ? fmtDate(full.published_at) : 'Not published')
    ].filter(Boolean));
    host.appendChild(el('section', { class: 'alc-card md-sec' },
      el('h5', { class: 'alc-sub-h' }, 'Mandate facts, size and decision'), grid));

    const shown = ['id','investor_name','organization_name','investor_city','investor_country',
      'investor_type','strategies','asset_classes','aum_usd','min_manager_aum_usd','open_to_emerging_managers','ticket_max_usd','ticket_min_usd','fit_score','fit_reason','qualification',
      'missing_hard_fields','hard_fail_reasons','published_at','linkedin_url',
      'approved_at','approved_by','source_page',
      'view_article_url','view_intention_url','view_investor_url',
      // shown in the readable investor view above
      'intention_summary','positive_signals','requirements_raw','appetite_raw','allocation_timing',
      'contact_name','emails','linkedin_urls','aum_band',
      // the model's opinion, shown folded under the verdict (aiOpinion)
      'risks','missing_information','recommended_next_action'];

    const HIDE = ['record_key','raw_email_id','source_message_id','block_index',
      'source_email_date','created_at','updated_at','field_sources','soft_flags',
      'hard_notes','content_hash','embedding',
      // bookkeeping and the scoring machinery: not for reading
      'raw_block','evidence','hard_status','matched','contact_id','source_links','source_report_id',
      'dupe_of_id','cleanup_status','qualification_old','fit_score_old','new_qualification',
      'validation_status','verdict_source','name_reparsed_at','_intentions'].concat(HIDDEN_FIELDS);
    const prov = fillProvenance(full);
    if (prov.length) {
      host.appendChild(el('p', { class: 'mono',
        style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);'
             + 'margin:28px 0 8px;padding-bottom:6px;border-bottom:1px solid var(--rule)' },
        'Filled in by hand'));
      const ev = el('div', { class: 'ev' });
      for (const line of prov) ev.appendChild(el('div', null, line));
      host.appendChild(ev);
    }

    const rest = Object.keys(full).filter(k =>
      shown.indexOf(k) < 0 && HIDE.indexOf(k) < 0 && k.charAt(0) !== '_' && displayValue(k, full[k]));
    if (rest.length) {
      host.appendChild(el('p', { class: 'rec-head' }, 'Other details'));
      const ev = el('div', { class: 'ev rec' });
      for (const k of rest) {
        let v = displayValue(k, full[k]);
        if (v.length > 400) v = v.slice(0, 398) + '\u2026';
        ev.appendChild(el('div', null, el('span', { class: 'k' }, fieldLabel(k)), v));
      }
      host.appendChild(ev);
    }
  });
}

let PROFILE_BACK = null;

function editNoteSheet(n, after) {
  const F = {};
  const mk = (k, label, node) => { F[k] = node;
    return el('label', { class: 'field' }, el('span', null, label), node); };
  const txt = (v) => el('input', { class: 'search', value: v == null ? '' : String(v) });

  const form = el('div', { style: 'min-width:min(680px,72vw)' },
    el('div', { class: 'grid2' },
      mk('title', 'Title', txt(n.title)),
      mk('note_date', 'Date', (() => {
        const d = el('input', { class: 'search', type: 'date' });
        d.value = n.note_date ? String(n.note_date).slice(0, 10) : '';
        return d;
      })())),
    mk('place', 'Place', txt(n.place)),
    mk('body', 'The note', (() => {
      const t = el('textarea', { class: 'ta', style: 'min-height:160px' });
      t.value = n.body || '';
      return t;
    })()),
    el('div', { class: 'grid2' },
      mk('contact_name', 'Who it was with', txt(n.contact_name)),
      mk('contact_company', 'Company', txt(n.contact_company))));

  const save = el('button', { class: 'btn btn-sm' }, 'Save the changes');
  save.addEventListener('click', async () => {
    const patch = {};
    for (const k in F) {
      const v = String(F[k].value == null ? '' : F[k].value).trim();
      patch[k] = v === '' ? null : v;
    }
    if (!patch.title && !patch.body) return toast('A note needs a title or something in it.', true);
    save.disabled = true; save.textContent = 'Saving\u2026';
    try {
      await supaPatch('notes', 'id=eq.' + encodeURIComponent(n.id), patch);
      toast('Saved.');
      closeSheet();
      if (typeof after === 'function') after();
    } catch (e) {
      toast(e.message, true);
      save.disabled = false; save.textContent = 'Save the changes';
    }
  });

  sheet('Edit the note', [form], [
    save, el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Cancel')
  ]);
}

function addContactSheet(after) {
  const F = {};
  const mk = (key, label, node) => { F[key] = node;
    return el('label', { class: 'field' }, el('span', null, label), node); };
  const txt = (ph, type) => el('input', { class: 'search', type: type || 'text', placeholder: ph || '' });
  const opt = (pairs) => {
    const s = el('select', { class: 'search' });
    for (const [v, l] of pairs) s.appendChild(el('option', { value: v }, l));
    return s;
  };

  const form = el('div', { style: 'min-width:min(680px,72vw)' },
    el('div', { class: 'grid2' },
      mk('name', 'Name', txt('Full name')),
      mk('email', 'Email', txt('name@firm.com', 'email'))),
    el('div', { class: 'grid2' },
      mk('phone', 'Phone', txt('')),
      mk('company', 'Company', txt(''))),
    el('div', { class: 'grid2' },
      mk('role', 'Role', txt('')),
      mk('category', 'Taranis or client', opt([['client', 'Client'], ['taranis', 'Taranis']]))),
    el('div', { class: 'grid2' },
      mk('city', 'City', txt('')),
      mk('country', 'Country', txt(''))),
    el('div', { class: 'grid2' },
      mk('knows_taranis', 'Do they know Taranis?',
        opt([['', 'Not known'], ['yes', 'Yes'], ['vaguely', 'Vaguely'], ['no', 'No']])),
      mk('aum_band', 'Ticket band', txt('e.g. 1-5m'))),
    mk('next_step', 'Next step', txt('')),
    mk('intelligence_text', 'Anything else',
      el('textarea', { class: 'ta', style: 'min-height:100px',
        placeholder: 'Where you met, what they are after, who introduced you.' })));

  const save = el('button', { class: 'btn btn-sm' }, 'Add them to the book');
  save.addEventListener('click', async () => {
    const row = { source: 'console' };
    for (const k in F) {
      const v = String(F[k].value == null ? '' : F[k].value).trim();
      row[k] = v === '' ? null : v;
    }
    if (!row.name) return toast('A name is the one thing required.', true);
    save.disabled = true; save.textContent = 'Saving\u2026';
    try {
      const saved = await supaInsert('contacts', row);
      toast(row.name + ' added to the book.');
      closeSheet();
      if (typeof after === 'function') after();
      if (saved && saved.id) openProfile(Object.assign({ knows_us: row.knows_taranis || 'unknown' }, saved));
    } catch (e) {
      toast(e.message, true);
      save.disabled = false; save.textContent = 'Add them to the book';
    }
  });

  sheet('Add a person', [form], [
    save, el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Cancel')
  ]);
}

async function editProfile(c) {
  const F = {};
  const mk = (key, label, node) => {
    F[key] = node;
    return el('label', { class: 'field' }, el('span', null, label), node);
  };
  const txt = (v) => el('input', { class: 'search', value: v == null ? '' : String(v) });
  const sel = (v, opts) => {
    const s = el('select', { class: 'search' });
    for (const [val, lbl] of opts) {
      const o = el('option', { value: val }, lbl);
      if (String(v || '') === val) o.selected = true;
      s.appendChild(o);
    }
    return s;
  };

  const form = el('div', { style: 'max-width:900px' },
    el('div', { class: 'grid2' },
      mk('name', 'Name', txt(c.name)),
      mk('email', 'Email', txt(c.email))),
    el('div', { class: 'grid2' },
      mk('phone', 'Phone', txt(c.phone)),
      mk('company', 'Company', txt(c.company))),
    el('div', { class: 'grid2' },
      mk('role', 'Role', txt(c.role || c.title)),
      mk('category', 'Category', txt(c.category))),
    el('div', { class: 'grid2' },
      mk('city', 'City', txt(c.city)),
      mk('country', 'Country', txt(c.country))),
    el('div', { class: 'grid2' },
      mk('knows_taranis', 'Knows Taranis', sel(c.knows_us,
        [['', 'not known'], ['yes', 'Yes'], ['vaguely', 'Vaguely'], ['no', 'No']])),
      mk('aum_band', 'Ticket band', txt(c.aum_band))),
    el('div', { class: 'grid2' },
      mk('status', 'Status', txt(c.status)),
      mk('region', 'Region', txt(c.region))),
    mk('next_step', 'Next step', txt(c.next_step)),
    mk('introducer_terms', 'Introducer terms', txt(c.introducer_terms)),
    mk('intelligence_text', 'What we know',
      el('textarea', { class: 'ta', style: 'min-height:120px' },
        asText(c.intelligence_text || c.raw_notes))));

  const save = el('button', { class: 'btn btn-sm' }, 'Save the changes');
  save.addEventListener('click', async () => {
    save.disabled = true; save.textContent = 'Saving\u2026';
    try {
      const patch = {};
      for (const k in F) {
        const v = String(F[k].value == null ? '' : F[k].value).trim();
        patch[k] = v === '' ? null : v;
      }
      if (!patch.name) throw new Error('A contact needs a name.');
      await supaPatch('contacts', 'id=eq.' + encodeURIComponent(c.id), patch);
      toast('Saved.');
      closeSheet();
      openProfile({ id: c.id, name: patch.name, email: patch.email });
    } catch (e) {
      toast(e.message, true);
      save.disabled = false; save.textContent = 'Save the changes';
    }
  });

  sheet('Edit ' + (c.name || 'contact'), [form], [
    save,
    el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Cancel')
  ]);
}

async function openProfile(c) {
  closeSheet();
  if (current !== 'profile') { PROFILE_BACK = current; rememberListPos(current, c && (c.id || c.name)); }
  NEXT_ON_SHOWN = current === 'profile' ? null : () => scrollMainTo(0);
  current = 'profile';
  document.querySelectorAll('.navbtn').forEach(b => b.setAttribute('aria-current', 'false'));

  // Built in a staged pane: the page swaps in when its record is drawn.
  return stagePane(async (body) => {
    $('pg-title').textContent = (c && c.name) || 'Contact';
    $('pg-sub').textContent = 'Reading the record\u2026';
    const host = el('div');
    body.appendChild(host);
    host.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px' }, 'Loading\u2026'));

    if (c && c.knows_us === undefined) {
      try {
        const addr = String(c.email || c.addr || '').toLowerCase().trim();
        let hit = [];
        if (addr) {
          hit = await readRows('contacts_app', 'select=*&limit=1&email=ilike.' + encodeURIComponent(addr),
            'contacts.search', { q: c.name || '', filter: 'all' });
        }
        if (!hit.length && c.name) {
          hit = await readRows('contacts_app', 'select=*&limit=1' + ilikeAny(['name'], String(c.name)),
            'contacts.search', { q: c.name, filter: 'all' });
        }
        c = hit.length ? Object.assign({}, c, hit[0]) : Object.assign({}, c, { not_in_book: true });
      } catch (_) { /* show what we were given */ }
    }

    clear(host);
    $('pg-title').textContent = c.name || 'Contact';
    $('pg-sub').textContent = [c.role || c.title, c.company].filter(Boolean).join('  \u00B7  ')
      || 'Contact record';

    const back = el('div', { class: 'acts', style: 'margin-bottom:20px' },
      el('button', { class: 'btn btn-sm btn-quiet',
        onclick: () => goBack(PROFILE_BACK || 'contacts') }, '\u2190 Back'),
      c.not_in_book ? null : el('button', { class: 'btn btn-sm', onclick: () => editProfile(c) }, 'Edit'),
      el('button', { class: 'btn btn-sm',
        onclick: () => { PENDING.draft = c.name; go('email'); } }, 'Draft an email'),
      el('button', { class: 'btn btn-sm btn-quiet',
        onclick: () => { PENDING.meet = c.name; go('meetings'); } }, 'Book a Zoom'));
    host.appendChild(back);

    if (c.not_in_book) {
      host.appendChild(el('div', { class: 'banner' },
        el('b', null, 'Not in the contact book. '),
        'Everything below comes from email and notes rather than a contact record.'));
    }

    const field = (label, value, big) => {
      const t = asText(value);
      if (!t) return null;
      return el('div', { style: 'margin-bottom:' + (big ? '14px' : '11px') },
        el('div', { class: 'mono',
          style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin-bottom:3px' },
          label),
        el('div', { style: 'font-size:' + (big ? '16px' : '14.5px')
          + ';font-weight:' + (big ? '600' : '500') + ';line-height:1.5' }, t));
    };
    const head = (t) => el('p', { class: 'mono',
      style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);'
           + 'margin:28px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--rule)' }, t);

    const dq = daysSince(c.last_contact_at || c.last_interaction);
    const grid = el('div', { class: 'grid2', style: 'max-width:820px' });
    const col1 = el('div'), col2 = el('div');
    grid.append(col1, col2);

    col1.append(...[
      field('Company', c.company, true),
      field('Email', c.email, true),
      field('Phone', c.phone || c.contact_phone, true),
      field('Role', c.role || c.title),
      field('Where', [c.city, c.country].filter(Boolean).join(', ')),
      field('Region', c.region)
    ].filter(Boolean));

    col2.append(...[
      field('Last email', (c.last_contact_at || c.last_interaction)
        ? fmtDate(c.last_contact_at || c.last_interaction) + (dq !== null ? '   (' + dq + ' days ago)' : '')
        : (String(c.email || '').trim() ? 'No email on record' : 'No email address on file'), true),
      field('Knows Taranis', c.knows_us),
      field('Side', c.side === 'taranis' ? 'Taranis' : c.side === 'external' ? 'Client' : c.side),
      field('Category', c.category),
      field('Status', c.status),
      field('Next step', c.next_step),
      field('Ticket band', c.aum_band),
      field('Introducer terms', c.introducer_terms),
      field('Exchanges', c.contact_count)
    ].filter(Boolean));

    host.appendChild(grid);

    const intel = asText(c.intelligence_text || c.raw_notes);
    if (intel) {
      host.append(head('What we know'), el('p', { style: 'max-width:820px;line-height:1.7' }, intel));
    }

    const loading = el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px;margin-top:22px' },
      'Reading their email and notes\u2026');
    host.appendChild(loading);

    const addr = String(c.email || '').toLowerCase().trim();
    const nameLike = lk(c.name);

    const [mail, notes] = await Promise.all([
      (async () => {
        const out = new Map();
        const hasId = c.id !== undefined && c.id !== null && /^\d+$/.test(String(c.id));

        if (!hasId && !addr) return [];

        try {
          const ors = [];
          if (addr) ors.push('counterparty_addr.eq.' + encodeURIComponent(addr));
          if (hasId) ors.push('contact_id.eq.' + c.id);
          if (ors.length) {
            const rows = await supaSelect('crm_emails_app',
              'select=*&order=received_at.desc&limit=25&or=(' + ors.join(',') + ')');
            for (const m of rows) out.set(String(m.id), m);
          }
        } catch (_) { /* the raw table below still covers it */ }

        try {
          const ors = [];
          if (hasId) ors.push('contact_id.eq.' + c.id);
          if (addr) {
            const t = lk(addr);
            ors.push('from_addr.ilike.' + t, 'to_addr.ilike.' + t, 'cc_addr.ilike.' + t);
          }
          if (ors.length) {
            const rows = await supaSelect('crm_emails',
              'select=id,received_at,direction,from_addr,to_addr,cc_addr,subject,summary'
              + '&or=(' + ors.join(',') + ')&order=received_at.desc&limit=40');
            for (const m of rows) if (!out.has(String(m.id))) out.set(String(m.id), m);
          }
        } catch (_) {}

        return Array.from(out.values())
          .sort((x, y) => String(y.received_at || '').localeCompare(String(x.received_at || '')));
      })(),
      (async () => { try {
        let sel = 'select=*&order=note_date.desc&limit=25&or=(contact_name.ilike.' + nameLike;
        if (c.id) sel += ',contact_id.eq.' + encodeURIComponent(c.id);
        sel += ')';
        return await supaSelect('notes', sel);
      } catch (_) { return []; } })()
    ]);
    loading.remove();

    if (notes.length) {
      host.appendChild(head(notes.length === 1 ? 'One note' : notes.length + ' notes'));
      for (const n of notes) {
        host.appendChild(entry({
          tone: '', rail: n.note_date ? String(n.note_date).slice(5).replace('-', '/') : '',
          action: n.title || 'Untitled note',
          who: [n.place, n.author].filter(Boolean).join('  \u00B7  '),
          evidence: [['note ', n.body]]
        }));
      }
    }

    host.appendChild(head(mail.length
      ? (mail.length >= 25 ? '25+ emails' : mail.length + (mail.length === 1 ? ' email' : ' emails'))
      : 'No email on record'));
    if (!mail.length && !String(c.email || '').trim()) {
      host.appendChild(el('p', { class: 'mono', style: 'color:var(--ink-3);font-size:12px;margin:0' },
        'This record has no email address, so their correspondence cannot be matched to them. '
        + 'Add one with Edit and any email either way will appear here.'));
    }
    const clean = (v) => String(v || '').replace(/["<>]/g, '').replace(/\s+/g, ' ').trim();
    const onIt = (m) => {
      if (!addr) return '';
      const inF = String(m.from_addr || '').toLowerCase().indexOf(addr) > -1;
      const inT = String(m.to_addr || '').toLowerCase().indexOf(addr) > -1;
      const inC = String(m.cc_addr || '').toLowerCase().indexOf(addr) > -1;
      return inF ? 'they sent it' : inT ? 'sent to them' : inC ? 'copied in' : '';
    };

    for (const m of mail) {
      const out = String(m.direction || '').toLowerCase().indexOf('out') === 0
        || String(m.direction || '').toLowerCase() === 'sent';
      host.appendChild(entry({
        tone: 'quiet', rail: out ? 'sent' : 'in',
        action: m.subject || '(no subject)',
        who: fmtDate(m.received_at) + (onIt(m) ? '  ·  ' + onIt(m) : ''),
        evidence: [
          ['about ', m.summary],
          ['from  ', clean(m.from_addr)],
          ['to    ', clean(m.to_addr)],
          ['cc    ', clean(m.cc_addr)],
          ['intent', m.intent]
        ],
        actions: [
          { label: 'Read the email', primary: true, run: () => readEmail(m.id, m.subject) }
        ]
      }));
    }
  });
}

function foldPeople(rows) {
  const key = (c) => {
    const m = String(c.email || '').toLowerCase().trim();
    if (m) return 'm:' + m;
    return 'n:' + String(c.name || '').toLowerCase().replace(/\s+/g, ' ').trim()
      + '|' + String(c.company || '').toLowerCase().trim();
  };
  const filled = (c) => Object.keys(c).filter(k => {
    const v = c[k];
    return v !== null && v !== undefined && v !== '' &&
      !(Array.isArray(v) && !v.length);
  }).length;

  const groups = new Map();
  for (const c of rows) {
    const k = key(c);
    if (!k || k === 'n:|') { groups.set('x' + Math.random(), [c]); continue; }
    (groups.get(k) || groups.set(k, []).get(k)).push(c);
  }

  const out = [];
  for (const g of groups.values()) {
    if (g.length === 1) { out.push(g[0]); continue; }
    const sorted = g.slice().sort((x, y) => filled(y) - filled(x));
    const main = Object.assign({}, sorted[0]);
    for (const other of sorted.slice(1)) {
      for (const k in other) {
        const v = other[k];
        const cur = main[k];
        const emptyCur = cur === null || cur === undefined || cur === ''
          || (Array.isArray(cur) && !cur.length);
        if (emptyCur && v !== null && v !== undefined && v !== '') main[k] = v;
      }
    }
    main._merged = sorted.map(c => c.id).filter(v => v !== undefined && v !== null);
    out.push(main);
  }
  return out;
}

/* ------------------------------------------------ local mandate filters */

// WI sends some text as HTML (<p>, <em>). This keeps the words, one paragraph
// per line. DOMParser builds an inert document, so nothing in it runs.
function htmlToText(s) {
  const src = String(s == null ? '' : s);
  if (!/<[a-z!\/]/i.test(src)) return src.trim();
  const marked = src.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d)>/gi, '\n');
  const doc = new DOMParser().parseFromString('<div>' + marked + '</div>', 'text/html');
  return String(doc.body.textContent || '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

// A mandate's signals read the way the re-score reads them (sigText, so WI's
// profile summary never counts).
function mandateSignals(m) {
  const t = sigText(m);
  return {
    tech: techOf(m, t),
    strong: isStrong(m, t),
    emerging: m.open_to_emerging_managers === true,
    country: String(m.investor_country || '').trim().toUpperCase().slice(0, 2)
  };
}

// Mandates for the Ask page's local sourcing answers, one per investor, best
// score first. Every key is optional:
//   verdicts  ['uncertain', ...] on new_qualification, falling back to qualification
//   waiting   true: not approved yet
//   tech, strong  true or false: technology signal / stated long/short or quant
//   countries ['GB', 'CH', 'US']
//   emerging  true: open to emerging managers
async function localMandates(f) {
  const q = ['select=' + MANDATE_LIST_COLS, 'order=id.desc', 'limit=1000'];
  if (f.verdicts && f.verdicts.length) {
    const list = f.verdicts.join(',');
    q.push(NOT_PENDING, 'or=(new_qualification.in.(' + list + '),'
      + 'and(new_qualification.is.null,qualification.in.(' + list + ')))');
  } else {
    q.push(VERDICT_OPEN);
  }
  if (f.waiting) q.push('approved_at=is.null');
  if (f.emerging) q.push('open_to_emerging_managers=is.true');
  const rows = await readRows('wi_mandates', q.join('&'), 'wi.mandates.list', { limit: 40 });
  const keep = (rows || []).filter(m => {
    const s = mandateSignals(m);
    if (f.tech !== undefined && s.tech !== f.tech) return false;
    if (f.strong !== undefined && s.strong !== f.strong) return false;
    if (f.countries && f.countries.length && f.countries.indexOf(s.country) < 0) return false;
    return true;
  });
  return sortMandates(dedupeInvestors(keep), 'best');
}

// The best With Intelligence page for an investor: its profile, else the
// intention, else the article.
function wiPageUrl(m) {
  for (const k of ['view_investor_url', 'view_intention_url', 'view_article_url']) {
    const u = String((m && m[k]) || '').trim();
    if (/^https?:\/\//i.test(u)) return u;
  }
  return '';
}

// The card shows one row per investor; when that row has no WI link, one of the
// investor's other alerts (_intentions, from dedupeInvestors) may.
function investorLink(m) {
  let url = wiPageUrl(m);
  for (const x of (m && m._intentions) || []) { if (url) break; url = wiPageUrl(x); }
  const name = investorLabel(m);
  return url ? extLink(url, name) : name;
}

// One readable line on why a mandate is interesting: the sentence of what they
// want that carries the signal asked for (re), else the first one, from the
// intention summary or WI's positive signals. Never a raw field dump. When no
// such sentence carries the signal, the word that raised it is named (label)
// so the line still says why the row is here.
function interestLine(m, re, label) {
  const own = legalName(m.investor_name).toLowerCase();
  const sentences = htmlToText(m.intention_summary).split(/(?<=[.!?])\s+|\n/)
    .map(s => s.trim())
    .filter(s => s && !/profile alert$/i.test(s) && s.toLowerCase() !== own);
  const signals = jsonArr(m.positive_signals).map(s => htmlToText(s)).filter(Boolean);
  const pick = (re && (sentences.find(s => re.test(s.toLowerCase()))
                     || signals.find(s => re.test(s.toLowerCase()))))
            || sentences[0] || signals[0] || '';
  let line = pick
    .replace(/^(the investor'?s |its )?primary investment themes( over the next 12-18 months)?( include| focus on)?:?\s*/i,
             'Themes for the next 12\u201318 months: ')
    .replace(/^themes over the next 12-18 months (include|focus on)\s*/i, 'Themes for the next 12\u201318 months: ');
  if (line.length > 180) line = line.slice(0, 180).replace(/\s+\S*$/, '') + '\u2026';
  if (re && label && !re.test(pick.toLowerCase())) {
    const hit = sigText(m).match(new RegExp('[a-z-]*(?:' + re.source + ')[a-z-]*'));
    if (hit) line = (line ? line + ' \u2014 ' : '') + label + ' signal: \u201C' + hit[0] + '\u201D';
  }
  return line;
}

// "What's waiting on me to decide?": the tech-rescue band. Waiting rows (in
// review, not approved) with a technology signal and no stated long/short or
// quant strategy.
async function answerTechWaiting(host) {
  const rows = await localMandates({ verdicts: ['uncertain'], waiting: true, tech: true, strong: false });
  if (!rows.length) {
    host.appendChild(el('p', null, 'Nothing is waiting on a decision with a technology angle.'));
    return;
  }
  host.appendChild(el('p', { class: 'mono',
    style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:0 0 6px' },
    rows.length + ' waiting on a decision \u00B7 technology angle, no long/short stated'));
  for (const x of rows) {
    host.appendChild(entry({
      tone: 'signal', record: x,
      action: investorLink(x),
      who: [asText(x.investor_type), geoText(x)].filter(Boolean).join('  \u00B7  '),
      evidence: [['why  ', interestLine(x, RE_TECH, 'technology') || 'WI gives no summary of what they want.']],
      actions: [{ label: 'View the mandate', primary: true, run: () => openMandate(x) }]
    }));
  }
}

async function answerLocally(host, question) {
  const words = searchTerms(question);
  const tries = [];
  if (words.length > 1) tries.push(words.slice(0, 3).join(' '));
  for (const w of words) tries.push(w);
  if (!tries.length) tries.push(String(question || '').trim());

  const low = String(question || '').toLowerCase();
  let groupSel = null, groupLabel = '';
  if (/overdue|follow.?up|chas|quiet|gone cold|owed/.test(low)) {
    groupSel = 'select=*&or=(has_open_next_step.is.true,days_quiet.gt.60)'
             + '&order=days_quiet.desc.nullslast&limit=40';
    groupLabel = 'Overdue a follow-up, longest wait first';
  } else if (/waiting on me|to decide/.test(low)) {
    await answerTechWaiting(host);
    return;
  } else if (/opportunit|mandate|approve/.test(low)) {
    // Waiting on a decision = the verdict is "uncertain" (a person decides):
    // new_qualification where the re-score set one, the old column otherwise.
    let m;
    try {
      m = await readRows('wi_mandates',
        'select=' + MANDATE_LIST_COLS
        + '&or=(new_qualification.eq.uncertain,and(new_qualification.is.null,qualification.eq.uncertain))'
        + '&published_at=is.null&' + NOT_PENDING
        + '&order=new_fit_score.desc.nullslast,fit_score.desc.nullslast&limit=40',
        'wi.reviews.pending', {});
    } catch (e) {
      host.appendChild(el('p', null, 'Could not read the opportunities: ' + e.message));
      return;
    }
    if (!m.length) { host.appendChild(el('p', null, 'Nothing is waiting on a decision.')); return; }
    host.appendChild(el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:0 0 6px' },
      m.length + ' waiting on a decision'));
    for (const x of m) {
      host.appendChild(entry({
        tone: 'signal', rail: scoreText(x.new_fit_score),
        action: x.investor_name || x.organization_name || 'Unnamed investor',
        who: [x.organization_name, asText(x.investor_country), asText(x.investor_type)].filter(Boolean).join('  \u00B7  '),
        evidence: [['why  ', verdictReason(x)]],
        actions: [
          { label: 'View the mandate', primary: true, run: () => openMandate(x) },
          { label: 'See what is waiting', run: () => { oppsView = 'pending'; go('opps'); } }
        ]
      }));
    }
    return;
  }

  if (/deck|pitch|presentation|slide|factsheet|fact sheet|report|document|newsletter|weekly note|one pager|onepager|tms|gdn/.test(low)) {
    let docs = [];
    try {
      docs = await readRows('documents',
        'select=doc_key,title,version_label,period_date,public_url,is_current,uploaded_at'
        + '&order=uploaded_at.desc&limit=25', 'docs.list', {});
    } catch (_) { /* fall through to the ordinary search */ }

    if (docs.length) {
      const wantsLatest = /latest|newest|current|most recent|last/.test(low);

      const KINDS = [
        { re: /pitch|deck|desk/,            keys: ['deck', 'pitch'] },
        { re: /presentation|prez|slide/,    keys: ['presentation', 'prez', 'slide'] },
        { re: /fact\s?sheet/,               keys: ['factsheet', 'fact_sheet', 'fact sheet'] },
        { re: /weekly|newsletter/,          keys: ['weekly', 'newsletter', 'note'] },
        { re: /month/,                      keys: ['month'] },
        { re: /report/,                     keys: ['report'] },
        { re: /one\s?pager/,                keys: ['one_pager', 'onepager', 'pager'] },
        { re: /\btms\b/,                    keys: ['tms', 'taranis market sentiment'] },
        { re: /\bgdn\b/,                    keys: ['gdn'] }
      ];
      const groups = KINDS.filter(k => k.re.test(low));

      const matches = (d, needle) =>
        String(d.doc_key || '').toLowerCase().indexOf(needle) > -1 ||
        String(d.title || '').toLowerCase().indexOf(needle) > -1;

      let show = docs;
      if (groups.length) {
        const strict = docs.filter(d => groups.every(g => g.keys.some(k => matches(d, k))));
        if (strict.length) {
          show = strict;
        } else {
          const loose = docs.filter(d => groups.some(g => g.keys.some(k => matches(d, k))));
          if (loose.length) show = loose;
        }
      } else {
        const term = (searchTerms(question)[0] || '').toLowerCase();
        if (term.length > 2) {
          const hits = docs.filter(d => matches(d, term));
          if (hits.length) show = hits;
        }
      }

      const total = show.length;
      if (wantsLatest && show.length > 1) {
        const cur = show.filter(d => d.is_current);
        if (cur.length) show = cur;
        show = show.slice().sort((x, y) =>
          String(y.uploaded_at || '').localeCompare(String(x.uploaded_at || '')));
        show = [show[0]];
      }

      host.appendChild(el('p', { class: 'mono',
        style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:0 0 8px' },
        show.length === 1
          ? (wantsLatest && total > 1 ? 'The latest one' : 'One document')
          : show.length + ' documents'));

      for (const d of show.slice(0, 10)) {
        host.appendChild(entry({
          tone: d.is_current ? 'good' : 'quiet',
          rail: d.period_date ? String(d.period_date).slice(0, 7) : '',
          action: d.title || d.doc_key,
          who: [d.version_label, d.period_date ? fmtDate(d.period_date) : null].filter(Boolean).join('  \u00B7  '),
          evidence: [
            ['kind   ', String(d.doc_key || '').replace(/_/g, ' ')],
            ['added  ', fmtDate(d.uploaded_at)]
          ],
          tags: [d.is_current ? ['current version', 'good'] : ['superseded', 'quiet']],
          actions: d.public_url ? [
            { label: 'View the report', primary: true,
              run: () => openExternal(d.public_url) },
            { label: 'Copy the link', run: () => copy(d.public_url) }
          ] : []
        }));
      }
      if (wantsLatest && total > 1) {
        host.appendChild(el('p', { class: 'mono',
          style: 'color:var(--ink-3);font-size:12px;margin-top:12px' },
          (total - 1) + ' other ' + (total - 1 === 1 ? 'version is' : 'versions are')
          + ' stored. Open Documents to see them.'));
      }
      return;
    }
  }

  const wantsKnown = /knows? us|know taranis|knows taranis|heard of us/.test(low);

  for (const t of (groupSel ? [null] : tries)) {
    let people = [];
    try {
      let sel = groupSel;
      if (!sel) {
        if (!t) continue;
        sel = 'select=*&limit=40&order=last_contact_at.desc.nullslast'
            + ilikeAny(['name', 'company', 'city', 'country', 'role'], t);
      }
      if (wantsKnown) sel += '&knows_us=in.(yes,vaguely)';
      people = foldPeople(
        await readRows('contacts_app', sel, 'contacts.search', { q: t || '', filter: 'all' }));
    } catch (e) {
      host.appendChild(el('div', { class: 'banner' }, el('b', null, 'Could not read. '), e.message));
      return;
    }
    if (people.length) {
      host.appendChild(el('p', { class: 'mono',
        style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:0 0 8px' },
        (groupLabel || (people.length + ' match \u201C' + t + '\u201D'))
        + (wantsKnown ? ', who already know us' : '')));

      if (people.length === 1) {
        await localDossier(host, people[0]);
        return;
      }

      for (const p of people) {
        const dq = daysSince(p.last_contact_at || p.last_interaction);
        host.appendChild(entry({
          tone: p.knows_us === 'yes' ? 'good' : p.knows_us === 'vaguely' ? 'signal' : '',
          rail: lastSpokenRail(dq),
          action: p.name,
          who: [p.role, p.company, p.city, p.country].filter(Boolean).join('  \u00B7  '),
          evidence: [
            ['last email ', lastSpoken(p, null)],
            ['about      ', p.last_contact_summary || p.last_contact_note],
            ['next step  ', p.next_step],
            ['knows us   ', p.knows_us],
            ['records    ', (p._merged && p._merged.length > 1)
                ? p._merged.length + ' duplicate records shown as one (#'
                  + p._merged.join(', #') + ')' : null]
          ],
          actions: [
            { label: 'View profile', primary: true, run: () => openProfile(p) },
            { label: 'Draft an email', run: () => { PENDING.draft = p.name; go('email'); } }
          ]
        }));
      }
      return;
    }
    if (groupSel) break;
  }

  const t = tries[0];
  let mail = [], mandates = [];
  try {
    mail = await readRows('crm_emails_app',
      'select=*&order=received_at.desc&limit=15'
      + ilikeAny(['subject', 'summary', 'counterparty_name', 'counterparty_addr'], t),
      'emails.search', { q: t, side: 'all' });
  } catch (_) {}
  try {
    mandates = await readRows('wi_mandates',
      'select=' + MANDATE_LIST_COLS
      + '&' + NOT_PENDING + '&order=id.desc&limit=8'
      + ilikeAny(['investor_name', 'organization_name', 'investor_country', 'intention_summary'], t),
      'wi.mandates.list', {});
  } catch (_) {}

  if (!mail.length && !mandates.length) {
    host.appendChild(el('p', null,
      'Nothing in the contact book, the email history or the mandate list matches \u201C'
      + t + '\u201D. Ask agent can reason about a vaguer question \u2014 this mode only finds what is written down.'));
    return;
  }

  if (mail.length) {
    host.appendChild(el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:0 0 6px' },
      'Email mentioning that'));
    for (const m of mail) {
      host.appendChild(entry({
        tone: 'quiet', rail: fmtDate(m.received_at),
        action: m.subject || '(no subject)',
        who: m.counterparty_name || m.counterparty_addr || '',
        evidence: [['about   ', m.summary]],
        actions: [{ label: 'Read the email', run: () => readEmail(m.id, m.subject) }]
      }));
    }
  }

  if (mandates.length) {
    host.appendChild(el('p', { class: 'mono',
      style: 'color:var(--ink-3);font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;margin:16px 0 6px' },
      'Opportunities'));
    for (const m of mandates) {
      host.appendChild(entry({
        tone: 'accent', rail: scoreText(m.new_fit_score),
        action: investorLabel(m),
        who: [orgLabel(m), m.investor_country, m.investor_type].filter(Boolean).join('  \u00B7  '),
        evidence: [['why  ', verdictReason(m)]]
      }));
    }
  }
}

function closeSheet() { $('sheet').classList.remove('on'); }
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

function editSheet(r) {
  const sel = el('select', { class: 'search' });
  for (const f of ['company', 'contact_name', 'subject', 'intelligence_text'])
    sel.appendChild(el('option', { value: f }, f));
  const val = el('textarea', { class: 'ta', placeholder: 'The corrected value' });
  sheet('Correct a field', [
    el('label', { class: 'field' }, el('span', null, 'Field'), sel),
    el('label', { class: 'field' }, el('span', null, 'New value'), val)
  ], [
    el('button', { class: 'btn btn-quiet', onclick: closeSheet }, 'Cancel'),
    el('button', {
      class: 'btn', onclick: async () => {
        closeSheet();
        await act('wi.review.edit', { review_id: r.review_id, field: sel.value, value: val.value }, 'Corrected');
      }
    }, 'Save the correction')
  ]);
}

const FILLABLE = [
  ['investor_name',     'Investor name',        'text'],
  ['organization_name', 'Organisation',         'text'],
  ['investor_type',     'Investor type',        'text'],
  ['investor_country',  'Country',              'text'],
  ['investor_city',     'City',                 'text'],
  ['ticket_min_usd',    'Minimum ticket (USD)', 'number'],
  ['ticket_max_usd',    'Maximum ticket (USD)', 'number'],
  ['aum_usd',           'AUM (USD)',            'number'],
  ['strategies',        'Strategies',           'list'],
  ['asset_classes',     'Asset classes',        'list'],
  ['allocation_timing', 'Allocation timing',    'text'],
  ['contact_name',      'Contact name',         'text'],
  ['emails',            'Emails',               'lines'],
  ['linkedin_urls',     'LinkedIn URLs',        'lines'],
  ['view_article_url',  'Article URL',          'text'],
  ['view_intention_url','Intention URL',        'text'],
  ['view_investor_url', 'Investor page URL',    'text'],
  ['notes',             'Notes',                'text']
];

// Fill a gap always works on the whole row read back from the database, never
// on the row a list handed over: every fillable field is offered, field_sources
// is merged into what is stored, and the re-score reads the real fields.
async function fillSheet(listRow) {
  let full;
  try { full = await fullMandate(listRow); } catch (e) { return toast(e.message, true); }
  fillSheetOn(full, listRow);
}

function fillSheetOn(m, listRow) {
  const who = (session && session.email) || 'console';
  const F = {}, was = {};
  const gapRows = [], filledRows = [];
  let total = 0;

  for (const [key, label, kind] of FILLABLE) {
    if (!(key in m)) continue;
    total++;
    const cur = m[key];
    const shown = kind === 'list'   ? asText(cur)
                : kind === 'lines'  ? jsonArr(cur).join('\n')
                : kind === 'number' ? num(cur)
                : (cur == null ? '' : String(cur));
    const empty = shown === '';
    was[key] = shown;

    let input;
    if (kind === 'lines') {
      input = el('textarea', { class: 'search', rows: '3',
        placeholder: empty ? 'one per line \u2014 add as many as you like' : 'one per line',
        style: 'min-height:78px;resize:vertical;font:inherit;line-height:1.5' });
    } else {
      input = el('input', {
        class: 'search',
        type: 'text',
        inputmode: kind === 'number' ? 'numeric' : 'text',
        placeholder: kind === 'list' ? 'comma separated'
                   : (empty ? 'not stated in the alert' : '')
      });
    }
    input.value = shown;
    if (kind === 'number') {
      input.addEventListener('blur', () => {
        const digits = input.value.replace(/[^0-9.-]/g, '');
        input.value = digits === '' ? '' : num(digits);
      });
    }
    F[key] = { input, kind };

    const row = el('label', { class: 'field' },
      el('span', null, label + (empty ? '' : '   \u2713')), input);
    (empty ? gapRows : filledRows).push(row);
  }

  const emptyCount = gapRows.length;

  const pair = (arr) => {
    const g = el('div');
    for (let i = 0; i < arr.length; i += 2) {
      g.appendChild(el('div', { class: 'grid2' }, arr[i], arr[i + 1] || el('div')));
    }
    return g;
  };
  const gapGrid    = pair(gapRows);
  const filledGrid = pair(filledRows);
  filledGrid.style.display = emptyCount ? 'none' : '';

  const grid = el('div', { style: 'min-width:min(720px,74vw)' });
  if (emptyCount) {
    grid.appendChild(el('p', { class: 'mono',
      style: 'font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin:0 0 8px' },
      'To update'));
  }
  grid.appendChild(gapGrid);

  if (filledRows.length && emptyCount) {
    const toggle = el('label', {
      style: 'display:inline-flex;align-items:center;gap:8px;margin:14px 0 10px;'
           + 'font-size:12.5px;color:var(--ink-2);cursor:pointer' });
    const box = el('input', { type: 'checkbox' });
    box.addEventListener('change', () => { filledGrid.style.display = box.checked ? '' : 'none'; });
    toggle.append(box, el('span', null, 'Show ' + filledRows.length
      + (filledRows.length === 1 ? ' field already on file' : ' fields already on file')));
    grid.appendChild(toggle);
    grid.appendChild(filledGrid);
  } else if (filledRows.length) {
    grid.appendChild(filledGrid);
  }

  const head = el('p', { class: 'mono', style: 'font-size:12px;color:var(--ink-3);margin:0 0 14px' },
    emptyCount === 0
      ? 'Every field on this mandate is already filled. Anything you change here is recorded as a correction.'
      : emptyCount + ' of ' + total + ' fields were never stated in the alert. Fill any of them and the score updates on save.');

  const save = el('button', { class: 'btn btn-sm' }, 'Save what I filled in');
  save.addEventListener('click', async () => {
    const patch = {}, filled = [];
    for (const key in F) {
      const { input, kind } = F[key];
      const v = String(input.value == null ? '' : input.value).trim();
      if (v === was[key]) continue;
      if (kind === 'number') {
        patch[key] = v === '' ? null : Number(v.replace(/[^0-9.-]/g, ''));
      } else if (kind === 'list') {
        patch[key] = v === '' ? null : v.split(',').map(s => s.trim()).filter(Boolean);
      } else if (kind === 'lines') {
        patch[key] = v.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
      } else {
        patch[key] = v === '' ? null : v;
      }
      filled.push(key);
    }
    if (!filled.length) { closeSheet(); return toast('Nothing changed.'); }

    if ('linkedin_urls' in patch) {
      patch.linkedin_url = (Array.isArray(patch.linkedin_urls) ? patch.linkedin_urls : [])[0] || null;
    }

    let src = m.field_sources;
    if (typeof src === 'string') { try { src = JSON.parse(src); } catch (_) { src = {}; } }
    if (!src || typeof src !== 'object') src = {};
    const at = new Date().toISOString();
    for (const k of filled) src[k] = { by: who, via: 'console', at: at };
    patch.field_sources = src;

    save.disabled = true; save.textContent = 'Saving\u2026';
    try {
      await supaPatch('wi_mandates', 'id=eq.' + encodeURIComponent(m.id), patch);
      Object.assign(m, patch);
      if (listRow && listRow !== m) Object.assign(listRow, patch);

      let scoreMsg = '';
      try {
        const isRej = String(m.qualification || '').toLowerCase() === 'rejected'
                   || String(m.new_qualification || '').toLowerCase() === 'rejected';
        let sp = null;
        if (m.verdict_source === 'manual') {
          // A person chose this verdict; corrected fields never change it.
          scoreMsg = '  The verdict stays as it was set by hand.';
        } else if (m.new_qualification) {
          // Re-run the mandate rule on the corrected fields. A rejected row stays
          // rejected, and a field edit never rejects on its own — Reject does that.
          const r = rescore(m);
          if (isRej) {
            scoreMsg = '  Still rejected.';
          } else if (r.q === 'rejected') {
            scoreMsg = '  These fields now read as not a hedge-fund allocator \u2014 Reject it if you agree.';
          } else {
            sp = { new_qualification: r.q, new_fit_score: r.s, qualification: legacyQual(r.q) };
            if (r.s !== null) sp.fit_score = r.s;
            scoreMsg = r.s === null ? '  No data available on the platform yet: no long/short, technology, space or emerging-manager signal.'
                                    : '  Score is now ' + scoreText(r.s) + ' (' + BAND_LABEL[r.q] + ').';
          }
        } else {
          const ns = Math.round(matchScore(m) * 100) / 100;
          sp = { fit_score: ns };
          if (!isRej) sp.qualification = ns >= MATCH_LINE ? 'matched' : 'uncertain';
          scoreMsg = '  Score is now ' + scoreText(ns) + '.';
        }
        if (sp) {
          await supaPatch('wi_mandates', 'id=eq.' + encodeURIComponent(m.id), sp);
          Object.assign(m, sp);
          if (listRow && listRow !== m) Object.assign(listRow, sp);
        }
      } catch (_) { scoreMsg = ''; /* keep the field save even if the re-score write fails */ }

      toast((filled.length === 1 ? 'One field saved.' : filled.length + ' fields saved.') + scoreMsg);
      closeSheet();
      if (current === 'mandate') openMandate(m); else go(current);
    } catch (e) {
      toast(e.message, true);
      save.disabled = false; save.textContent = 'Save what I filled in';
    }
  });

  sheet('Fill the gaps on #' + m.id, [head, grid], [
    save, el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Cancel')
  ]);
}

function fillProvenance(m) {
  let src = m.field_sources;
  if (typeof src === 'string') { try { src = JSON.parse(src); } catch (_) { src = {}; } }
  if (!src || typeof src !== 'object') return [];
  const out = [];
  for (const k in src) {
    const s = src[k] || {};
    const label = (FILLABLE.find(f => f[0] === k) || [k, k])[1];
    out.push(label + ' \u2014 filled from ' + (s.via === 'telegram' ? 'Telegram' : s.via || 'the console')
      + (s.by ? ' by ' + s.by : '') + (s.at ? ' on ' + fmtDate(s.at) : ''));
  }
  return out;
}

function reviewDraft(d) {
  const body = el('textarea', { class: 'ta' });
  body.value = d.body || '';
  sheet('Send to ' + (d.contact_name || ''), [
    el('p', { class: 'mono', style: 'font-size:12px;color:var(--ink-3);margin:0 0 10px' },
      (d.to_addr || '') + '  ·  ' + (d.subject || '')),
    body
  ], [
    el('button', { class: 'btn btn-quiet', onclick: closeSheet }, 'Not yet'),
    el('button', {
      class: 'btn', onclick: async () => {
        closeSheet();
        await act('crm.email.send', { draft_id: d.draft_id, body: body.value }, 'Sent, and filed against the contact');
      }
    }, 'Send it')
  ]);
}

/* ------------------------------------------------------------ background */

async function poll() {
  // 7 Dec 2026: in the background only the Grok answer check runs (one small call, and only while a question is
  // waiting), so a system notification can say an answer arrived. Everything else waits for the person to come back.
  if (document.hidden) { try { await checkGrokAnswers(); } catch (_) { /* best effort */ } return; }
  try {
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);

    const [n, opps, waiting] = await Promise.all([
      supaCount('app_notifications', 'read_at=is.null')
        .catch(() => supaSelect('app_notifications', 'select=id&read_at=is.null&limit=200').then(r => r.length)),
      openOpportunityCount(),
      validationCount().catch(() => null)
    ]);
    counts.today = Math.min(n, 200);
    counts.opps = opps;
    if (waiting !== null) counts.validate = waiting;
    counts.approvals = 0;
    counts.network = await newConnectionCount();

    paintCounts();
  } catch (_) { /* a failed poll is not worth interrupting anyone */ }
  try { await checkGrokAnswers(); } catch (_) { /* best effort */ }
}

/* Grok Bot answer notifications (7 Dec 2026, approved). Each background poll checks this person's pending Grok questions in
   the existing answer store (console_grok_answers; nothing new is stored server-side). When one is answered or fails, it
   moves to a short "unread answers" list in this browser, the launcher shows the count (also in its accessible name), and
   one polite toast says so unless the panel is open. Opening the panel shows those answers and clears the count. */
function askGrokUnread() { try { const v = JSON.parse(localStorage.getItem('taranis.askGrokUnread') || '[]'); return Array.isArray(v) ? v.slice(-10) : []; } catch (_) { return []; } }
function setAskGrokUnread(list) { try { localStorage.setItem('taranis.askGrokUnread', JSON.stringify(list.slice(-10))); } catch (_) {} paintGrokBadge(); }
function paintGrokBadge() {
  const b = $('grok-launch'); if (!b) return;
  const n = askGrokUnread().length;
  let badge = b.querySelector('.grok-n');
  if (n && !badge) { badge = el('span', { class: 'grok-n', 'aria-hidden': 'true' }); b.appendChild(badge); }
  if (badge) { if (n) badge.textContent = String(n); else badge.remove(); }
  // Unread answers keep the launcher (with its count) on every tab until they are opened.
  b.hidden = !GROK_TABS.includes(current) && !n && !$('grok-panel');
  b.setAttribute('aria-label', n ? 'Ask Grok Bot, ' + n + ' new answer' + (n === 1 ? '' : 's') : 'Ask Grok Bot');
  // 8 Dec 2026: unread answers also show in the browser tab's title, "(1) Taranis", until they are opened.
  const base = document.title.replace(/^\(\d+\)\s+/, '');
  document.title = n ? '(' + n + ') ' + base : base;
}
async function checkGrokAnswers() {
  if (DEMO || !session) return;
  const pend = askGrokPending();
  if (!pend.length) { paintGrokBadge(); return; }
  const rows = await supaRpc('console_grok_answers', { p_ids: pend.map(p => Number(p.id)).filter(n => isFinite(n)) });
  const done = (Array.isArray(rows) ? rows : []).filter(r => r && ['answered', 'failed', 'expired'].includes(r.status));
  if (!done.length) return;
  // The same delivery step as an open answer bubble (grokDeliver): once per answer, nothing announced for an answer on
  // screen, and an id already unread (or handled by another open Taranis tab) is not announced again.
  const fresh = [];
  for (const r of done) {
    // A bubble already showing this question (panel or Ask) shows the answer now; it delivers it itself (grokDeliver).
    const sel = '.grok-bub[data-req="' + String(r.id).replace(/[^0-9]/g, '') + '"]';
    for (const host of [$('grok-panel'), $('ask-log')]) {
      const bub = host && host.isConnected ? host.querySelector(sel) : null;
      if (bub && typeof bub._grokShow === 'function') bub._grokShow(r);
    }
    const f = grokDeliver(r.id, r); if (f) fresh.push(f);
  }
  paintGrokBadge();
  grokAnnounce(fresh);
}
/* Opens an answer where it was asked (7 Dec 2026): the Ask conversation for an Ask question, the panel otherwise. Used by
   the pop-up, the launcher, the system notification and a Taranis link opened from it (?grok=<id>). */
function openGrokAnswer(id) {
  const k = String(id).replace(/[^0-9]/g, ''); if (!k) return;
  // 9 Dec 2026: the pop-up has done its job once its answer is opened, by any route (pop-up, launcher, notification).
  const pop = $('grok-pop'); if (pop) pop.remove();
  const o = grokOrigin(k);
  if (o.from !== 'ask') { openGrokPanel({ focusId: k }); return; }
  setAskGrokUnread(askGrokUnread().filter(u => String(u.id) !== k));
  if (!ASK_THREAD.some(t => t.role === 'grok' && String(t.id) === k))
    ASK_THREAD.push({ role: 'grok', id: k, q: o.q || 'Your Grok Bot question (request ' + k + ')' });
  if ($('grok-panel')) closeGrokPanel(false);
  const focus = () => {
    const log = $('ask-log'); if (!log) return false;
    let b = log.querySelector('.grok-bub[data-req="' + k + '"]');
    if (!b) { askGrokBot(log, o.q || 'Your Grok Bot question (request ' + k + ')', null, k, { from: 'ask' }); b = log.querySelector('.grok-bub[data-req="' + k + '"]'); }
    if (!b) return false;
    b.scrollIntoView({ block: 'center' }); b.classList.add('grok-hit'); setTimeout(() => b.classList.remove('grok-hit'), 2600);
    return true;
  };
  if (current === 'ask' && $('ask-log')) { focus(); setTimeout(focus, 1200); return; }
  go('ask'); setTimeout(focus, 300); setTimeout(focus, 1500);
}
/* System notifications (7 Dec 2026). Native Notifications API, only after the person turns them on with a click in the
   Grok Bot panel (never asked on load), and only while Taranis is in the background or not focused (in front, the in-app
   pop-up is enough). The text names no investor and quotes neither the question nor the answer: only the tab it was
   asked from. One notification per request id (a list of announced ids in this browser, and the tag replaces any
   repeat). Shown through the service worker when there is one (Android Chrome allows no other way); its click focuses
   Taranis and opens that answer (sw.js). Anything unsupported, denied or failing leaves the in-app pop-up and badge. */
const GROK_SYS_KEY = 'taranis.grokSysNotify', GROK_SENT_KEY = 'taranis.grokSysSent';
function grokSysState() {
  if (!('Notification' in window) || !window.isSecureContext) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'granted') return localStorage.getItem(GROK_SYS_KEY) === 'off' ? 'off' : 'on';
  return 'ask';
}
function grokSysSentOnce(id) {
  try {
    const list = JSON.parse(localStorage.getItem(GROK_SENT_KEY) || '[]');
    if (list.includes(String(id))) return false;
    list.push(String(id)); localStorage.setItem(GROK_SENT_KEY, JSON.stringify(list.slice(-50)));
    return true;
  } catch (_) { return true; }
}
async function grokSystemNotify(items) {
  if (grokSysState() !== 'on') return 'skipped: ' + grokSysState();
  if (!document.hidden && document.hasFocus()) return 'skipped: in front';
  let sent = 0;
  for (const it of items) {
    if (!grokSysSentOnce(it.id)) continue;
    const tab = it.from === 'ask' ? 'Ask' : (/^\[Asked from the Taranis app, (.*?) tab\]/.exec(String(it.q || '')) || [])[1];
    const title = it.status === 'answered' ? 'Grok Bot answered' : 'Grok Bot could not answer';
    const body = (tab ? 'Your question from the ' + tab + ' tab' : 'Your question') + (it.status === 'answered' ? ' has an answer.' : ' did not get an answer.') + ' Click to open it in Taranis.';
    const opts = { body, tag: 'grok-' + it.id, icon: './assets/src-grok-64.png', badge: './icon-192.png', data: { grokId: String(it.id) } };
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg && reg.active) { await reg.showNotification(title, opts); sent++; continue; }
      const n = new Notification(title, opts);
      n.onclick = () => { try { window.focus(); } catch (_) {} n.close(); openGrokAnswer(it.id); };
      sent++;
    } catch (_) { /* unsupported here (e.g. a phone browser without the worker): the in-app pop-up still shows */ }
  }
  return 'sent ' + sent;
}
function grokSysLine() {
  const st = grokSysState(), line = el('p', { class: 'grok-sys' });
  const turnOn = async () => {
    const r = await Notification.requestPermission().catch(() => Notification.permission);
    if (r === 'granted') localStorage.setItem(GROK_SYS_KEY, 'on');
    line.replaceWith(grokSysLine());
  };
  const btn = (label, run) => el('button', { type: 'button', class: 'grok-sys-btn', onclick: run }, label);
  if (st === 'unsupported') line.append('This browser cannot show system notifications here; answers still show in Taranis.');
  else if (st === 'denied') line.append('System notifications are blocked for Taranis in this browser’s site settings; answers still show in Taranis.');
  else if (st === 'ask') line.append('Get a system notification when an answer arrives while Taranis is in the background. ', btn('Turn on', turnOn));
  else if (st === 'on') line.append('System notifications are on. ', btn('Turn off', () => { localStorage.setItem(GROK_SYS_KEY, 'off'); line.replaceWith(grokSysLine()); }));
  else line.append('System notifications are off. ', btn('Turn on', () => { localStorage.setItem(GROK_SYS_KEY, 'on'); line.replaceWith(grokSysLine()); }));
  return line;
}
/* The pop-up (7 Dec 2026): compact, bottom right (full width at the bottom on phones), never blocks the page. Shows what came
   back, a short preview, and opens the panel at that answer. Built from text nodes only (the answer is external text). */
const grokPlain = (s) => grokCleanHtml(s).replace(/^\[Asked from the Taranis app, [^\]]*\]\s*/, '').replace(/\n{2,}Sources?:[\s\S]*$/i, '')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1').replace(/\*\*/g, '').replace(/^\s*#{1,6}\s+(.*)$/gm, '$1:')
  .replace(/^\s*(?:[-*•]|\d{1,3}[.)])\s+/gm, '').replace(/:\s*\n/g, ': ').replace(/\s+/g, ' ').trim();
const grokCut = (s, n) => s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s;
function grokNotify(items, unreadCount) {
  const old = $('grok-pop'); if (old) old.remove();
  const it = items[items.length - 1];
  const ok = it.status === 'answered';
  const open = () => { pop.remove(); openGrokAnswer(it.id); };
  const pop = el('aside', { id: 'grok-pop', class: 'grok-pop' + (ok ? '' : ' warn'), role: 'status', 'aria-live': 'polite' },
    el('div', { class: 'grok-pop-h' },
      grokMark('m'),
      el('b', null, ok ? 'Grok Bot answered' : it.status === 'expired' ? 'Grok Bot did not answer in time' : 'Grok Bot could not answer'),
      unreadCount > 1 ? el('span', { class: 'grok-pop-n' }, unreadCount + ' unread') : null,
      el('button', { type: 'button', class: 'grok-pop-x', 'aria-label': 'Dismiss', onclick: (e) => { e.stopPropagation(); pop.remove(); } }, '×')),
    el('div', { class: 'grok-pop-q' }, grokSrcBadge(grokSource(it.q, it.from === 'ask').src), el('span', null, grokCut(grokPlain(it.q), 90))),
    ok && grokPlain(it.answer) ? el('div', { class: 'grok-pop-a' }, grokCut(grokPlain(it.answer), 140)) : null,
    !ok && it.error ? el('div', { class: 'grok-pop-a' }, grokCut(grokPlain(it.error), 140)) : null,
    el('button', { type: 'button', class: 'cbox-btn primary grok-pop-open', onclick: (e) => { e.stopPropagation(); open(); } }, ok ? 'Open answer' : 'Open'));
  pop.addEventListener('click', open);
  // 8 Dec 2026: an answer that arrives while the person is away (tab hidden, window not focused) keeps its pop-up until
  // it is opened or dismissed, so a long research answer is not announced to an empty room; one that arrives while they
  // are looking closes by itself after a while (the unread count stays on the launcher and in the tab title).
  const away = document.hidden || !document.hasFocus();
  let t = away ? null : setTimeout(() => pop.remove(), 20000);
  pop.addEventListener('mouseenter', () => clearTimeout(t));
  pop.addEventListener('focusin', () => clearTimeout(t));
  pop.addEventListener('mouseleave', () => { if (pop.classList.contains('stay')) return; clearTimeout(t); t = setTimeout(() => pop.remove(), 8000); });
  if (away) pop.classList.add('stay');
  document.body.appendChild(pop);
}

function importSheet() {
  const pick = el('input', { type: 'file', class: 'search',
    accept: '.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const note = el('div', { style: 'margin-top:12px;font-size:13px;line-height:1.6;color:var(--ink-2)' });
  const go = el('button', { class: 'btn btn-sm', onclick: () => run() }, 'Read it');

  const explain = el('div', { style: 'font-size:13px;line-height:1.65;color:var(--ink-2)' },
    el('p', { style: 'margin:0 0 10px' },
      'Two sheets: investors, and their contacts joined on Investor ID. '
      + 'Every investor is screened against the Taranis criteria on the way in, '
      + 'so what appears in Opportunities is already sorted into matched, '
      + 'uncertain and rejected.'),
    el('p', { style: 'margin:0 0 10px' },
      'Contacts go to the contact book with their LinkedIn profiles, which is '
      + 'what makes warm introductions findable in Network.'),
    el('p', { style: 'margin:0;color:var(--ink-3)' },
      'Uploading the same export again updates those investors rather than '
      + 'duplicating them.'));

  sheet('Import an investor list', [explain, el('div', { style: 'margin-top:16px' }, pick), note],
    [go, el('button', { class: 'btn btn-sm btn-quiet', onclick: closeSheet }, 'Close')]);

  async function run() {
    const file = pick.files && pick.files[0];
    if (!file) return toast('Choose a file first.', true);

    go.disabled = true; go.textContent = 'Uploading\u2026';
    clear(note);
    try {
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '');
      const path = 'imports/' + stamp + '-' + file.name.replace(/[^\w.\-]/g, '_');
      await uploadToStorage(file, path, (pct) => { go.textContent = 'Uploading ' + pct + '%'; }, false);

      go.textContent = 'Reading it\u2026';
      await ensureToken();
      const res = await fetch(CFG.supabaseUrl + '/functions/v1/import-investors', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: CFG.supabaseAnonKey,
          Authorization: 'Bearer ' + session.token
        },
        body: JSON.stringify({ bucket: 'documents', path: path })
      });
      const out = await res.json().catch(() => ({}));

      clear(note);
      if (!out.ok) {
        note.appendChild(el('div', { class: 'callout bad' },
          el('span', { class: 'callout-k' }, 'Not imported'),
          el('span', { class: 'callout-v' }, out.message || ('The importer returned ' + res.status))));
        return;
      }

      note.appendChild(el('div', { class: 'callout good' },
        el('span', { class: 'callout-k' }, 'Done'),
        el('span', { class: 'callout-v' }, out.message)));

      const show = (title, names, tone) => {
        if (!names || !names.length) return;
        note.appendChild(el('p', { style: 'margin:14px 0 4px;font-size:11px;'
          + 'letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3)' }, title));
        note.appendChild(el('div', { class: 'chips' },
          ...names.map(n => el('span', { class: 'tag ' + tone }, n))));
      };
      show('Written', out.written, 'good');
      show('Screened out', out.rejected, 'quiet');
      show('Skipped', out.skipped, 'bad');

      note.appendChild(el('div', { class: 'acts' },
        el('button', { class: 'btn btn-sm', onclick: () => { closeSheet(); go('opps'); } },
          'See them in Opportunities')));
    } catch (e) {
      clear(note);
      note.appendChild(el('div', { class: 'callout bad' },
        el('span', { class: 'callout-k' }, 'Failed'),
        el('span', { class: 'callout-v' }, e.message)));
    } finally {
      go.disabled = false; go.textContent = 'Read it';
    }
  }
}

/* ---- iConnections: match an export against Opportunities ----
   Read-only against Opportunities. The .xlsx is read here in the browser by
   iconnections.js (loaded the first time it is needed); only the parsed
   allocator rows go to console_iconnections_match (schema-15), which stages
   them and matches each one; console_iconnections_run reads the run back.
   Nothing is added to or changed in wi_mandates. "Import an investor list"
   is the importer that writes; this one only compares. */
const ICONN = { file: null, sha: null, sheets: null, sheetIdx: 0, headerIndex: 0, cols: {}, built: null,
                errors: [], result: null, runId: null, filter: 'all', open: {}, sortBy: 'fit', sortDir: 'desc' };
const ICONN_CHUNK = 150;   // firms per call: well inside the 8 s statement limit
// 'person' is offered in the mapping but read in the browser only (the
// Investors column); iconnMatch sends IconnReader.SENT_FIELDS and nothing else.
const ICONN_FIELDS = ['name', 'person', 'domain', 'aum', 'type', 'country'];
let iconnReaderLoad = null;

function loadIconnReader() {
  if (window.IconnReader) return Promise.resolve(window.IconnReader);
  if (iconnReaderLoad) return iconnReaderLoad;
  iconnReaderLoad = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = './iconnections.js' + (CFG.build ? '?v=' + encodeURIComponent(CFG.build) : '');
    s.onload = () => window.IconnReader ? resolve(window.IconnReader)
      : reject(new Error('The file reader loaded but did not start. Reload the page and try again.'));
    s.onerror = () => { iconnReaderLoad = null; reject(new Error('Could not load the file reader (iconnections.js). Check the connection and try again.')); };
    document.head.appendChild(s);
  });
  return iconnReaderLoad;
}

function ensureIconnCss() {
  if (document.getElementById('taranis-iconn-css')) return;
  const s = document.createElement('style');
  s.id = 'taranis-iconn-css';
  s.textContent =
    ".ic-map{display:grid;grid-template-columns:minmax(120px,180px) minmax(0,1fr);gap:8px 14px;align-items:center;max-width:620px;margin:14px 0}"
  + ".ic-map label{font-size:13px;color:var(--ink-2)}"
  + ".ic-map select{width:100%;box-sizing:border-box}"
  + ".ic-sec{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin:26px 0 8px}"
  + ".ic-notes{font-size:12.5px;color:var(--ink-2);line-height:1.6;margin:10px 0 0;padding-left:18px}"
  + ".ic-rn{font-size:11px;color:var(--ink-3);min-width:52px}"
  + ".ic-row{border-top:1px solid var(--rule);padding:12px 2px}"
  + ".ic-line{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:baseline}"
  + ".ic-nm{color:var(--ink)}"
  + ".ic-wrap{overflow-x:auto;border:1px solid var(--rule);border-radius:8px;background:var(--card)}"
  + ".ic-table{width:100%;border-collapse:collapse;font-size:13.5px;min-width:720px}"
  + ".ic-table th{text-align:left;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);font-weight:500;padding:10px 14px;border-bottom:2px solid var(--rule);white-space:nowrap}"
  + ".ic-table td{padding:10px 14px;border-bottom:1px solid var(--rule);vertical-align:top}"
  + ".ic-table td+td,.ic-table th+th{border-left:1px solid var(--rule)}"
  + ".ic-table tbody tr:last-child td{border-bottom:0}"
  + ".ic-sort{all:unset;cursor:pointer;font:inherit;letter-spacing:inherit;text-transform:inherit;color:inherit}"
  + ".ic-sort:focus-visible{outline:2px solid var(--accent);outline-offset:2px}"
  + ".ic-firm{width:34%}.ic-prof{width:13%;white-space:nowrap}.ic-opp{width:38%}.ic-rank{width:17%}"
  + ".ic-table.with-ppl{min-width:900px}"
  + ".ic-table.with-ppl .ic-firm{width:22%}.ic-table.with-ppl .ic-opp{width:30%}"
  + ".ic-ppl{width:17%}"
  + ".ic-people{margin:0;padding-left:16px;font-size:13px;line-height:1.55;color:var(--ink-2)}"
  + ".ic-more{font-size:12px;margin:3px 0 0 16px}"
  + ".ic-how{font-size:11px;letter-spacing:.04em;color:var(--ink-3);margin-top:5px}"
  + ".ic-how.fuzzy{color:var(--signal)}"
  + ".ic-chip-s{font-size:11px;padding:2px 8px}.ic-sub-chips{opacity:.95}"
  + ".ic-checks summary{cursor:pointer;font-size:12px;color:var(--ink-3);display:inline-block;padding:2px 0}"
  + ".ic-checks[open] summary{color:var(--ink-2)}.ic-checks .chips{margin-top:6px}"
  + ".ic-score.cand{color:var(--signal);font-weight:500}"
  + ".ic-why{margin:3px 0 0;text-decoration:underline dotted}"
  + ".ic-fitbtn{all:unset;display:block;cursor:pointer;min-width:120px;border-radius:4px}"
  + ".ic-fitbtn:focus-visible{outline:2px solid var(--accent);outline-offset:3px}"
  + ".ic-fitbtn .mcard-score{margin-bottom:5px}.ic-fitbtn .mcard-seg{margin-bottom:4px}"
  + ".ic-fitbox{margin-top:8px;padding:10px 12px;border:1px solid var(--rule);border-radius:6px;background:var(--card);font-size:12.5px;line-height:1.55;color:var(--ink-2);white-space:normal}"
  + ".ic-fitbox .mcard-crit{margin:4px 0 0}"
  + ".ic-fitk{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin-bottom:3px}"
  + ".ic-fitnote{font-style:italic}"
  + ".ic-sub{font-size:12px;color:var(--ink-2);margin-top:4px;line-height:1.5}"
  + ".ic-flags{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:5px}"
  + ".ic-link{all:unset;cursor:pointer;color:var(--accent);text-decoration:underline;text-underline-offset:2px}"
  + ".ic-link:focus-visible{outline:2px solid var(--accent);outline-offset:2px}"
  + ".ic-cand{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;margin:3px 0}"
  + ".ic-dash{color:var(--ink-3)}"
  + ".ic-score{font-variant-numeric:tabular-nums;font-weight:600;color:var(--ink)}"
  + ".ic-meth{margin-left:8px;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3)}"
  + "tr.ic-rej td{background:var(--bad-soft)}"
  + "tr.ic-rej td:first-child{box-shadow:inset 4px 0 0 var(--bad)}"
  + "tr.ic-rej .ic-nm{color:var(--bad);font-weight:600}"
  + ".ic-rej-tag{font-weight:700}"
  + ".ic-chips{align-items:center}.ic-chipk{font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin:0 2px 0 8px}"
  + "tr.ic-rev td{background:var(--signal-soft)}"
  + "tr.ic-rev td:first-child{box-shadow:inset 4px 0 0 var(--signal)}"
  + "tr.ic-none td{color:var(--ink-3)}"
  + "tr.ic-none .ic-nm{color:var(--ink-3)}"
  + ".ic-find{max-width:620px;margin:0 0 18px}"
  + ".ic-find label{display:block;font-size:12px;letter-spacing:.01em;text-transform:none;--lbl:1;color:var(--ink-3);margin:0 0 6px}"
  + ".ic-find-row{display:flex;gap:8px}"
  + ".ic-find-row .search{flex:1;min-width:0;box-sizing:border-box}";
  document.head.appendChild(s);
}

function importIconnections() {
  ICONN.result = null; ICONN.runId = null;
  go('iconn');
}

/* Source cards (25 Nov 2026): the iConnections (purple) and Preqin (green) tabs. Both use matchCard
   with a variant, so the layout, the criteria meter and rows, the fit and the verdict are the
   Opportunities card's own. A firm matched to an Opportunity shows that Opportunity (its verdict comes
   from the same scoring); an unmatched firm is evaluated from its staged row with the same critOf /
   critStatus, and says it is not in Opportunities (uploads never create Opportunities). Read only. */
const SOURCE_VIEWS = {
  oppsiconn: { kind: 'iconn', label: 'iConnections', cls: 'v-iconn', links: 'iconn_approved_links', rejections: 'iconn_wi_rejections' },
  preqin:    { kind: 'preqin', label: 'Preqin', cls: 'v-preqin', links: 'preqin_approved_links', rejections: 'preqin_wi_rejections' }
};
const SRC = {};   // per tab: { rows, mand, links, rej, filter, q, loading, error }

async function selectAll(table, query, cap) {
  const out = [];
  for (let off = 0; off < (cap || 5000); off += 1000) {
    const rows = await supaSelect(table, query + '&limit=1000&offset=' + off);
    out.push(...(rows || []));
    if (!rows || rows.length < 1000) break;
  }
  return out;
}

// One card per firm, the way the iConnections matcher folds a contacts export: the newest active run's
// rows for the same firm key, contacts summed and people merged.
function foldSourceRows(rows, runs) {
  const latest = {};
  const runOrder = (id) => { const r = runs && runs[id]; return r ? [String(r.last_matched_at || ''), Number(id)] : ['', Number(id)]; };
  for (const r of rows) {
    const key = String(r.firm_key || r.norm_name || r.name || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!key) continue;
    const cur = latest[key];
    if (!cur) { latest[key] = { ...r, people: [...(r.people || [])], contacts: r.contacts || 1, _key: key }; continue; }
    const [a1, a2] = runOrder(cur.run_id), [b1, b2] = runOrder(r.run_id);
    if (b1 > a1 || (b1 === a1 && b2 > a2)) { latest[key] = { ...r, people: [...(r.people || [])], contacts: r.contacts || 1, _key: key }; continue; }
    if (r.run_id !== cur.run_id) continue;
    cur.contacts = (cur.contacts || 1) + (r.contacts || 1);
    for (const p of r.people || []) if (!cur.people.includes(p)) cur.people.push(p);
    for (const k of ['domain', 'aum_text', 'investor_type', 'country', 'matched_id', 'matched_name', 'matched_fit_reason'])
      if ((cur[k] === null || cur[k] === undefined || cur[k] === '') && r[k]) cur[k] = r[k];
  }
  return Object.values(latest);
}

// The staged row as a mandate-shaped object, so the Opportunities scoring reads it unchanged.
function sourceMandate(r) {
  const lo = r.aum_low === null || r.aum_low === undefined ? null : Number(r.aum_low);
  const one = lo !== null && Number(r.aum_high) === lo ? lo : null;
  return {
    id: null, investor_name: r.name, organization_name: null, investor_type: r.investor_type || null,
    investor_country: r.country || null, investor_city: r.city || null,
    aum_usd: one, aum_band: one ? null : (r.aum_text || null),
    strategies: r.strategies || [], asset_classes: r.asset_classes || [],
    ticket_min_usd: r.ticket_min_usd || null, ticket_max_usd: r.ticket_max_usd || null,
    intention_summary: r.summary || '', evidence: {}, qualification: 'needs_data', _staged: true
  };
}

async function loadSource(tab) {
  const V = SOURCE_VIEWS[tab];
  const S = SRC[tab] = SRC[tab] || { filter: 'all', q: '' };
  S.loading = true; S.error = null;
  try {
    await null;   // never redraw inside the render that started the load
    if (DEMO) { Object.assign(S, demoSourceData(V.kind)); return; }
    let rows = [];
    if (V.kind === 'iconn') {
      const runs = await supaSelect('iconnections_import_runs', 'select=id,import_no,last_matched_at&hidden_at=is.null');
      const byRun = Object.fromEntries((runs || []).map(r => [r.id, r]));
      if (runs && runs.length) {
        const all = await selectAll('iconnections_import_rows', 'select=run_id,row_no,import_no,name,domain,aum_text,aum_low,aum_high,investor_type,country,norm_name,'
          + 'bucket,match_method,matched_id,matched_name,matched_status,matched_fit,matched_fit_reason,people,contacts,candidates'
          + '&run_id=in.(' + runs.map(r => r.id).join(',') + ')&order=run_id.desc,row_no.asc');
        rows = foldSourceRows(all.filter(r => byRun[r.run_id] && r.import_no === byRun[r.run_id].import_no), byRun);
      }
    } else {
      rows = foldSourceRows(await selectAll('preqin_import_rows', 'select=*&deleted_at=is.null&order=name.asc'), null);
    }
    const ids = [...new Set(rows.map(r => Number(r.matched_id)).filter(Number.isFinite))];
    const mand = {};
    for (let i = 0; i < ids.length; i += 100) {
      for (const m of await supaSelect('wi_mandates', 'select=' + MANDATE_LIST_COLS + '&id=in.(' + ids.slice(i, i + 100).join(',') + ')') || []) mand[m.id] = m;
    }
    const links = {}, rej = {};
    try { for (const l of await supaSelect(V.links, 'select=firm_key,wi_investor_id,approved_by,approved_at&revoked_at=is.null') || []) links[l.firm_key] = l; } catch (_) { /* no access: no link line */ }
    try { for (const x of await supaSelect(V.rejections, 'select=firm_key,status,note') || []) rej[x.firm_key] = x; } catch (_) { /* same */ }
    Object.assign(S, { rows, mand, links, rej });
    await loadScreening();
  } catch (e) {
    S.error = e && e.message === 'NO_SUPABASE' ? 'Sign in to see this list.' : String((e && e.message) || e);
  } finally {
    S.loading = false;
    if (current === tab) go(tab, { keepScroll: true });
  }
}

function sourceCard(tab, f, S) {
  const V = SOURCE_VIEWS[tab];
  const mand = f.matched_id ? S.mand[f.matched_id] : null;
  const m = mand || sourceMandate(f);
  const link = S.links[f._key], rej = S.rej[f._key];
  const facts = el('div', { class: 'mcard-src-facts' });
  const line = (k, v, cls) => { if (v) facts.appendChild(el('div', { class: 'mcard-src-l' + (cls ? ' ' + cls : '') }, el('span', { class: 'k' }, k), el('span', null, v))); };
  line('Match', mand ? 'Opportunity: ' + investorLabel(mand) + (f.match_method ? ' (' + f.match_method + ')' : '')
    : f.bucket === 'review' ? 'Possible match: check on the ' + V.label + ' card before linking'
    : 'Not in Opportunities. Staged only; never added automatically.');
  const ppl = (f.people || []).filter(Boolean);
  line('People', ppl.length ? ppl.slice(0, 4).join(', ') + (ppl.length > 4 ? ' and ' + (ppl.length - 4) + ' more' : '') : '');
  line(V.label + ' AUM', f.aum_text && !(mand && aumText(mand)) ? cleanText(f.aum_text) : '');
  line('Website', f.domain || '');
  if (link) line('With Intelligence', 'Profile ' + link.wi_investor_id + ' linked' + (link.approved_by ? ', approved by ' + link.approved_by : ''));
  if (rej) line('Status', rej.status === 'hidden' ? 'Hidden: rejected via With Intelligence' : 'Rejection ' + rej.status, rej.status === 'hidden' ? 'bad' : '');
  const acts = [];
  if (mand) acts.push({ label: 'View the Opportunity', primary: true, run: () => { markSeen(mand); openMandate(mand); } });
  if (V.kind === 'iconn') acts.push({ label: 'Open the matcher', run: () => importIconnections() });
  return matchCard(m, {
    variant: V.cls, badge: V.label, extra: [facts], actions: acts, noComments: !mand,
    tone: mand ? undefined : 'signal',
    reasonLine: mand ? null : 'Scored from the ' + V.label + ' row alone: the criteria it does not state show as "Not stated".',
    reasonLabel: 'Not an Opportunity', reasonTone: 'signal'
  });
}

function renderSource(tab, body) {
  clear(body);
  ensureMatchCss();
  const V = SOURCE_VIEWS[tab];
  const S = SRC[tab];
  if (!S || (!S.rows && !S.error)) {
    body.appendChild(el('p', { class: 'muted' }, 'Loading ' + V.label + '…'));
    if (!S || !S.loading) loadSource(tab);
    return;
  }
  if (S.error) { body.appendChild(empty('Could not load ' + V.label, S.error)); return; }
  if (!S.rows.length) {
    body.appendChild(empty('Nothing here yet', V.label + (V.kind === 'iconn' ? ' allocators' : ' investors')
      + ' will be listed here once Grok sends a file (Grok Ingest, dry run first).'));
    return;
  }
  const isMatched = (f) => !!(f.matched_id && S.mand[f.matched_id]);
  const FILTERS = [['all', 'All', () => true], ['matched', 'Matched to an Opportunity', isMatched],
                   ['review', 'Possible match', (f) => !isMatched(f) && f.bucket === 'review'],
                   ['none', 'Not in Opportunities', (f) => !isMatched(f) && f.bucket !== 'review']];
  const bar = el('div', { class: 'src-bar' });
  for (const [k, label, fn] of FILTERS) {
    const n = S.rows.filter(fn).length;
    bar.appendChild(el('button', { class: 'src-chip ' + V.cls + (S.filter === k ? ' on' : ''),
      onclick: () => { S.filter = k; go(tab, { keepScroll: true }); } }, label + ' · ' + n));
  }
  const search = el('input', { class: 'src-q', type: 'search', placeholder: 'Find a firm', value: S.q || '' });
  search.addEventListener('input', () => { S.q = search.value; drawGrid(); });
  bar.appendChild(search);
  body.appendChild(bar);
  const grid = el('div', { class: 'matchgrid' });
  body.appendChild(grid);
  const drawGrid = () => {
    clear(grid);
    const fn = (FILTERS.find(x => x[0] === S.filter) || FILTERS[0])[2];
    const q = String(S.q || '').toLowerCase().trim();
    const list = S.rows.filter(fn).filter(f => !q || String(f.name || '').toLowerCase().includes(q));
    // Matched first, best fit first (the Opportunities order); then the rest by name.
    list.sort((a, b) => (isMatched(b) - isMatched(a))
      || ((isMatched(b) ? sortFit(S.mand[b.matched_id]) || 0 : 0) - (isMatched(a) ? sortFit(S.mand[a.matched_id]) || 0 : 0))
      || String(a.name).localeCompare(String(b.name)));
    for (const f of list.slice(0, 300)) grid.appendChild(sourceCard(tab, f, S));
    if (list.length > 300) grid.appendChild(el('p', { class: 'muted' }, (list.length - 300) + ' more: narrow the list with the search box.'));
    if (!list.length) grid.appendChild(el('p', { class: 'muted' }, 'No firm matches.'));
  };
  drawGrid();
}
// 30 Nov 2026: the Preqin tab reads the enriched file's allocators (renderPreqinAllocators), not preqin_import_rows.
RENDER.preqin = function (body) { renderPreqinAllocators(body); };
// 26 Nov 2026: the iConnections tab shows the enriched allocator file's iConnections records (renderIconnAllocators).
RENDER.oppsiconn = function (body) { renderIconnAllocators(body); body.appendChild(missingLinksBlock()); };

// Matched and Under review allocators with a With Intelligence profile but no iConnections or no Preqin link
// (schema-43, 6 Dec 2026): two lists, each With Intelligence profile a link, and a CSV download. Read only; a link
// is added only once a person has verified the match (never inferred from a similar name).
function missingLinksBlock() {
  const box = el('details', { class: 'alc-card md-sec ml-sec', style: 'margin-top:22px' },
    el('summary', { class: 'alc-sub-h', style: 'cursor:pointer' }, 'Allocators missing platform links (Matched and Under review)'));
  const body = el('div', null, el('span', { class: 'alc-muted' }, 'Loading…'));
  box.appendChild(body);
  let loaded = false;
  box.addEventListener('toggle', async () => {
    if (!box.open || loaded) return;
    loaded = true;
    if (DEMO || !session) { clear(body); body.appendChild(el('span', { class: 'alc-muted' }, 'Available when signed in.')); return; }
    let rows = [];
    try { rows = await supaRpc('console_missing_platform_links', {}); } catch (e) { clear(body); body.appendChild(el('span', { style: 'color:var(--bad)' }, 'Could not load: ' + e.message)); return; }
    clear(body);
    const label = { matched: 'Matched', uncertain: 'Under review' };
    const tick = (r) => [money(r.ticket_min_usd), money(r.ticket_max_usd)].filter(Boolean).join(' – ') || 'Not stated';
    const strat = (r) => jsonArr(r.strategies).map(x => String(x).replace(/_/g, ' ')).join(', ') || 'Not stated';
    const list = (title, rs) => {
      body.appendChild(el('h4', { class: 'ml-h' }, title + ' · ' + rs.length));
      const t = el('table', { class: 'pf-table' },
        el('thead', null, el('tr', null, ...['Allocator', 'With Intelligence', 'Qualification', 'Country', 'Strategy tags', 'Ticket'].map(h => el('th', null, h)))),
        el('tbody', null, ...rs.map(r => el('tr', null,
          el('td', null, el('button', { class: 'linkish', onclick: () => openMandateById(r.mandate_id, 'oppsiconn') }, r.name || '—')),
          el('td', null, extLink(r.wi_url, 'Profile ' + r.wi_id)),
          el('td', null, (label[r.qualification] || r.qualification) + (r.score == null ? '' : ' · ' + Math.round(r.score * 100) + '%')),
          el('td', null, r.country ? countryName(r.country) : 'Not stated'), el('td', null, strat(r)), el('td', null, tick(r))))));
      body.appendChild(el('div', { class: 'ic-wrap' }, respTable(t)));
    };
    list('A. No iConnections profile link', rows.filter(r => r.missing_iconn));
    list('B. No Preqin profile link', rows.filter(r => r.missing_preqin));
    const csv = [['list', 'allocator', 'wi_id', 'wi_url', 'qualification', 'score', 'country', 'strategy_tags', 'ticket_min_usd', 'ticket_max_usd']]
      .concat(rows.filter(r => r.missing_iconn).map(r => ['missing iConnections', r.name, r.wi_id, r.wi_url, label[r.qualification], r.score, r.country, strat(r), r.ticket_min_usd, r.ticket_max_usd]))
      .concat(rows.filter(r => r.missing_preqin).map(r => ['missing Preqin', r.name, r.wi_id, r.wi_url, label[r.qualification], r.score, r.country, strat(r), r.ticket_min_usd, r.ticket_max_usd]))
      .map(a => a.map(v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
    const dl = el('button', { class: 'btn btn-sm btn-quiet', style: 'margin-top:10px' }, 'Download both lists (CSV)');
    dl.addEventListener('click', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'allocators-missing-platform-links.csv'; a.click(); });
    body.appendChild(dl);
  });
  return box;
}

/* ================================================================== Allocators (26 Nov 2026)
   The enriched allocator file (tab "Enriched", read by enriched.js), stored in table allocators and read through
   allocators_view (each allocator with its Opportunity, matched by With Intelligence id). One card per allocator,
   in four tiers: 1 Strong (green), 2 Tech (teal), 3 Emerging Managers (orange), 4 Opportunities (grey); within a
   tier the stored fit score first (best first), then the name. Full text everywhere; every URL, e-mail address and
   LinkedIn profile is a real link. Read only, except the upload, which dry-runs first and writes on confirmation. */
const ALLOC = { rows: null, loading: false, error: null, filter: 'all', q: '', upload: null };
// Tiers by score (7 Dec 2026, rule A approved by the user): best to good, from the same score and verdict the cards show
// (allocScore), so a 100 % Matched allocator is tier 1 and a rejected one is never. The allocator file's own tier
// (a.tier, from its labels) stays stored and is shown as a note on the badge for reference only.
const TIER_META = {
  1: { label: 'Tier 1 · Matched 95-100%', cls: 't1' }, 2: { label: 'Tier 2 · Matched 85-94%', cls: 't2' },
  3: { label: 'Tier 3 · Under review', cls: 't3' }, 4: { label: 'Tier 4 · Low fit, No data or Rejected', cls: 't4' }
};
function scoreTier(a) {
  if (!a) return 4;
  // Not cached: allocScore can change once the allocator's pipeline record has loaded.
  let s = null; try { s = allocScore(a); } catch (_) { s = null; }
  const pct = s && s.s !== null && s.s !== undefined ? Math.round(Number(s.s) * 100) : -1;
  return !s ? 4 : s.q === 'matched' ? (pct >= 95 ? 1 : 2) : s.q === 'uncertain' ? 3 : 4;
}
const ymd = (v) => { if (!v) return ''; const s = String(v); const m = /^(\d{4}-\d{2}-\d{2})/.exec(s); if (m) return m[1];
  const d = new Date(s); return isNaN(d) ? s : d.toISOString().slice(0, 10); };
const allocSort = (a, b) => (scoreTier(a) - scoreTier(b))
  || ((b.fit_score === null || b.fit_score === undefined ? -1 : Number(b.fit_score)) - (a.fit_score === null || a.fit_score === undefined ? -1 : Number(a.fit_score)))
  || String(a.name).localeCompare(String(b.name));

// Text -> nodes, with every URL, e-mail address and phone number as a real link; line breaks kept; nothing cut.
const LINK_RE = /(https?:\/\/[^\s<>"')\]]+|www\.[^\s<>"')\]]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
function linkText(text, opts) {
  const span = el('span', { class: 'alc-text' + (opts && opts.cls ? ' ' + opts.cls : '') });
  const s = text === null || text === undefined ? '' : String(text);
  let last = 0, m;
  LINK_RE.lastIndex = 0;
  while ((m = LINK_RE.exec(s))) {
    if (m.index > last) span.appendChild(document.createTextNode(s.slice(last, m.index)));
    let u = m[0].replace(/[.,;:]+$/, '');
    const tail = m[0].slice(u.length);
    const href = u.includes('@') && !/^https?:/i.test(u) ? 'mailto:' + u : (/^www\./i.test(u) ? 'https://' + u : u);
    span.appendChild(el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, u));
    if (tail) span.appendChild(document.createTextNode(tail));
    last = m.index + m[0].length;
  }
  if (last < s.length) span.appendChild(document.createTextNode(s.slice(last)));
  return span;
}
// 9 Dec 2026: a link to With Intelligence, iConnections (or its External Allocators list) or Grok goes through platformLink,
// so it carries the platform's icon and its correct label wherever it appears.
const extLink = (href, label) => !href ? null : platformKind(href) ? platformLink(href, label)
  : el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label || href);
// A filter for a list of links: drops empties and a second link to the same address (two fields often hold one URL).
const uniqHref = () => { const seen = new Set(); return (a) => !!a && !(a.href && seen.has(a.href)) && (seen.add(a.href), true); };
// With Intelligence profile text is HTML: keep its paragraphs as text, full length.
// 4 Dec 2026 (mobile): a long With Intelligence profile as headed sections and short paragraphs instead of one block.
// Every word is kept: the text is only split where the profile itself starts a labelled part ("Investment strategy:",
// "Assets under management:", "Investor profile description —") and, inside a part, every three sentences.
const PROFILE_HEAD = /(?:^|(?<=[.!?”"]\s)|(?<=—\s))((?:Investor profile description|Background[^:.]{0,70}|Investment (?:strategy|approach|philosophy|focus|process)|Assets under management|Asset allocation|Portfolio[^:.]{0,30}|Governance|History|Overview|Hedge fund[^:.]{0,30}|Private (?:equity|markets)[^:.]{0,30}|Real (?:estate|assets)[^:.]{0,20}|Key (?:people|facts)|Recent (?:activity|news))\s*(?::|—|-{1,2})\s)/g;
function profileSections(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return [];
  const parts = [];
  let last = 0, head = '';
  for (const mt of t.matchAll(PROFILE_HEAD)) {
    const body = t.slice(last, mt.index).trim();
    if (body || head) parts.push([head, body]);
    head = mt[1].replace(/\s*(?::|—|-{1,2})\s*$/, '').trim();
    last = mt.index + mt[0].length;
  }
  parts.push([head, t.slice(last).trim()]);
  return parts.filter(([h, b]) => h || b).map(([h, b]) => {
    const sents = b.split(/(?<=[.!?])\s+(?=[A-Z“"(])/);
    const paras = [];
    for (let i = 0; i < sents.length; i += 3) paras.push(sents.slice(i, i + 3).join(' '));
    return { head: h, paras: paras.filter(Boolean) };
  });
}
function profileBlocks(text) {
  const box = el('div', { class: 'md-profile' }, el('h4', { class: 'md-profile-h' }, 'With Intelligence profile'));
  for (const s of profileSections(text)) {
    if (s.head) box.appendChild(el('h5', { class: 'md-profile-sh' }, s.head));
    for (const p of s.paras) box.appendChild(el('p', null, p));
  }
  return box;
}
// A data table that turns into one card per row on a phone (CSS .resp-table in index.html): each cell is labelled
// with its column heading. The desktop table is unchanged.
function respTable(table) {
  const hs = [...table.querySelectorAll('thead th')].map(th => th.textContent.replace(/[▲▼]/g, '').trim());
  table.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => {
    if (!td.hasAttribute('data-label') && hs[i]) td.setAttribute('data-label', hs[i]);
  }));
  table.classList.add('resp-table');
  return table;
}
function mailLink(e) {
  const v = String(e || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? el('a', { href: 'mailto:' + v, class: 'md-mail' }, v) : (v || null);
}
function telLink(p) {
  const v = String(p || '').trim();
  return v && /\d{4}/.test(v) ? el('a', { href: 'tel:' + v.replace(/[^\d+]/g, ''), class: 'md-tel' }, v) : (v || null);
}
function bioText(html) {
  if (!html) return '';
  const d = document.createElement('div'); d.innerHTML = String(html).replace(/<\/p>\s*<p>/gi, '\n\n').replace(/<br\s*\/?>/gi, '\n');
  return (d.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}
const yesNoBadge = (v) => {
  const s = v === true ? 'Yes' : v === false ? 'No' : (v || 'Not stated');
  return el('span', { class: 'alc-yn ' + (s === 'Yes' ? 'yes' : s === 'No' ? 'no' : 'unk') }, s);
};
function tierBadge(t, fileTier) { const m = TIER_META[t] || TIER_META[4]; return el('span', { class: 'alc-tier ' + m.cls, title: fileTier ? 'File tier ' + fileTier + ' in the allocator file (reference only)' : null }, m.label); }
function fitChip(a) {
  const f = a.fit_score === null || a.fit_score === undefined ? null : Number(a.fit_score);
  const tone = f === null ? 'unk' : f >= MATCH_LINE ? 'hi' : f >= REVIEW_LINE ? 'mid' : 'lo';
  return el('span', { class: 'alc-fit ' + tone, title: a.verdict ? 'Opportunity verdict: ' + a.verdict : 'Not scored: not in Opportunities' },
    f === null ? 'Not scored' : (Math.round(f * 1000) / 10) + '%');
}
const notStated = () => el('span', { class: 'alc-muted' }, 'Not stated');
const fieldOr = (v, fn) => (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) ? notStated() : (fn ? fn(v) : linkText(v));
const strategiesText = (s) => {
  let v = s; if (typeof v === 'string') { try { v = JSON.parse(v); } catch (_) { return v; } }
  return Array.isArray(v) ? v.map(x => String(x).replace(/&nbsp;/g, ' ').trim()).filter(Boolean).join(', ') : String(v || '');
};

function allocSub(title, cls, kids) {
  const box = el('section', { class: 'alc-sub' + (cls ? ' ' + cls : '') });
  box.appendChild(el('h5', { class: 'alc-sub-h' }, title));
  for (const k of [].concat(kids)) if (k) box.appendChild(k);
  return box;
}
function personCard(c) {
  const p = el('div', { class: 'alc-person' });
  p.appendChild(el('span', { class: 'alc-av', 'aria-hidden': 'true' }, String(c.name || '?').trim().charAt(0).toUpperCase()));
  const body = el('div', { class: 'alc-person-b' });
  body.appendChild(el('b', null, c.name || 'Unnamed'));
  if (c.title) body.appendChild(el('div', { class: 'alc-role' }, c.title));
  const links = el('div', { class: 'alc-plinks' });
  if (c.email) links.appendChild(el('a', { href: 'mailto:' + c.email }, c.email));
  if (c.linkedin) links.appendChild(extLink(c.linkedin, 'LinkedIn'));
  if (c.iconnections) links.appendChild(extLink(c.iconnections, 'iConnections'));
  if (c.phone) links.appendChild(el('a', { href: 'tel:' + String(c.phone).replace(/[^\d+]/g, '') }, c.phone));
  for (const u of c.links || []) links.appendChild(extLink(u));
  if (c.extra) links.appendChild(linkText(c.extra));
  if (links.childNodes.length) body.appendChild(links);
  p.appendChild(body);
  return p;
}
function kv(list, label, valueNode) {
  list.appendChild(el('div', { class: 'alc-kv' }, el('span', { class: 'k' }, label), el('span', { class: 'v' }, valueNode)));
}

function allocatorCard(a) {
  const card = el('article', { class: 'alc-card', 'data-alloc': String(a.id) });
  // A: summary
  const head = el('div', { class: 'alc-head' });
  head.appendChild(el('h4', { class: 'alc-name' }, a.name));
  head.appendChild(tierBadge(scoreTier(a), a.tier));
  if (a.needs_review) head.appendChild(el('span', { class: 'alc-review', title: (a.review_reasons || []).join('; ') }, 'Needs review'));
  const loc = [a.investor_city, a.investor_country ? countryName(a.investor_country) : null].filter(Boolean).join(', ');
  const aum = a.aum_usd ? money(a.aum_usd) + allocAumSuffix(a) : (a.aum_band || '');
  const sub = [a.investor_type ? typeLabel(a.investor_type) : null, loc || null, aum ? 'AUM ' + aum : null].filter(Boolean);
  const src = ['From ' + (a.source_file || 'the enriched allocator file') + (a.source_row ? ' (row ' + a.source_row + ')' : '')];
  if (allocProfileNote(a)) src.push(allocProfileNote(a));
  src.push(a.mandate_id
    ? 'With Intelligence profile matched by id' + (a.wi_match_status ? ' (match: ' + a.wi_match_status + ')' : '') + '; in Opportunities'
    : 'With Intelligence profile linked by id; not in Opportunities');
  const summary = [
    head,
    el('div', { class: 'alc-meta' }, sub.length ? sub.join('  ·  ') : 'Type, location and AUM not stated'),
    el('div', { class: 'alc-src' }, src.join('; '), a.wi_url ? el('span', null, ' · ', extLink(a.wi_url, 'With Intelligence profile')) : null)
  ];
  const bio = bioText(a.wi_summary);
  summary.push(bio ? el('p', { class: 'alc-bio' }, linkText(bio)) : el('p', { class: 'alc-bio alc-muted' }, 'No With Intelligence profile description stored (not in Opportunities).'));
  const grid = el('div', { class: 'alc-grid' });
  kv(grid, 'Min ticket', fieldOr(a.ticket_min_usd, money));
  kv(grid, 'Max ticket', fieldOr(a.ticket_max_usd, money));
  kv(grid, 'Min manager AUM', fieldOr(a.min_manager_aum_usd, money));
  kv(grid, 'Fit score', el('span', null, fitChip(a), a.fit_status ? el('span', { class: 'alc-muted' }, '  File: ' + a.fit_status) : null));
  kv(grid, 'Strategies', fieldOr(strategiesText(a.strategies)));
  summary.push(grid);
  card.appendChild(allocSub('Summary', 'alc-a', summary));
  // B: intentions
  // 10 Dec 2026: the With Intelligence intention (stored, or the alert record's) first, the file's AI summary labelled.
  const wiI = allocWiIntent(a);
  card.appendChild(allocSub('Intentions', 'alc-b alc-up', a.intention || wiI
    ? [wiI ? wiIntentBlock(wiI) : null,
       a.intention ? fileSummaryBlock(a.intention) : null]
    : el('p', { class: 'alc-muted' }, 'Only the summary above was stated.')));
  // C: contact persons
  const people = Array.isArray(a.contacts) ? a.contacts : [];
  card.appendChild(allocSub('Contact persons', 'alc-c', people.length
    ? el('div', { class: 'alc-people' }, people.map(personCard))
    : el('p', { class: 'alc-muted' }, 'No contact named in the alert')));
  // D: other details
  const list = el('div', { class: 'alc-list' });
  kv(list, 'Ticket currency', fieldOr(a.ticket_currency));
  kv(list, 'Technology investor', yesNoBadge(a.tech));
  kv(list, 'Technology note', fieldOr(a.tech_signal));
  kv(list, 'Emerging managers', yesNoBadge(a.emerging));
  kv(list, 'Is space', yesNoBadge(a.is_space));
  kv(list, 'Space signal', fieldOr(a.space_signal));
  kv(list, 'WI match status', fieldOr(a.wi_match_status));
  kv(list, 'WI match note', fieldOr(a.wi_match_note));
  kv(list, 'WI match checked at', fieldOr(a.wi_match_checked_at, (v) => document.createTextNode(ymd(v))));
  kv(list, 'HF evidence', fieldOr(a.hf_evidence));
  kv(list, 'HF evidence note', fieldOr(a.hf_evidence_note));
  kv(list, 'HF evidence source', fieldOr(a.hf_evidence_source));
  kv(list, 'HF checked at', fieldOr(a.hf_checked_at, (v) => document.createTextNode(ymd(v))));
  // 9 Dec 2026: each link under the name of what it is (platformKind): an iConnections profile or External Allocators (Preqin data).
  kv(list, isPreqinExt(a.iconn_url) ? 'iConnections link: External Allocators (Preqin data)' : 'iConnections', a.iconn_url ? extLink(a.iconn_url, a.iconn_url) : notStated());
  kv(list, isPreqinExt(a.preqin_url) || !a.preqin_url ? 'External Allocators (Preqin data)' : 'Preqin', a.preqin_url ? extLink(a.preqin_url, a.preqin_url) : el('span', { class: 'alc-muted' }, 'Not confirmed'));
  kv(list, 'iConnections notes', fieldOr(a.iconn_notes));
  kv(list, 'I-Connections bot data', fieldOr(a.iconn_bot_data, (v) => linkText(v, { cls: 'alc-pre' })));
  if (a.needs_review) kv(list, 'Needs review', document.createTextNode((a.review_reasons || []).join('; ')));
  card.appendChild(allocSub('Other details', 'alc-d', list));
  if (a.mandate_id) {
    const acts = el('div', { class: 'acts', style: 'margin-top:12px' });
    acts.appendChild(el('button', { class: 'btn btn-sm', onclick: () => openMandate({ id: a.mandate_id }) }, 'View the Opportunity'));
    card.appendChild(acts);
  }
  return card;
}

async function loadAllocators() {
  ALLOC.loading = true; ALLOC.error = null;
  try {
    await null;
    if (DEMO) { ALLOC.rows = demoAllocators().map(allocWithProfile); return; }
    ALLOC.rows = (await selectAll('allocators_view', 'select=*&order=tier.asc,name.asc', 20000)).map(allocWithProfile);
    try { await loadAllocPipe(ALLOC.rows); } catch (_) { /* the view's stored verdict is shown instead */ }
  } catch (e) {
    ALLOC.error = e && e.message === 'NO_SUPABASE' ? 'Sign in to see the allocators.' : String((e && e.message) || e);
  } finally {
    ALLOC.loading = false;
    if (current === 'oppsiconn' || current === 'allocators' || current === 'preqin') go(current, { keepScroll: true });
  }
}
function ensureAllocCss() {
  if (document.getElementById('taranis-alloc-css')) return;
  const s = document.createElement('style'); s.id = 'taranis-alloc-css';
  s.textContent =
    '.alc-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:16px}'
  + '.alc-chip{border:1px solid var(--rule);background:var(--card);color:var(--ink-2);border-radius:999px;padding:5px 12px;font:inherit;font-size:13px;cursor:pointer}'
  + '.alc-chip.on{background:var(--ink);border-color:var(--ink);color:var(--paper)}'
  + '.alc-tierh{display:flex;align-items:center;gap:10px;margin:22px 0 10px;font-family:var(--font-display);font-size:18px;color:var(--ink)}'
  + '.alc-cards{display:flex;flex-direction:column;gap:16px}'
  + '.alc-card{background:var(--card);border:1px solid var(--rule);border-radius:12px;padding:18px 20px;box-shadow:0 1px 2px rgba(16,35,58,.04),0 6px 16px rgba(16,35,58,.05)}'
  + '.alc-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}'
  + '.alc-name{font-family:var(--font-display);font-size:18px;font-weight:400;margin:0;color:var(--ink);overflow-wrap:anywhere}'
  + '.alc-tier{padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600;color:#fff}'
  + '.alc-tier.t1{background:var(--tier-strong)}.alc-tier.t2{background:var(--tier-tech)}.alc-tier.t3{background:var(--tier-em)}.alc-tier.t4{background:var(--tier-opp)}'
  + '.alc-review{padding:2px 10px;border-radius:999px;font-size:12px;background:var(--signal-soft);color:var(--signal);border:1px solid var(--signal)}'
  + '.alc-meta{font-size:13px;color:var(--ink-2)}.alc-src{font-size:12.5px;color:var(--ink-3);margin-top:3px;overflow-wrap:anywhere}'
  + '.alc-sub{border:1px solid var(--rule);border-radius:10px;padding:14px 16px;margin-top:12px;background:var(--card)}'
  + '.alc-sub-h{margin:0 0 8px;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-3);font-weight:600}'
  + '.alc-up{box-shadow:0 -1px 2px rgba(16,35,58,.04),0 -6px 16px rgba(16,35,58,.06)}'
  + '.alc-bio{margin:10px 0 0;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--ink-2)}'
  + '.alc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px;margin-top:12px}'
  + '@media (max-width:640px){.alc-grid{grid-template-columns:1fr}}'
  + '.alc-kv{display:flex;flex-direction:column;gap:2px;font-size:13.5px;min-width:0}.alc-kv .k{font-size:12px;color:var(--ink-3)}.alc-kv .v{color:var(--ink);overflow-wrap:anywhere}'
  + '.alc-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 18px}@media (max-width:640px){.alc-list{grid-template-columns:1fr}}'
  + '.alc-text a,.alc-card a{color:var(--accent);text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}'
  + '.alc-pre{white-space:pre-wrap;display:block;line-height:1.55}'
  + '.alc-int2{margin:10px 0 0;font-size:13px}.alc-int2 .k{color:var(--ink-3)}'
  + '.alc-muted{color:var(--ink-3)}'
  + '.alc-fit{padding:1px 8px;border-radius:6px;font-weight:600;font-variant-numeric:tabular-nums}'
  + '.alc-fit.hi{background:var(--good-soft);color:var(--good)}.alc-fit.mid{background:var(--signal-soft);color:var(--signal)}.alc-fit.lo{background:var(--bad-soft);color:var(--bad)}.alc-fit.unk{background:var(--rule-2);color:var(--ink-3)}'
  + '.alc-yn{padding:1px 8px;border-radius:6px;font-size:12.5px;font-weight:600}.alc-yn.yes{background:var(--good-soft);color:var(--good)}.alc-yn.no{background:var(--bad-soft);color:var(--bad)}.alc-yn.unk{background:var(--rule-2);color:var(--ink-3)}'
  + '.alc-people{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}'
  + '.alc-person{display:flex;gap:10px;border:1px solid var(--rule);border-radius:10px;padding:10px 12px;background:var(--card);min-width:0}'
  + '.alc-av{flex:none;width:34px;height:34px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--accent-soft);color:var(--accent);font-weight:700}'
  + '.alc-person-b{min-width:0;font-size:13.5px}.alc-role{color:var(--ink-3);font-size:12.5px;margin-top:1px}'
  + '.alc-plinks{display:flex;flex-direction:column;gap:2px;margin-top:5px;font-size:12.5px;overflow-wrap:anywhere}'
  + '.alc-q{margin-left:auto;min-width:200px;padding:6px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--card);color:var(--ink);font:inherit;font-size:13px}'
  + '.alc-reviewbox{margin-top:26px;border:1px solid var(--signal);border-radius:12px;padding:14px 16px;background:var(--signal-soft)}'
  + '.alc-reviewbox summary{cursor:pointer;font-weight:600;color:var(--ink)}'
  + '.alc-reviewbox li{margin:4px 0;font-size:13px;overflow-wrap:anywhere}'
  // iConnections cards (30 Nov 2026): white card, black text, purple edge, ticks, links and accents.
  // The card is white in both themes, so everything inside it uses --iconn-purple's light value (#6B3FA0);
  // the dark theme's #C3A6EA would be unreadable on white. The outer edge and the selected filter chip sit
  // on the page background, so they keep the theme's own --iconn-purple.
  + '.icn-card{--icn:var(--iconn-purple);--icn-soft:var(--iconn-purple-soft);background:#fff;color:#111;border:2px solid var(--iconn-purple);border-radius:12px;padding:16px 18px;box-shadow:0 1px 2px rgba(16,35,58,.06),0 6px 16px rgba(16,35,58,.10)}'
  + '@media (prefers-color-scheme:dark){.icn-card{--icn:#6B3FA0;--icn-soft:#F1EBF9}}'
  + '.icn-card a{color:var(--icn);text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}'
  + '.icn-card h4{margin:0;font-family:var(--font-display);font-size:17px;font-weight:400;color:#111;overflow-wrap:anywhere}'
  + '.icn-card h4 a{color:#111;text-decoration-color:var(--icn)}'
  + '.icn-card .icn-person b,.icn-card .icn-person b a{color:#111}.icn-card .icn-person b a{text-decoration-color:var(--icn)}'
  + '.icn-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px}'
  + '.icn-tag{padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--icn-soft);color:var(--icn);border:1px solid var(--icn)}'
  + '.icn-tag.t1,.icn-tag.t2,.icn-tag.t3{color:#fff;border-color:transparent}.icn-tag.t1{background:var(--tier-strong)}.icn-tag.t2{background:var(--tier-tech)}.icn-tag.t3{background:var(--tier-em)}'
  + '.icn-checks{display:flex;gap:14px;flex-wrap:wrap;margin:8px 0;font-size:13px}'
  + '.icn-check{display:inline-flex;align-items:center;gap:6px}.icn-check .mk{width:18px;height:18px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;box-sizing:border-box}'
  + '.icn-check.on .mk{background:var(--icn);color:#fff}.icn-check.off .mk{background:#fff;border:1.5px solid #B9B9C3}.icn-check.off{color:#555}'
  + '.icn-check.part .mk{background:#fff;border:1.5px dashed var(--icn);color:var(--icn)}'
  + '.icn-people{display:flex;flex-direction:column;gap:6px;margin:8px 0}.icn-person{font-size:13.5px}.icn-person .role{color:#444;font-size:12.5px}'
  + '.icn-notes{font-size:13px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:8px;color:#222}'
  + '.icn-tab .alc-chip.on{background:var(--iconn-purple);border-color:var(--iconn-purple);color:var(--paper)}'
  // Preqin cards (30 Nov 2026): the iConnections card in Preqin green (--preqin; its light value inside the white card).
  + '.icn-card.pq{--icn:var(--preqin);--icn-soft:var(--preqin-soft);border-color:var(--preqin)}'
  + '@media (prefers-color-scheme:dark){.icn-card.pq{--icn:#2F7A3E;--icn-soft:#E6F3E9}}'
  + '.pq-k{font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--icn);font-weight:600;margin-top:6px}'
  + '.pq-none{color:#666}'
  + '.pq-tab .alc-chip.on{background:var(--preqin);border-color:var(--preqin);color:var(--paper)}'
  // Allocators list (30 Nov 2026).
  + '.alst-filters{display:flex;flex-direction:column;gap:8px;margin-bottom:12px}'
  + '.alst-frow{display:flex;gap:8px;flex-wrap:wrap;align-items:center}'
  + '.alst-flabel{min-width:84px;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-3);font-weight:600}'
  + '.alst-count{margin:4px 0 12px;font-size:13px;color:var(--ink-3)}'
  + '.alst-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:14px}@media (max-width:640px){.alst-grid{grid-template-columns:1fr}}'
  + '.alst-card{padding:16px 18px}'
  + '.alst-score{font-size:12.5px;color:var(--ink-2);margin:6px 0 8px;line-height:1.5}.alst-score b{color:var(--ink)}'
  + '.alst-score.q-matched b{color:var(--good,#1a7f4b)}.alst-score.q-uncertain b{color:var(--signal)}'
  + '.alst-score-note{font-size:11.5px;color:var(--signal)}'
  + '.mcard.alc-look .mcard-h{font-size:18px;overflow-wrap:anywhere}.mcard.alc-look .mcard-sub{font-size:13px;color:var(--ink-2)}'
  + '.mcard.alc-look .alst-facts{margin:8px 0 2px}'
  + '.mcard-people{border-top:1px solid var(--rule);margin-top:12px;padding-top:10px;font-size:13px}'
  + '.mcard-people-h{font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-3);font-weight:600;margin-bottom:6px}'
  + '.mcard-people .alst-links{margin-top:8px}'
  + '.crit3{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:6px 0 8px}'
  + '.alc-tier.off{background:transparent;color:var(--ink-3);border:1px dashed var(--rule);font-weight:500}'
  + '.crit3-n{font-size:12px;color:var(--ink-3);font-weight:600;margin-left:2px}'
  + '.md-head{margin:0 0 18px}.md-head .alc-name{font-size:26px;line-height:1.2}.md-head .alst-score{font-size:14px}'
  + '.md-links{display:flex;gap:8px 14px;flex-wrap:wrap;font-size:13px;margin-top:8px}'
  + '.alc-wiint{margin:0 0 10px}.alc-wiint .alc-int2{margin:0 0 4px}.alc-filesum{margin:6px 0 0}.alc-filesum .alc-src{margin:0 0 4px}'
  + '.md-sec{margin:0 0 16px}.md-sec .alc-grid{margin-top:4px}.md-sec .alc-kv .v{font-size:14.5px;line-height:1.5}'
  + '@media (max-width:640px){.md-sec .alc-grid{grid-template-columns:1fr}.md-head .alc-name{font-size:21px}}'
  + '.alst-facts{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:4px 0 6px;font-size:13px;color:var(--ink-2)}'
  + '.alst-fact{display:inline-flex;align-items:center;gap:5px}'
  + '.alst-ls{padding:1px 8px;border-radius:6px;font-size:12.5px;font-weight:600}'
  + '.alst-ls.yes{background:var(--good-soft);color:var(--good)}.alst-ls.no{background:var(--rule-2);color:var(--ink-3)}'
  + '.alst-ls.other,.alst-ls.none{background:var(--signal-soft);color:var(--signal)}'
  + '.alst-people{display:flex;flex-direction:column;gap:4px;margin:10px 0 8px;font-size:13.5px}'
  + '.alst-person{overflow-wrap:anywhere}.alst-plinks{display:block;font-size:12.5px}'
  + '.alst-links{font-size:13px;overflow-wrap:anywhere}'
  + '.alst-more{margin-top:10px;font-size:13px}.alst-more summary{cursor:pointer;color:var(--ink-2)}'
  + '.alst-more .alc-pre{margin:8px 0;display:block}'
  + '.icn-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px}@media (max-width:640px){.icn-grid{grid-template-columns:1fr}}';
  document.head.appendChild(s);
}

function allocFilterBar(rows, render) {
  const bar = el('div', { class: 'alc-bar' });
  const counts = { all: rows.length, review: rows.filter(r => r.needs_review).length };
  for (const t of [1, 2, 3, 4]) counts['t' + t] = rows.filter(r => scoreTier(r) === t).length;
  const chips = [['all', 'All'], ['t1', 'Tier 1'], ['t2', 'Tier 2'], ['t3', 'Tier 3'], ['t4', 'Tier 4'], ['review', 'Needs review']];
  for (const [k, label] of chips) bar.appendChild(el('button', { class: 'alc-chip' + (ALLOC.filter === k ? ' on' : ''),
    onclick: () => { ALLOC.filter = k; render(); } }, label + ' · ' + counts[k]));
  const q = el('input', { class: 'alc-q', type: 'search', placeholder: 'Find an allocator', value: ALLOC.q || '' });
  q.addEventListener('input', () => { ALLOC.q = q.value; render(true); });
  bar.appendChild(q);
  return bar;
}
const allocPass = (r) => (ALLOC.filter === 'all' || (ALLOC.filter === 'review' ? r.needs_review : scoreTier(r) === Number(ALLOC.filter.slice(1))))
  && (!ALLOC.q || String(r.name).toLowerCase().includes(ALLOC.q.toLowerCase().trim()));

/* Filters for the iConnections and Preqin tabs (6 Dec 2026). Every group is [key, label, options, test(row, value)];
   options are [value, label]; 'any' passes all. A row is shown when it passes every group and the search. Each option's
   count is the rows that pass every OTHER group and the search plus that option, so a count is exactly what picking it
   shows (one function for both). Values come from the same functions the cards use (allocScore for the verdict and
   criteria, the view's needs_review / review_reasons, the file's tier). */
const PF_COUNTRY = (r) => { const c = String(r.investor_country || '').toUpperCase(); return !c ? 'unk' : ['CH', 'GB', 'AE', 'US'].includes(c) ? c : 'other'; };
const PF_CRIT = (r) => { const s = allocScore(r); return !s || s.L === null || s.L === undefined ? 'unk' : String([s.L, s.T, s.E].filter(Boolean).length); };
const PF_REASON = (r, v) => { const rs = Array.isArray(r.review_reasons) ? r.review_reasons.join(' | ') : String(r.review_reasons || '');
  return v === 'none' ? !r.needs_review : v === 'notopps' ? /Not in Opportunities/i.test(rs) : v === 'wimatch' ? /With Intelligence match/i.test(rs) && !/Not in Opportunities/i.test(rs) : v === 'preqin' ? /Preqin not confirmed/i.test(rs) : true; };
function platformFilterGroups(tab) {
  return [
    ['tier', 'Tier (by score)', [['any', 'Any tier'], ['1', TIER_META[1].label], ['2', TIER_META[2].label], ['3', TIER_META[3].label], ['4', TIER_META[4].label]], (r, v) => String(scoreTier(r)) === v],
    ['verdict', 'Verdict', [['any', 'Any verdict'], ['matched', 'Matched'], ['uncertain', 'Under review'], ['low', 'Low fit'], ['needs_data', 'No data available'], ['rejected', 'Rejected']], (r, v) => (allocScore(r) || {}).q === v],
    ['crit', 'Criteria met', [['any', 'Any'], ['3', '3 of 3'], ['2', '2 of 3'], ['1', '1 of 3'], ['0', '0 of 3'], ['unk', 'Not scored yet']], (r, v) => PF_CRIT(r) === v],
    ['opps', 'In Opportunities', [['any', 'Any'], ['in', 'Has an Opportunities record'], ['file', 'File only']], (r, v) => v === 'in' ? r.mandate_id != null : r.mandate_id == null],
    ['review', 'Needs review', [['any', 'Any'], ['none', 'No review needed'], ['notopps', 'Not in Opportunities'], ['wimatch', 'With Intelligence match not confirmed'], ['preqin', 'Preqin not confirmed']], PF_REASON],
    ['country', 'Country', [['any', 'Any country'], ['CH', 'Switzerland'], ['GB', 'United Kingdom'], ['AE', 'UAE'], ['US', 'United States'], ['other', 'Other'], ['unk', 'Not stated']], (r, v) => PF_COUNTRY(r) === v],
    ['contacts', 'Contacts', [['any', 'Any'], ['yes', 'Has contacts'], ['no', 'No contacts']], (r, v) => ((Array.isArray(r.contacts) ? r.contacts.length : 0) + (Array.isArray(r.iconn_contacts) ? r.iconn_contacts.length : 0) > 0) === (v === 'yes')],
    tab === 'preqin'
      // 9 Dec 2026: "on iConnections" means a native iConnections page; a link into its External Allocators list (Preqin
      // data) is counted on its own, never as iConnections.
      ? ['other', 'iConnections', [['any', 'Any'], ['yes', 'Also on iConnections (own profile)'], ['ext', 'Only an External Allocators (Preqin data) link'], ['no', 'No iConnections link']],
        (r, v) => v === 'yes' ? iconnNative(r.iconn_url) : v === 'ext' ? !!r.iconn_url && !iconnNative(r.iconn_url) : !r.iconn_url]
      : ['other', 'Preqin', [['any', 'Any'], ['yes', 'Has an External Allocators (Preqin data) link'], ['no', 'No External Allocators (Preqin data) link']], (r, v) => !!r.preqin_url === (v === 'yes')]
  ].concat(tab === 'iconn' ? [['link', 'iConnections link', [['any', 'Any'], ['native', 'iConnections profile'], ['ext', 'External Allocators (Preqin data)']],
    (r, v) => v === 'native' ? iconnNative(r.iconn_url) : isPreqinExt(r.iconn_url)]] : []).concat(tab === 'preqin' ? [['prof', 'Preqin profile text', [['any', 'Any'], ['yes', 'With profile text'], ['no', 'Without profile text']], (r, v) => hasPreqinProfile(r) === (v === 'yes')]] : []);
}
function platformPass(r, S, groups, except) {
  for (const [k, , , fn] of groups) if (k !== except && S[k] && S[k] !== 'any' && !fn(r, S[k])) return false;
  return !S.q || String(r.name || '').toLowerCase().includes(String(S.q).toLowerCase().trim());
}
// 17 Dec 2026: the filters of the iConnections and Preqin tabs open and close (a button with aria-expanded, like the
// Opportunities "Filters" toggle). While closed, the button says how many filters are on ("Filters (2)") and the active
// filters stay listed as removable chips. Open or closed is kept for the session, per tab; the first time, closed on a
// phone (640 px and narrower) and open on a wider screen, as before. Filtering itself is unchanged.
const PF_OPEN_KEY = (tab) => 'taranis.filters.open.' + tab;
// The filters in use: each group not on 'any', and the search when it has text.
function pfActiveCount(S) {
  return Object.keys(S || {}).filter(k => k === 'q' ? !!String(S.q || '').trim() : !!S[k] && S[k] !== 'any').length;
}
function pfIsOpen(tab, store, narrow) {
  try { const v = store && store.getItem(PF_OPEN_KEY(tab)); if (v === '1') return true; if (v === '0') return false; } catch (_) { /* no storage */ }
  return !narrow;
}
function pfSetOpen(tab, open, store) {
  try { if (store) store.setItem(PF_OPEN_KEY(tab), open ? '1' : '0'); } catch (_) { /* private mode: not kept */ }
}
const pfNarrow = () => !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 640px)').matches);
const pfStore = () => { try { return sessionStorage; } catch (_) { return null; } };
function pfToggleLabel(open, n) { return (open ? '\u25BE ' : '\u25B8 ') + 'Filters' + (n ? ' (' + n + ')' : ''); }
// The panel: one dropdown per group with exact counts, the active filters as removable chips, Clear all, the count.
// tab ('preqin' / 'iconn') names the open-or-closed state kept for the session.
function platformFilterPanel(rows, S, groups, render, noun, tab) {
  const panel = el('div', { class: 'card find-panel pf-panel' });
  const fold = tab || 'platform';
  const bodyId = 'pf-body-' + fold;
  let open = pfIsOpen(fold, pfStore(), pfNarrow());
  const nOn = pfActiveCount(S);
  const toggle = el('button', { type: 'button', class: 'pf-toggle', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': bodyId },
    pfToggleLabel(open, nOn));
  const inner = el('div', { id: bodyId, class: 'pf-body' });
  inner.hidden = !open;
  toggle.addEventListener('click', () => {
    open = !open;
    pfSetOpen(fold, open, pfStore());
    inner.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.textContent = pfToggleLabel(open, nOn);
    panel.classList.toggle('pf-closed', !open);
  });
  panel.classList.toggle('pf-closed', !open);
  const q = el('input', { class: 'search', type: 'search', placeholder: 'Find an allocator', value: S.q || '' });
  q.addEventListener('input', () => { S.q = q.value; render(true); });
  const clearBtn = el('button', { type: 'button', class: 'find-clear' }, 'Clear all');
  clearBtn.disabled = !Object.keys(S).some(k => S[k] && S[k] !== 'any');
  clearBtn.addEventListener('click', () => { for (const k of Object.keys(S)) S[k] = k === 'q' ? '' : 'any'; render(); });
  inner.appendChild(el('div', { class: 'find-top' }, el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, 'Search'), q), clearBtn));
  const grid = el('div', { class: 'find-grid' });
  const chips = el('div', { class: 'find-active' });
  for (const [k, label, opts, fn] of groups) {
    const base = rows.filter(r => platformPass(r, S, groups, k));
    const sel = el('select', { class: 'search', 'data-pf': k, 'aria-label': label });
    for (const [v, text] of opts) {
      const n = v === 'any' ? base.length : base.filter(r => fn(r, v)).length;
      sel.appendChild(el('option', { value: v }, text + '  (' + n + ')'));
    }
    sel.value = S[k] || 'any';
    sel.addEventListener('change', () => { S[k] = sel.value; render(); });
    grid.appendChild(el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, label), sel));
    if (S[k] && S[k] !== 'any') chips.appendChild(el('button', { type: 'button', class: 'find-chip', onclick: () => { S[k] = 'any'; render(); } },
      label + ': ' + ((opts.find(o => o[0] === S[k]) || [])[1] || S[k]), el('span', { 'aria-hidden': 'true' }, ' ×')));
  }
  // The search, while the panel is closed, is listed with the other filters so it can be seen and removed.
  if (String(S.q || '').trim()) chips.appendChild(el('button', { type: 'button', class: 'find-chip pf-qchip', onclick: () => { S.q = ''; render(); } },
    'Search: ' + String(S.q).trim(), el('span', { 'aria-hidden': 'true' }, ' ×')));
  inner.appendChild(grid);
  panel.append(toggle, inner, chips);
  chips.hidden = !chips.childNodes.length;
  chips.classList.toggle('pf-only-q', chips.childNodes.length === 1 && !!chips.querySelector('.pf-qchip'));
  const shown = rows.filter(r => platformPass(r, S, groups));
  panel.appendChild(el('div', { class: 'find-count', style: 'margin:10px 0 0' }, el('span', { class: 'find-count-n' }, shown.length + ' of ' + rows.length), el('span', null, ' ' + noun)));
  return { panel, shown };
}
const ICF = { tier: 'any', verdict: 'any', crit: 'any', opps: 'any', review: 'any', country: 'any', contacts: 'any', other: 'any', q: '' };
const PQF = { tier: 'any', verdict: 'any', crit: 'any', opps: 'any', review: 'any', country: 'any', contacts: 'any', other: 'any', prof: 'any', q: '' };

/* Allocators tab (30 Nov 2026): every allocator in the enriched file, one compact card each, read live from
   allocators_view. Read only: no upload here, no Opportunity is opened (opening one marks it seen), nothing is
   written. Filters: tier, Tech, Emerging, and the file's long/short assessment, the first clause of the
   intention ("Equity / long-short in scope" or "Equity exposure not explicit"). Default: all of them. */
const ALIST = { tier: 'all', tech: 'any', em: 'any', ls: 'any', q: '' };
// The file's long/short assessment: the clause about equity / long-short in the intention's first line.
function lsNote(a) {
  const first = String((a && a.intention) || '').split(/\r?\n/)[0];
  const i = first.indexOf(': ');
  const parts = (i >= 0 ? first.slice(i + 2) : first).split(';').map(s => s.trim().replace(/\.$/, '')).filter(Boolean);
  const text = parts.find(s => /long[- ]?short|equity/i.test(s)) || null;
  const k = !text ? 'none' : /long[- ]?short in scope/i.test(text) ? 'yes' : /not explicit/i.test(text) ? 'no' : 'other';
  return { k, text };
}
const yn = (v) => v === 'Yes' || v === true ? 'yes' : v === 'No' || v === false ? 'no' : 'unk';
// The Taranis score of an allocator (4 Dec 2026): the same table as Opportunities (taranisScore / qualOfScore):
// long/short 40, Technology 45, emerging managers 10, Space 5; Matched from 85, Review from 40. Read from what the
// enriched file states (its "Equity / long-short in scope" line, its Tech and Emerging columns) and, where the
// allocator is already an Opportunities card, that card's own verdict when a person set it. The file's Tech column
// is the enrichment's reading, not a With Intelligence quote: shown as such. Display only: nothing is written.
// 4 Dec 2026 (audit): one source of truth. An allocator that is already a pipeline record (allocators_view.mandate_id,
// joined by With Intelligence id) is shown with THAT record's stored verdict and score and its criteria, exactly as
// its Opportunities card shows them (ALLOC_PIPE holds those rows). Only an allocator with no pipeline record is
// scored from the file's own columns.
const ALLOC_PIPE = new Map();
// 10 Dec 2026: investors (With Intelligence id) whose rejected records were read (ALLOC_INV_CHECKED), and those among
// them with an investor-level reject on any record (ALLOC_INV_HOLD: a person's reject, "not an allocator / not an
// investor / a manager" (entityRejected), or hedge funds checked as not bought). See allocAlertRejected.
const ALLOC_INV_CHECKED = new Set(), ALLOC_INV_HOLD = new Map();
async function loadAllocPipe(rows) {
  if (DEMO || !Array.isArray(rows)) return;
  const ids = [...new Set(rows.map(r => r && r.mandate_id).filter(x => x != null).map(String))].filter(id => !ALLOC_PIPE.has(id));
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150);
    const got = await supaSelect('wi_mandates', 'select=' + MANDATE_LIST_COLS + '&id=in.(' + chunk.join(',') + ')');
    for (const m of (got || [])) ALLOC_PIPE.set(String(m.id), m);
  }
  // Every rejected record of an investor whose linked record is rejected. If this read fails, those allocators keep
  // their record's rejection (allocAlertRejected needs the investor checked).
  try {
    const wis = [...new Set(rows.filter(r => r && r.wi_id && r.mandate_id != null && String(r.verdict || '').toLowerCase() === 'rejected')
      .map(r => String(r.wi_id)))].filter(w => !ALLOC_INV_CHECKED.has(w));
    for (let i = 0; i < wis.length; i += 100) {
      const chunk = wis.slice(i, i + 100);
      const got = await supaSelect('wi_mandates', 'select=id,investor_name,investor_type,hard_fail_reasons,fit_reason,verdict_source,hf_evidence,'
        + 'wi:evidence->>wi_investor_id&' + VERDICT_REJECTED + '&evidence->>wi_investor_id=in.('
        + chunk.map(w => '"' + encodeURIComponent(w) + '"').join(',') + ')');
      for (const m of (got || [])) {
        const w = m && m.wi != null ? String(m.wi) : '';
        if (w && (m.verdict_source === 'manual' || entityRejected(m) || ['no', 'not_allocator'].includes(String(m.hf_evidence || ''))))
          ALLOC_INV_HOLD.set(w, m.id);
      }
      for (const w of chunk) ALLOC_INV_CHECKED.add(w);
    }
  } catch (_) { /* the linked records' rejections stand */ }
}
/* 10 Dec 2026 (user: "if you open the profiles they are all matched; they must have cards in Matched"). An allocator
   whose linked pipeline record (allocators_view.mandate_id) was rejected automatically as an ITEM, not as an investor
   (a people / CIO / manager news alert, "Not an investor mandate", or one alert's own asset class), is scored from the
   file like an allocator with no record, and gets its own Opportunities card when that score is Matched or Under
   review (e.g. a university whose only records are rejected staff-news alerts). The rejected alert itself is
   unchanged. The record's verdict stands (the allocator stays out) when a person decided it, when any rejected record
   of the investor is an investor-level reject (ALLOC_INV_HOLD: a person's reject, entityRejected, hedge funds checked
   as not bought), or when the investor's rejected records could not be read. Display only: nothing is written. */
function allocAlertRejected(a) {
  if (!a || a.mandate_id == null || !a.wi_id) return false;
  const pipe = ALLOC_PIPE.get(String(a.mandate_id));
  if (!pipe) return false;
  const v = String(pipe.new_qualification || pipe.qualification || '').trim().toLowerCase();
  if (v !== 'rejected' || pipe.verdict_source === 'manual' || a.verdict_source === 'manual') return false;
  if ([pipe.hf_evidence, a.hf_evidence].some(x => x === 'no' || x === 'not_allocator')) return false;
  if (entityRejected(pipe)) return false;
  const w = String(a.wi_id);
  return ALLOC_INV_CHECKED.has(w) && !ALLOC_INV_HOLD.has(w);
}
function allocScore(a) {
  if (!a) return null;
  if (allocAlertRejected(a)) {
    const r = allocScore(Object.assign({}, a, { mandate_id: null, verdict: null, verdict_source: null }));
    return Object.assign(r, { alertRejected: a.mandate_id });
  }
  const pipe = a.mandate_id != null ? ALLOC_PIPE.get(String(a.mandate_id)) : null;
  if (pipe) {
    const c = crit3Of(pipe), cr = critOf(pipe);
    return { q: bandOf(pipe), s: sortFit(pipe), L: c[0], T: c[1], E: c[2], S: !!cr[2], techProfile: techQuoted(pipe),
      person: pipe.verdict_source === 'manual', pipe };
  }
  if (a.mandate_id != null && a.verdict) {   // the pipeline row is not loaded yet: its stored verdict and score (the view)
    const v = String(a.verdict).toLowerCase();
    const s = v === 'needs_data' || a.fit_score === null || a.fit_score === undefined || a.fit_score === '' ? null : Number(a.fit_score);
    return { q: v, s, L: null, T: null, E: null, S: null, person: a.verdict_source === 'manual', fromPipeline: true };
  }
  if (a.hf_evidence === 'no' || a.hf_evidence === 'not_allocator') return { q: 'rejected', s: 0, L: false, T: false, E: false, S: false };
  const L = lsNote(a).k === 'yes';
  const T = yn(a.tech) === 'yes' || a.is_tech_investor === true;
  const E = yn(a.emerging) === 'yes';
  // 6 Dec 2026: Space from the allocator's own intention text by the same rule as every record (RE_SPACE), not only
  // from an is_space flag the file rarely carries (Jasper Ridge: "Themes: ... security & defense ..." read as unknown).
  const S = a.is_space === true || RE_SPACE.test(String(a.intention || ''));
  const s = taranisScore(L, T, S, E);
  const q = qualOfScore(s, false);
  return { q, s: q === 'needs_data' ? null : s, L, T, E, S, techProfile: TECH_QUOTE.test(String(a.tech_signal || '')) };
}
// The criteria pills of an allocator: its pipeline record's when it has one, else the file's own columns.
function allocPills(a) {
  const r = allocScore(a);
  if (r.pipe) return criteriaPills(r.pipe);
  const fileR = r.L === null ? allocScore(Object.assign({}, a, { mandate_id: null, verdict: null })) : r;
  return criteriaPills({ _alloc: a, _allocScore: fileR });
}
const ALLOC_Q_ORDER ={ matched: 0, uncertain: 1, low: 2, needs_data: 3, rejected: 4 };
// Best first: verdict, then score, then name.
const allocBest = (a, b) => {
  const x = allocScore(a), y = allocScore(b);
  return ((ALLOC_Q_ORDER[x.q] ?? 5) - (ALLOC_Q_ORDER[y.q] ?? 5)) || ((y.s ?? -1) - (x.s ?? -1)) || String(a.name).localeCompare(String(b.name));
};
function allocScoreLine(a) {
  const r = allocScore(a);
  const label = { matched: 'Matched', uncertain: 'Under review', low: 'Low fit', needs_data: 'No data available on the platform', rejected: 'Rejected' }[r.q] || r.q;
  const line = el('div', { class: 'alst-score q-' + r.q, title: 'Taranis score: long/short 40, Technology 45, emerging managers 10, Space 5. Matched from 85%, Review from 40%.' },
    el('b', null, (r.person ? 'Decision: ' : '') + label + (r.s === null || r.s === undefined ? '' : ' · ' + Math.round(r.s * 100) + '%')));
  if (r.pipe || r.fromPipeline) line.appendChild(el('span', { class: 'alc-muted' }, '  from its Opportunities record' + (r.person ? ' (set by a person)' : '')));
  if (r.alertRejected != null) line.appendChild(el('span', { class: 'alc-muted' }, '  from the file (its alert #' + r.alertRejected + ' was rejected as news or an item, not the investor)'));
  if (r.L === null) { /* pipeline verdict only (row not loaded yet) */ }
  else {
    const bits = [['Long/short', r.L], ['Tech', r.T], ['Emerging', r.E], ['Space', r.S]].map(([k, v]) => (v ? '✓ ' : '– ') + k);
    line.appendChild(el('span', null, '  ' + bits.join('  ')));
    if (r.T && !r.techProfile) line.appendChild(el('div', { class: 'alst-score-note' }, 'Tech from the enriched file only — profile not yet confirmed.'));
  }
  return line;
}
const ALIST_GROUPS = [
  ['tier', 'Tier (by score)', [['all', 'All'], ['1', 'Tier 1'], ['2', 'Tier 2'], ['3', 'Tier 3'], ['4', 'Tier 4']],
    (r, v) => v === 'all' || String(scoreTier(r)) === v],
  ['tech', 'Tech', [['any', 'Any'], ['yes', 'Yes'], ['no', 'No'], ['unk', 'Not stated']], (r, v) => v === 'any' || yn(r.tech) === v],
  ['em', 'Emerging', [['any', 'Any'], ['yes', 'Yes'], ['no', 'No'], ['unk', 'Not stated']], (r, v) => v === 'any' || yn(r.emerging) === v],
  ['ls', 'Long/short', [['any', 'Any'], ['yes', 'In scope'], ['no', 'Not explicit'], ['other', 'Other or not stated']],
    (r, v) => v === 'any' || lsNote(r).k === v || (v === 'other' && lsNote(r).k === 'none')]
];
const alistQ = (r, q) => !q || String(r.name || '').toLowerCase().includes(q.toLowerCase().trim());
function alistPass(r, except) {
  return ALIST_GROUPS.every(([k, , , fn]) => k === except || fn(r, ALIST[k])) && alistQ(r, ALIST.q);
}
function alistBar(rows, redraw) {
  const box = el('div', { class: 'alst-filters' });
  for (const [k, label, opts, fn] of ALIST_GROUPS) {
    const row = el('div', { class: 'alst-frow' }, el('span', { class: 'alst-flabel' }, label));
    // Each chip counts the rows it would show with the other filters as they are.
    const base = rows.filter(r => alistPass(r, k));
    for (const [v, text] of opts) {
      const n = base.filter(r => fn(r, v)).length;
      if (n === 0 && v !== 'any' && v !== 'all' && ALIST[k] !== v) continue;
      row.appendChild(el('button', { class: 'alc-chip' + (ALIST[k] === v ? ' on' : ''), 'data-f': k + ':' + v,
        onclick: () => { ALIST[k] = v; redraw(); } }, text + ' · ' + n));
    }
    box.appendChild(row);
  }
  const tail = el('div', { class: 'alst-frow' });
  const q = el('input', { class: 'alc-q', type: 'search', placeholder: 'Find an allocator', value: ALIST.q || '' });
  q.addEventListener('input', () => { ALIST.q = q.value; redraw(true); });
  tail.appendChild(q);
  if (ALIST_GROUPS.some(([k, , opts]) => ALIST[k] !== opts[0][0]) || ALIST.q)
    tail.appendChild(el('button', { class: 'btn btn-sm btn-quiet', onclick: () => {
      for (const [k, , opts] of ALIST_GROUPS) ALIST[k] = opts[0][0]; ALIST.q = ''; redraw(); } }, 'Clear filters'));
  box.appendChild(tail);
  return box;
}
// One contact as a line: name, title, and its links.
function contactLine(c) {
  const line = el('div', { class: 'alst-person' }, el('b', null, c.name || 'Unnamed'), c.title ? el('span', { class: 'alc-role' }, ' — ' + c.title) : null);
  const links = [c.email ? el('a', { href: 'mailto:' + c.email }, c.email) : null, c.linkedin ? extLink(c.linkedin, 'LinkedIn') : null,
                 c.iconnections ? extLink(c.iconnections, 'iConnections') : null].filter(Boolean);
  if (links.length) { const s = el('span', { class: 'alst-plinks' }); links.forEach((x, i) => { if (i) s.appendChild(document.createTextNode(' · ')); s.appendChild(x); }); line.appendChild(s); }
  return line;
}
function allocListCard(a) {
  const card = el('article', { class: 'alc-card alst-card', 'data-alloc': String(a.id) });
  const head = el('div', { class: 'alc-head' });
  head.appendChild(el('h4', { class: 'alc-name' }, a.name));
  head.appendChild(tierBadge(scoreTier(a), a.tier));
  card.appendChild(head);
  card.appendChild(allocPills(a));   // 4 Dec 2026 (audit): the same criteria pills as every other card
  card.appendChild(allocScoreLine(a));
  const ls = lsNote(a);
  const facts = el('div', { class: 'alst-facts' });
  facts.appendChild(el('span', { class: 'alst-fact' }, 'Tech ', yesNoBadge(a.tech)));
  facts.appendChild(el('span', { class: 'alst-fact' }, 'Emerging ', yesNoBadge(a.emerging)));
  facts.appendChild(el('span', { class: 'alst-ls ' + ls.k }, ls.text || 'Long/short not stated in the file'));
  card.appendChild(facts);
  const loc = [a.investor_city, a.investor_country ? countryName(a.investor_country) : null].filter(Boolean).join(', ');
  const aum = a.aum_usd ? 'AUM ' + money(a.aum_usd) + allocAumSuffix(a) : (a.aum_band ? 'AUM ' + a.aum_band : null);
  const meta = [a.investor_type ? typeLabel(a.investor_type) : null, loc || null, aum].filter(Boolean);
  card.appendChild(el('div', { class: 'alc-meta' }, meta.length ? meta.join('  ·  ')
    : el('span', { class: 'alc-muted' }, 'Type, country and AUM not in the file')));
  if (allocProfileNote(a)) card.appendChild(el('div', { class: 'alc-src' }, allocProfileNote(a)));
  const people = (Array.isArray(a.contacts) ? a.contacts : []);
  const iconnPeople = (Array.isArray(a.iconn_contacts) ? a.iconn_contacts : []).filter(c => !people.some(p => p.name === c.name));
  const all = people.concat(iconnPeople);
  const pl = el('div', { class: 'alst-people' });
  if (!all.length) pl.appendChild(el('span', { class: 'alc-muted' }, 'No contacts in the file'));
  for (const c of all.slice(0, 3)) pl.appendChild(contactLine(c));
  card.appendChild(pl);
  const links = [a.iconn_url ? extLink(a.iconn_url, 'iConnections profile') : null,
                 a.preqin_url ? extLink(a.preqin_url, 'Preqin profile') : null,
                 a.wi_url ? extLink(a.wi_url, 'With Intelligence profile') : null].filter(uniqHref());
  const lk = el('div', { class: 'alst-links' });
  links.forEach((x, i) => { if (i) lk.appendChild(document.createTextNode('  ·  ')); lk.appendChild(x); });
  if (!iconnNative(a.iconn_url)) lk.appendChild(el('span', { class: 'alc-muted' }, (links.length ? '  ·  ' : '') + 'No iConnections profile'));
  if (!a.preqin_url && !isPreqinExt(a.iconn_url)) lk.appendChild(el('span', { class: 'alc-muted' }, '  ·  No External Allocators (Preqin data) link'));
  card.appendChild(lk);
  if (a.mandate_id) card.appendChild(el('div', { class: 'alc-src' }, 'In Opportunities as #' + a.mandate_id + (a.verdict ? ' (' + a.verdict + ')' : '')));
  // Everything else, folded: the full intention, every contact, the iConnections notes and data.
  const more = el('details', { class: 'alst-more' });
  more.appendChild(el('summary', null, 'Full intention and all ' + all.length + ' contact' + (all.length === 1 ? '' : 's')));
  // 10 Dec 2026: the With Intelligence intention first when known; the file's text labelled as its AI-written summary.
  const wiI = allocWiIntent(a);
  if (wiI) more.appendChild(wiIntentBlock(wiI));
  if (a.intention) more.appendChild(fileSummaryBlock(a.intention));
  for (const c of all.slice(3)) more.appendChild(contactLine(c));
  if (a.iconn_notes) more.appendChild(el('p', { class: 'alc-int2' }, el('span', { class: 'k' }, 'iConnections notes: '), linkText(a.iconn_notes)));
  if (a.iconn_bot_data) more.appendChild(el('p', { class: 'alc-int2' }, el('span', { class: 'k' }, 'iConnections data: '), linkText(a.iconn_bot_data, { cls: 'alc-pre' })));
  card.appendChild(more);
  return card;
}
RENDER.allocators = function (body) {
  clear(body); ensureAllocCss();
  if (!ALLOC.rows && !ALLOC.error) { body.appendChild(el('p', { class: 'muted' }, 'Loading allocators…')); if (!ALLOC.loading) loadAllocators(); return; }
  if (ALLOC.error) { body.appendChild(empty('Could not load the allocators', ALLOC.error)); return; }
  if (!ALLOC.rows.length) { body.appendChild(empty('No allocators yet', 'They appear here once the enriched allocator file is loaded.')); return; }
  const rows = ALLOC.rows.slice().sort((a, b) => (scoreTier(a) - scoreTier(b)) || String(a.name).localeCompare(String(b.name)));
  const host = el('div');
  const draw = (keepFocus) => {
    clear(host);
    host.appendChild(alistBar(rows, (k) => draw(k)));
    const shown = rows.filter(r => alistPass(r));
    host.appendChild(el('p', { class: 'alst-count' }, 'Showing ' + shown.length + ' of ' + rows.length + ' allocators'));
    const list = el('div', { class: 'alst-grid' });
    for (const r of shown) list.appendChild(allocListCard(r));
    host.appendChild(list);
    if (!shown.length) host.appendChild(el('p', { class: 'muted' }, 'No allocator matches these filters.'));
    if (keepFocus) { const q = host.querySelector('.alc-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  };
  draw();
  body.appendChild(host);
};

/* Preqin tab (30 Nov 2026): the allocators in the enriched file that have an iConnections Preqin profile
   (preqin_url), with the profile text the file carries (iconn_bot_data). Read from allocators_view, the same
   live rows as the Allocators and iConnections tabs: nothing is re-loaded or copied. preqin_import_rows (filled
   only by the Grok Preqin workflow) is no longer read here. Green cards, the iConnections card layout. */
const PQ = { tier: 'all', prof: 'any', q: '' };
const hasPreqinProfile = (a) => /^iConnections Preqin:/i.test(String(a.iconn_bot_data || ''));
function preqinCard(a) {
  const card = el('article', { class: 'icn-card pq', 'data-alloc': String(a.id) });
  const head = el('div', { class: 'icn-head' });
  head.appendChild(el('h4', null, extLink(a.preqin_url, a.name)));
  // 4 Dec 2026 (audit): the three criteria from the same source as the score line (allocPills), not the file's tier
  // ("Strong" there meant tier 1, a different thing from the Strong criterion everywhere else).
  card.appendChild(head);
  card.appendChild(allocPills(a));
  card.appendChild(allocScoreLine(a));
  if (a.iconn_bot_data) {
    card.appendChild(el('div', { class: 'pq-k' }, hasPreqinProfile(a) ? 'Preqin profile (from the file)' : 'iConnections data (from the file)'));
    card.appendChild(el('div', { class: 'icn-notes' }, linkText(a.iconn_bot_data)));
  } else card.appendChild(el('div', { class: 'icn-notes pq-none' }, 'No Preqin profile text in the file; the link above opens it.'));
  const people = Array.isArray(a.iconn_contacts) ? a.iconn_contacts : [];
  if (people.length) {
    const pl = el('div', { class: 'icn-people' });
    for (const c of people) pl.appendChild(el('div', { class: 'icn-person' },
      el('b', null, c.iconnections ? extLink(c.iconnections, c.name) : c.name), c.title ? el('div', { class: 'role' }, c.title) : null));
    card.appendChild(pl);
  }
  const links = [extLink(a.preqin_url, 'Preqin profile'), a.iconn_url ? extLink(a.iconn_url, 'iConnections profile') : null,
                 a.wi_url ? extLink(a.wi_url, 'With Intelligence profile') : null].filter(uniqHref());
  const l = el('div', { class: 'icn-notes' });
  links.forEach((x, i) => { if (i) l.appendChild(document.createTextNode('  ·  ')); l.appendChild(x); });
  card.appendChild(l);
  return card;
}
function renderPreqinAllocators(body) {
  clear(body); ensureAllocCss();
  if (!ALLOC.rows && !ALLOC.error) { body.appendChild(el('p', { class: 'muted' }, 'Loading Preqin…')); if (!ALLOC.loading) loadAllocators(); return; }
  if (ALLOC.error) { body.appendChild(empty('Could not load Preqin', ALLOC.error)); return; }
  // 4 Dec 2026: best Taranis score first (allocBest).
  const rows = (ALLOC.rows || []).filter(r => r.preqin_url).sort(allocBest);
  if (!rows.length) { body.appendChild(empty('Nothing here yet', 'Allocators with an iConnections Preqin profile appear here once the enriched file is loaded.')); return; }
  const host = el('div', { class: 'pq-tab' });
  const groups = platformFilterGroups('preqin');
  const draw = (keepFocus) => {
    clear(host);
    const { panel, shown } = platformFilterPanel(rows, PQF, groups, draw, 'allocators with a Preqin profile', 'preqin');
    host.appendChild(panel);
    const grid = el('div', { class: 'icn-grid' });
    for (const r of shown) grid.appendChild(preqinCard(r));
    host.appendChild(grid);
    if (keepFocus) { const qq = host.querySelector('.pf-panel input[type=search]'); if (qq) { qq.focus(); qq.setSelectionRange(qq.value.length, qq.value.length); } }
  };
  draw();
  body.appendChild(host);
}

// The iConnections tab: allocators that have an iConnections profile in the enriched file. Purple cards.
function iconnAllocCard(a) {
  const card = el('article', { class: 'icn-card', 'data-alloc': String(a.id) });
  const head = el('div', { class: 'icn-head' });
  head.appendChild(el('h4', null, a.iconn_url ? extLink(a.iconn_url, a.name) : a.name));
  // 4 Dec 2026 (audit): the three criteria from the same source as the score line (allocPills), not the file's tier
  // ("Strong" there meant tier 1, a different thing from the Strong criterion everywhere else).
  card.appendChild(head);
  card.appendChild(allocPills(a));
  card.appendChild(allocScoreLine(a));
  const checks = el('div', { class: 'icn-checks' });
  const check = (on, label, title, part) => el('span', { class: 'icn-check ' + (on ? 'on' : part ? 'part' : 'off'), title }, el('span', { class: 'mk' }, on ? '✓' : part ? '?' : ''), label);
  // 10 Dec 2026: "Fixed" is a checked link that was corrected, so it is matched too. A With Intelligence link that no
  // check has confirmed yet is shown as linked but not checked, instead of an empty circle next to a working link.
  const wiOk = a.wi_match_status === 'Correct' || a.wi_match_status === 'Fixed';
  checks.appendChild(check(wiOk, wiOk || !a.wi_url ? 'With Intelligence profile matched' : 'With Intelligence profile linked, not checked yet',
    a.wi_match_status ? 'With Intelligence match status: ' + a.wi_match_status
      : a.wi_url ? 'Linked from the allocator file; not yet checked against the With Intelligence profile' : 'No With Intelligence profile linked',
    !wiOk && !!a.wi_url));
  checks.appendChild(check(!!a.preqin_url, 'Preqin matched', a.preqin_url ? 'External Allocators (Preqin data) linked' : 'No External Allocators (Preqin data) link'));
  card.appendChild(checks);
  const people = Array.isArray(a.iconn_contacts) ? a.iconn_contacts : [];
  const pl = el('div', { class: 'icn-people' });
  if (people.length) for (const c of people) pl.appendChild(el('div', { class: 'icn-person' },
    el('b', null, c.iconnections ? extLink(c.iconnections, c.name) : c.name), c.title ? el('div', { class: 'role' }, c.title) : null));
  else pl.appendChild(el('div', { class: 'icn-person', style: 'opacity:.85' }, 'No contacts listed on iConnections'));
  card.appendChild(pl);
  if (a.iconn_notes) card.appendChild(el('div', { class: 'icn-notes' }, linkText(a.iconn_notes)));
  if (a.iconn_bot_data) card.appendChild(el('div', { class: 'icn-notes' }, linkText(a.iconn_bot_data)));
  const links = [a.wi_url ? extLink(a.wi_url, 'With Intelligence profile') : null, a.preqin_url ? extLink(a.preqin_url, 'iConnections Preqin') : null].filter(uniqHref());
  if (links.length) { const l = el('div', { class: 'icn-notes' }); links.forEach((x, i) => { if (i) l.appendChild(document.createTextNode('  ·  ')); l.appendChild(x); }); card.appendChild(l); }
  return card;
}
// 30 Nov 2026: no separate Allocators tab (the user's decision). The enriched file's allocators belong in
// Opportunities like any other investor; this tab shows the ones on iConnections and takes the upload.
function renderIconnAllocators(body) {
  clear(body); ensureAllocCss();
  const top = el('div', { class: 'alc-bar' });
  top.appendChild(el('button', { class: 'btn btn-sm', onclick: () => pickAllocatorFile() }, 'Upload enriched file'));
  // The iConnections contact list (moved here from Opportunities, 4 Dec 2026). Read-only, as before.
  top.appendChild(el('button', { class: 'btn btn-sm btn-quiet', onclick: () => importIconnections(),
    title: 'Compares an iConnections .xlsx export (the contact list) with your opportunities and shows which allocator matches which. Adds and changes nothing.' },
    'Match an iConnections export'));
  top.appendChild(el('span', { class: 'alc-muted', style: 'font-size:12.5px' }, 'Dry run first: nothing is written until you confirm.'));
  body.appendChild(top);
  if (ALLOC.upload) body.appendChild(allocUploadPanel());
  if (!ALLOC.rows && !ALLOC.error) { body.appendChild(el('p', { class: 'muted' }, 'Loading iConnections…')); if (!ALLOC.loading) loadAllocators(); return; }
  if (ALLOC.error) { body.appendChild(empty('Could not load iConnections', ALLOC.error)); return; }
  // 4 Dec 2026: best Taranis score first (allocBest).
  const rows = (ALLOC.rows || []).filter(r => r.iconn_url).sort(allocBest);
  if (!rows.length) { body.appendChild(empty('Nothing here yet', 'iConnections allocators appear here once the enriched file is uploaded.')); return; }
  // 9 Dec 2026: an iConnections link is either the allocator's own iConnections profile or a page in iConnections'
  // External Allocators list, which shows Preqin data. The two are counted apart (filter "iConnections link").
  const nNative = rows.filter(r => iconnNative(r.iconn_url)).length, nExt = rows.filter(r => isPreqinExt(r.iconn_url)).length;
  body.appendChild(el('p', { class: 'icn-split' },
    el('span', { class: 'icn-split-i' }, sourceIcon('iconn', { decorative: true }), nNative + ' with an iConnections profile'),
    el('span', { class: 'icn-split-i' }, sourceIcon('preqin-ext', { decorative: true }), nExt + ' linked only to External Allocators (Preqin data)'),
    rows.length - nNative - nExt > 0 ? el('span', null, ' · ' + (rows.length - nNative - nExt) + ' other') : null));
  const host = el('div', { class: 'icn-tab' });
  const groups = platformFilterGroups('iconn');
  const draw = (keepFocus) => {
    clear(host);
    const { panel, shown } = platformFilterPanel(rows, ICF, groups, draw, 'allocators on iConnections', 'iconn');
    host.appendChild(panel);
    const grid = el('div', { class: 'icn-grid' });
    for (const r of shown) grid.appendChild(iconnAllocCard(r));
    host.appendChild(grid);
    if (keepFocus) { const q = host.querySelector('.pf-panel input[type=search]'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  };
  draw();
  body.appendChild(host);
}

// Upload: read the file in the browser (enriched.js), dry run, show the diff, write only on confirmation.
let enrichedReaderLoad = null;
function loadEnrichedReader() {
  if (window.EnrichedReader) return Promise.resolve(window.EnrichedReader);
  if (enrichedReaderLoad) return enrichedReaderLoad;
  enrichedReaderLoad = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = './enriched.js' + (CFG.build ? '?v=' + encodeURIComponent(CFG.build) : '');
    s.onload = () => window.EnrichedReader ? resolve(window.EnrichedReader) : reject(new Error('The file reader did not start.'));
    s.onerror = () => { enrichedReaderLoad = null; reject(new Error('Could not load the file reader (enriched.js).')); };
    document.head.appendChild(s);
  });
  return enrichedReaderLoad;
}
function pickAllocatorFile() {
  const inp = el('input', { type: 'file', accept: '.xlsm,.xlsx', style: 'display:none' });
  inp.addEventListener('change', async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    ALLOC.upload = { state: 'reading', file: f.name };
    go('oppsiconn', { keepScroll: true });
    try {
      const R = await loadEnrichedReader();
      const parsed = R.readEnriched(new Uint8Array(await f.arrayBuffer()));
      const file = { file_name: f.name, sheet_name: parsed.sheet, columns: parsed.columns };
      const dry = DEMO ? { summary: { inserted: parsed.rows.length, updated: 0, unchanged: 0, skipped: 0 }, plan_id: 'demo', dry_run: true }
                       : await supaRpc('console_ingest_allocators', { p_rows: parsed.rows, p_dry_run: true, p_file: file });
      ALLOC.upload = { state: 'dry', file: f.name, parsed, dry, fileMeta: file };
    } catch (e) {
      ALLOC.upload = { state: 'error', file: f.name, error: String((e && e.message) || e) };
    }
    go('oppsiconn', { keepScroll: true });
  });
  document.body.appendChild(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
}
function allocUploadPanel() {
  const u = ALLOC.upload;
  const box = el('div', { class: 'alc-sub', style: 'margin-bottom:16px' });
  box.appendChild(el('h5', { class: 'alc-sub-h' }, 'Upload: ' + u.file));
  if (u.state === 'reading' || u.state === 'writing') { box.appendChild(el('p', null, u.state === 'reading' ? 'Reading the file and running a dry run…' : 'Writing…')); return box; }
  if (u.state === 'error') { box.appendChild(el('p', { style: 'color:var(--bad)' }, u.error)); box.appendChild(el('button', { class: 'btn btn-sm btn-quiet', onclick: () => { ALLOC.upload = null; go('oppsiconn'); } }, 'Close')); return box; }
  const s = (u.dry && u.dry.summary) || {};
  if (u.state === 'done') {
    box.appendChild(el('p', null, 'Written: ' + (s.inserted || 0) + ' new, ' + (s.updated || 0) + ' updated, ' + (s.unchanged || 0) + ' unchanged. Every change is logged (' + (u.run || '') + ').'));
    box.appendChild(el('button', { class: 'btn btn-sm btn-quiet', onclick: () => { ALLOC.upload = null; go('oppsiconn'); } }, 'Close'));
    return box;
  }
  box.appendChild(el('p', null, 'Tab "' + u.parsed.sheet + '": ' + u.parsed.rows.length + ' allocators read'
    + (u.parsed.duplicates.length ? ', ' + u.parsed.duplicates.length + ' repeated rows merged' : '') + '. Dry run: '
    + (s.inserted || 0) + ' new, ' + (s.updated || 0) + ' would change, ' + (s.unchanged || 0) + ' unchanged, ' + (s.skipped || 0) + ' skipped.'));
  if (s.tiers) box.appendChild(el('p', { class: 'alc-muted' }, 'Tiers: Strong ' + s.tiers.Strong + ', Tech ' + s.tiers.Tech + ', Emerging Managers ' + s.tiers['Emerging Managers'] + ', Opportunities ' + s.tiers.Opportunities + '.'));
  if (u.parsed.unmapped.length) box.appendChild(el('p', { class: 'alc-muted' }, 'Columns not used: ' + u.parsed.unmapped.join(', ')));
  const acts = el('div', { class: 'acts' });
  acts.appendChild(el('button', { class: 'btn btn-sm', onclick: async () => {
    u.state = 'writing'; go('oppsiconn', { keepScroll: true });
    try {
      const w = DEMO ? { summary: s, run: 'demo' } : await supaRpc('console_ingest_allocators', { p_rows: u.parsed.rows, p_dry_run: false, p_plan: u.dry.plan_id, p_file: u.fileMeta });
      ALLOC.upload = { state: 'done', file: u.file, dry: w, run: w.run }; ALLOC.rows = null;
    } catch (e) { ALLOC.upload = { state: 'error', file: u.file, error: String((e && e.message) || e) }; }
    go('oppsiconn', { keepScroll: true });
  } }, 'Write these changes'));
  acts.appendChild(el('button', { class: 'btn btn-sm btn-quiet', onclick: () => { ALLOC.upload = null; go('oppsiconn'); } }, 'Cancel'));
  box.appendChild(acts);
  return box;
}

// Demo mode: four sample allocators, one per tier (no real data).
function demoAllocators() {
  const base = { contacts: [], iconn_contacts: [], source_file: 'allocators_enriched_2026-11-25.xlsm' };
  return [
    { ...base, id: 1, name: 'Sample Endowment Fund', tier: 1, tier_label: 'Strong', tech: 'Yes', emerging: 'Yes', fit_status: 'Strong', source_row: 2,
      wi_url: 'https://platform.withintelligence.com/explore/investors/1', iconn_url: 'https://app.iconnections.io/list/external/allocators/1',
      preqin_url: 'https://app.iconnections.io/list/external/allocator-companies/1', mandate_id: 479, investor_type: 'endowment', investor_country: 'US',
      investor_city: 'Boston', aum_usd: 975000000, ticket_min_usd: 5000000, ticket_max_usd: 15000000, ticket_currency: 'USD', min_manager_aum_usd: 500000000,
      fit_score: 0.95, verdict: 'matched', strategies: ['Equity Long/Short', 'Event Driven'], wi_match_status: 'Correct', wi_match_note: 'Link opens the same investor',
      wi_match_checked_at: '2026-11-12T10:00:00Z', hf_evidence: 'confirmed', hf_evidence_note: 'Profile asset classes include Hedge Funds', hf_evidence_source: 'audit 5 Nov 2026',
      hf_checked_at: '2026-11-05T09:00:00Z', is_tech_investor: true, tech_signal: 'Industries of interest include technology (https://example.com/source)', is_space: false,
      wi_summary: '<p>A sample university endowment that invests across hedge funds.</p><p>Second paragraph of the profile.</p>',
      intention: 'Sample Endowment Fund: Equity / long-short in scope; Tech / AI angle present; Open to emerging managers.\n\nNov 2026: up to 2 new commitments over 12-18 months, Ticket $5m-$15m.',
      contacts: [{ name: 'Sample Person', title: 'Chief Investment Officer', email: 'person@example.com', linkedin: 'https://www.linkedin.com/in/example', phone: '+1 555 010 0000' }],
      iconn_contacts: [{ name: 'Sample Person', title: 'Chief Investment Officer', iconnections: 'https://app.iconnections.io/list/external/allocators/1' }],
      iconn_notes: 'Its strategies include Long/Short Equity. Tech focus.', iconn_bot_data: 'iConnections Preqin: Endowment Plan; Boston, US; AUM 870M USD', needs_review: false, review_reasons: [] },
    { ...base, id: 2, name: 'Sample Family Office', tier: 2, tier_label: 'Tech', tech: 'Yes', emerging: 'Not stated', fit_status: 'Tech', source_row: 3,
      wi_url: 'https://platform.withintelligence.com/explore/investors/2', iconn_url: 'https://app.iconnections.io/list/external/allocators/2',
      intention: 'Sample Family Office: Tech / AI angle present.', iconn_notes: 'Long/Short Equity', needs_review: true,
      contacts: [{ name: 'Sample Analyst', title: 'Portfolio Manager', linkedin: 'https://www.linkedin.com/in/sample-analyst' }],
      // 10 Dec 2026: a stored latest With Intelligence intention (sample wording), shown before the file's AI summary.
      field_sources: { wi_latest_intention: { date: 'Nov 2026', read_at: '2026-12-10', source_url: 'https://platform.withintelligence.com/explore/investors/2',
        text: 'Planning to make up to 2 new commitments over the next 12-18 months, focusing on equity hedge funds. Industries of interest include technology. Typical ticket size ranges between $5m-$15m.' } },
      review_reasons: ['Not in Opportunities: With Intelligence match not checked', 'Preqin not confirmed'] },
    { ...base, id: 3, name: 'Sample Pension Plan', tier: 3, tier_label: 'Emerging Managers', tech: 'No', emerging: 'Yes', fit_status: 'Emerging Managers', source_row: 4,
      wi_url: 'https://platform.withintelligence.com/explore/investors/3', intention: null, needs_review: true, review_reasons: ['Preqin not confirmed'] },
    { ...base, id: 4, name: 'Sample Wealth Manager', tier: 4, tier_label: 'Opportunities', tech: 'No', emerging: 'Not stated', fit_status: null, source_row: 5,
      wi_url: 'https://platform.withintelligence.com/explore/investors/4', intention: 'Sample Wealth Manager: Equity / long-short in scope.',
      needs_review: true, review_reasons: ['Not in Opportunities: With Intelligence match not checked', 'Preqin not confirmed'] },
    // 17 Dec 2026: an invented university that is Matched through the file while its only With Intelligence alerts are
    // staff news rejected automatically (the sample of Search's "Not a mandate (news alert)"; search "eastbrook").
    { ...base, id: 5, name: 'Eastbrook University', tier: 1, tier_label: 'Strong', tech: 'Yes', emerging: 'Yes', fit_status: 'Strong', source_row: 6,
      wi_id: '9005', wi_url: 'https://platform.withintelligence.com/explore/investors/5', investor_type: 'endowment', investor_country: 'US',
      investor_city: 'Springfield', aum_usd: 6200000000, strategies: ['Equity Long/Short'], hf_evidence: 'confirmed', is_tech_investor: true,
      tech_signal: 'Industries of interest include technology (sample)', intention: 'Eastbrook University: Equity / long-short in scope; Tech / AI angle present; Open to emerging managers.',
      needs_review: false, review_reasons: [] }
  ];
}

// Sample data for demo mode: one firm matched to a sample Opportunity, one possible match, one not matched.
function demoSourceData(kind) {
  const ex = kind === 'iconn'
    ? [{ name: 'Kingsgate Asset Management', firm_key: 'kingsgate asset management', matched_id: 479, bucket: 'matched', match_method: 'exact',
         people: ['Sample Person', 'Second Person'], aum_text: '$1-5bn', domain: 'kingsgate.example', investor_type: 'Multi-Family Office', country: 'GB' },
       { name: 'Harbour Lane Partners', firm_key: 'harbour lane partners', bucket: 'review', people: ['Sample Contact'], aum_text: '$500m-1bn',
         investor_type: 'Family Office', country: 'US' },
       { name: 'Northgate Endowment', firm_key: 'northgate endowment', bucket: 'none', aum_low: 2.5e9, aum_high: 2.5e9, aum_text: '2.5bn',
         investor_type: 'Endowment', country: 'US', people: [] }]
    : [{ name: 'Brightline Wealth Advisors', firm_key: 'brightline wealth advisors', matched_id: 482, bucket: 'matched', match_method: 'exact',
         aum_text: '$10-25bn', domain: 'brightline.example', investor_type: 'Wealth Manager', country: 'US', people: ['Sample Person'] },
       { name: 'Alder Street Pension Fund', firm_key: 'alder street pension fund', bucket: 'none', aum_low: 4e9, aum_high: 4e9, aum_text: '4bn',
         investor_type: 'Public Pension Fund', country: 'GB', strategies: ['Long/Short Equity'], ticket_min_usd: 5e6, ticket_max_usd: 25e6, people: [] }];
  const D = { 482: { id: 482, investor_name: 'Brightline Wealth Advisors', investor_country: 'US', investor_city: 'New York', investor_type: 'wealth manager',
                     strategies: '["equity_long_short"]', ticket_min_usd: '500000', qualification: 'uncertain', fit_score: '0.71',
                     fit_reason: 'Eligible on strategy and domicile; appetite not stated', missing_hard_fields: '["emerging_managers"]' },
              479: { id: 479, investor_name: 'Kingsgate Asset Management', investor_country: 'GB', investor_city: 'London', investor_type: 'multi family office',
                     strategies: '["equity_long_short"]', ticket_min_usd: '1000000', qualification: 'matched', fit_score: '0.86',
                     fit_reason: 'UK MFO, equity L/S, open to emerging managers', missing_hard_fields: '[]' } };
  return { rows: ex.map(r => ({ ...r, _key: r.firm_key })), mand: D,
           links: kind === 'iconn' ? { 'kingsgate asset management': { wi_investor_id: '12345', approved_by: 'demo' } } : {}, rej: {} };
}

/* The screening line (screening_params, one row): shown as risks on every card, never scored. */
let SCREENING = null;
async function loadScreening() {
  if (SCREENING || DEMO) return SCREENING;
  try { SCREENING = ((await supaSelect('screening_params', 'select=*&limit=1')) || [])[0] || null; } catch (_) { SCREENING = null; }
  return SCREENING;
}
function screeningRisks(m, sp) {
  if (!sp) return [];
  const out = [];
  const tmax = Number(m && m.ticket_max_usd), tmin = Number(m && m.ticket_min_usd);
  const floor = Number(sp.min_useful_ticket), fund = Number(sp.fund_aum_usd), pct = Number(sp.max_investor_pct);
  if (floor > 0 && tmax > 0 && tmax < floor) out.push('Largest ticket ' + money(tmax) + ', below the ' + money(floor) + ' useful minimum');
  if (fund > 0 && pct > 0 && tmin > 0 && tmin > fund * pct)
    out.push('Smallest ticket ' + money(tmin) + ' is over ' + Math.round(pct * 100) + '% of a ' + money(fund) + ' fund');
  return out;
}
function risksOf(m) {
  let stored = m && m.risks;
  if (typeof stored === 'string') { try { stored = JSON.parse(stored); } catch (_) { stored = [stored]; } }
  const list = (Array.isArray(stored) ? stored : []).map(x => String(x || '').trim()).filter(Boolean);
  const hasFloor = list.some(x => /floor|minimum/i.test(x));
  for (const r of screeningRisks(m, SCREENING)) if (!(hasFloor && /useful minimum/.test(r))) list.push(r);
  return [...new Set(list)];
}
// The next step: the stored recommended_next_action, or one read off the verdict and the criteria.
function nextStepOf(m) {
  if (m && m.recommended_next_action) return String(m.recommended_next_action);
  const q = bandOf(m);
  if (q === 'rejected' || effectivelyRejected(m)) return '';
  if (q === 'matched') return m.approved_at ? 'Approved: plan the outreach.' : 'Check the evidence and approve for outreach.';
  const stat = critStatus(m);
  const open = MATCH_CRITERIA.filter((_, i) => stat[i] === 'unknown');
  if (m && m._staged) return open.length ? 'Find the ' + open.join(', ').toLowerCase() + ' on With Intelligence before adding it.' : 'Compare with Opportunities before adding it.';
  if (open.length) return 'Confirm ' + open.join(' and ').toLowerCase() + ' (profile quote or a call).';
  return 'Review the criteria and decide.';
}
function intelBlock(m, opts) {
  const always = !!(opts && opts.always);
  const risks = m && m._alloc ? [] : risksOf(m), next = m && m._alloc
    ? 'Confirm the criteria on With Intelligence, then bring the allocator into the pipeline.' : nextStepOf(m);
  // 4 Dec 2026: on the Opportunities cards every card shows the same three lines, "None stated" when empty.
  const missing = [];
  if (always) {
    if (!m.investor_country) missing.push('country');
    if (!aumText(m) && !m.aum_band) missing.push('AUM');
    if (!(numOrNull(m.ticket_min_usd) > 0) && !(numOrNull(m.ticket_max_usd) > 0)) missing.push('ticket');
    if (!jsonArr(m.strategies).length) missing.push('strategy');
    if (!m.investor_type) missing.push('investor type');
  }
  if (!always && !risks.length && !next) return null;
  const box = el('div', { class: 'mcard-intel' });
  if (risks.length || always) box.appendChild(el('div', { class: 'mcard-intel-l risk' }, el('span', { class: 'k' }, 'Risks'), el('span', risks.length ? null : { class: 'alc-muted' }, risks.length ? risks.join(' · ') : 'None stated')));
  if (always) box.appendChild(el('div', { class: 'mcard-intel-l' }, el('span', { class: 'k' }, 'Missing'), el('span', missing.length ? null : { class: 'alc-muted' }, missing.length ? missing.join(', ') : 'Nothing essential')));
  if (next || always) box.appendChild(el('div', { class: 'mcard-intel-l' }, el('span', { class: 'k' }, 'Next step'), el('span', null, next || 'Review the criteria and decide.')));
  return box;
}

/* One Opportunities card for every record (4 Dec 2026): pipeline mandates and allocators from the enriched file go
   through the same matchCard, in the Allocators card look. These are its shared parts. */
// The investment-intention summary (intentOf), on every Opportunities card and the record page: why it ranks where it
// does. Primary first, secondary labelled as such; nothing shown that the record does not say.
const INTENT_NAMES = { ls: 'Long/Short Equity', ai: 'AI', fin: 'Financial Technology' };
function intentLine(m, opts) {
  ensureAllocCss();
  const r = intentOf(m);
  const box = el('div', { class: 'mcard-intent' });
  const row = (k, v, title) => box.appendChild(el('div', { class: 'mi-row', title: title || '' }, el('span', { class: 'mi-k' }, k), el('span', { class: 'mi-v' }, v)));
  const src = (x) => x && x.src ? 'From ' + x.src + (x.quote ? ': “' + x.quote + '”' : '') : '';
  if (r.ls.level === 'primary') row('Primary strategy', 'Long/Short Equity', src(r.ls));
  else if (r.ls.level === 'secondary') row('Strategy', 'Long/Short Equity considered (secondary)', src(r.ls));
  const prim = ['ai', 'fin'].filter(k => r[k].level === 'primary'), sec = ['ai', 'fin'].filter(k => r[k].level === 'secondary');
  if (prim.length) row('Primary themes', prim.map(k => INTENT_NAMES[k]).join(', '), prim.map(k => INTENT_NAMES[k] + ' — ' + src(r[k])).join('\n'));
  if (sec.length) row('Secondary themes', sec.map(k => INTENT_NAMES[k]).join(', '), sec.map(k => INTENT_NAMES[k] + ' — ' + src(r[k])).join('\n'));
  // A theme named after restrictive wording, in red (6 Dec 2026): not an interest, not a rejection.
  const rst = ['ls', 'ai', 'fin'].filter(k => r[k].level === 'restricted');
  if (rst.length) box.appendChild(el('div', { class: 'mi-row mi-neg', title: rst.map(k => INTENT_NAMES[k] + ' — ' + src(r[k])).join('\n') },
    el('span', { class: 'mi-k' }, 'Restricted'), el('span', { class: 'mi-v' }, rst.map(k => INTENT_NAMES[k]).join(', ') + ' — “' + cutWords(r[rst[0]].quote, 90) + '”')));
  const techTxt = techSetByPerson(m) ? (m.is_tech_investor === true ? 'Confirmed by a person' : 'No (set by a person)')
    : r.tech.level === 'primary' ? 'Confirmed (stated interest)' : r.tech.level === 'secondary' ? 'Themes line'
    : r.tech.level === 'incidental' ? 'Alert text only' : 'Not stated';
  row('Technology focus', techTxt, r.tech.src ? 'From ' + r.tech.src : '');
  if (!r.ls.level || (r.ls.level === 'none' && !prim.length && !sec.length && r.tech.level === 'none'))
    box.appendChild(el('div', { class: 'mi-none' }, 'No Long/Short Equity, AI, FinTech or technology focus stated'));
  // The record page lists the evidence in full.
  if (opts && opts.evidence) {
    const ev = el('ul', { class: 'mi-ev' });
    for (const k of ['ls', 'ai', 'fin']) if (r[k].level !== 'none') ev.appendChild(el('li', r[k].level === 'restricted' ? { class: 'mi-neg' } : null,
      el('b', null, INTENT_NAMES[k] + ' (' + (r[k].level === 'restricted' ? 'restricted: not an interest' : r[k].level) + '): '), src(r[k])));
    if (r.tech.level !== 'none') ev.appendChild(el('li', null, el('b', null, 'Technology (' + r.tech.level + '): '), 'From ' + r.tech.src));
    if (ev.childNodes.length) box.appendChild(ev);
  }
  return box;
}
// The old Allocators facts row: Strong / Tech / Emerging with Yes / No / Not stated badges.
function criteriaFacts(row) {
  ensureAllocCss();
  const v = crit3Of(row);
  const badge = (i) => {
    if (v[i]) return yesNoBadge(true);
    if (row._alloc) { const raw = i === 0 ? lsNote(row._alloc).k : yn(i === 1 ? row._alloc.tech : row._alloc.emerging); return yesNoBadge(raw === 'no' ? false : null); }
    const st = i === 2 ? emergingOf(row) : (critStatus(row)[i] || 'unknown');
    return yesNoBadge(st === 'no' ? false : null);
  };
  return el('div', { class: 'alst-facts' },
    el('span', { class: 'alst-fact' }, 'Strong ', badge(0)),
    el('span', { class: 'alst-fact' }, 'Tech ', badge(1)),
    el('span', { class: 'alst-fact' }, 'Emerging ', badge(2)));
}
// The criteria with their evidence for an allocator from the file (the pipeline cards use critRows).
function allocCritRows(m) {
  ensureMatchCss();
  const s = m._allocScore || {}, a = m._alloc || {};
  const cr = el('div', { class: 'mcard-crit' });
  const row = (ok, explicitNo, name, note) => {
    const st = ok ? 'yes' : explicitNo ? 'no' : 'unknown';
    const r = el('div', { class: 'mcard-c' }, el('span', { class: 'mk ' + (st === 'yes' ? 'yes' : st === 'no' ? 'no' : 'unk') }, st === 'yes' ? '✓' : st === 'no' ? '✗' : '?'), el('span', null, name));
    if (note) r.appendChild(el('span', { class: 'mcard-unk' }, note));
    return r;
  };
  const ls = lsNote(a);
  cr.appendChild(row(s.L, ls.k === 'no', 'Long/short or quant', ls.text ? '(' + ls.text + ')' : '(not stated in the file)'));
  cr.appendChild(row(s.T, yn(a.tech) === 'no', 'Technology focus', s.T ? (s.techProfile ? '(With Intelligence profile)' : '(enriched file only)') : null));
  cr.appendChild(row(s.S, a.is_space === false, 'Space', null));
  return cr;
}
// Contacts and source links, the same block on every card; the file's full intention folded for an allocator.
function contactsLinks(m) {
  ensureAllocCss();
  const as = m._alloc ? [m._alloc] : (Array.isArray(m._allocs) ? m._allocs : []);
  const people = [];
  if (m.contact_name) people.push({ name: m.contact_name, email: jsonArr(m.emails)[0] || null, linkedin: m.linkedin_url || null });
  for (const a of as) for (const c of [].concat(Array.isArray(a.contacts) ? a.contacts : [], Array.isArray(a.iconn_contacts) ? a.iconn_contacts : []))
    if (c && c.name && !people.some(p => p.name === c.name)) people.push(c);
  const box = el('div', { class: 'mcard-people' });
  box.appendChild(el('div', { class: 'mcard-people-h' }, 'Contacts'));
  if (!people.length) box.appendChild(el('div', { class: 'alc-muted' }, 'No contacts on file'));
  for (const c of people.slice(0, 3)) box.appendChild(contactLine(c));
  if (people.length > 3) { const d = el('details', { class: 'alst-more' }, el('summary', null, 'All ' + people.length + ' contacts')); for (const c of people.slice(3)) d.appendChild(contactLine(c)); box.appendChild(d); }
  const links = [
    m.view_investor_url ? extLink(m.view_investor_url, 'With Intelligence profile') : null,
    m.view_intention_url ? extLink(m.view_intention_url, 'Intention') : null,
    m.view_article_url ? extLink(m.view_article_url, 'Article') : null,
    ...as.map(a => a.iconn_url ? extLink(a.iconn_url, 'iConnections') : null),
    ...as.map(a => a.preqin_url ? extLink(a.preqin_url, 'Preqin') : null)].filter(uniqHref());
  const lk = el('div', { class: 'alst-links' });
  if (!links.length) lk.appendChild(el('span', { class: 'alc-muted' }, 'No source links'));
  links.forEach((x, i) => { if (i) lk.appendChild(document.createTextNode('  ·  ')); lk.appendChild(x); });
  box.appendChild(lk);
  if (!m._alloc && as.length) box.appendChild(el('div', { class: 'alc-src' }, /^user-verified/.test(String(as[0].source_file || ''))
    ? 'iConnections and Preqin details verified by a person (' + String(as[0].source_file).replace(/^.*?(\d{4}-\d{2}-\d{2})$/, '$1') + ').'
    : 'Also in the enriched allocator file' + (as[0].tier_label ? ' (' + as[0].tier_label + ')' : '') + '.'));
  if (m._alloc) {
    box.appendChild(el('div', { class: 'alc-src' }, 'From the enriched allocator file: not yet a pipeline record.'));
    // 10 Dec 2026: the latest With Intelligence intention (with its date) shown first; the file's AI summary folded.
    const wiI = m._wiIntent !== undefined ? m._wiIntent : allocWiIntent(m._alloc);
    if (wiI) box.appendChild(wiIntentBlock(wiI, { noLink: true }));
    if (m._alloc.intention) { const d = el('details', { class: 'alst-more' }, el('summary', null, 'Summary from the enriched file (AI-written)')); d.appendChild(fileSummaryBlock(m._alloc.intention)); box.appendChild(d); }
  }
  return box;
}

RENDER.iconn = function (body) {
  clear(body);
  ensureIconnCss();
  body.appendChild(iconnProfileSearch());
  if (ICONN.result) return iconnResults(body);

  body.appendChild(el('div', { class: 'acts', style: 'margin-bottom:16px' },
    el('button', { class: 'btn btn-sm btn-quiet', onclick: () => go('opps') }, '← Opportunities')));

  // Earlier runs first, so one can be reopened without scrolling past the
  // uploader. iconnRecent adds nothing when there are none.
  const recent = el('div');
  body.appendChild(recent);
  if (!DEMO) iconnRecent(recent);

  body.appendChild(el('div', { class: 'callout' },
    el('span', { class: 'callout-k' }, 'Compare only'),
    el('span', { class: 'callout-v' },
      'This shows which of your opportunities each allocator in an iConnections export matches. '
      + 'It does not add or change anything in Opportunities — to add investors, use “Import an investor list”.')));

  const input = el('input', { type: 'file', id: 'iconn-file', class: 'search', style: 'display:none',
    accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const stage = el('div');
  input.addEventListener('change', () => { if (input.files && input.files[0]) iconnRead(input.files[0], stage); });
  body.appendChild(el('div', { style: 'margin-top:16px;max-width:620px' },
    upZone('iconn-file', input, 'Choose the iConnections export',
      'An .xlsx file. It is read here in your browser; only the allocator rows are sent on to be matched.')));
  body.appendChild(stage);
  if (ICONN.sheets) iconnMapping(stage);
};

// Earlier matches, one row per file name. Runs are keyed on the file's
// SHA-256, so a re-saved or re-exported copy of the same file is another
// run; the list shows the newest run of each name and counts the rest.
// Remove takes the name off the list: it stamps hidden_at on those runs in
// iconnections_import_runs, by id (schema-17). Nothing is deleted, and
// nothing outside that staging table is touched. Before schema-17 there is
// no hidden_at: the list still collapses, without Remove.
const ICONN_RECENT = 5;
const iconnNameKey = (n) => String(n || '').trim().toLowerCase();

async function iconnRecent(host) {
  const cols = 'select=id,file_name,sheet_name,row_count,import_no,last_matched_at';
  let runs, canHide = true;
  try {
    runs = await supaSelect('iconnections_import_runs', cols + '&hidden_at=is.null&order=last_matched_at.desc&limit=200');
  } catch (_) {
    canHide = false;
    try { runs = await supaSelect('iconnections_import_runs', cols + '&order=last_matched_at.desc&limit=200'); }
    catch (_) { return; }   // no Supabase session, or schema-15 not applied yet: nothing to list
  }
  const groups = new Map();   // newest first, so each name's first run is its latest
  for (const r of runs || []) {
    const k = iconnNameKey(r.file_name);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  if (!groups.size) return;
  host.style.marginBottom = '22px';
  host.appendChild(el('p', { class: 'ic-sec', style: 'margin-top:6px' }, 'Earlier matches'));
  for (const list of [...groups.values()].slice(0, ICONN_RECENT)) {
    const r = list[0];
    const older = list.length - 1;
    const row = el('div', { class: 'ic-row' }, el('div', { class: 'ic-line' },
      el('span', { class: 'ic-nm' }, r.file_name || 'iConnections export'),
      el('span', { class: 'ic-rn', title: older ? 'Earlier copies of this file (a different save of it) are not listed.' : null },
        (r.row_count || 0) + ' rows · ' + fmtDate(r.last_matched_at)
        + (older ? ' · ' + older + ' earlier ' + (older === 1 ? 'copy' : 'copies') + ' hidden' : '')),
      el('button', { class: 'btn btn-sm btn-quiet', onclick: () => iconnOpenRun(r.id) }, 'Show results'),
      canHide ? el('button', { class: 'btn btn-sm btn-quiet', title: 'Take this file off the list. Only the stored match is hidden; Opportunities are not changed.',
        onclick: (e) => iconnHideRuns(list, e.currentTarget) }, 'Remove') : null));
    host.appendChild(row);
  }
}

// Take a file name off Earlier matches: every listed run of that name, by id.
async function iconnHideRuns(list, btn) {
  const name = list[0].file_name || 'this file';
  if (!confirm('Remove “' + name + '” from Earlier matches? The stored match is hidden, not deleted; '
    + 'Opportunities are not changed. Matching the file again brings it back.')) return;
  const ids = list.map(r => Number(r.id)).filter(Number.isFinite);
  if (!ids.length) return;
  btn.disabled = true;
  try {
    await supaPatch('iconnections_import_runs', 'id=in.(' + ids.join(',') + ')', { hidden_at: new Date().toISOString() });
    if (ICONN.result && ids.includes(Number(ICONN.runId))) { ICONN.result = null; ICONN.runId = null; }
    go('iconn');
  } catch (e) { btn.disabled = false; toast(e.message, true); }
}

// Results are ready: show them if the person is still on this tab, otherwise
// keep them for when they come back and say so, rather than pulling them
// away from whatever they moved on to during a long match.
function iconnShow() {
  if (current === 'iconn') return go('iconn');
  toast('The iConnections match is done. It is under Earlier matches on the iConnections page.');
}

async function iconnOpenRun(id) {
  try {
    const res = await supaRpc('console_iconnections_run', { p_run_id: id });
    if (!res) return toast('That run is no longer stored.', true);
    // A run reopened from the list has no file in the browser, so no people.
    ICONN.result = res; ICONN.runId = id; ICONN.built = null; ICONN.people = null; ICONN.filter = 'all'; ICONN.open = {};
    iconnShow();
  } catch (e) { toast(e.message, true); }
}

// Read the file, pick the data sheet and the columns, then show the mapping.
let iconnReadSeq = 0;
async function iconnRead(file, stage) {
  // Only the file picked last may fill ICONN: a big file finishing after a
  // small one picked later would otherwise replace it.
  const seq = ++iconnReadSeq;
  clear(stage);
  stage.appendChild(el('p', { class: 'ic-notes', style: 'padding:0' }, 'Reading ' + file.name + '…'));
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error('This file is over 25 MB, which is far larger than an allocator list. Check it is the right export.');
    const R = await loadIconnReader();
    const buf = await file.arrayBuffer();
    const sheets = await R.readWorkbook(buf);
    const sha = await R.sha256Hex(buf);
    if (seq !== iconnReadSeq) return;
    ICONN.file = { name: file.name, size: file.size };
    ICONN.sha = sha;
    ICONN.sheets = sheets;
    const pick = R.chooseSheet(sheets);
    if (pick.sheet) {
      ICONN.sheetIdx = sheets.indexOf(pick.sheet);
      ICONN.headerIndex = pick.headerIndex;
      ICONN.cols = pick.cols;
      ICONN.picked = true;
    } else {
      // No sheet names an allocator column: start from the biggest sheet,
      // first row as headers, and ask.
      let big = 0;
      sheets.forEach((s, i) => { if (s.rows.length > sheets[big].rows.length) big = i; });
      ICONN.sheetIdx = big;
      ICONN.headerIndex = 0;
      ICONN.cols = sheets[big].rows[0] ? R.detectColumns(sheets[big].rows[0].cells) : {};
      ICONN.picked = false;
    }
    iconnMapping(stage);
  } catch (e) {
    if (seq !== iconnReadSeq) return;
    clear(stage);
    ICONN.sheets = null;
    stage.appendChild(el('div', { class: 'callout bad', style: 'margin-top:16px' },
      el('span', { class: 'callout-k' }, 'Not read'),
      el('span', { class: 'callout-v' }, e.message)));
  }
}

// Which sheet, and which column holds each field. Every change re-checks the
// rows, so a wrong choice shows up here rather than in the results.
function iconnMapping(stage) {
  const R = window.IconnReader;
  clear(stage);
  const sheet = ICONN.sheets[ICONN.sheetIdx];
  const headers = (sheet.rows[ICONN.headerIndex] || { cells: [] }).cells;

  stage.appendChild(el('p', { class: 'ic-sec' }, ICONN.file.name));
  if (!ICONN.picked) {
    stage.appendChild(el('div', { class: 'callout signal' },
      el('span', { class: 'callout-k' }, 'Check the columns'),
      el('span', { class: 'callout-v' },
        'No sheet has a column that is clearly the allocator name. Choose the sheet and the column below.')));
  }

  const map = el('div', { class: 'ic-map' });
  const sheetSel = el('select', { class: 'search', id: 'iconn-sheet' });
  ICONN.sheets.forEach((s, i) => {
    const o = el('option', { value: String(i) }, s.name + ' — ' + s.rows.length + ' rows' + (s.state !== 'visible' ? ' (hidden)' : ''));
    if (i === ICONN.sheetIdx) o.selected = true;
    if (!s.rows.length) o.disabled = true;
    sheetSel.appendChild(o);
  });
  sheetSel.addEventListener('change', () => {
    ICONN.sheetIdx = Number(sheetSel.value);
    const s = ICONN.sheets[ICONN.sheetIdx];
    const h = R.findHeader(s.rows);
    ICONN.headerIndex = h ? h.index : 0;
    ICONN.cols = h ? h.cols : (s.rows[0] ? R.detectColumns(s.rows[0].cells) : {});
    ICONN.picked = true;
    iconnMapping(stage);
  });
  map.append(el('label', { for: 'iconn-sheet' }, 'Sheet'), sheetSel);

  for (const f of ICONN_FIELDS) {
    const spec = R.FIELDS[f];
    const sel = el('select', { class: 'search', id: 'iconn-col-' + f });
    sel.appendChild(el('option', { value: '-1' }, spec.required ? '— choose a column —' : '— not in this file —'));
    headers.forEach((h, i) => {
      const label = (h === null || h === undefined || h === '') ? 'Column ' + R.colName(i) : String(h);
      const o = el('option', { value: String(i) }, label);
      if (ICONN.cols[f] === i) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => {
      const v = Number(sel.value);
      if (v < 0) delete ICONN.cols[f]; else ICONN.cols[f] = v;
      ICONN.picked = true;
      iconnMapping(stage);
    });
    map.append(el('label', { for: 'iconn-col-' + f }, spec.label + (spec.required ? ' *' : '')
      + (spec.browserOnly ? ' \u2014 shown beside the firm' : '')), sel);
  }
  stage.appendChild(map);

  const notes = [];
  let built = null, problem = null;
  try { built = R.buildRows(sheet, ICONN.headerIndex, ICONN.cols); }
  catch (e) { problem = e.message; }
  ICONN.built = built;
  ICONN.errors = sheet.errors || [];

  if (problem) {
    stage.appendChild(el('div', { class: 'callout bad' },
      el('span', { class: 'callout-k' }, 'Cannot match yet'),
      el('span', { class: 'callout-v' }, problem)));
    return;
  }
  const list = (a, f) => a.slice(0, 6).map(f).join(', ') + (a.length > 6 ? ' and ' + (a.length - 6) + ' more' : '');
  if (built.unnamed.length) notes.push(built.unnamed.length + ' row' + (built.unnamed.length > 1 ? 's have' : ' has')
    + ' no allocator name and will not be matched: row ' + list(built.unnamed, String) + '.');
  if (built.aumUnread.length) notes.push(built.aumUnread.length + ' AUM value' + (built.aumUnread.length > 1 ? 's are' : ' is')
    + ' not an amount, so not compared: ' + list(built.aumUnread, x => 'row ' + x.row + ' “' + x.value + '”') + '.');
  if (built.countryUnread.length) notes.push(built.countryUnread.length + ' countr' + (built.countryUnread.length > 1 ? 'ies are' : 'y is')
    + ' not recognised, so not compared: ' + list(built.countryUnread, x => 'row ' + x.row + ' “' + x.value + '”') + '.');
  if (ICONN.errors.length) notes.push(ICONN.errors.length + ' cell' + (ICONN.errors.length > 1 ? 's hold' : ' holds')
    + ' an Excel error and ' + (ICONN.errors.length > 1 ? 'are' : 'is') + ' treated as empty: '
    + list(ICONN.errors, x => x.where + ' ' + x.value) + '.');
  ICONN.notes = notes;

  stage.appendChild(el('p', { style: 'margin:6px 0 0;font-size:13px;color:var(--ink-2)' },
    (built.sheetRows !== built.rows.length ? built.sheetRows + ' rows, ' : '')
    + built.rows.length + ' firm' + (built.rows.length > 1 ? 's' : '') + ' on “' + sheet.name + '”, headers on row '
    + sheet.rows[ICONN.headerIndex].r + '.'));
  if (notes.length) stage.appendChild(el('ul', { class: 'ic-notes' }, ...notes.map(n => el('li', null, n))));

  const goBtn = el('button', { class: 'btn btn-sm', style: 'margin-top:14px', onclick: () => iconnMatch(goBtn, stage) },
    'Match ' + built.rows.length + ' firm' + (built.rows.length > 1 ? 's' : ''));
  stage.appendChild(goBtn);
}

// Send the rows in chunks, then read the whole run back.
async function iconnMatch(btn, stage) {
  const built = ICONN.built;
  if (!built) return;
  const sheet = ICONN.sheets[ICONN.sheetIdx];
  const headers = (sheet.rows[ICONN.headerIndex] || { cells: [] }).cells;
  const columns = {};
  for (const f of window.IconnReader.SENT_FIELDS) if (ICONN.cols[f] !== undefined) columns[f] = String(headers[ICONN.cols[f]] || window.IconnReader.colName(ICONN.cols[f]));
  // The people at each firm, by sheet row, for the Investors column. Sent
  // with each firm's row (schema-18 stores them with the run, so a reopened
  // run shows them too); before schema-18 the database ignores them.
  const people = window.IconnReader.peopleByRow(sheet, ICONN.headerIndex, ICONN.cols);
  // Each contact's position and the firm's e-mail domains (schema-23): only the
  // part after @ is sent, never an address. They let a firm be found in the
  // list by website or person, and Grok search With Intelligence with them.
  const detail = window.IconnReader.contactsByRow ? window.IconnReader.contactsByRow(sheet, ICONN.headerIndex, ICONN.cols) : new Map();
  const withPeople = (r) => {
    const seen = new Set(), contacts = [], domains = new Set();
    for (const n of (r.row_nos || [])) {
      const c = detail.get(Number(n));
      if (!c) continue;
      if (c.domain) domains.add(c.domain);
      const k = (c.name || '').toLowerCase();
      if (c.name && !seen.has(k)) { seen.add(k); contacts.push(c.position ? { name: c.name, position: c.position } : { name: c.name }); }
    }
    return Object.assign({}, r, { people: iconnPeopleOf({ row_nos: r.row_nos }, people),
      contacts_detail: contacts, email_domains: [...domains] });
  };
  btn.disabled = true;
  try {
    let res;
    if (DEMO) {
      res = demoIconnRun(built.rows);
    } else {
      let runId = null;
      for (let i = 0; i < built.rows.length; i += ICONN_CHUNK) {
        btn.textContent = 'Matching ' + Math.min(i + ICONN_CHUNK, built.rows.length) + ' of ' + built.rows.length + '…';
        const out = await supaRpc('console_iconnections_match', {
          p_file_sha256: ICONN.sha, p_file_name: ICONN.file.name, p_sheet: sheet.name, p_columns: columns,
          p_first: i === 0, p_rows: built.rows.slice(i, i + ICONN_CHUNK).map(withPeople) });
        runId = out.run_id;
      }
      btn.textContent = 'Reading the results…';
      res = await supaRpc('console_iconnections_run', { p_run_id: runId });
      ICONN.runId = runId;
      // A file matched again comes back on Earlier matches (schema-17;
      // before it there is no hidden_at, and nothing to clear).
      supaPatch('iconnections_import_runs', 'id=eq.' + Number(runId) + '&hidden_at=not.is.null', { hidden_at: null }).catch(() => {});
    }
    ICONN.result = res; ICONN.people = people; ICONN.filter = 'all'; ICONN.open = {};
    iconnShow();
  } catch (e) {
    const msg = e.message === 'NO_SUPABASE'
      ? 'Matching needs a database sign-in, and this session only has the gateway. Sign out and back in, then try again.'
      : e.message;
    stage.appendChild(el('div', { class: 'callout bad', style: 'margin-top:12px' },
      el('span', { class: 'callout-k' }, 'Not matched'), el('span', { class: 'callout-v' }, msg)));
    btn.disabled = false;
    btn.textContent = 'Try again';
  }
}

function iconnMoney(v) {
  const n = Number(v);
  if (!isFinite(n)) return '';
  return n >= 1e9 ? '$' + +(n / 1e9).toFixed(n % 1e9 ? 1 : 0) + 'bn'
       : n >= 1e6 ? '$' + +(n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'm'
       : '$' + Math.round(n).toLocaleString('en');
}

function iconnConflictText(c) {
  const what = { type: 'Type', country: 'Country', aum: 'AUM', domain: 'Website' }[c.field] || c.field;
  if (c.field === 'domain') return 'Website: ' + c.opportunity;
  let file = c.file;
  if (c.field === 'aum') {
    file = c.file_high === null || c.file_high === undefined ? 'over ' + iconnMoney(c.file_low)
         : Number(c.file_low) === Number(c.file_high) ? iconnMoney(c.file_low)
         : iconnMoney(c.file_low) + ' – ' + iconnMoney(c.file_high);
  }
  return what + ': file ' + (file === null || file === undefined ? '—' : file) + ', opportunity ' + (c.opportunity || '—');
}

async function iconnRemember(f, c, btn) {
  if (DEMO) return toast('Demo mode: nothing is saved.');
  btn.disabled = true;
  try {
    await supaInsert('investor_aliases', { alias: f.name, full_name: c.name,
      note: 'iConnections match' + (ICONN.result && ICONN.result.run ? ': ' + ICONN.result.run.file_name : '') });
    btn.textContent = 'Saved as an alias';
    toast('Saved. Match the file again to apply it.');
  } catch (e) {
    btn.disabled = false;
    toast(/duplicate key|23505|409/.test(e.message) ? '“' + f.name + '” is already an alias.' : e.message, true);
  }
}

// The firm's intelligence profile: everything the console holds on it
// (mandates, contacts, documents, LinkedIn), as the Search tab shows it.
function iconnOpenProfile(name) {
  searchLast = name;
  SEARCH_BACK = 'iconn';
  go('search');
}

// Look up any company, in or out of the file: opens the same in-console
// company view as the Intelligence profile column (the Search tab, with a
// way back here). Suggestions come from the firms in the current results;
// any other name typed is looked up just the same.
function iconnProfileSearch() {
  const input = el('input', { type: 'search', class: 'search', id: 'iconn-profile-q', list: 'iconn-profile-names',
    placeholder: 'Any company, e.g. Norges Bank', autocomplete: 'off', spellcheck: 'false',
    'aria-label': 'Company to open' });
  const names = new Set();
  for (const f of ((ICONN.result && ICONN.result.firms) || [])) {
    if (f.name) names.add(f.name);
    if (f.matched_name) names.add(f.matched_name);
  }
  const list = el('datalist', { id: 'iconn-profile-names' },
    ...[...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })).map(n => el('option', { value: n })));
  const form = el('form', { class: 'ic-find', role: 'search' },
    el('label', { for: 'iconn-profile-q' }, 'Company profile'),
    el('div', { class: 'ic-find-row' }, input, el('button', { type: 'submit', class: 'btn btn-sm' }, 'Open profile')),
    list);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.replace(/\s+/g, ' ').trim();
    if (q.length < 2) { toast('Type at least two letters of a company name.', true); input.focus(); return; }
    iconnOpenProfile(q);
  });
  return form;
}

const ICONN_DUP = (f) => (f.opp_ids || []).length > 1 || (f.same_opportunity || []).length > 0;

// The one opportunity row a firm stands for, and what the results show
// about it. The Opportunity column's name and status, the Taranis fit and
// the verdict chips all read this, so they cannot disagree. A matched firm:
// the row the matcher chose behind the match (the one most in play, newest
// first; schema-16). A firm in review: its top candidate, marked as the
// candidate's. No match: null.
// Verdict and fit come from that row as loaded here (MANDATE_LIST_COLS:
// coalesce(new_qualification, qualification) and coalesce(new_fit_score,
// fit_score)), else from what the matcher staged for it. A run staged
// before schema-16 has no fit; the loaded row fills it from the same id.
function iconnRep(f) {
  const n = (v) => v === null || v === undefined || v === '' || !isFinite(Number(v)) ? null : Number(v);
  let whose, st;
  if (f.bucket === 'matched' && f.matched_id) {
    whose = 'match';
    st = { id: f.matched_id, name: f.matched_name, status: f.matched_status, fit: f.matched_fit, reason: f.matched_fit_reason };
  } else {
    const c = f.bucket === 'review' && (f.candidates || [])[0];
    if (!c) return null;
    whose = 'candidate';
    st = { id: c.id, name: c.name, status: c.status, fit: c.fit, reason: c.fit_reason };
  }
  const m = (ICONN.mand && st.id && ICONN.mand[st.id]) || null;
  const fit = m ? (n(m.new_fit_score) !== null ? n(m.new_fit_score) : n(m.fit_score)) : n(st.fit);
  return { id: st.id, whose, name: st.name, m,
           verdict: m ? bandOf(m) : String(st.status || 'uncertain').trim().toLowerCase(),
           fit: fit !== null ? fit : n(st.fit),
           reason: (m && m.fit_reason) || st.reason || '' };
}
// Verdict words on this page, the same as the filters: "Review" for
// uncertain (the name-match states now live under Checks, 11 Nov 2026).
const ICONN_VERDICT = [['matched', 'Matched'], ['uncertain', 'Under review'], ['low', 'Low fit'],
                       ['needs_data', 'No data available on the platform'], ['rejected', 'Rejected']];
const iconnVerdictLabel = (v) => ((ICONN_VERDICT.find(x => x[0] === v) || [])[1] || String(v || '').replace(/_/g, ' '));
const ICONN_TIER = { matched: 0, review: 1, none: 2 };

// The opportunity rows behind the results, read with the columns the
// Opportunities list reads (MANDATE_LIST_COLS), so critOf / critStatus see
// exactly what they see there. Keyed by id; filled once per result.
async function iconnLoadMandates(res) {
  if (ICONN.mandFor === res) return;
  ICONN.mandFor = res;
  ICONN.mand = {};
  if (DEMO) return;
  const ids = new Set();
  for (const f of (res.firms || [])) {
    if (f.bucket === 'matched' && f.matched_id) ids.add(Number(f.matched_id));
    const c = f.bucket === 'review' && (f.candidates || [])[0];
    if (c && c.id) ids.add(Number(c.id));
  }
  const list = [...ids].filter(Number.isFinite);
  if (!list.length) return;
  try {
    for (let i = 0; i < list.length; i += 100) {
      const rows = await supaSelect('wi_mandates', 'select=' + MANDATE_LIST_COLS + '&id=in.(' + list.slice(i, i + 100).join(',') + ')');
      for (const r of rows || []) ICONN.mand[r.id] = r;
    }
  } catch (_) { /* no rows: the cell falls back to the stored fit */ }
  if (current === 'iconn' && ICONN.result === res) go('iconn');
}

// Each firm's With Intelligence link and stored profile (schema-22), also for
// firms with no opportunity row: the profiles Grok saved live in
// iconn_wi_profiles, not on an opportunity. Keyed by the run's row number.
async function iconnLoadWi(res) {
  if (ICONN.wiFor === res) return;
  ICONN.wiFor = res;
  ICONN.wi = {};
  if (DEMO || !ICONN.runId) return;
  try {
    const list = await supaRpc('console_iconn_wi_profiles', { p_run_id: Number(ICONN.runId) });
    for (const w of list || []) ICONN.wi[w.row_no] = w;
  } catch (_) { return; /* older database: the column keeps its old look */ }
  if (iconnMatchByWi(res)) ICONN.mandFor = null;   // new rows to read for the Opportunity column
  if (current === 'iconn' && ICONN.result === res) go('iconn');
}
// The With Intelligence profile is the main key (schema-23b): a firm whose
// With Intelligence id is on a row of the list is that row, whatever its
// status (rejected, excluded and merged rows included), even when the
// iConnections name match found nothing or something else. The name match is
// kept on the firm as name_match. Returns how many firms changed.
function iconnMatchByWi(res) {
  let n = 0;
  for (const f of (res.firms || [])) {
    const il = (iconnWiOf(f) || {}).in_list;
    if (!il || !il.id) continue;
    const same = f.bucket === 'matched' && (il.row_ids || []).map(Number).includes(Number(f.matched_id));
    if (same) { f.by_wi = true; continue; }
    if (!f.name_match) f.name_match = { bucket: f.bucket, matched_id: f.matched_id, matched_name: f.matched_name,
      match_method: f.match_method, confidence: f.confidence, candidates: f.candidates };
    Object.assign(f, { bucket: 'matched', matched_id: il.id, matched_name: il.name, match_method: 'wi_id', confidence: null,
      candidates: [], opp_ids: il.row_ids || [il.id], matched_status: il.verdict, matched_fit: il.score, by_wi: true });
    n++;
  }
  return n;
}
// "Rejected by you" when a person set the rejection, as the Opportunities list says it.
function iconnVerdictText(band, m) {
  if (band === 'rejected' && m && m.verdict_source === 'manual') return 'Rejected by you';
  return iconnVerdictLabel(band);
}
function iconnWiOf(f) {
  for (const r of (f.row_nos || [])) if (ICONN.wi && ICONN.wi[r]) return ICONN.wi[r];
  return null;
}
// Only a With Intelligence id ever becomes a link, never a stored URL.
function iconnWiUrl(id) {
  return /^-?\d{1,12}$/.test(String(id || '')) ? 'https://platform.withintelligence.com/explore/investors/' + id : null;
}
// The stored profile in one line: type, country, AUM, ticket, emerging managers, strategies.
function iconnWiFacts(p) {
  if (!p) return '';
  const t = p.ticket_min_usd || p.ticket_max_usd
    ? 'ticket ' + [p.ticket_min_usd, p.ticket_max_usd].filter(v => v).map(iconnMoney).filter((v, i, a) => a.indexOf(v) === i).join('–') : '';
  const strat = Array.isArray(p.strategies) && p.strategies.length
    ? p.strategies.slice(0, 3).join(', ') + (p.strategies.length > 3 ? ' +' + (p.strategies.length - 3) : '') : '';
  return [p.type, p.country, p.aum_band || (p.aum_usd ? iconnMoney(p.aum_usd) : ''), t,
    p.emerging === true ? 'emerging managers: yes' : p.emerging === false ? 'emerging managers: no'
      : (p.focus_checks && p.focus_checks.emerging ? 'emerging managers: ' + focusCheckLabel(p.focus_checks.emerging).toLowerCase() : ''),
    p.tech_focus === true ? 'technology: yes' : p.tech_focus === false ? 'technology: no'
      : (p.focus_checks && p.focus_checks.tech ? 'technology: ' + focusCheckLabel(p.focus_checks.tech).toLowerCase() : ''), strat]
    .filter(Boolean).join(' · ');
}

function iconnFitCell(f, fx) {
  const m = fx.m;
  const status = fx.verdict;
  const needsData = status === 'needs_data';
  const wrap = el('div');
  const btn = el('button', { class: 'ic-fitbtn', type: 'button', 'aria-expanded': 'false',
    title: 'Show the stored score and the criteria the record shows' });
  if (needsData && m) {
    btn.append(...critMeter(m, { noButton: true }));
  } else if (fx.fit !== null) {
    btn.appendChild(el('span', { class: 'ic-score' + (fx.whose === 'candidate' ? ' cand' : '') }, Math.round(fx.fit * 100) + '%'));
  } else {
    btn.appendChild(el('span', { class: 'ic-dash' }, needsData ? 'no data available' : 'no score'));
  }
  if (fx.whose === 'candidate') btn.appendChild(el('div', { class: 'ic-meth' }, 'candidate\u2019s, not confirmed'));
  btn.appendChild(el('div', { class: 'ic-meth ic-why' }, 'details'));
  wrap.appendChild(btn);

  let box = null;
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!open));
    if (open) { if (box) box.hidden = true; return; }
    if (!box) { box = iconnFitDetail(fx); wrap.appendChild(box); }
    box.hidden = false;
  });
  return wrap;
}

// What the database holds for that opportunity: nothing is computed here
// except the three criteria marks, by the same critRows the cards use.
function iconnFitDetail(fx) {
  const m = fx.m, status = fx.verdict;
  const pct = (v) => v === null || v === undefined || v === '' || !isFinite(Number(v)) ? '\u2014' : Math.round(Number(v) * 100) + '%';
  const box = el('div', { class: 'ic-fitbox' });
  box.appendChild(el('div', { class: 'ic-fitk' }, fx.whose === 'candidate' ? 'Top candidate: ' + (fx.name || '') : 'Matched opportunity'));
  box.appendChild(el('div', null, 'Stored Taranis fit: ', el('b', null, pct(fx.fit)),
    m ? ' (re-score ' + pct(m.new_fit_score) + ', intake score ' + pct(m.fit_score) + ')' : ''));
  box.appendChild(el('div', null, 'Status: ' + (iconnVerdictLabel(status) || '\u2014')));
  if (m) {
    box.appendChild(el('div', { class: 'ic-fitk', style: 'margin-top:8px' },
      status === 'needs_data' ? 'What the record shows (no data available on the platform yet)' : 'Criteria in the record'));
    box.appendChild(critRows(m));
  } else if (!DEMO) {
    box.appendChild(el('div', { class: 'ic-meth' }, 'Criteria not loaded. Open the opportunity to see them.'));
  }
  const reason = fx.reason;
  if (reason) {
    box.appendChild(el('div', { class: 'ic-fitk', style: 'margin-top:8px' }, 'AI note at intake'));
    box.appendChild(el('div', { class: 'ic-fitnote' }, reason));
    box.appendChild(el('div', { class: 'ic-meth' }, 'Written once when the alert arrived; never re-checked against the verdict.'));
  }
  return box;
}

// The people the file lists at a firm: every sheet row folded into it,
// in sheet order, each name once.
// From the file when it was read here (by sheet row), else as stored with
// the run (schema-18).
function iconnPeopleOf(f, byRow) {
  const map = byRow || ICONN.people;
  const seen = new Set(), out = [];
  const names = (map && map.size) ? (f.row_nos || []).map(r => map.get(Number(r))) : (f.people || []);
  for (const raw of names) {
    const n = raw && String(raw).replace(/\s+/g, ' ').trim();
    const k = n && n.toLowerCase();
    if (n && !seen.has(k)) { seen.add(k); out.push(n); }
  }
  return out;
}

function iconnPeopleCell(f) {
  const names = iconnPeopleOf(f);
  const td = el('td', { class: 'ic-ppl' });
  if (!names.length) { td.appendChild(el('span', { class: 'ic-dash' }, '\u2014')); return td; }
  const SHOW = 4;
  const ul = el('ul', { class: 'ic-people' }, ...names.slice(0, SHOW).map(n => el('li', null, n)));
  td.appendChild(ul);
  if (names.length > SHOW) {
    const more = el('button', { class: 'ic-link ic-more', type: 'button' }, '+' + (names.length - SHOW) + ' more');
    more.addEventListener('click', () => { names.slice(SHOW).forEach(n => ul.appendChild(el('li', null, n))); more.remove(); });
    td.appendChild(more);
  }
  return td;
}

// One table row per firm: Firm | Investors (when the file names people) |
// Intelligence profile | Opportunity (name, status, how the name matched) |
// Taranis fit.
function iconnFirmRow(f, showPeople) {
  const tone = f.rejected ? 'ic-rej' : f.bucket === 'review' ? 'ic-rev' : f.bucket === 'none' ? 'ic-none' : '';
  const tr = el('tr', { class: tone });

  // 1. Firm / allocator
  const flags = [];
  if ((f.opp_ids || []).length > 1) flags.push(['duplicate · ' + f.opp_ids.length + ' opportunity rows', 'accent']);
  if ((f.same_opportunity || []).length) flags.push(['duplicate · same opportunity as ' + f.same_opportunity.join(', '), 'accent']);
  if (f.conflicts) flags.push(['conflict', 'bad']);
  if (f.domain_check === 'confirms') flags.push(['website confirms', 'good']);
  const firm = el('td', { class: 'ic-firm' }, el('span', { class: 'ic-nm' }, f.name));
  if ((f.spellings || []).length > 1) {
    firm.appendChild(el('div', { class: 'ic-sub' }, 'Also written: ' + f.spellings.filter(s => s !== f.name).join(' · ')));
  }
  if (flags.length) firm.appendChild(el('div', { class: 'ic-flags' }, ...flags.map(t => el('span', { class: 'tag ' + t[1] }, t[0]))));
  for (const c of (f.conflicts || [])) firm.appendChild(el('div', { class: 'ic-sub' }, iconnConflictText(c)));

  // 2. Intelligence profile: matched firms only
  const prof = el('td', { class: 'ic-prof' });
  const wi = iconnWiOf(f);
  if (f.bucket === 'matched' && f.matched_name) {
    prof.appendChild(el('button', { class: 'ic-link', title: 'Everything held on ' + f.matched_name + ': mandates, contacts, documents, LinkedIn',
      onclick: () => iconnOpenProfile(f.matched_name) }, 'Profile'));
  }
  const wiUrl = wi && iconnWiUrl(wi.wi_id);
  const candUrl = wi && !wi.wi_id && iconnWiUrl(wi.candidate_wi_id);
  if (wiUrl) {
    prof.appendChild(el('div', {}, el('a', { class: 'ic-link', href: wiUrl, target: '_blank', rel: 'noopener noreferrer',
      title: 'With Intelligence profile ' + wi.wi_id }, sourceIcon('wi', { decorative: true }), 'With Intelligence ↗')));
    if (!wi.certain) prof.appendChild(el('div', { class: 'ic-how fuzzy' }, 'link not certain'));
  } else if (candUrl) {
    prof.appendChild(el('div', {}, el('a', { class: 'ic-link', href: candUrl, target: '_blank', rel: 'noopener noreferrer',
      title: 'Proposed, not linked: check it is the same firm' }, sourceIcon('wi', { decorative: true }), 'Candidate ↗')));
    prof.appendChild(el('div', { class: 'ic-how fuzzy' }, 'not linked'));
  }
  if (!prof.firstChild) prof.appendChild(el('span', { class: 'ic-dash' }, '—'));
  // The stored With Intelligence profile, under the firm's name.
  const wp = wi && (wi.profile || wi.candidate);
  if (wp) {
    const facts = iconnWiFacts(wp);
    const who = wp.name && wp.name !== f.name ? (wi.wi_id ? 'With Intelligence: ' : 'Candidate: ') + wp.name : '';
    if (who || facts) firm.appendChild(el('div', { class: 'ic-sub ic-wi' }, [who, facts].filter(Boolean).join(' — ')));
  }

  // 3. Opportunity
  const fx = iconnRep(f);
  const opp = el('td', { class: 'ic-opp' });
  if (f.bucket === 'matched' && f.matched_id) {
    const band = fx.verdict;
    opp.appendChild(el('button', { class: 'ic-link', onclick: () => openMandateById(f.matched_id, 'iconn') }, f.matched_name || ('#' + f.matched_id)));
    opp.appendChild(el('div', { class: 'ic-flags' },
      el('span', { class: 'tag ' + bandTone(band) + (band === 'rejected' ? ' ic-rej-tag' : '') }, 'status: ' + iconnVerdictText(band, fx.m)),
      (iconnWiOf(f) || {}).in_list && iconnWiOf(f).in_list.excluded ? el('span', { class: 'tag' }, 'excluded') : null,
      !f.rejected && f.opp_rejected > 0
        ? el('span', { class: 'ic-sub', style: 'margin:0' }, f.opp_rejected + ' of ' + f.opp_ids.length + ' rows rejected') : null));
    // How the file's name was linked to it, kept in view so a loose link
    // never reads as a sure one just because the fit beside it is high.
    opp.appendChild(el('div', { class: 'ic-how' + (f.match_method === 'fuzzy' ? ' fuzzy' : '') },
      f.match_method === 'wi_id' ? 'Matched by its With Intelligence profile'
        : 'iConnections match: ' + (f.match_method || '?')
          + (f.confidence !== null && f.confidence !== undefined ? ' ' + Math.round(Number(f.confidence) * 100) + '%' : '')
          + (f.by_wi ? ' · same With Intelligence profile' : '')));
  } else if (f.bucket === 'review') {
    opp.appendChild(el('div', { class: 'ic-sub', style: 'margin:0 0 4px' },
      f.match_method === 'alias' ? 'The short name points at more than one investor:' : 'Close, but below the line for a match:'));
    for (const c of (f.candidates || [])) {
      const remember = el('button', { class: 'btn btn-sm btn-quiet', title:
        'Save “' + f.name + '” as another name for ' + c.name + ' in the alias table, so the next match finds it.' }, 'Same firm');
      remember.addEventListener('click', () => iconnRemember(f, c, remember));
      opp.appendChild(el('div', { class: 'ic-cand' },
        el('button', { class: 'ic-link', onclick: () => openMandateById(c.id, 'iconn') }, c.name),
        el('span', { class: 'ic-sub', style: 'margin:0' }, 'iConnections match ' + Math.round(Number(c.score) * 100) + '%'
          + (c.status ? ' · status: ' + iconnVerdictLabel(c.status) : '')),
        remember));
    }
  } else {
    opp.appendChild(el('span', { class: 'ic-dash' }, '— iConnections: no match'));
  }

  // 4. Taranis fit. A fully scored opportunity shows its fit %. One whose
  // verdict is needs_data shows the same "NEEDS DATA · x/3" meter as its
  // Opportunities card instead of a fit that only means "not scored yet".
  // Click (or Enter) opens the stored score, the AI's intake note and the
  // three criteria as the record shows them.
  const rank = el('td', { class: 'ic-rank' });
  if (fx) rank.appendChild(iconnFitCell(f, fx));
  tr.append(firm);
  if (showPeople) tr.appendChild(iconnPeopleCell(f));
  tr.append(prof, opp, rank);
  return tr;
}

function iconnResults(body) {
  const res = ICONN.result;
  iconnLoadMandates(res);
  iconnLoadWi(res);
  const firms = res.firms || [];
  const c = res.counts || {};
  const run = res.run || {};

  body.appendChild(el('div', { class: 'acts', style: 'margin-bottom:16px' },
    el('button', { class: 'btn btn-sm btn-quiet', onclick: () => { ICONN.result = null; go('iconn'); } }, '← Match another file'),
    ICONN.built ? el('button', { class: 'btn btn-sm btn-quiet', onclick: (e) => iconnMatch(e.currentTarget, body) }, 'Match again') : null));

  body.appendChild(el('p', { style: 'margin:0 0 4px;font-size:13px;color:var(--ink-2)' },
    (run.file_name || 'iConnections export') + (run.sheet_name ? ' · sheet “' + run.sheet_name + '”' : '')
    + ' · ' + (c.contacts || 0) + ' contacts at ' + firms.length + ' firms'
    + ((res.hidden || []).length ? ' (' + res.hidden.length + ' hidden: rejected via With Intelligence)' : '')
    + (run.import_no > 1 ? ' · import ' + run.import_no + ' of this file' : '')
    + ' · nothing in Opportunities was changed'));
  if (ICONN.built && ICONN.notes && ICONN.notes.length) {
    body.appendChild(el('ul', { class: 'ic-notes' }, ...ICONN.notes.map(n => el('li', null, n))));
  }

  // Filters (11 Nov 2026). One main row whose counts add up to the total:
  //   In my list: matched to an Opportunities row by any method (name, alias,
  //     With Intelligence id, or a link from the list);
  //   On With Intelligence, not in my list: a certain link, no row;
  //   Not found yet: no certain link (Grok's to-do list).
  // "In my list" opens a smaller row of verdicts; Duplicates, Conflicts and
  // uncertain name matches sit in a "Checks" menu.
  const verdictOf = (f) => f.bucket === 'matched' && f.matched_id ? iconnRep(f).verdict : null;
  const inList = (f) => f.bucket === 'matched' && !!f.matched_id;
  const wiCertain = (f) => { const w = iconnWiOf(f) || {}; return !!w.wi_id && w.certain !== false; };
  const onWi = (f) => !inList(f) && wiCertain(f);
  const notFound = (f) => !inList(f) && !wiCertain(f);
  const VERDICTS = [['matched', 'Matched'], ['uncertain', 'Under review'], ['low', 'Low fit'], ['needs_data', 'No data available on the platform'], ['rejected', 'Rejected']];
  const keepBy = { all: () => true, list: inList, wi: onWi, notfound: notFound,
    'chk:dup': ICONN_DUP, 'chk:conflict': (f) => !!f.conflicts, 'chk:review': (f) => f.bucket === 'review' };
  for (const [v] of VERDICTS) keepBy['list:' + v] = (f) => inList(f) && verdictOf(f) === v;
  if (!keepBy[ICONN.filter]) ICONN.filter = 'all';
  const chip = ([k, label, n], small) => el('button', {
    class: 'btn btn-sm ' + (ICONN.filter === k ? '' : 'btn-quiet') + (small ? ' ic-chip-s' : ''), 'aria-pressed': String(ICONN.filter === k),
    onclick: () => { ICONN.filter = k; go('iconn'); } }, label + ' ' + n);
  const listed = firms.filter(inList);
  body.appendChild(el('div', { class: 'chips ic-chips', style: 'margin:14px 0 4px' },
    chip(['all', 'All', firms.length]),
    chip(['list', 'In my list', listed.length]),
    chip(['wi', 'On With Intelligence, not in my list', firms.filter(onWi).length]),
    chip(['notfound', 'Not found yet', firms.filter(notFound).length])));
  // The verdicts of the firms in the list, while "In my list" (or one verdict) is selected.
  if (ICONN.filter === 'list' || ICONN.filter.indexOf('list:') === 0) {
    const byYou = listed.filter(f => verdictOf(f) === 'rejected' && iconnRep(f).m && iconnRep(f).m.verdict_source === 'manual').length;
    body.appendChild(el('div', { class: 'chips ic-chips ic-sub-chips', style: 'margin:0 0 4px 12px' },
      ...VERDICTS.map(([v, label]) => {
        const n = listed.filter(f => verdictOf(f) === v).length;
        return chip(['list:' + v, label + (v === 'rejected' && byYou ? ' (' + byYou + ' by you)' : ''), n], true);
      })));
  }
  // Checks: a small menu, not part of the main row.
  const checks = [['chk:dup', 'Duplicates', firms.filter(ICONN_DUP).length],
                  ['chk:conflict', 'Conflicts', firms.filter(f => !!f.conflicts).length],
                  ['chk:review', 'Uncertain name matches', firms.filter(f => f.bucket === 'review').length]];
  const menu = el('details', { class: 'ic-checks' }, el('summary', null, 'Checks \u25BE'),
    el('div', { class: 'chips ic-chips' }, ...checks.map(c => chip(c, true))));
  if (ICONN.filter.indexOf('chk:') === 0) menu.setAttribute('open', '');
  body.appendChild(el('div', { style: 'margin:2px 0 10px' }, menu));

  const keep = keepBy[ICONN.filter];
  // Sorting by fit keeps confirmed matches above review rows above no
  // match, whichever way it runs, so an unconfirmed candidate's high fit
  // never tops the list. Within each, scored rows come before needs-data
  // rows (whose stored number is not yet a fit), best first by default;
  // needs-data rows order by their x/3, then the stored score.
  const sortKey = (f) => {
    const fx = iconnRep(f);
    const nd = !!fx && fx.verdict === 'needs_data';
    const x = !fx || fx.fit === null ? -1 : fx.fit;
    return [nd ? 1 : 0, nd && fx.m ? critOf(fx.m).filter(Boolean).length + x / 10 : x];
  };
  const dir = ICONN.sortDir === 'asc' ? 1 : -1;
  const list = firms.filter(keep).map(f => [f, sortKey(f)]).sort(ICONN.sortBy === 'firm'
    ? (a, b) => dir * a[0].name.localeCompare(b[0].name, 'en', { sensitivity: 'base' })
    : (a, b) => (ICONN_TIER[a[0].bucket] - ICONN_TIER[b[0].bucket]) || (a[1][0] - b[1][0]) || dir * (a[1][1] - b[1][1])
                || a[0].name.localeCompare(b[0].name, 'en', { sensitivity: 'base' })).map(x => x[0]);

  const sortHead = (key, label) => {
    const on = (ICONN.sortBy || 'fit') === key;
    const arrow = on ? (ICONN.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
    return el('th', { scope: 'col', 'aria-sort': on ? (ICONN.sortDir === 'asc' ? 'ascending' : 'descending') : 'none' },
      el('button', { class: 'ic-sort', onclick: () => {
        if ((ICONN.sortBy || 'fit') === key) ICONN.sortDir = ICONN.sortDir === 'asc' ? 'desc' : 'asc';
        else { ICONN.sortBy = key; ICONN.sortDir = key === 'firm' ? 'asc' : 'desc'; }
        go('iconn');
      } }, label + arrow));
  };
  const LIMIT = 300;
  const shown = ICONN.open.all ? list : list.slice(0, LIMIT);
  // Only when this result came from a file read here that names people.
  const showPeople = !!(ICONN.people && ICONN.people.size) || firms.some(f => Array.isArray(f.people) && f.people.length);
  const table = el('table', { class: 'ic-table' + (showPeople ? ' with-ppl' : '') },
    el('thead', null, el('tr', null,
      sortHead('firm', 'Firm / allocator'),
      showPeople ? el('th', { scope: 'col' }, 'Investors') : null,
      el('th', { scope: 'col' }, 'Intelligence profile'),
      el('th', { scope: 'col' }, 'Opportunity'),
      sortHead('fit', 'Taranis fit'))),
    el('tbody', null, ...shown.map(f => iconnFirmRow(f, showPeople))));
  body.appendChild(el('div', { class: 'ic-wrap' }, respTable(table)));
  if (!list.length) body.appendChild(el('p', { class: 'ic-notes', style: 'padding:0;color:var(--ink-3)' }, 'None.'));
  if (shown.length < list.length) {
    body.appendChild(el('button', { class: 'btn btn-sm btn-quiet', style: 'margin-top:8px',
      onclick: () => { ICONN.open.all = true; go('iconn'); } }, 'Show all ' + list.length));
  }
  body.appendChild(el('p', { style: 'margin:12px 0 0;font-size:12px;color:var(--ink-3)' },
    'Taranis fit: the matched opportunity’s criteria score (the re-score where there is one), from the same row as '
    + 'the Opportunity column; for a firm in review, its top candidate’s, not confirmed. '
    + 'iConnections match: 100% exact, 95% a known alias, fuzzy spellings scored by similarity; '
    + Math.round(((run.thresholds && run.thresholds.auto) || 0.75) * 100) + '% and up is a match, '
    + Math.round(((run.thresholds && run.thresholds.review) || 0.45) * 100) + '–'
    + (Math.round(((run.thresholds && run.thresholds.auto) || 0.75) * 100) - 1) + '% needs review and is never linked on its own. '
    + 'Red rows: every opportunity behind the match is rejected.'));
  iconnWiSections(body, res);
}

// Firms taken off the list because their allocator is rejected in With
// Intelligence (schema-20), and uncertain links to a rejected allocator to
// decide. Only the I-Connections side changes: the allocator, its verdict and
// its comments stay as they are.
function iconnWiSections(body, res) {
  const hidden = res.hidden || [], check = res.to_check || [];
  const set = async (f, action, btn) => {
    if (action === 'show' && !confirm('Show ' + f.name + ' in I-Connections again? Its allocator stays rejected in With Intelligence.')) return;
    if (btn) btn.disabled = true;
    try {
      await supaRpc('console_iconn_wi_set', { p_firm_key: f.firm_key, p_action: action });
      toast(action === 'hide' ? f.name + ' is hidden from I-Connections.' : f.name + ' is back in I-Connections.');
      iconnOpenRun(ICONN.runId);
    } catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
  };
  const line = (f, buttons) => el('div', { class: 'ic-row' }, el('div', { class: 'ic-line' },
    el('span', { class: 'ic-nm' }, f.name),
    f.allocator ? el('span', { class: 'ic-rn' }, 'With Intelligence: ' + f.allocator
      + (f.wi_investor_id ? ' (id ' + f.wi_investor_id + ')' : '')) : null,
    f.rejected_at ? el('span', { class: 'ic-rn' }, (f.note || 'Rejected via With Intelligence') + ' · ' + fmtDate(f.rejected_at)) : null,
    f.matched_id ? el('button', { class: 'ic-link', onclick: () => openMandateById(f.matched_id, 'iconn') }, 'View the allocator') : null,
    ...buttons),
    f.match_detail ? el('div', { class: 'ic-rn', style: 'margin-top:4px' }, 'How it was matched: ' + f.match_detail) : null);
  if (check.length) {
    body.appendChild(el('p', { class: 'ic-sec' }, 'To check \u2014 may be rejected in With Intelligence (' + check.length + ')'));
    body.appendChild(el('p', { style: 'margin:0 0 6px;font-size:12px;color:var(--ink-3)' },
      'The allocator these firms seem to be is rejected, but the match is not certain, so they are still in the list above.'));
    for (const f of check) {
      body.appendChild(line(f, [
        el('button', { class: 'btn btn-sm btn-quiet', onclick: (e) => set(f, 'hide', e.currentTarget) }, 'Hide'),
        el('button', { class: 'btn btn-sm btn-quiet', onclick: (e) => set(f, 'show', e.currentTarget) }, 'Keep')]));
    }
  }
  if (hidden.length) {
    const box = el('details', { style: 'margin-top:22px' },
      el('summary', { class: 'ic-sec', style: 'cursor:pointer;margin:0 0 8px' },
        'Hidden \u2014 rejected via With Intelligence (' + hidden.length + ')'));
    box.appendChild(el('p', { style: 'margin:0 0 6px;font-size:12px;color:var(--ink-3)' },
      'Not in the list or the counts above. Un-rejecting the allocator brings a firm back on its own; nothing is deleted.'));
    for (const f of hidden) {
      box.appendChild(line(f, [el('button', { class: 'btn btn-sm btn-quiet', onclick: (e) => set(f, 'show', e.currentTarget) }, 'Show again')]));
    }
    body.appendChild(box);
  }
}

// Demo mode: results shaped like console_iconnections_run, made up from the
// file's own firms so the page can be tried without a database.
function demoIconnRun(rows) {
  const STATUS = ['matched', 'rejected', 'needs_data', 'uncertain', 'low'];
  const firms = rows.map((r, i) => {
    const k = i % 6;
    const f = { name: r.name, spellings: [r.name], contacts: r.contacts || 1, row_nos: r.row_nos || [r.row_no],
                bucket: 'none', match_method: null, confidence: null, matched_id: null, matched_name: null,
                matched_status: null, rejected: false, opp_ids: null, opp_rejected: 0, same_opportunity: null,
                candidates: null, conflicts: null, domain_check: null };
    if (k === 0 || k === 1 || k === 3) {
      const st = STATUS[i % STATUS.length];
      Object.assign(f, { bucket: 'matched', match_method: k === 3 ? 'alias' : 'exact', confidence: k === 3 ? 0.95 : 1,
        matched_id: 1537, matched_name: r.name, matched_status: st, opp_ids: k === 1 ? [1537, 1538] : [1537],
        opp_rejected: st === 'rejected' ? (k === 1 ? 2 : 1) : 0, rejected: st === 'rejected',
        matched_fit: st === 'rejected' ? 0.05 : ((i * 37) % 100) / 100, matched_fit_reason: 'Demo: AI note written at intake.' });
    } else if (k === 4) {
      Object.assign(f, { bucket: 'matched', match_method: 'fuzzy', confidence: 0.81, matched_id: 1537,
        matched_name: r.name + ' Partners', matched_status: 'needs_data', opp_ids: [1537], matched_fit: 0.6,
        conflicts: r.investor_type ? [{ field: 'type', file: r.investor_type, opportunity: 'Public D.B.' }] : null });
    } else if (k === 2) {
      Object.assign(f, { bucket: 'review', match_method: 'fuzzy', confidence: 0.62,
        candidates: [{ id: 1537, name: r.name + ' Group', score: 0.62, rows: 1, status: 'low', fit: 0.9,
                       fit_reason: 'Demo: AI note written at intake.' }] });
    }
    return f;
  });
  const cnt = (p) => firms.filter(p).length;
  return { run: { file_name: ICONN.file ? ICONN.file.name : 'demo.xlsx', sheet_name: ICONN.sheets ? ICONN.sheets[ICONN.sheetIdx].name : '',
                  import_no: 1, thresholds: { auto: 0.75, review: 0.45 } },
           counts: { firms: firms.length, contacts: firms.reduce((a, f) => a + f.contacts, 0),
                     matched: cnt(f => f.bucket === 'matched'), rejected: cnt(f => f.rejected), review: cnt(f => f.bucket === 'review'),
                     none: cnt(f => f.bucket === 'none'), duplicates: cnt(ICONN_DUP), conflicts: cnt(f => !!f.conflicts) },
           firms: firms };
}

/* ---- the profiles on the pipeline ---- */
const CONN_SEEN_KEY = 'taranis.profiles.seen';

// decodeURIComponent throws on a malformed escape ("j%E9r", a trailing "%"),
// and one such stored URL took down the whole Network view.
function safeDecode(s) {
  try { return decodeURIComponent(s); } catch (_) { return String(s); }
}

function liHandle(v) {
  const m = String(v || '').match(/linkedin\.com\/in\/([^/?#\s]+)/i);
  return m ? safeDecode(m[1]).toLowerCase().replace(/\/$/, '') : null;
}

function connSeen() {
  try {
    const raw = localStorage.getItem(CONN_SEEN_KEY);
    return raw ? new Set(JSON.parse(raw)) : null;
  } catch (_) { return null; }
}

function markConnSeen(handles) {
  try { localStorage.setItem(CONN_SEEN_KEY, JSON.stringify([...handles])); } catch (_) {}
  counts.network = 0; paintCounts();
}

// 10 Dec 2026: the Network list itself is built by networkPeople (people on the opportunities); this badge still counts
// contact-book and alert profiles not seen yet. Opening Network marks every listed person and contact-book profile seen.
async function newConnectionCount() {
  try {
    const seen = connSeen();
    if (!seen) return 0;
    // The same complete, paged reads as connectionFeed, so the count and the list agree (6 Dec 2026).
    const [people, mandates] = await Promise.all([
      readAllRows('contacts', 'select=linkedin_url&linkedin_url=not.is.null&order=id.asc', 'contacts.list', {}, 50000),
      readAllRows('wi_mandates', 'select=linkedin_url&linkedin_url=not.is.null&' + NOT_PENDING + '&order=id.asc', 'wi.mandates.list', {}, 20000)
    ]);
    const fresh = new Set();
    for (const r of [...(people || []), ...(mandates || [])]) {
      const h = liHandle(r.linkedin_url);
      if (h && !seen.has(h)) fresh.add(h);
    }
    return fresh.size;
  } catch (_) { return 0; }
}

/* ------------------------------------------------------------- demo data */

function demoResponse(action) {
  const wait = (v) => new Promise(r => setTimeout(() => r(v), 260));
  const D = {
    'today.counts': { unread: 3, pending_reviews: 2 },
    'today.feed': { items: [
      { kind: 'review', source: 'WI', title: 'Two opportunities need a decision',
        subtitle: 'Screened overnight, neither clean enough to publish on its own',
        at: Date.now() - 3.2e6, fields: [{ label: 'highest', value: 'Brightline Wealth Advisors — 0.71' }], review_id: 'wi-482' },
      { kind: 'matched', source: 'WI', title: 'Published to the team automatically',
        subtitle: 'Kingsgate Asset Management — UK MFO, equity L/S, open to emerging managers',
        at: Date.now() - 7.4e6, fields: [{ label: 'score', value: '0.86' }, { label: 'ticket', value: '1,000,000' }] },
      { kind: 'followup', source: 'CRM', title: 'Four people are waiting on a reply',
        subtitle: 'Oldest has been sitting eleven days', at: Date.now() - 1.1e7,
        fields: [{ label: 'oldest', value: 'Morgan Kerr — 11 days' }] }
    ] },
    'wi.reviews.pending': { rows: [
      { review_id: 'wi-482-m1x', contact_name: 'Brightline Wealth Advisors', company: 'Brightline Wealth Advisors LLC',
        investor_country: 'US', investor_type: 'wealth manager', ticket_min_usd: '500000',
        fit_score: '0.71', fit_reason: 'US wealth manager, eligible strategy, emerging-manager appetite not stated' },
      { review_id: 'wi-486-k2p', contact_name: 'Cedar Grove family office', company: '—',
        investor_country: 'GB', investor_type: 'single family office', ticket_min_usd: '',
        fit_score: '0.63', fit_reason: 'Ticket and AUM not stated in the alert' }
    ] },
    'contacts.search': { rows: [
      { name: 'Morgan Kerr', company: 'Lakeview Wealth Management', city: 'Geneva', country: 'CH',
        email: 'm.kerr@example.ch', knows_us: 'yes', category: 'wealth manager',
        last_interaction: Date.now() - 9.5e8, next_step: 'Send the July TMS and ask for 20 minutes',
        last_contact_note: 'He asked for the track record net of fees' },
      { name: 'Sophie Ravel', company: 'Rivelle & Cie', city: 'Geneva', country: 'CH',
        email: 's.ravel@example.ch', knows_us: 'vaguely', category: 'EAM',
        last_interaction: Date.now() - 1.6e9, next_step: 'Re-introduce via Jordan',
        last_contact_note: 'Intro forwarded, no reply' },
      { name: 'Daniel Okafor', company: 'Kingsgate', city: 'London', country: 'GB',
        email: 'd.okafor@example.co.uk', knows_us: 'no', category: 'MFO',
        last_interaction: null, next_step: 'First approach', last_contact_note: '' }
    ] },
    'wi.mandates.list': { rows: [
      { id: 482, investor_name: 'Brightline Wealth Advisors', organization_name: 'Brightline Wealth Advisors LLC',
        investor_country: 'US', investor_city: 'New York', investor_type: 'wealth manager',
        strategies: '["equity_long_short"]', ticket_min_usd: '500000', qualification: 'uncertain',
        fit_score: '0.71', fit_reason: 'Eligible on strategy and domicile; appetite not stated',
        missing_hard_fields: '["emerging_managers"]', linkedin_url: '' },
      { id: 479, investor_name: 'Kingsgate Asset Management', organization_name: 'Kingsgate',
        investor_country: 'GB', investor_city: 'London', investor_type: 'multi family office',
        strategies: '["equity_long_short"]', ticket_min_usd: '1000000', qualification: 'matched',
        fit_score: '0.86', fit_reason: 'UK MFO, equity L/S, open to emerging managers',
        missing_hard_fields: '[]', linkedin_url: 'https://www.linkedin.com/in/example' },
      { id: 474, investor_name: 'Northbridge Infrastructure', organization_name: '',
        investor_country: 'CA', investor_city: '', investor_type: 'infrastructure',
        strategies: '[]', ticket_min_usd: '', qualification: 'rejected', fit_score: '0.12',
        fit_reason: 'Outside GB/CH/US and ineligible type', missing_hard_fields: '[]', linkedin_url: '' }
    ] },
    'docs.list': { rows: [
      { doc_key: 'tms', title: 'Taranis Market Sentiment', version_label: 'v14', month_label: 'Jul 2026',
        public_url: 'https://example.com/tms-jul.pdf', is_current: true, added_on: Date.now() - 1.2e9 },
      { doc_key: 'gdn', title: 'GDN monthly report', version_label: 'v9', month_label: 'Jun 2026',
        public_url: 'https://example.com/gdn-jun.pdf', is_current: false, added_on: Date.now() - 4e9 },
      { doc_key: 'tms', title: 'Taranis Market Sentiment', version_label: 'v13', month_label: 'Jun 2026',
        public_url: 'https://example.com/tms-jun.pdf', is_current: false, added_on: Date.now() - 4.1e9 }
    ] },
    'li.search': { rows: [
      { full_name: 'Morgan Kerr', profile_url: 'https://www.linkedin.com/in/example', match: 'exact' }
    ] },
    'emails.search': { rows: [
      { id: 1, received_at: Date.now() - 9.5e8, subject: 'Re: track record net of fees',
        summary: 'He asked for the numbers after all charges before taking it further.',
        intent: 'request', direction: 'inbound', side: 'client', counterparty_name: 'Morgan Kerr',
        person_company: 'Lakeview Wealth Management', requires_action: true, replied: false,
        has_attachments: false, embedding_ready: true },
      { id: 2, received_at: Date.now() - 1.1e9, subject: 'July TMS',
        summary: 'Sent the monthly note and offered a call in the week of the 24th.',
        intent: 'share', direction: 'outbound', side: 'client', counterparty_name: 'Sophie Ravel',
        person_company: 'Rivelle & Cie', requires_action: false, replied: true,
        has_attachments: true, embedding_ready: true },
      { id: 3, received_at: Date.now() - 2.2e9, subject: 'Desk notes',
        summary: 'Internal handover before the Geneva trip.', intent: 'internal',
        direction: 'inbound', side: 'internal', counterparty_name: 'Console Admin',
        person_company: 'Taranis', requires_action: false, replied: false,
        has_attachments: false, embedding_ready: false }
    ] },
    'li.mutual': { rows: [
      { full_name: 'Morgan Kerr', profile_url: 'https://www.linkedin.com/in/example',
        mutual_to: ['Console Admin'], mutual_count: 1, in_contact_book: true, last_synced: Date.now() - 8.6e7 }
    ] },
    // 10 Dec 2026: sample data for the Network people list (networkPeople): the synced connection list and the contact
    // book's LinkedIn profiles. Made-up names only.
    'linkedin.mutual': { rows: [
      { slug: 'sample-advisor-1a2b', full_name: 'Sample Advisor', profile_url: 'https://www.linkedin.com/in/sample-advisor-1a2b',
        mutual_to: ['Sample Colleague', 'Second Colleague'], mutual_count: 2 }
    ] },
    'contacts.list': { rows: [
      { id: 9001, name: 'Sample Advisor', company: 'Brightline Wealth Advisors', title: 'Head of Manager Research',
        email: 'advisor@example.com', linkedin_url: 'https://www.linkedin.com/in/sample-advisor-1a2b' },
      { id: 9002, name: 'Unlinked Contact', company: 'Firm Without An Opportunity', title: 'Analyst',
        linkedin_url: 'https://www.linkedin.com/in/unlinked-contact' }
    ] },
    'search.suggest': { suggestions: [
      { name: 'Rivelle & Cie', kind: 'mandate,contact', count: 3 },
      { name: 'Summit Ridge Asset Management', kind: 'mandate', count: 1 },
      { name: 'Lakeview Wealth Management', kind: 'contact', count: 2 },
      { name: 'Eastbrook University (EBU)', kind: 'mandate,allocator', count: 3 }
    ] },
    'search.company': { name: 'Rivelle & Cie',
      mandates: [
        { id: 0, investor_name: 'Rivelle & Cie', organization_name: 'Rivelle & Cie', investor_country: 'CH',
          alert_date: '2026-08-19', new_qualification: 'matched', match: 'exact', is_tech_investor: null,
          open_to_emerging_markets: null, intention_summary: 'Eyes L/S and global macro for a $1.7bn fund of hedge funds.' },
        { id: 0, investor_name: 'Summit Ridge Asset Management (SRAM)', organization_name: 'Summit Ridge Asset Management (SRAM)',
          investor_country: 'CH', alert_date: '2026-08-19', new_qualification: 'matched', match: 'partial',
          intention_summary: 'Looking at long/short equity and global macro managers.' }
      ],
      // 10 Dec 2026: one allocator from the enriched file (the sample Allocators' id 2), so Search's "Allocator file"
      // section and its Open action can be tried in the sample console.
      allocators: [
        { id: 2, name: 'Sample Family Office', wi_id: null, wi_url: 'https://platform.withintelligence.com/explore/investors/2',
          tier: 2, tier_label: 'Tech', fit_status: 'Tech', tech: 'Yes', emerging: 'Not stated', match: 'partial',
          intention: 'Sample Family Office: Tech / AI angle present.',
          iconn_url: 'https://app.iconnections.io/list/external/allocators/2', preqin_url: null }
      ],
      contacts: [
        { name: 'Sophie Ravel', title: 'Head of Manager Selection', company: 'Rivelle & Cie', city: 'Geneva',
          country: 'CH', email: 's.ravel@example.ch', last_contact_at: Date.now() - 1.1e9, match: 'exact' }
      ],
      documents: [],
      network: [
        { full_name: 'Sophie Ravel', profile_url: 'https://www.linkedin.com/in/example', via: 'contact',
          mutual_to: ['Console Admin'], mutual_count: 1 }
      ] },
    // 17 Dec 2026: an investor Matched through the allocator file whose With Intelligence alerts are staff news, rejected
    // automatically as items (one alert stored four times, one twice: the RPC returns one row each, source_count copies).
    'search.company.eastbrook': { name: 'Eastbrook University (EBU)',
      mandates: [
        { id: 90627, investor_name: 'Eastbrook University (EBU)', organization_name: 'Eastbrook University (EBU)', investor_type: 'Endowment',
          investor_country: 'US', investor_tag: null, alert_type: 'Intention', alert_date: '2026-09-23', qualification: 'rejected',
          new_qualification: 'rejected', new_fit_score: 0, verdict_source: null, validation_status: null, hf_evidence: 'unconfirmed',
          hard_fail_reasons: ['Asset class excludes hedge funds'], evidence: { wi_investor_id: '9005' }, match: 'exact', source_count: 2,
          intention_summary: 'Eastbrook CIO to depart for nonprofit foundation', view_investor_url: 'https://platform.withintelligence.com/explore/investors/5' },
        { id: 90912, investor_name: 'Eastbrook University (EBU)', organization_name: 'Eastbrook University (EBU)', investor_type: 'Endowment',
          investor_country: 'US', investor_tag: 'People', alert_type: 'Intention', alert_date: '2026-08-26', qualification: 'rejected',
          new_qualification: 'rejected', new_fit_score: 0, verdict_source: null, validation_status: null, hf_evidence: 'unconfirmed',
          hard_fail_reasons: ['Asset class excludes hedge funds'], evidence: { wi_investor_id: '9005' }, match: 'exact', source_count: 4,
          intention_summary: 'Eastbrook University adds two investment associates', view_investor_url: 'https://platform.withintelligence.com/explore/investors/5' }
      ],
      allocators: [
        { id: 5, name: 'Eastbrook University', wi_id: '9005', wi_url: 'https://platform.withintelligence.com/explore/investors/5', tier: 1,
          tier_label: 'Strong', fit_status: 'Strong', tech: 'Yes', emerging: 'Yes', match: 'partial',
          intention: 'Eastbrook University: Equity / long-short in scope; Tech / AI angle present; Open to emerging managers.' }
      ],
      contacts: [], documents: [], network: [] },
    'zoom.upcoming': { rows: [] },
    'crm.email.draft': { draft_id: 'drf-9931', contact_name: 'Morgan Kerr', to_addr: 'm.kerr@example.ch',
      subject: 'July TMS, and twenty minutes if you have them',
      body: 'Morgan,\n\nJuly\u2019s Taranis Market Sentiment is attached. The section on positioning into the\nAugust roll is the part I think answers your question about the track record net\nof fees \u2014 the numbers there are after all charges.\n\nWould twenty minutes in the week of the 24th suit you?\n\nJordan' },
    'assistant.ask': { sources: ['contacts', 'crm_emails'], answer:
      'Three people in Geneva know us, and one of them is worth calling this morning.\n\n' +
      '\u25CF <b>Morgan Kerr</b> \u2014 Lakeview Wealth Management\n' +
      '     Last email 11 days ago. He asked for the track record net of fees and you have not\n' +
      '     sent it. July\u2019s TMS answers him directly.\n\n' +
      '\u25CF <b>Sophie Ravel</b> \u2014 Rivelle & Cie\n' +
      '     Only knows us vaguely. Jordan\u2019s introduction went out in March and never landed.\n\n' +
      'This is a sample answer. Connect the gateway and it queries the real book.' }
  };
  return wait(D[action] || { ok: true, rows: [], items: [] });
}

/* ---------------------------------------------------------------- launch */

function start() {
  $('gate').style.display = 'none';
  $('app').className = 'on';
  $('who').textContent = DEMO ? 'Sample data' : (session.email || 'Signed in');
  buildNav();
  // Sample data: the invented placeholder rules, at once. Signed in: the private rules are read now; the first view
  // shows stored verdicts until they arrive and is drawn again with the full rule when they do (or with the
  // "matching degraded" banner when the read fails).
  if (DEMO) loadMatchRules();
  go('opps');
  mountRefresh();
  if (!DEMO) {
    loadMatchRules().then(() => { try { if (session && RENDER[current]) go(current); } catch (_) {} }, () => {});
    poll();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(poll, Math.max(60, CFG.pollSeconds) * 1000);
    // Added once per page, not once per sign-in (each sign-in added another,
    // and polls multiplied).
    if (!start.listening) {
      start.listening = true;
      document.addEventListener('visibilitychange', () => { if (!document.hidden && session && !DEMO) poll(); });
      // A click on a system notification (sw.js) for an open Taranis window: open that answer here.
      if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => {
        if (e.data && e.data.type === 'grok-open' && /^\d+$/.test(String(e.data.id))) openGrokAnswer(e.data.id);
      });
    }
    // Opened from a system notification when no Taranis window was open (sw.js opens ./?grok=<id>).
    const gid = new URLSearchParams(location.search).get('grok');
    if (gid && /^\d+$/.test(gid)) {
      try { history.replaceState(null, '', location.pathname + location.hash); } catch (_) {}
      setTimeout(() => openGrokAnswer(gid), 600);
    }
  } else {
    counts.today = 3; counts.approvals = 2; paintCounts();
  }
}

async function doSignIn() {
  const email = $('gate-email').value.trim();
  const pass  = $('gate-pass').value;
  if (!email || !pass) return toast('Enter your email and password.', true);
  if (!CFG.supabaseUrl) {
    $('gate-note').textContent =
      'No Supabase project connected yet. Open the sample data below, or set TARANIS_CONFIG in config.js.';
    return;
  }
  const b = $('gate-go'); b.disabled = true; b.textContent = 'Signing in…';
  try {
    setKeepSignedIn(!!(keepBox && keepBox.checked));
    saveSession(await signInWithPassword(email, pass));
    $('gate-pass').value = '';
    $('gate-note').textContent = 'Only addresses on the allow list can sign in.';
    start();
  } catch (e) {
    $('gate-note').textContent = e.message;
  } finally { b.disabled = false; b.textContent = 'Sign in'; }
}

const keepBox = el('input', { type: 'checkbox', id: 'gate-keep' });
keepBox.checked = keepSignedIn()
  || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const keepRow = el('p', { class: 'gate-note',
  style: 'display:flex;gap:8px;align-items:center;justify-content:center;margin-top:10px' },
  keepBox, el('label', { for: 'gate-keep', style: 'cursor:pointer' }, 'Keep me signed in on this device'));
const goBtn = $('gate-go');
if (goBtn && goBtn.parentElement) goBtn.parentElement.insertBefore(keepRow, goBtn.nextSibling);

$('gate-go').addEventListener('click', doSignIn);
$('gate-email').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('gate-pass').focus(); });
$('gate-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSignIn(); });

$('gate-demo').addEventListener('click', () => { DEMO = true; session = { email: 'sample' }; start(); });
$('signout').addEventListener('click', signOut);

/* ------------------------------------------------------ update watching */

async function deployedBuild() {
  try {
    const r = await fetch('./build.txt?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return null;
    return (await r.text()).trim();
  } catch (_) { return null; }
}

function offerUpdate() {
  if ($('updbar')) return;
  const bar = el('div', {
    id: 'updbar', class: 'banner',
    style: 'position:fixed;top:0;left:0;right:0;z-index:99;margin:0;border-radius:0;'
         + 'display:flex;align-items:center;gap:12px;justify-content:center'
  },
    el('b', null, 'A newer version of the console is ready.'),
    el('button', { class: 'btn btn-sm', onclick: () => location.reload() }, 'Load it'));
  document.body.insertBefore(bar, document.body.firstChild);
}

async function watchForUpdates() {
  if (!CFG.build) return;
  const check = async () => {
    const b = await deployedBuild();
    if (b && b !== CFG.build) offerUpdate();
  };
  await check();
  setInterval(check, 5 * 60 * 1000);
}

/* ------------------------------------------------------------ installing */

let installPrompt = null;

function isStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || window.navigator.standalone === true;
}

function isiOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function showInstallBar() {
  if ($('installbar') || isStandalone()) return;
  const bar = el('div', {
    id: 'installbar',
    style: 'position:fixed;left:12px;right:12px;bottom:12px;z-index:120;max-width:520px;margin:0 auto;'
         + 'background:#0E1113;color:#DCE9EC;border:1px solid rgba(87,192,214,.3);border-radius:10px;'
         + 'padding:13px 15px;display:flex;gap:12px;align-items:center;'
         + 'box-shadow:0 14px 34px -14px rgba(0,0,0,.6)'
  });
  bar.appendChild(el('div', { style: 'flex:1;font-size:13.5px;line-height:1.45' },
    el('b', { style: 'display:block;font-size:14px;margin-bottom:2px' }, 'Put Taranis on your home screen'),
    installPrompt
      ? 'Opens without a browser bar, like an app.'
      : (isiOS()
          ? 'Tap the Share button below, then "Add to Home Screen".'
          : 'Open your browser menu and choose "Install app".')));

  if (installPrompt) {
    bar.appendChild(el('button', { class: 'btn btn-sm', style: 'flex:none', onclick: async () => {
      const p = installPrompt; installPrompt = null;
      bar.remove();
      try { p.prompt(); await p.userChoice; } catch (_) {}
    } }, 'Install'));
  }
  bar.appendChild(el('button', {
    class: 'btn btn-sm btn-quiet',
    style: 'flex:none;background:transparent;color:#8FB6C0;border-color:rgba(87,192,214,.3)',
    onclick: () => { bar.remove(); try { localStorage.setItem('taranis.noinstall', '1'); } catch (_) {} }
  }, 'Not now'));

  document.body.appendChild(bar);
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (!isStandalone()) setTimeout(showInstallBar, 1500);
});

(function offerOniOS() {
  if (!isiOS() || isStandalone()) return;
  let dismissed = null;
  try { dismissed = localStorage.getItem('taranis.noinstall'); } catch (_) {}
  if (!dismissed) setTimeout(showInstallBar, 2500);
})();

watchForUpdates();

(async function boot() {
  // A token in the URL (an e-mailed sign-in link) is checked with the server
  // like a stored one before anything opens, and the address shown is the
  // one the server confirms, not what the token says about itself.
  const t = readTokenFromUrl();
  if (t && t.token) saveSession({ token: t.token, refresh: t.refresh, email: t.email, expires: t.expires });
  const s = loadSession();
  if (!s || !s.token) return;
  session = s;
  // Only the server saying no ends the sign-in. Offline (an installed app
  // opened on a plane, a Wi-Fi blip) keeps it: the console opens and each
  // view says it could not load until the network is back.
  let verdict = 'ok';
  try {
    await ensureToken();
    const r = await fetch(CFG.supabaseUrl + '/auth/v1/user', {
      headers: { apikey: CFG.supabaseAnonKey, Authorization: 'Bearer ' + session.token }
    });
    if (r.status === 401 || r.status === 403) verdict = 'refused';
    else if (r.ok) {
      const u = await r.json().catch(() => null);
      if (u && u.email && u.email !== session.email) saveSession(Object.assign({}, session, { email: u.email }));
    }
  } catch (_) {
    if (!session) verdict = 'refused';   // ensureToken signed out: the refresh was refused
  }
  if (verdict === 'refused') signOut(); else start();
})();
