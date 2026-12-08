/* =========================================================================
   Taranis Console — meeting time zones
   -------------------------------------------------------------------------
   Everything that turns "12:00 in the zone picked on the form" into the
   instant a platform books. Kept apart from app.js so it can be tested on its
   own (tests/meeting-time.test.js) without a browser.

   Loaded as a plain script before app.js, so its functions are globals there.
   Under Node it is also a CommonJS module.
   ========================================================================= */

/* The zones Zoom accepts in its `timezone` field, with the labels Zoom uses
   for them. Transcribed from Zoom's API reference ("Abbreviation lists ›
   Timezones"). Order is Zoom's own, which runs roughly west to east.
   A value outside this list is not something Zoom will honour, so the form
   offers nothing else. */
const ZOOM_TIMEZONES = [
  ['Pacific/Midway', 'Midway Island, Samoa'],
  ['Pacific/Pago_Pago', 'Pago Pago'],
  ['Pacific/Honolulu', 'Hawaii'],
  ['America/Anchorage', 'Alaska'],
  ['America/Juneau', 'Juneau'],
  ['America/Vancouver', 'Vancouver'],
  ['America/Los_Angeles', 'Pacific Time (US and Canada)'],
  ['America/Tijuana', 'Tijuana'],
  ['America/Phoenix', 'Arizona'],
  ['America/Edmonton', 'Edmonton'],
  ['America/Denver', 'Mountain Time (US and Canada)'],
  ['America/Mazatlan', 'Mazatlan'],
  ['America/Regina', 'Saskatchewan'],
  ['America/Guatemala', 'Guatemala'],
  ['America/El_Salvador', 'El Salvador'],
  ['America/Managua', 'Managua'],
  ['America/Costa_Rica', 'Costa Rica'],
  ['America/Tegucigalpa', 'Tegucigalpa'],
  ['America/Chihuahua', 'Chihuahua'],
  ['America/Winnipeg', 'Winnipeg'],
  ['America/Chicago', 'Central Time (US and Canada)'],
  ['America/Mexico_City', 'Mexico City'],
  ['America/Panama', 'Panama'],
  ['America/Bogota', 'Bogota'],
  ['America/Lima', 'Lima'],
  ['America/Monterrey', 'Monterrey'],
  ['America/Montreal', 'Montreal'],
  ['America/New_York', 'Eastern Time (US and Canada)'],
  ['America/Indianapolis', 'Indiana (East)'],
  ['America/Puerto_Rico', 'Puerto Rico'],
  ['America/Caracas', 'Caracas'],
  ['America/Santiago', 'Santiago'],
  ['America/La_Paz', 'La Paz'],
  ['America/Guyana', 'Guyana'],
  ['America/Halifax', 'Halifax'],
  ['America/Montevideo', 'Montevideo'],
  ['America/Araguaina', 'Recife'],
  ['America/Argentina/Buenos_Aires', 'Buenos Aires, Georgetown'],
  ['America/Sao_Paulo', 'Sao Paulo'],
  ['Canada/Atlantic', 'Atlantic Time (Canada)'],
  ['America/St_Johns', 'Newfoundland and Labrador'],
  ['America/Godthab', 'Greenland'],
  ['Atlantic/Cape_Verde', 'Cape Verde Islands'],
  ['Atlantic/Azores', 'Azores'],
  ['UTC', 'Universal Time UTC'],
  ['Etc/Greenwich', 'Greenwich Mean Time'],
  ['Atlantic/Reykjavik', 'Reykjavik'],
  ['Africa/Nouakchott', 'Nouakchott'],
  ['Europe/Dublin', 'Dublin'],
  ['Europe/London', 'London'],
  ['Europe/Lisbon', 'Lisbon'],
  ['Africa/Casablanca', 'Casablanca'],
  ['Africa/Bangui', 'West Central Africa'],
  ['Africa/Algiers', 'Algiers'],
  ['Africa/Tunis', 'Tunis'],
  ['Europe/Belgrade', 'Belgrade, Bratislava, Ljubljana'],
  ['CET', 'Sarajevo, Skopje, Zagreb'],
  ['Europe/Oslo', 'Oslo'],
  ['Europe/Copenhagen', 'Copenhagen'],
  ['Europe/Brussels', 'Brussels'],
  ['Europe/Berlin', 'Amsterdam, Berlin, Rome, Stockholm, Vienna'],
  ['Europe/Amsterdam', 'Amsterdam'],
  ['Europe/Rome', 'Rome'],
  ['Europe/Stockholm', 'Stockholm'],
  ['Europe/Vienna', 'Vienna'],
  ['Europe/Luxembourg', 'Luxembourg'],
  ['Europe/Paris', 'Paris'],
  ['Europe/Zurich', 'Zurich'],
  ['Europe/Madrid', 'Madrid'],
  ['Africa/Harare', 'Harare, Pretoria'],
  ['Europe/Warsaw', 'Warsaw'],
  ['Europe/Prague', 'Prague Bratislava'],
  ['Europe/Budapest', 'Budapest'],
  ['Africa/Tripoli', 'Tripoli'],
  ['Africa/Cairo', 'Cairo'],
  ['Africa/Johannesburg', 'Johannesburg'],
  ['Africa/Khartoum', 'Khartoum'],
  ['Europe/Helsinki', 'Helsinki'],
  ['Africa/Nairobi', 'Nairobi'],
  ['Europe/Sofia', 'Sofia'],
  ['Europe/Istanbul', 'Istanbul'],
  ['Europe/Athens', 'Athens'],
  ['Europe/Bucharest', 'Bucharest'],
  ['Asia/Nicosia', 'Nicosia'],
  ['Asia/Beirut', 'Beirut'],
  ['Asia/Damascus', 'Damascus'],
  ['Asia/Jerusalem', 'Jerusalem'],
  ['Asia/Amman', 'Amman'],
  ['Europe/Moscow', 'Moscow'],
  ['Asia/Baghdad', 'Baghdad'],
  ['Asia/Kuwait', 'Kuwait'],
  ['Asia/Riyadh', 'Riyadh'],
  ['Asia/Bahrain', 'Bahrain'],
  ['Asia/Qatar', 'Qatar'],
  ['Asia/Aden', 'Aden'],
  ['Asia/Tehran', 'Tehran'],
  ['Africa/Djibouti', 'Djibouti'],
  ['Asia/Dubai', 'Dubai'],
  ['Asia/Muscat', 'Muscat'],
  ['Asia/Baku', 'Baku, Tbilisi, Yerevan'],
  ['Asia/Kabul', 'Kabul'],
  ['Asia/Yekaterinburg', 'Yekaterinburg'],
  ['Asia/Tashkent', 'Islamabad, Karachi, Tashkent'],
  ['Asia/Calcutta', 'India'],
  ['Asia/Kolkata', 'Mumbai, Kolkata, New Delhi'],
  ['Asia/Kathmandu', 'Kathmandu'],
  ['Asia/Novosibirsk', 'Novosibirsk'],
  ['Asia/Almaty', 'Almaty'],
  ['Asia/Dacca', 'Dacca'],
  ['Asia/Krasnoyarsk', 'Krasnoyarsk'],
  ['Asia/Dhaka', 'Astana, Dhaka'],
  ['Asia/Bangkok', 'Bangkok'],
  ['Asia/Saigon', 'Vietnam'],
  ['Asia/Jakarta', 'Jakarta'],
  ['Asia/Irkutsk', 'Irkutsk, Ulaanbaatar'],
  ['Asia/Shanghai', 'Beijing, Shanghai'],
  ['Asia/Hong_Kong', 'Hong Kong SAR'],
  ['Asia/Taipei', 'Taipei'],
  ['Asia/Kuala_Lumpur', 'Kuala Lumpur'],
  ['Asia/Singapore', 'Singapore'],
  ['Australia/Perth', 'Perth'],
  ['Asia/Yakutsk', 'Yakutsk'],
  ['Asia/Seoul', 'Seoul'],
  ['Asia/Tokyo', 'Osaka, Sapporo, Tokyo'],
  ['Australia/Darwin', 'Darwin'],
  ['Australia/Adelaide', 'Adelaide'],
  ['Asia/Vladivostok', 'Vladivostok'],
  ['Pacific/Port_Moresby', 'Guam, Port Moresby'],
  ['Australia/Brisbane', 'Brisbane'],
  ['Australia/Sydney', 'Canberra, Melbourne, Sydney'],
  ['Australia/Hobart', 'Hobart'],
  ['Asia/Magadan', 'Magadan'],
  ['SST', 'Solomon Islands'],
  ['Pacific/Noumea', 'New Caledonia'],
  ['Asia/Kamchatka', 'Kamchatka'],
  ['Pacific/Fiji', 'Fiji Islands, Marshall Islands'],
  ['Pacific/Auckland', 'Auckland, Wellington'],
  ['Europe/Kiev', 'Kiev'],
  ['Pacific/Apia', 'Independent State of Samoa']
];

