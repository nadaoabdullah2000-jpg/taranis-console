import { createClient } from 'jsr:@supabase/supabase-js@2';
import { computeZone, zoomBookedSameInstant, zoomStartFields } from './zoom-time.js';
import { FIREFLIES_DEFAULT, firefliesPlan } from './fireflies.js';
import { buildICS, eventUid, guestCopies } from './invite.js';

const CORS = {
  'Access-Control-Allow-Origin': Deno.env.get('CONSOLE_ORIGIN') ??
    'https://nadaoabdullah2000-jpg.github.io',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const refuse = (message: string, extra: Record<string, unknown> = {}) =>
  json({ ok: false, join_url: '', message, ...extra });

async function zoomToken(): Promise<string> {
  const id = Deno.env.get('ZOOM_CLIENT_ID');
  const secret = Deno.env.get('ZOOM_CLIENT_SECRET');
  const account = Deno.env.get('ZOOM_ACCOUNT_ID');
  if (!id || !secret || !account) throw new Error('Zoom is not configured.');
  const res = await fetch('https://zoom.us/oauth/token?grant_type=account_credentials&account_id=' +
    encodeURIComponent(account), { method: 'POST', headers: { Authorization: 'Basic ' + btoa(id + ':' + secret) } });
  const body = await res.json();
  if (!res.ok) throw new Error('Zoom refused the token request: ' + (body.reason ?? res.status));
  return body.access_token;
}

async function createZoom(m: Meeting) {
  const token = await zoomToken();
  // The wall clock in the meeting's zone plus that zone -- never toISOString(),
  // whose ".000Z" Zoom does not read as GMT (see zoom-time.js).
  const { start_time, timezone } = zoomStartFields(m.startUtc, m.tz);
  const res = await fetch('https://api.zoom.us/v2/users/me/meetings', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: m.title, type: 2, start_time, duration: m.minutes, timezone,
      agenda: 'Scheduled from the Taranis CRM console.',
      settings: { join_before_host: true, mute_upon_entry: true, waiting_room: false } })
  });
  const body = await res.json();
  if (!res.ok) throw new Error('Zoom refused the meeting: ' + (body.message ?? res.status));
  // Zoom answers with the start it booked, in GMT. If that is not the instant
  // asked for, say so rather than let a wrong time go out in an invitation.
  const warning = zoomBookedSameInstant(m.startUtc, body.start_time) ? ''
    : 'Zoom booked ' + body.start_time + ' (' + (body.timezone ?? timezone) + ') but ' + m.startUtc + ' was asked for. Check the meeting in Zoom.';
  return { join_url: body.join_url as string, passcode: (body.password ?? '') as string, external_id: String(body.id ?? ''), warning };
}

async function teamsToken(): Promise<string> {
  const tenant = Deno.env.get('MS_TENANT_ID');
  const id = Deno.env.get('MS_CLIENT_ID');
  const secret = Deno.env.get('MS_CLIENT_SECRET');
  if (!tenant || !id || !secret) throw new Error('Microsoft Teams is not configured.');
  const res = await fetch('https://login.microsoftonline.com/' + tenant + '/oauth2/v2.0/token',
    { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'client_credentials',
        scope: 'https://graph.microsoft.com/.default' }) });
  const body = await res.json();
  if (!res.ok) throw new Error('Microsoft refused the token request: ' + (body.error_description ?? res.status));
  return body.access_token;
}

async function createTeams(m: Meeting) {
  const organiser = Deno.env.get('MS_ORGANISER_ID');
  if (!organiser) throw new Error('Microsoft Teams has no organiser configured.');
  const token = await teamsToken();
  const res = await fetch('https://graph.microsoft.com/v1.0/users/' + organiser + '/onlineMeetings',
    { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDateTime: m.startUtc, endDateTime: m.endUtc, subject: m.title }) });
  const body = await res.json();
  if (!res.ok) {
    const why = body?.error?.message ?? String(res.status);
    if (res.status === 403) throw new Error('Microsoft refused: the app is not permitted to create meetings for that user. This is the application access policy, granted in Teams PowerShell, not an Azure permission. Details: ' + why);
    throw new Error('Microsoft refused the meeting: ' + why);
  }
  return { join_url: body.joinWebUrl as string, passcode: '', external_id: String(body.id ?? '') };
}

