/**
 * Single sign-on for the Tiledesk apps that live on their own domain (today Calendo): the app sends the person to
 * `/#/sso/<app>?progetto=&state=&code_challenge=&return_to=`; the dashboard, with the person signed in, asks the
 * app's server for a single-use code and sends the person back to `return_to#code=…&state=…` (OAuth with PKCE).
 * The Tiledesk token goes only to the app's server, on the dashboard's own host: never to the app's domain.
 *
 * The request is kept in sessionStorage while the person signs in (email, Google, SSO): `wannago` would mangle a
 * query string, and the request belongs to this tab only.
 */
export const PENDING_APP_SSO_KEY = 'tiledesk-pending-app-sso';

/** A request nobody completed within 10 minutes is dropped: the app has given up on it too. */
export const PENDING_APP_SSO_MAX_AGE_MS = 10 * 60 * 1000;

/** The apps that may ask: a closed list. `endpoint` is on the dashboard's host (the gateway's /mcp-tools). */
export const SSO_APPS: Record<string, { name: string; endpoint: (origin: string) => string }> = {
  calendo: { name: 'Calendo', endpoint: (origin) => `${origin}/mcp-tools/calendo/api/sso/codice` },
};

const B64URL_43 = /^[A-Za-z0-9_-]{43}$/;
const PROJECT_ID = /^[a-f0-9]{24}$/;

export interface AppSsoRequest {
  app: string;
  /** The Tiledesk project the app asked for; null when the person picks it here. */
  progetto: string | null;
  state: string;
  challenge: string;
  /** Checked by the app's server: the code goes back only to its own return page. */
  returnTo: string;
  createdAt: number;
}

/** `/sso/<app>` of the apps above, for `wannago` and the autologin. */
export function appSsoRoute(app: string): string {
  return `/sso/${app}`;
}

/** The request in the query params, or null when it is not well formed. The app's server checks it again. */
export function readAppSsoRequest(app: string, query: Record<string, any> | null | undefined, now: number = Date.now()): AppSsoRequest | null {
  if (!SSO_APPS[app] || !query) {
    return null;
  }
  const state = typeof query.state === 'string' ? query.state : '';
  const challenge = typeof query.code_challenge === 'string' ? query.code_challenge : '';
  const returnTo = typeof query.return_to === 'string' ? query.return_to : '';
  const progetto = typeof query.progetto === 'string' && query.progetto ? query.progetto.toLowerCase() : null;
  if (!B64URL_43.test(state) || !B64URL_43.test(challenge) || !returnTo || returnTo.length > 300) {
    return null;
  }
  if (progetto !== null && !PROJECT_ID.test(progetto)) {
    return null;
  }
  try {
    const url = new URL(returnTo);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }
  return { app, progetto, state, challenge, returnTo, createdAt: now };
}

export function savePendingAppSso(request: AppSsoRequest, storage: Storage = sessionStorage): void {
  try {
    storage.setItem(PENDING_APP_SSO_KEY, JSON.stringify(request));
  } catch {
    // Storage full or blocked: the person will have to start again from the app.
  }
}

/** The saved request for this app if still fresh; a stale or malformed one is removed. */
export function readPendingAppSso(app: string | null = null, storage: Storage = sessionStorage, now: number = Date.now()): AppSsoRequest | null {
  let saved: AppSsoRequest | null = null;
  try {
    saved = JSON.parse(storage.getItem(PENDING_APP_SSO_KEY) || 'null');
  } catch {
    saved = null;
  }
  const fresh = saved && typeof saved.createdAt === 'number' && now - saved.createdAt >= 0 && now - saved.createdAt < PENDING_APP_SSO_MAX_AGE_MS;
  const valid = fresh && readAppSsoRequest(saved.app, { ...saved, code_challenge: saved.challenge, return_to: saved.returnTo }, saved.createdAt);
  if (!valid) {
    if (saved) {
      clearPendingAppSso(storage);
    }
    return null;
  }
  return app === null || valid.app === app ? valid : null;
}

export function clearPendingAppSso(storage: Storage = sessionStorage): void {
  try {
    storage.removeItem(PENDING_APP_SSO_KEY);
  } catch {
    // nothing to do
  }
}

/** After a login: the SSO page if an app is waiting for this tab, else null. */
export function pendingAppSsoRoute(storage: Storage = sessionStorage, now: number = Date.now()): string | null {
  const pending = readPendingAppSso(null, storage, now);
  return pending ? appSsoRoute(pending.app) : null;
}

/** Where the person goes back with the code (fragment: in no log and no Referer). */
export function returnWithCode(returnTo: string, code: string, state: string): string {
  return `${returnTo}#code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;
}

/** Where the person goes back after a refusal; the app shows the matching message. */
export function returnWithError(returnTo: string, errore: 'non_membro' | 'non_disponibile' | 'annullato', state: string): string {
  return `${returnTo}#errore=${errore}&state=${encodeURIComponent(state)}`;
}