/* Zoom ids that are not IANA names, so the JavaScript clock cannot compute
   with them directly. The value is the IANA zone with the same rules. */
const TZ_COMPUTE_ALIAS = { SST: 'Pacific/Guadalcanal' };

/* Current IANA names a browser may report for a zone Zoom still lists under
   its older name. */
const TZ_BROWSER_ALIAS = {
  'Asia/Ho_Chi_Minh': 'Asia/Saigon',
  'Europe/Kyiv': 'Europe/Kiev',
  'America/Nuuk': 'America/Godthab',
  'America/Indiana/Indianapolis': 'America/Indianapolis',
  'America/Toronto': 'America/Montreal',
  'Pacific/Guadalcanal': 'SST',
  'Etc/UTC': 'UTC',
  'Etc/GMT': 'Etc/Greenwich',
  'GMT': 'Etc/Greenwich'
};

const isZoomTimezone = (tz) => ZOOM_TIMEZONES.some((z) => z[0] === tz);
const computeZone = (tz) => TZ_COMPUTE_ALIAS[tz] || tz || 'UTC';

/* The wall clock in `tz` at a given instant, as its parts. */
function zoneParts(ms, tz) {
  const dtf = new Intl.DateTimeFormat('en-US', { timeZone: computeZone(tz), hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = {};
  for (const part of dtf.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: p.hour === '24' ? 0 : +p.hour, mi: +p.minute, s: +p.second };
}

/* How far `tz` is ahead of UTC at that instant, in milliseconds. */
function zoneOffsetMs(ms, tz) {
  const p = zoneParts(ms, tz);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
}

/* Turn the wall-clock value from the datetime-local picker into the correct UTC
   instant FOR THE MEETING'S CHOSEN TIMEZONE, not the browser's. Picking 15:00
   with the Timezone set to Geneva must mean 15:00 in Geneva, whoever is booking
   and wherever they sit. The zone's offset at that date is computed (so summer
   time is handled) and subtracted, then checked once more at the answer, which
   is what keeps a booking in the week the clocks change right. */
function zonedTimeToUtc(local, tz) {
  const m = String(local || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return new Date(local).toISOString();
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  try {
    const o1 = zoneOffsetMs(wall, tz);
    let t = wall - o1;
    const o2 = zoneOffsetMs(t, tz);
    if (o2 !== o1) t = wall - o2;
    // A wall time that does not exist (the hour the clocks skip in spring)
    // does not come back as itself. It is moved forward by the skipped hour,
    // as calendars do: 02:30 on 8 Mar 2026 in New York is 03:30 EDT, and the
    // same rule gives 03:30 in Zurich on 29 Mar, wherever the zone is.
    if (zoneLocalMs(t, tz) !== wall) t = wall - Math.min(o1, o2);
    return new Date(t).toISOString();
  } catch (_) {
    return new Date(wall).toISOString();
  }
}

// The wall clock in tz at instant t, as if it were UTC (to compare with a
// requested wall time).
function zoneLocalMs(t, tz) {
  const p = zoneParts(t, tz);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
}

/* The reverse: the wall clock in `tz` at a UTC instant, as
   "yyyy-MM-ddTHH:mm:ss" with no offset and no Z. */
function utcToZonedLocal(iso, tz) {
  const ms = new Date(iso).getTime();
  if (isNaN(ms)) return '';
  const p = zoneParts(ms, tz);
  const two = (n) => String(n).padStart(2, '0');
  return p.y + '-' + two(p.mo) + '-' + two(p.d) + 'T' + two(p.h) + ':' + two(p.mi) + ':' + two(p.s);
}

/* What Zoom's create-meeting call needs for the start.
   Zoom reads `start_time` two ways: ending in Z it is GMT, otherwise it is the
   wall clock in `timezone`. It only recognises the GMT form as exactly
   yyyy-MM-ddTHH:mm:ssZ, so "…:00.000Z" from toISOString() is NOT read as GMT —
   Zoom takes the digits as local time in `timezone` instead. That turned 12:00
   Cairo (09:00Z) into 09:00 Cairo. So send the wall clock in the chosen zone,
   unlabelled, and let `timezone` say which zone it is. */
function zoomStartFields(startUtcIso, tz) {
  const zone = tz || 'UTC';
  return { start_time: utcToZonedLocal(startUtcIso, zone), timezone: zone };
}

/* "UTC+03:00" for the zone at that instant. */
function utcOffsetLabel(iso, tz) {
  const ms = new Date(iso || Date.now()).getTime();
  try {
    const mins = Math.round(zoneOffsetMs(ms, tz) / 60000);
    const sign = mins < 0 ? '-' : '+';
    const a = Math.abs(mins);
    return 'UTC' + sign + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0');
  } catch (_) { return ''; }
}

/* The label on the picker: "(UTC+03:00) Cairo — Africa/Cairo". The offset is
   today's, which is the one somebody booking has in mind. */
function timezoneLabel(tz, atIso) {
  const hit = ZOOM_TIMEZONES.find((z) => z[0] === tz);
  const name = hit ? hit[1] : tz;
  const off = utcOffsetLabel(atIso, tz);
  return (off ? '(' + off + ') ' : '') + name + (hit && name !== tz ? ' — ' + tz : '');
}

/* The zone of the device doing the booking, as a zone Zoom accepts. The
   browser's own name is used when Zoom lists it; otherwise a known renaming;
   otherwise a Zoom zone that keeps the same clock all year (same offset in
   January and July); otherwise UTC. */
function defaultTimezone(browserTz) {
  let tz = browserTz;
  if (tz === undefined) {
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (_) { tz = ''; }
  }
  if (!tz) return 'UTC';
  if (isZoomTimezone(tz)) return tz;
  if (TZ_BROWSER_ALIAS[tz] && isZoomTimezone(TZ_BROWSER_ALIAS[tz])) return TZ_BROWSER_ALIAS[tz];
  try {
    const y = new Date().getUTCFullYear();
    const jan = Date.UTC(y, 0, 15), jul = Date.UTC(y, 6, 15);
    const a = zoneOffsetMs(jan, tz), b = zoneOffsetMs(jul, tz);
    const same = ZOOM_TIMEZONES.find((z) => zoneOffsetMs(jan, z[0]) === a && zoneOffsetMs(jul, z[0]) === b);
    if (same) return same[0];
  } catch (_) { /* an id this engine does not know */ }
  return 'UTC';
}

/* A meeting's start as it reads in its own zone:
   "Wed 23 Sep 2026, 12:00 (Africa/Cairo, UTC+03:00)". */
function fmtInZone(iso, tz) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso || '');
  const zone = tz || 'UTC';
  try {
    const s = new Intl.DateTimeFormat('en-GB', { timeZone: computeZone(zone), weekday: 'short',
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    return s + ' (' + zone + ', ' + utcOffsetLabel(iso, zone) + ')';
  } catch (_) { return d.toISOString(); }
}

/* The three places Taranis books across. Europe/Zurich is Geneva's clock. */
const TEAM_ZONES = [['Europe/Zurich', 'Geneva'], ['Africa/Cairo', 'Cairo'], ['Europe/London', 'London']];

function zoneShortName(tz) {
  const team = TEAM_ZONES.find((z) => z[0] === tz);
  if (team) return team[1];
  const hit = ZOOM_TIMEZONES.find((z) => z[0] === tz);
  return hit ? hit[1] : (tz || 'UTC');
}

/* The booking form's note: which zone the picker's time is in, and the same
   moment in Geneva, Cairo and London.
   { label: "Entered as Geneva time", line: "14:00 Geneva = 15:00 Cairo · 13:00 London" }
   A zone outside the three gets all three after the '='. A different
   calendar day is marked (+1 day / -1 day). */
function teamZonesNote(local, tz) {
  const zone = tz || 'UTC';
  const name = zoneShortName(zone);
  const label = 'Entered as ' + name + (/\btime\b/i.test(name) ? '' : ' time');
  const m = String(local || '').match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (!m) return { label: label, line: '' };
  const iso = zonedTimeToUtc(local, zone);
  const parts = TEAM_ZONES.filter((z) => z[0] !== zone).map((z) => {
    const w = utcToZonedLocal(iso, z[0]);
    const day = w.slice(0, 10);
    const shift = day > m[1] ? ' (+1 day)' : day < m[1] ? ' (-1 day)' : '';
    return w.slice(11, 16) + ' ' + z[1] + shift;
  });
  return { label: label, line: m[2] + ' ' + name + ' = ' + parts.join(' \u00B7 ') };
}

/* ---------- The suggested invitation email (8 Dec 2026) ----------
   Built in the browser from the values on the booking form and the link the server issued, so every detail is the
   real one. Plain text (the email is sent as text/plain). Nothing is sent from here: the draft is shown for the
   person to read and edit, and only their "Send" sends it. */
const NAME_TITLES = /^(mr|mrs|ms|miss|mx|dr|prof|professor|sir|dame|lord|lady|m|mme|mlle|me|herr|frau|hr|fr)\.?$/i;
const ORG_WORDS = /\b(ag|sa|sarl|gmbh|ltd|llc|llp|plc|inc|corp|bv|nv|spa|ab|as|kg|capital|partners|fund|funds|bank|banque|management|advisors|advisers|group|holdings|foundation|endowment|pension|office|trust|investments?|asset|assets|wealth|family|university|college|insurance|team|desk|info|contact|admin|office)\b/i;
const capWord = (w) => w === w.toLowerCase() || w === w.toUpperCase()
  ? w.split(/([-'’])/).map((p) => /^[-'’]$/.test(p) ? p : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join('') : w;

/* The first name to greet someone by, or '' when there is no personal name to use:
   "Jane Smith" → Jane; "Dr Jane Smith" → Jane; "Smith, Jane" → Jane; "jean-luc.picard@x.com" → Jean-Luc;
   "Pictet Asset Management", "info@x.com", "J. Smith" → '' (the greeting is then the formal one). */
function firstNameOf(name) {
  let s = String(name || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const mail = s.match(/^[^@\s]+@[^@\s]+$/) ? s : (s.match(/<([^<>@\s]+@[^<>\s]+)>/) || [])[1];
  if (mail && mail === s) {
    const parts = s.split('@')[0].split(/[._+]+/).filter(Boolean);
    if (parts.length < 2 || ORG_WORDS.test(parts[0])) return '';
    s = parts.join(' ');
  } else if (mail) s = s.replace(/<[^<>]*>/, '').trim();
  if (ORG_WORDS.test(s)) return '';
  const comma = s.split(',').map((x) => x.trim()).filter(Boolean);
  if (comma.length === 2 && !/\s/.test(comma[0])) s = comma[1] + ' ' + comma[0];
  const words = s.split(' ').filter((w) => !NAME_TITLES.test(w));
  const w = words[0] || '';
  if (!/^[\p{L}][\p{L}'’-]*\p{L}$/u.test(w)) return '';   // at least two letters, no initials, digits or symbols
  return capWord(w);
}

const INVITE_TEXT = {
  en: { dear: (n) => 'Dear ' + n + ',', formal: 'Dear Sir or Madam,', hope: 'I hope you are doing well.',
        arrange: (t) => 'I would be pleased to arrange a meeting with you to discuss ' + t + '.',
        arrangeNoTitle: 'I would be pleased to arrange a meeting with you.',
        below: 'Please find the meeting details below:',
        k: { meeting: 'Meeting', date: 'Date', time: 'Time', duration: 'Duration', platform: 'Platform', link: 'Meeting Link', passcode: 'Passcode' },
        sep: ': ', minutes: (n) => n + ' minutes', forward: 'I look forward to speaking with you.', regards: 'Best regards,', sign: 'Taranis Team',
        subject: (t) => 'Meeting invitation: ' + t, locale: 'en-GB',
        time: (hm, place, zone, off) => hm + (place ? ' ' + place + ' time' : '') + ' (' + zone + (off ? ', ' + off : '') + ')' },
  fr: { dear: (n) => 'Bonjour ' + n + ',', formal: 'Madame, Monsieur,', hope: 'J’espère que vous allez bien.',
        arrange: (t) => 'Nous serions heureux d’organiser une réunion avec vous afin d’échanger au sujet de « ' + t + ' ».',
        arrangeNoTitle: 'Nous serions heureux d’organiser une réunion avec vous.',
        below: 'Vous trouverez ci-dessous les détails de la réunion :',
        k: { meeting: 'Réunion', date: 'Date', time: 'Heure', duration: 'Durée', platform: 'Plateforme', link: 'Lien de la réunion', passcode: 'Code d’accès' },
        sep: ' : ', minutes: (n) => n + ' minutes', forward: 'Au plaisir d’échanger avec vous.', regards: 'Bien cordialement,', sign: 'L’équipe Taranis',
        subject: (t) => 'Invitation à une réunion : ' + t, locale: 'fr-FR',
        time: (hm, place, zone, off) => hm + (place ? ', heure de ' + place : '') + ' (' + zone + (off ? ', ' + off : '') + ')' }
};
const PLACE_FR = { Geneva: 'Genève', London: 'Londres', Cairo: 'Le Caire' };

function inviteGreeting(lang, name) {
  const T = INVITE_TEXT[lang] || INVITE_TEXT.en;
  const n = firstNameOf(name);
  return n ? T.dear(n) : T.formal;
}

/* { subject, body } for: lang ('en' | 'fr'), name (recipient's name or address), title, startUtc (ISO), tz, minutes,
   platform (label), url, passcode. A detail that is missing or not valid is left out, never shown as blank,
   "undefined" or "Invalid Date". */
function meetingInvitation(o) {
  const T = INVITE_TEXT[o && o.lang] || INVITE_TEXT.en;
  const clean = (v) => (v === null || v === undefined) ? '' : String(v).replace(/\s+/g, ' ').trim();
  const title = clean(o.title).replace(/[.\s]+$/, '');
  const zone = clean(o.tz) || 'UTC';
  const start = new Date(o.startUtc || '');
  const ok = !isNaN(start.getTime());
  let date = '', time = '';
  if (ok) {
    try {
      date = new Intl.DateTimeFormat(T.locale, { timeZone: computeZone(zone), weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(start);
      const hm = new Intl.DateTimeFormat('en-GB', { timeZone: computeZone(zone), hour: '2-digit', minute: '2-digit', hour12: false }).format(start);
      const team = TEAM_ZONES.find((z) => z[0] === zone);
      const place = team ? (T === INVITE_TEXT.fr ? PLACE_FR[team[1]] || team[1] : team[1]) : '';
      time = T.time(hm, place, zone, utcOffsetLabel(start.toISOString(), zone));
    } catch (_) { date = ''; time = ''; }
  }
  const mins = Number(o.minutes);
  const rows = [[T.k.meeting, title], [T.k.date, date], [T.k.time, time],
    [T.k.duration, Number.isFinite(mins) && mins > 0 ? T.minutes(Math.round(mins)) : ''],
    [T.k.platform, clean(o.platform)], [T.k.link, clean(o.url)], [T.k.passcode, clean(o.passcode)]]
    .filter(([, v]) => v);
  const body = [inviteGreeting(o.lang, o.name), '', T.hope, '',
    title ? T.arrange(title) : T.arrangeNoTitle, '',
    T.below, '', ...rows.map(([k, v]) => k + T.sep + v), '',
    T.forward, '', T.regards, T.sign].join('\n');
  return { subject: T.subject(title || (T === INVITE_TEXT.fr ? 'réunion' : 'meeting')), body };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ZOOM_TIMEZONES, TZ_COMPUTE_ALIAS, isZoomTimezone, zonedTimeToUtc,
    utcToZonedLocal, zoomStartFields, utcOffsetLabel, timezoneLabel, defaultTimezone, fmtInZone,
    TEAM_ZONES, teamZonesNote, firstNameOf, inviteGreeting, meetingInvitation };
}
