import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { APPS_TITLE, INTEGRATIONS_KEYS } from 'app/integrations/utils';
import { AppConfigService } from './app-config.service';
import { LoggerService } from './logger/logger.service';
import { KeycloakSessionService } from '../core/keycloak-session';

export interface AppLaunchCode {
  code: string;
  expires_in: number;
}

// Apps that exchange a one-time launch code with tiledesk-server instead of reading the user token from the url.
const LAUNCH_CODE_APPS = {
  [INTEGRATIONS_KEYS.WHATSAPP]: 'whatsapp',
  [INTEGRATIONS_KEYS.TELEGRAM]: 'telegram',
  [INTEGRATIONS_KEYS.MESSENGER]: 'messenger',
  [INTEGRATIONS_KEYS.TWILIO_SMS]: 'sms'
};

const LAUNCH_CODE_STORE_APPS = {
  [APPS_TITLE.WHATSAPP]: INTEGRATIONS_KEYS.WHATSAPP,
  [APPS_TITLE.TELEGRAM]: INTEGRATIONS_KEYS.TELEGRAM,
  [APPS_TITLE.MESSENGER]: INTEGRATIONS_KEYS.MESSENGER,
  [APPS_TITLE.TWILIO_SMS]: INTEGRATIONS_KEYS.TWILIO_SMS
};

/** D8: the app record's `attributes.auth` value of the apps that sign the person in themselves (Keycloak popup OIDC). */
export const SELF_SSO_AUTH = 'self-sso';

/** Does this app record say the app signs the person in by itself (`attributes.auth === 'self-sso'`)? Never by title. */
export function isSelfSsoApp(app: any): boolean {
  return !!(app && app.attributes && app.attributes.auth === SELF_SSO_AUTH);
}

/**
 * Did the apps API (tiledesk-apps, which knows only the legacy tokens) turn a Keycloak session away?
 * dual: 401, or 403 without a token. keycloak mode: any 4xx, because without its own key the server does not mount the
 * apps API at all and the request falls through to the project routes, which answer 400.
 * Only errors of the apps API count: with `appsBaseUrl`, an HTTP error whose url is outside it is never a refusal.
 */
export function isRefusedByAppsApi(session: { active: boolean; mode?: string }, err: any, appsBaseUrl?: string): boolean {
  const status = err && err.status;
  if (!session.active || !status) {
    return false;
  }
  if (appsBaseUrl && typeof err.url === 'string' && err.url && !isUnder(err.url, appsBaseUrl)) {
    return false;
  }
  return session.mode === 'keycloak' ? status >= 400 && status < 500 : status === 401 || status === 403;
}

function isUnder(url: string, base: string): boolean {
  try {
    const here = typeof window !== 'undefined' ? window.location.href : undefined;
    return new URL(url, here).href.indexOf(new URL(base, here).href) === 0;
  } catch (e) {
    return false;
  }
}

@Injectable({
  providedIn: 'root'
})
export class AppLaunchService {

  constructor(
    public appConfigService: AppConfigService,
    private logger: LoggerService,
    private http: HttpClient,
    private keycloakSession: KeycloakSessionService
  ) { }

  static appForChannel(channel: string): string | undefined {
    return LAUNCH_CODE_APPS[channel];
  }

  static isSelfSso(app: any): boolean {
    return isSelfSsoApp(app);
  }

  static appForStoreApp(app: any): string | undefined {
    if (app && app.version === 'v2' && LAUNCH_CODE_STORE_APPS.hasOwnProperty(app.title)) {
      return LAUNCH_CODE_APPS[LAUNCH_CODE_STORE_APPS[app.title]];
    }
    return undefined;
  }

  createLaunchCode(projectId: string, app: string, token: string): Observable<AppLaunchCode> {
    const url = this.appConfigService.getConfig().SERVER_BASE_URL + projectId + '/apps/launch_codes';
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });
    return this.http.post<AppLaunchCode>(url, { app: app }, { headers: headers });
  }

  /**
   * Query parameter that authenticates the app iframe: `code=…` for the apps that support launch codes,
   * `token=…` for the others and for servers where launch codes are missing (404) or not enabled (503).
   * In a Keycloak session (dual or keycloak) a self-sso app (D8) gets nothing ('' : the caller adds no parameter): it signs
   * the person in itself. Legacy ignores `selfSso` (launch codes for the four channels, as before).
   */
  iframeCredentials(projectId: string, app: string | undefined, token: string, selfSso = false): Observable<string> {
    // Keycloak session: the access token never goes in a URL, so self-sso, launch codes or nothing.
    const kc = this.keycloakSession.active;
    if (kc && selfSso) {
      return of('');
    }
    const tokenParam = 'token=' + token;
    if (!app) {
      return kc ? throwError(new Error('This app cannot be opened with a Keycloak session')) : of(tokenParam);
    }
    if (kc && this.keycloakSession.mode === 'keycloak') {
      // The server retires launch codes in keycloak mode (410): the app would open without being able to sign in.
      return throwError(new Error('Launch codes are retired in keycloak mode'));
    }
    return this.createLaunchCode(projectId, app, token).pipe(
      map((res) => 'code=' + encodeURIComponent(res.code)),
      catchError((err) => {
        if (kc && err && (err.status === 404 || err.status === 503)) {
          return throwError(new Error('Launch codes are not available for ' + app));
        }
        if (err && (err.status === 404 || err.status === 503)) {
          this.logger.warn('[APP-LAUNCH] launch codes not available for ' + app + ', the iframe gets the token');
          return of(tokenParam);
        }
        return throwError(err);
      })
    );
  }
}
