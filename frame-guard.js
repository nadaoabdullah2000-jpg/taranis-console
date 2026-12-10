/* Anti-clickjacking for GitHub Pages (9 Dec 2026).
   The real protection is the HTTP response header `Content-Security-Policy: frame-ancestors 'none'` (or
   `X-Frame-Options: DENY`). Browsers ignore frame-ancestors in a <meta> CSP, and GitHub Pages cannot set custom
   response headers, so the console cannot send it. This script is the fallback: loaded first in <head>, before any
   content is drawn, it hides the page when it is shown inside a frame of another page and tries to take the window
   over (top.location). A sandboxed frame that blocks the navigation still only shows an empty page.
   If the console ever moves to a host that can set headers, add the header there; keep this as a second layer. */
(function () {
  var framed;
  try { framed = window.top !== window.self; } catch (_) { framed = true; }
  if (!framed) return;
  document.documentElement.style.display = 'none';
  try { window.top.location = window.self.location.href; } catch (_) { /* cross-origin parent refused: stay hidden */ }
})();