async function googleToken(): Promise<string> {
  const id = Deno.env.get('GOOGLE_CLIENT_ID');
  const secret = Deno.env.get('GOOGLE_CLIENT_SECRET');
  const refresh = Deno.env.get('GOOGLE_REFRESH_TOKEN');
  if (!id || !secret || !refresh) throw new Error('Google Meet is not configured.');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' })
  });
  const body = await res.json();
  if (!res.ok) {
    if (body.error === 'invalid_grant') throw new Error('Google rejected the stored refresh token. If the OAuth app is still in Testing, Google expires these after seven days — publish the app, or issue a new token.');
    throw new Error('Google refused the token request: ' + (body.error_description ?? res.status));
  }
  return body.access_token;
}

async function createMeet(m: Meeting) {
  const token = await googleToken();
  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=' + (m.invite.length ? 'all' : 'none'),
    { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary: m.title, description: 'Scheduled from the Taranis CRM console.',
        start: { dateTime: m.startUtc, timeZone: 'UTC' }, end: { dateTime: m.endUtc, timeZone: 'UTC' },
        attendees: m.invite.map((email) => ({ email })),
        conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } } }) });
  const body = await res.json();
  if (!res.ok) throw new Error('Google refused the event: ' + (body?.error?.message ?? res.status));
  const link = body.hangoutLink ?? body.conferenceData?.entryPoints?.find((e: { uri?: string }) => e.uri)?.uri ?? '';
  if (!link) throw new Error('Google created the event but issued no Meet link. The account may not have conferencing enabled.');
  return { join_url: link as string, passcode: '', external_id: String(body.id ?? ''), google: googleIdentity(body) };
}

/* A Google event's own identity, for any invitation we send by email for it:
   same UID, current SEQUENCE and organiser, so it is the same calendar event. */
type GoogleIdentity = { uid: string; sequence: number; organizer: string };
const googleIdentity = (ev: Record<string, any>): GoogleIdentity =>
  ({ uid: String(ev.iCalUID ?? ''), sequence: Number(ev.sequence ?? 0), organizer: String(ev.organizer?.email ?? '') });

/* An existing Google Meet event: add guests to it with sendUpdates=all, so
   Google sends them its own invitation. Attendees already on it are kept. */
async function googleAddGuests(eventId: string, emails: string[]): Promise<GoogleIdentity> {
  const token = await googleToken();
  const base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events/' + encodeURIComponent(eventId);
  const got = await fetch(base, { headers: { Authorization: 'Bearer ' + token } });
  const ev = await got.json();
  if (!got.ok) throw new Error('Google could not find the event: ' + (ev?.error?.message ?? got.status));
  const have = (ev.attendees ?? []) as { email: string }[];
  const add = emails.filter((e) => !have.some((a) => String(a.email).toLowerCase() === e));
  if (!add.length) return googleIdentity(ev);
  const res = await fetch(base + '?sendUpdates=all', { method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ attendees: [...have, ...add.map((email) => ({ email }))] }) });
  const body = await res.json();
  if (!res.ok) throw new Error('Google refused to add the guests: ' + (body?.error?.message ?? res.status));
  return googleIdentity(body);
}

