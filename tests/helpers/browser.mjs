/* Browser for the UI tests (1 Dec 2026). Playwright is a dev dependency, so `npm install` brings it and the
   browser tests run by default instead of being skipped. The browser itself: Playwright's own Chromium if it
   has been downloaded (`npx playwright install chromium`), otherwise the Chrome or Edge already on the machine.
   The tests are skipped only when neither Playwright nor any of these browsers is available.

   Pages are opened with bypassCSP: the console's Content Security Policy forbids eval, and Playwright's
   in-page polling (waitForFunction on a condition that is not yet true) is built on it. Test-only; the app's
   policy is unchanged. */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

let chromium = null;
try { ({ chromium } = require('playwright')); } catch (_) { chromium = null; }

export async function launchBrowser() {
  if (!chromium) return null;
  for (const opts of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try { return await chromium.launch(opts); } catch (_) { /* try the next one */ }
  }
  return null;
}

// Resolved once at import, so a test file can decide to skip before it starts.
export const browserAvailable = await (async () => {
  const b = await launchBrowser();
  if (b) { await b.close(); return true; }
  return false;
})();

export const PAGE_OPTIONS = { bypassCSP: true };
