/* Taranis console: light / dark / system theme selector (16 Dec 2026).
   The styles follow the system through "@media (prefers-color-scheme: dark)" blocks (index.html and the styles each module
   injects). When a person picks Light or Dark, every such block is switched on or off by rewriting its media condition, and
   <html data-theme="light|dark"> is set for the rules written as :root[data-theme=...]. "System" restores the originals.
   The choice is kept in this browser only (localStorage "taranis-theme"). Loaded in <head>, before the page draws. */
(function () {
  'use strict';
  var KEY = 'taranis-theme', MODES = ['system', 'light', 'dark'];
  var DARK = /\(\s*prefers-color-scheme\s*:\s*dark\s*\)/i, LIGHT = /\(\s*prefers-color-scheme\s*:\s*light\s*\)/i;
  var ON = '(min-width: 0px)', OFF = '(max-width: -1px)';
  var orig = new WeakMap();          // CSSMediaRule -> its original media text
  function read() { try { var v = localStorage.getItem(KEY); return MODES.indexOf(v) >= 0 ? v : 'system'; } catch (e) { return 'system'; } }
  var mode = read();

  function fixRules(rules) {
    for (var i = 0; rules && i < rules.length; i++) {
      var r = rules[i];
      if (r.media && r.cssRules && typeof r.media.mediaText === 'string') {
        if (!orig.has(r)) { if (!DARK.test(r.media.mediaText) && !LIGHT.test(r.media.mediaText)) { fixRules(r.cssRules); continue; } orig.set(r, r.media.mediaText); }
        var t = orig.get(r);
        if (mode !== 'system') t = t.replace(DARK, mode === 'dark' ? ON : OFF).replace(LIGHT, mode === 'light' ? ON : OFF);
        if (r.media.mediaText !== t) try { r.media.mediaText = t; } catch (e) { /* leave the rule as it is */ }
        fixRules(r.cssRules);
      } else if (r.cssRules) fixRules(r.cssRules);
    }
  }
  function applyAll() {
    var root = document.documentElement;
    if (mode === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', mode);
    root.style.colorScheme = mode === 'system' ? '' : mode;
    for (var i = 0; i < document.styleSheets.length; i++) { var s = document.styleSheets[i]; try { fixRules(s.cssRules); } catch (e) { /* a cross-origin sheet (fonts): no colour rules */ } }
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length && mode !== 'system') metas[metas.length - 1].setAttribute('content', mode === 'dark' ? '#0E1113' : '#00657B');
    var sel = document.getElementById('theme-select'); if (sel && sel.value !== mode) sel.value = mode;
    paintToggle();
  }
  // the theme on screen: the choice, or the system's when the choice is System
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function shown() { return mode !== 'system' ? mode : (mq && mq.matches ? 'dark' : 'light'); }
  function set(m) { if (MODES.indexOf(m) < 0) return; mode = m; try { localStorage.setItem(KEY, m); } catch (e) { /* private mode */ } applyAll(); }

  // styles added later (each Peers module injects its own <style>): fix them as they arrive
  function watch() {
    if (typeof MutationObserver !== 'function') return;
    var pending = false;
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) {
        var n = list[i].addedNodes[j];
        if (n.nodeName === 'STYLE' || n.nodeName === 'LINK') { if (!pending) { pending = true; Promise.resolve().then(function () { pending = false; applyAll(); }); } return; }
      }
    }).observe(document.head, { childList: true });
  }
  // the selector, at the foot of the navigation (next to Sign out)
  function mount() {
    var foot = document.querySelector('nav .navfoot');
    if (!foot || document.getElementById('theme-select')) return;
    var wrap = document.createElement('label'); wrap.className = 'theme-pick';
    var txt = document.createElement('span'); txt.textContent = 'Theme';
    var sel = document.createElement('select'); sel.id = 'theme-select'; sel.setAttribute('aria-label', 'Colour theme');
    [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
    sel.value = mode;
    sel.addEventListener('change', function () { set(sel.value); });
    wrap.appendChild(txt); wrap.appendChild(sel); foot.appendChild(wrap);
  }
  /* 16 Dec 2026: a one-click light / dark switch in the page header (top right, on every page, desktop and phone). It flips
     the theme on screen to the other one and keeps that as the choice; System stays in the selector in the navigation. */
  var ICON = { moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
    sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42' };
  function paintToggle() {
    var btn = document.getElementById('theme-toggle'); if (!btn) return;
    var dark = shown() === 'dark', label = dark ? 'Switch to light mode' : 'Switch to dark mode';
    btn.setAttribute('aria-label', label); btn.title = label; btn.setAttribute('data-shown', dark ? 'dark' : 'light');
    var p = btn.querySelector('path'); if (p) p.setAttribute('d', dark ? ICON.sun : ICON.moon);   // the icon of the theme a click gives
  }
  function mountToggle() {
    var head = document.querySelector('main .head'); if (!head || document.getElementById('theme-toggle')) return;
    var NS = 'http://www.w3.org/2000/svg';
    var btn = document.createElement('button'); btn.id = 'theme-toggle'; btn.type = 'button'; btn.className = 'theme-toggle';
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '18'); svg.setAttribute('height', '18');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    svg.appendChild(document.createElementNS(NS, 'path')); btn.appendChild(svg);
    btn.addEventListener('click', function () { set(shown() === 'dark' ? 'light' : 'dark'); });
    head.appendChild(btn); paintToggle();
  }
  // another tab changed the theme
  window.addEventListener('storage', function (e) { if (e.key === KEY) { mode = read(); applyAll(); } });
  // the system switched between light and dark: on System the page follows by itself; the switch's icon follows too
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', paintToggle); else if (mq.addListener) mq.addListener(paintToggle); }

  if (mode !== 'system') document.documentElement.setAttribute('data-theme', mode);   // before the first paint
  /* Before the first paint, also for the colours: while the page is read, the styles are fixed as they arrive and when <body>
     starts (index.html's <style> is complete by then). Mutation callbacks run before the browser can draw. */
  if (mode !== 'system' && typeof MutationObserver === 'function') {
    var early = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) {
        var n = list[i].addedNodes[j].nodeName;
        if (n === 'STYLE' || n === 'LINK' || n === 'BODY') { applyAll(); return; }
      }
    });
    early.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', function () { early.disconnect(); });
  }
  document.addEventListener('DOMContentLoaded', function () { applyAll(); watch(); mount(); mountToggle(); });
  window.TaranisTheme = { get: function () { return mode; }, set: set, apply: applyAll };
})();