async function cancelOnPlatform(provider: string, externalId: string): Promise<string> {
  if (!externalId) return 'No platform id was stored, so nothing was cancelled there.';
  try {
    if (provider === 'zoom') {
      const token = await zoomToken();
      const res = await fetch('https://api.zoom.us/v2/meetings/' + encodeURIComponent(externalId), { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
      if (res.status === 204 || res.status === 404) return '';
      const body = await res.json().catch(() => ({}));
      if (res.status === 403) return 'Zoom refused to delete it. The app has permission to create meetings but not to delete them — add the meeting:delete:meeting:admin scope.';
      return 'Zoom refused to delete it: ' + (body.message ?? res.status);
    }
    if (provider === 'teams') {
      const organiser = Deno.env.get('MS_ORGANISER_ID');
      if (!organiser) return 'Microsoft Teams has no organiser configured.';
      const token = await teamsToken();
      const res = await fetch('https://graph.microsoft.com/v1.0/users/' + organiser + '/onlineMeetings/' + encodeURIComponent(externalId), { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
      if (res.status === 204 || res.status === 404) return '';
      const body = await res.json().catch(() => ({}));
      return 'Microsoft refused to delete it: ' + (body?.error?.message ?? res.status);
    }
    const token = await googleToken();
    const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events/' + encodeURIComponent(externalId) + '?sendUpdates=all', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
    if (res.status === 204 || res.status === 404 || res.status === 410) return '';
    const body = await res.json().catch(() => ({}));
    return 'Google refused to delete it: ' + (body?.error?.message ?? res.status);
  } catch (e) { return String((e as Error).message ?? e); }
}

type Lang = 'en' | 'fr' | 'ar';

function buildInvitation(lang: Lang, a: { inviteeName: string; title: string; when: string; tz: string; minutes: number; label: string; joinUrl: string; passcode: string; }): { subject: string; body: string } {
  if (lang === 'ar') {
    const greeting = a.inviteeName ? 'مرحباً ' + a.inviteeName + '،' : 'مرحباً،';
    const body = greeting + '\n\nأنت مدعوّ إلى: ' + a.title + '\n\nالموعد    : ' + a.when + ' (' + a.tz + ')' + '\nالمدة     : ' + a.minutes + ' دقيقة' + '\nالمنصّة   : ' + a.label + '\n\nرابط الانضمام: ' + a.joinUrl + (a.passcode ? '\nرمز الدخول: ' + a.passcode : '') + '\n\nمع خالص التحية،\nTaranis';
    return { subject: 'اجتماع — ' + a.title, body };
  }
  if (lang === 'fr') {
    const greeting = a.inviteeName ? 'Bonjour ' + a.inviteeName + ',' : 'Bonjour,';
    const body = greeting + '\n\nVous êtes invité(e) à : ' + a.title + '\n\nDate        : ' + a.when + ' (' + a.tz + ')' + '\nDurée       : ' + a.minutes + ' minutes' + '\nPlateforme  : ' + a.label + '\n\nLien de connexion : ' + a.joinUrl + (a.passcode ? "\nCode d'accès : " + a.passcode : '') + '\n\nCordialement,\nTaranis';
    return { subject: 'Réunion — ' + a.title, body };
  }
  const greeting = a.inviteeName ? 'Hello ' + a.inviteeName + ',' : 'Hello,';
  const body = greeting + '\n\nYou are invited to: ' + a.title + '\n\nWhen      : ' + a.when + ' (' + a.tz + ')' + '\nDuration  : ' + a.minutes + ' minutes' + '\nPlatform  : ' + a.label + '\n\nJoin: ' + a.joinUrl + (a.passcode ? '\nPasscode: ' + a.passcode : '') + '\n\nKind regards,\nTaranis';
  return { subject: 'Meeting — ' + a.title, body };
}

/* The sender address comes only from the SMTP_FROM secret (v44). There is no fallback address in the code: without
   the secret nothing is sent from a default, the call is refused with SMTP_FROM_MISSING instead. Only whether it is
   set is ever logged, never the address. */
const smtpFrom = () => String(Deno.env.get('SMTP_FROM') ?? '').trim();
const SMTP_FROM_MISSING = 'Email is not configured on the server: the SMTP_FROM secret is not set, so nothing was sent.';
console.log('create-meeting: SMTP_FROM is ' + (smtpFrom() ? 'set' : 'NOT set'));

async function sendEmail(args: { to: string[]; cc: string[]; bcc: string[]; subject: string; text: string; ics: string; }): Promise<string> {
  const host = Deno.env.get('SMTP_HOST');
  const user = Deno.env.get('SMTP_USER');
  const pass = Deno.env.get('SMTP_PASS');
  const port = Number(Deno.env.get('SMTP_PORT') || '587');
  const from = smtpFrom();
  if (!host || !user || !pass) return 'Email is not configured on the server (set SMTP_HOST, SMTP_USER, SMTP_PASS).';
  if (!from) return SMTP_FROM_MISSING;
  if (!args.to.length && !args.cc.length && !args.bcc.length) return 'No recipients.';
  try {
    const { SMTPClient } = await import('https://deno.land/x/denomailer@1.6.0/mod.ts');
    const secure = (Deno.env.get('SMTP_SECURE') || (port === 465 ? 'true' : 'false')) === 'true';
    const client = new SMTPClient({ connection: { hostname: host, port, tls: secure, auth: { username: user, password: pass } } });
    await client.send({
      from,
      to: args.to.length ? args.to : [from],
      cc: args.cc.length ? args.cc : undefined,
      bcc: args.bcc.length ? args.bcc : undefined,
      subject: args.subject,
      mimeContent: [
        { mimeType: 'text/plain; charset=utf-8', content: args.text },
        ...(args.ics ? [{ mimeType: 'text/calendar; charset=utf-8; method=REQUEST', content: args.ics }] : [])
      ],
      attachments: args.ics ? [{ encoding: 'base64', content: btoa(unescape(encodeURIComponent(args.ics))), filename: 'invite.ics', contentType: 'application/ics; name=invite.ics' }] : []
    });
    await client.close();
    return '';
  } catch (e) { return 'The mail server refused the message: ' + String((e as Error).message ?? e); }
}

type Meeting = { title: string; startUtc: string; endUtc: string; minutes: number; tz: string; invite: string[]; };
type Issued = { join_url: string; passcode: string; external_id: string; warning?: string; google?: GoogleIdentity };

/* The Fireflies notetaker joins a meeting when its address is on the calendar
   invitation. It is only ever added when the call asked for it
   (add_fireflies: true, from a checkbox that is off by default). See
   fireflies.js for how the invitation reaches it. */
const FIREFLIES = (Deno.env.get('FIREFLIES_INVITE_EMAIL') || FIREFLIES_DEFAULT).toLowerCase();
/* The calendar connected to the Fireflies account, from the
   FIREFLIES_CALENDAR_EMAIL secret. It gets a copy of Fred's invitation, so
   the event with Fred on it is in the calendar Fireflies reads. There is no
   fallback address: without the secret the copy is skipped (Fred still gets
   his invitation) and a warning is logged. Only whether it is set is ever
   logged, never the address. */
const firefliesCalendar = () => String(Deno.env.get('FIREFLIES_CALENDAR_EMAIL') ?? '').trim().toLowerCase();
console.log('create-meeting: FIREFLIES_CALENDAR_EMAIL is ' + (firefliesCalendar() ? 'set' : 'NOT set'));
const PLATFORM: Record<string, string> = { zoom: 'Zoom', teams: 'Microsoft Teams', meet: 'Google Meet' };
const MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function addresses(v: unknown): string[] {
  const list = Array.isArray(v) ? v : String(v ?? '').split(/[,;\s]+/);
  const out: string[] = [];
  for (const p of list) {
    const addr = String((p && typeof p === 'object' ? (p as { email?: string }).email : p) ?? '').trim().toLowerCase();
    if (MAIL.test(addr) && !out.includes(addr)) out.push(addr);
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return refuse('Send a POST.');

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ ok: false, message: 'Signed out.' }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const asCaller = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: who, error: whoErr } = await asCaller.auth.getUser();
  if (whoErr || !who?.user?.email) return json({ ok: false, message: 'Signed out.' }, 401);
  const email = who.user.email.toLowerCase();

  const admin = createClient(url, service);
  const { data: allowed } = await admin.from('console_users').select('email').eq('email', email).maybeSingle();
  if (!allowed) return json({ ok: false, message: 'Not on the allow list. Ask an admin to add you.' }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return refuse('That was not JSON.'); }

  if (String(body.action ?? '').toLowerCase() === 'cancel') {
    const id = String(body.meeting_id ?? '');
    if (!id) return refuse('No meeting was named.');
    const { data: row } = await admin.from('crm_meetings').select('id, provider, event_id, status, title').eq('id', id).maybeSingle();
    if (!row) return refuse('That meeting is no longer in the table.');
    if (row.status === 'cancelled') return json({ ok: true, message: 'Already cancelled.' });
    const why = await cancelOnPlatform(String(row.provider ?? 'zoom'), String(row.event_id ?? ''));
    await admin.from('crm_meetings').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', id);
    return json({ ok: why === '', meeting_id: id, status: 'cancelled', message: why === '' ? 'Cancelled, and removed from the platform.' : 'Cancelled here, but the platform kept it: ' + why });
  }

  const provider = String(body.provider ?? 'zoom').toLowerCase();
  const title = String(body.title ?? '').trim() || 'Meeting';
  const tz = String(body.tz ?? 'UTC').trim() || 'UTC';
  const minutes = Number(body.duration_min) || 30;
  const inviteeName = String(body.invitee_name ?? '').trim();
  const lang2 = String(body.language ?? 'en').slice(0, 2).toLowerCase();
  const language: Lang = (lang2 === 'fr' || lang2 === 'ar') ? lang2 : 'en';
  const send = body.send_invitations !== false;
  const reuseId = String(body.meeting_id ?? '').trim();
  const addFireflies = body.add_fireflies === true;

  const people = Array.isArray(body.to_people) ? body.to_people : [];
  const invite = addresses(people);
  const cc = addresses(body.cc);
  const bcc = addresses(body.bcc);

  if (!PLATFORM[provider] && !reuseId) return refuse('Taranis books on Zoom, Microsoft Teams or Google Meet. It was asked for "' + provider + '".');
  // An email or a Fireflies invitation needs a sender. Without SMTP_FROM, stop before anything is booked or sent.
  if (((send && (invite.length || cc.length || bcc.length)) || addFireflies) && !smtpFrom()) {
    console.error('create-meeting: refused, SMTP_FROM is not set.');
    return json({ ok: false, message: SMTP_FROM_MISSING }, 503);
  }

  let issued: Issued;
  let rowId: string | null = null;
  let isReuse = false;
  let start: Date;
  let effProvider = provider;

  const reuseRow = reuseId ? (await admin.from('crm_meetings').select('*').eq('id', reuseId).maybeSingle()).data : null;
  // A row that is in the diary but was never issued ("Issue the link"). The
  // meeting created for it is written back onto that row, not onto a new one.
  const pendingRow = reuseRow && !reuseRow.meet_url ? reuseRow : null;
  const fromAddr = smtpFrom();
  const ffCalendar = firefliesCalendar();
  const ff = firefliesPlan({ requested: addFireflies, alreadyInvited: reuseRow?.fireflies === true,
    provider: String(reuseRow?.meet_url ? (reuseRow.provider ?? provider) : provider), isReuse: !!reuseRow?.meet_url,
    recipients: [...invite, ...cc, ...bcc], organizer: ffCalendar, fireflies: FIREFLIES });
  if (ff.sendInvite && !ffCalendar) {
    console.warn('create-meeting: FIREFLIES_CALENDAR_EMAIL is not set, so the calendar copy of Fred\'s invitation is skipped. Fred is still invited directly.');
  }

  if (reuseRow && reuseRow.meet_url) {
    isReuse = true;
    rowId = String(reuseRow.id);
    effProvider = String(reuseRow.provider ?? provider);
    issued = { join_url: String(reuseRow.meet_url), passcode: String(reuseRow.passcode ?? ''), external_id: String(reuseRow.event_id ?? '') };
    start = new Date(String(reuseRow.start_utc ?? body.start_utc ?? ''));
    if (isNaN(start.getTime())) start = new Date();
  } else {
    start = new Date(String(body.start_utc ?? ''));
    if (isNaN(start.getTime())) return refuse('No usable start time was supplied.');
    const end0 = new Date(start.getTime() + minutes * 60000);
    // Google Meet puts To and CC on the event itself; BCC is sent separately.
    const guests = send ? [...new Set([...invite, ...cc])] : [];
    const meeting: Meeting = { title, minutes, tz, startUtc: start.toISOString(), endUtc: end0.toISOString(),
      invite: ff.addToEvent ? guests.concat(FIREFLIES) : guests };
    try {
      issued = provider === 'zoom' ? await createZoom(meeting) : provider === 'teams' ? await createTeams(meeting) : await createMeet(meeting);
    } catch (e) {
      if (pendingRow) {
        return json({ ok: false, join_url: '', provider, status: 'pending', meeting_id: String(pendingRow.id), message: String((e as Error).message ?? e) });
      }
      const { data: row } = await admin.from('crm_meetings').insert({ title, start_utc: meeting.startUtc, duration_min: minutes, tz, to_people: people, provider, status: 'pending', created_by: email }).select('id').maybeSingle();
      return json({ ok: false, join_url: '', provider, status: 'pending', meeting_id: row?.id ?? null, message: String((e as Error).message ?? e) });
    }
  }

  const end = new Date(start.getTime() + minutes * 60000);

  const when = new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : language === 'ar' ? 'ar' : 'en-GB',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: computeZone(tz) }).format(start);

  const built = buildInvitation(language, { inviteeName, title, when, tz, minutes, label: PLATFORM[effProvider] ?? 'Zoom', joinUrl: issued.join_url, passcode: issued.passcode });
  const subject = String(body.subject ?? '').trim() || built.subject;
  const invitationText = String(body.body ?? '').trim() || built.body;

  if (isReuse && rowId) {
    await admin.from('crm_meetings').update({ title, duration_min: minutes, tz, to_people: people, status: 'scheduled', invitation_subject: subject, invitation_body: invitationText, invitation_language: language, updated_at: new Date().toISOString() }).eq('id', rowId);
  } else if (pendingRow) {
    rowId = String(pendingRow.id);
    await admin.from('crm_meetings').update({ title, start_utc: start.toISOString(), duration_min: minutes, tz, to_people: people, provider, status: 'scheduled', meet_url: issued.join_url, passcode: issued.passcode || null, event_id: issued.external_id || null, invitation_subject: subject, invitation_body: invitationText, invitation_language: language, updated_at: new Date().toISOString() }).eq('id', rowId);
  } else {
    const { data: row } = await admin.from('crm_meetings').insert({ title, start_utc: start.toISOString(), duration_min: minutes, tz, to_people: people, provider, status: 'scheduled', meet_url: issued.join_url, passcode: issued.passcode || null, event_id: issued.external_id || null, created_by: email, invitation_subject: subject, invitation_body: invitationText, invitation_language: language }).select('id').maybeSingle();
    rowId = row?.id ?? null;
  }

  /* The calendar invitation. One UID per meeting (the row), SEQUENCE up by
     one on every send, so resends update the event rather than add one.
     Google Meet is the exception: Google's own event is the invitation, so
     To/CC are added to it and Google invites them; anything we send by email
     for it (BCC copies, Fireflies) carries Google's UID and organiser. */
  let emailStatus = '';
  let emailed = false;
  let calendarInvite = 'none';
  const wantsEmail = send && (invite.length || cc.length || bcc.length);
  const prior = isReuse ? reuseRow : pendingRow;
  let uid = eventUid(rowId);
  let sequence = prior?.ics_sequence == null ? 0 : Number(prior.ics_sequence) + 1;
  let organizer = { email: fromAddr, name: 'Taranis' };
  let googleInvites = false;
  if (effProvider === 'meet' && issued.external_id && (wantsEmail || ff.sendInvite)) {
    try {
      const g = isReuse
        ? await googleAddGuests(issued.external_id, send ? [...new Set([...invite, ...cc])] : [])
        : issued.google!;
      if (g?.uid) {
        uid = g.uid; sequence = g.sequence;
        if (g.organizer) organizer = { email: g.organizer, name: 'Taranis' };
        googleInvites = true;
      }
    } catch (e) {
      // Google would not take the guests: fall back to our own invitation.
      console.warn('create-meeting: ' + String((e as Error).message ?? e) + ' Sending the invitation by email instead.');
    }
  }
  const people2 = people as { email?: string; name?: string }[];
  const nameOf = (e: string) => people2.find((p) => String(p?.email ?? '').toLowerCase() === e)?.name || e;
  const asAttendees = (list: string[]) => list.map((email) => ({ email, name: nameOf(email) }));
  const ics = (attendees: string[]) => buildICS({ uid, sequence, title, startUtc: start.toISOString(), endUtc: end.toISOString(),
    joinUrl: issued.join_url, passcode: issued.passcode, body: invitationText, organizer, attendees: asAttendees(attendees) });
  if (wantsEmail) {
    const problems: string[] = [];
    for (const c of guestCopies({ to: invite, cc, bcc })) {
      const isBccCopy = !invite.includes(c.to[0]) && !cc.includes(c.to[0]);
      // With Google Meet, To/CC already have Google's invitation: they get the
      // message alone, so there is one invitation, not two.
      const attach = !(googleInvites && !isBccCopy);
      const why = await sendEmail({ to: c.to, cc: c.cc, bcc: [], subject, text: invitationText, ics: attach ? ics(c.attendees) : '' });
      if (why) problems.push(why);
    }
    emailStatus = [...new Set(problems)].join(' ');
    emailed = emailStatus === '';
    calendarInvite = googleInvites ? 'google' : 'ics';
  }

  /* Fireflies: its own invitation, to Fred with a copy to the calendar
     Fireflies watches (listed as an attendee too, so the calendar adds it),
     for the same event (same UID) the guests were sent. Recorded on the row
     only once it has actually gone. */
  let firefliesStatus = ff.on ? 'on' : 'off';
  if (ff.sendInvite) {
    const why = await sendEmail({ to: ff.inviteTo, cc: ff.inviteCc, bcc: [], subject, text: invitationText, ics: ics([...invite, ...cc, ...ff.inviteCc, FIREFLIES]) });
    if (why) firefliesStatus = 'not invited: ' + why;
  }
  if ((wantsEmail || ff.sendInvite) && rowId && !googleInvites) {
    // Remember the SEQUENCE sent, so the next send is newer. A separate
    // write, so a database without the column (schema-9) still works.
    await admin.from('crm_meetings').update({ ics_sequence: sequence }).eq('id', rowId);
  }
  if (firefliesStatus === 'on' && rowId && reuseRow?.fireflies !== true) {
    // A separate write, so a database without the column (schema-8 not yet
    // applied) still books the meeting.
    await admin.from('crm_meetings').update({ fireflies: true }).eq('id', rowId);
  }

  return json({ ok: true, join_url: issued.join_url, passcode: issued.passcode, provider: effProvider, meeting_id: rowId, status: 'scheduled', reused: isReuse, message: invitationText, subject, language, invited: invite.join(','), when_local: when, tz, emailed, email_status: wantsEmail ? (emailStatus || 'sent') : 'not requested', fireflies: firefliesStatus, calendar_invite: calendarInvite, time_warning: issued.warning || '' });
});
