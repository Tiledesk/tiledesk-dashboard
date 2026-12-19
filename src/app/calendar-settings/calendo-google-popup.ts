/**
 * The Google Calendar consent of Calendo, in a popup. Google may cut window.opener (Cross-Origin-Opener-Policy), so
 * Calendo's server sends the popup back to a dashboard page marked `calendo_popup=1`, with the outcome in the query:
 * `calendo_google=connected|error`, `reason`, `account`, `linked`, `calendar`. The popup hands it to the main window
 * on a BroadcastChannel and closes, before the app boots.
 */

/** Same-origin channel between the popup and the main dashboard window. */
export const CALENDO_GOOGLE_CHANNEL = 'tiledesk-calendo-google';

export interface CalendoGoogleResult {
  type: 'calendo-google';
  status: 'connected' | 'error';
  reason?: string;
  account?: string;
  linked?: boolean;
  calendar?: string;
}

/** The query of the page: the real query string, else the query of the hash route. */
function queryOf(loc: { hash: string; search: string }): URLSearchParams {
  const search = (loc.search || '').replace(/^\?/, '');
  if (search) { return new URLSearchParams(search); }
  const hash = loc.hash || '';
  return new URLSearchParams(hash.indexOf('?') >= 0 ? hash.slice(hash.indexOf('?') + 1) : '');
}

const ID = /^[A-Za-z0-9-]{1,64}$/;

/** The outcome Calendo sent back (popup or full page), or null. */
export function readCalendoGoogleReturn(loc: { hash: string; search: string }): CalendoGoogleResult | null {
  const p = queryOf(loc);
  const status = p.get('calendo_google');
  if (status !== 'connected' && status !== 'error') { return null; }
  const out: CalendoGoogleResult = { type: 'calendo-google', status };
  const reason = p.get('reason');
  if (reason && /^[a-z_]{1,40}$/.test(reason)) { out.reason = reason; }
  const account = p.get('account');
  if (account && ID.test(account)) { out.account = account; }
  if (p.get('linked') === '1' || p.get('linked') === '0') { out.linked = p.get('linked') === '1'; }
  const calendar = p.get('calendar');
  if (calendar && ID.test(calendar)) { out.calendar = calendar; }
  return out;
}

/** A message from the channel, checked; null when it is not ours. */
export function parseCalendoGoogleMessage(data: any): CalendoGoogleResult | null {
  if (!data || data.type !== 'calendo-google' || (data.status !== 'connected' && data.status !== 'error')) { return null; }
  return readCalendoGoogleReturn({
    hash: '',
    search: new URLSearchParams({
      calendo_google: data.status,
      ...(typeof data.reason === 'string' ? { reason: data.reason } : {}),
      ...(typeof data.account === 'string' ? { account: data.account } : {}),
      ...(typeof data.linked === 'boolean' ? { linked: data.linked ? '1' : '0' } : {}),
      ...(typeof data.calendar === 'string' ? { calendar: data.calendar } : {}),
    }).toString(),
  });
}

/** Where the popup comes back: this page, marked as the popup (before the #, where Calendo adds the outcome). */
export function popupReturnUrl(loc: { origin: string; pathname: string; hash: string }): string {
  return loc.origin + loc.pathname + '?calendo_popup=1' + cleanHash(loc.hash);
}

/** Where a full-page consent comes back: this page without any query. */
export function pageReturnUrl(loc: { origin: string; pathname: string; hash: string }): string {
  return loc.origin + loc.pathname + cleanHash(loc.hash);
}

function cleanHash(hash: string): string {
  return (hash || '').split('?')[0];
}

/**
 * Runs before the app boots: in the consent popup coming back, relays the outcome to the main window and closes.
 * Returns true when this window is that popup (the app must not boot in it).
 */
export function relayCalendoGooglePopupReturn(win: Window): boolean {
  if (new URLSearchParams((win.location.search || '').replace(/^\?/, '')).get('calendo_popup') !== '1') { return false; }
  const msg = readCalendoGoogleReturn(win.location);
  if (!msg) { return false; }
  try {
    const ch = new BroadcastChannel(CALENDO_GOOGLE_CHANNEL);
    ch.postMessage(msg);
    ch.close();
  } catch (e) { /* no BroadcastChannel: the main window is refreshed by hand */ }
  win.close();
  // close() refused: a plain note instead of a second dashboard in the popup
  const doc = win.document;
  if (doc && doc.body) {
    doc.body.innerHTML = '';
    const p = doc.createElement('p');
    p.style.cssText = 'font-family:sans-serif;margin:40px;text-align:center';
    p.textContent = msg.status === 'connected'
      ? 'Google Calendar connected. You can close this window.'
      : 'Google Calendar was not connected. You can close this window and try again.';
    doc.body.appendChild(p);
  }
  return true;
}
