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
  }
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
  // another tab changed the theme
  window.addEventListener('storage', function (e) { if (e.key === KEY) { mode = read(); applyAll(); } });

  if (mode !== 'system') document.documentElement.setAttribute('data-theme', mode);   // before the first paint
  document.addEventListener('DOMContentLoaded', function () { applyAll(); watch(); mount(); });
  window.TaranisTheme = { get: function () { return mode; }, set: set, apply: applyAll };
})();
