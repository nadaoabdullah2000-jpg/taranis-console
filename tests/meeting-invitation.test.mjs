/* Run with: npm test
   The suggested meeting invitation (8 Dec 2026): meetingInvitation, inviteGreeting and firstNameOf in meeting-time.js.
   The draft greets the recipient by first name (formal greeting when there is no personal name), carries every
   detail from the form and the issued link, follows the chosen language, and never shows a blank, "undefined",
   "null" or "Invalid Date". */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { firstNameOf, inviteGreeting, meetingInvitation, zonedTimeToUtc } = require('../meeting-time.js');

test('first names from contact names, addresses and full names', () => {
  const cases = {
    'Jane Smith': 'Jane', 'Dr Jane Smith': 'Jane', 'Prof. Ahmed El-Sayed': 'Ahmed', 'Smith, Jane': 'Jane',
    'JANE SMITH': 'Jane', 'María-José García': 'María-José', 'jean-luc.picard@example.com': 'Jean-Luc',
    'Jane Smith <jane@example.com>': 'Jane',
    // no personal name to use: the formal greeting instead
    'Pictet Asset Management': '', 'info@example.org': '', 'jsmith@example.com': '', 'J. Smith': '', '': '', '   ': ''
  };
  for (const [name, want] of Object.entries(cases)) assert.equal(firstNameOf(name), want, JSON.stringify(name));
  assert.equal(firstNameOf(undefined), '');
  assert.equal(firstNameOf(null), '');
});

test('greeting by language', () => {
  assert.equal(inviteGreeting('en', 'Jane Smith'), 'Dear Jane,');
  assert.equal(inviteGreeting('en', 'info@example.org'), 'Dear Sir or Madam,');
  assert.equal(inviteGreeting('fr', 'Marc Dupont'), 'Bonjour Marc,');
  assert.equal(inviteGreeting('fr', ''), 'Madame, Monsieur,');
  assert.equal(inviteGreeting('xx', 'Jane Smith'), 'Dear Jane,', 'an unknown language falls back to English');
});

test('English invitation: structure and the real values', () => {
  const start = zonedTimeToUtc('2026-12-16T14:00', 'Europe/Zurich');
  const r = meetingInvitation({ lang: 'en', name: 'Jane Smith', title: 'TMS review with Pictet', startUtc: start,
    tz: 'Europe/Zurich', minutes: 30, platform: 'Zoom', url: 'https://zoom.us/j/123', passcode: 'abc' });
  assert.equal(r.subject, 'Meeting invitation: TMS review with Pictet');
  assert.equal(r.body, [
    'Dear Jane,', '', 'I hope you are doing well.', '',
    'I would be pleased to arrange a meeting with you to discuss TMS review with Pictet.', '',
    'Please find the meeting details below:', '',
    'Meeting: TMS review with Pictet',
    'Date: Wednesday, 16 December 2026',
    'Time: 14:00 Geneva time (Europe/Zurich, UTC+01:00)',
    'Duration: 30 minutes',
    'Platform: Zoom',
    'Meeting Link: https://zoom.us/j/123',
    'Passcode: abc', '',
    'I look forward to speaking with you.', '', 'Best regards,', 'Taranis Team'].join('\n'));
});

test('the date and time are the meeting zone’s, including across midnight and summer time', () => {
  // 23:30 on 30 June in New York is already 1 July in UTC; the email must still say 30 June, 23:30, UTC-04:00.
  const start = zonedTimeToUtc('2026-06-30T23:30', 'America/New_York');
  const r = meetingInvitation({ lang: 'en', name: 'Jane Smith', title: 'Call', startUtc: start, tz: 'America/New_York', minutes: 45, platform: 'Microsoft Teams', url: 'https://t.example/x' });
  assert.match(r.body, /\nDate: Tuesday, 30 June 2026\n/);
  assert.match(r.body, /\nTime: 23:30 \(America\/New_York, UTC-04:00\)\n/);
  assert.match(r.body, /\nDuration: 45 minutes\n/);
});

test('French invitation', () => {
  const start = zonedTimeToUtc('2026-12-16T14:00', 'Europe/London');
  const r = meetingInvitation({ lang: 'fr', name: 'Marc Dupont', title: 'Revue TMS', startUtc: start, tz: 'Europe/London', minutes: 60, platform: 'Google Meet', url: 'https://meet.google.com/abc' });
  assert.equal(r.subject, 'Invitation à une réunion : Revue TMS');
  const lines = r.body.split('\n');
  assert.equal(lines[0], 'Bonjour Marc,');
  assert.ok(lines.includes('Date : mercredi 16 décembre 2026'), r.body);
  assert.ok(lines.includes('Heure : 14:00, heure de Londres (Europe/London, UTC+00:00)'), r.body);
  assert.ok(lines.includes('Durée : 60 minutes'));
  assert.ok(lines.includes('Lien de la réunion : https://meet.google.com/abc'));
  assert.equal(lines.at(-1), 'L’équipe Taranis');
});

test('missing or invalid details are left out, never shown as placeholders', () => {
  for (const o of [
    { lang: 'en', title: 'X', startUtc: 'not a date', tz: null, minutes: NaN, platform: undefined, url: null, passcode: undefined },
    { lang: 'en', title: '', startUtc: '', minutes: 0 },
    { lang: 'fr', name: null, title: undefined, startUtc: undefined, minutes: -5, url: '' }
  ]) {
    const r = meetingInvitation(o);
    for (const bad of ['undefined', 'null', 'NaN', 'Invalid', '[', ']']) {
      assert.ok(!r.body.includes(bad) && !r.subject.includes(bad), JSON.stringify(o) + ' → "' + bad + '" in\n' + r.body);
    }
    assert.ok(!/^(Date|Time|Duration|Platform|Meeting Link|Passcode|Heure|Durée|Plateforme)\b/m.test(r.body), r.body);
  }
});
