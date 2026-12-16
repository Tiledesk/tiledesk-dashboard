import { Injectable, InjectionToken, Inject } from '@angular/core';
import { HttpBackend, HttpClient, HttpHeaders } from '@angular/common/http';
import {
  AuthExpired,
  AuthSession,
  AuthSessionConfig,
  createAuthSession,
  hostRule,
  resolveMode,
  usesKeycloak,
  AuthMode,
} from '@tiledesk/auth-web';
import { AppConfigService } from '../services/app-config.service';

/** Test seam: how the shared session is built (default: the real one, which loads keycloak-js lazily in init()). */
export const AUTH_SESSION_FACTORY = new InjectionToken<(cfg: AuthSessionConfig) => AuthSession>(
  'AUTH_SESSION_FACTORY',
  { providedIn: 'root', factory: () => createAuthSession }
);

export type KeycloakStartOutcome = 'legacy' | 'ready' | 'redirecting' | 'failed';

/**
 * keycloak-js 26 uses Promise.withResolvers (Chrome 119, Safari 17.4, Firefox 121) and URLSearchParams.size
 * (Chrome 113, Safari 17, Firefox 112). The dashboard's browserslist is Angular 15's default (evergreen + Firefox ESR 115),
 * so these two are filled in, and only on the Keycloak path (legacy mode never reaches this).
 */
export function ensureKeycloakPolyfills(): void {
  const P: any = Promise;
  if (typeof P.withResolvers !== 'function') {
    P.withResolvers = function () {
      let resolve: any, reject: any;
      const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    };
  }
  const proto: any = typeof URLSearchParams !== 'undefined' ? URLSearchParams.prototype : null;
  if (proto && !('size' in proto)) {
    Object.defineProperty(proto, 'size', {
      configurable: true,
      get: function () { let n = 0; this.forEach(() => { n++; }); return n; }
    });
  }
}

/**
 * Dashboard adapter of @tiledesk/auth-web: owns the Keycloak session when the runtime config says `dual` or `keycloak`.
 * In `legacy` (also missing/empty/unknown authMode) it does nothing and keycloak-js is never loaded.
 */
@Injectable({ providedIn: 'root' })
export class KeycloakSessionService {
  mode: AuthMode = 'legacy';
  session: AuthSession | undefined;
  /** The Tiledesk user (server document) with `token: 'Bearer <access token>'`, kept current in place on refresh. */
  user: any;
  private signedIn = false;
  private expiredHandled = false;
  private raw: HttpClient;
  private allowed: ((url: string, base?: string) => boolean) | undefined;
  private apiBase = '';

  constructor(
    private appConfigService: AppConfigService,
    handler: HttpBackend,
    @Inject(AUTH_SESSION_FACTORY) private factory: (cfg: AuthSessionConfig) => AuthSession
  ) {
    this.raw = new HttpClient(handler); // no interceptors: the first GET users carries the token explicitly
  }

  /** True once a Keycloak session is established (the only state in which the legacy keys are off limits). */
  get active(): boolean {
    return this.signedIn;
  }

  /** Whether the app is configured for Keycloak (dual/keycloak), signed in or not yet. */
  get configured(): boolean {
    return usesKeycloak(this.mode);
  }

  /** Does the Keycloak token go to this URL (the tiledesk-server API only)? */
  matches(url: string): boolean {
    return !!this.allowed && this.allowed(url, window.location.href);
  }

  /** The API-relative path of an API URL (`P1/x`, `auth/signin`), or undefined when the URL is not the API. */
  apiPath(url: string): string | undefined {
    if (!this.matches(url)) {
      return undefined;
    }
    const abs = new URL(url, window.location.href).href;
    return abs.indexOf(this.apiBase) === 0 ? abs.substring(this.apiBase.length) : '';
  }

  /** Resolve the mode, create the session, sign in (check-sso, else the Keycloak login page) and load the user. */
  async start(): Promise<KeycloakStartOutcome> {
    const cfg: any = this.appConfigService.getConfig() || {};
    this.mode = resolveMode(cfg.authMode);
    if (!usesKeycloak(this.mode)) {
      return 'legacy';
    }
    ensureKeycloakPolyfills();
    const kc = cfg.keycloak || {};
    this.session = this.factory({
      url: kc.url,
      realm: kc.realm,
      clientId: kc.clientId,
      silentCheckSsoRedirectUri: new URL('silent-check-sso.html', document.baseURI).href,
    });
    // A stale legacy `user`/`tiledesk_token` is simply ignored here (and never read in a Keycloak session):
    // it is not deleted, other apps on this origin may still be in a legacy session.

    const outcome = await this.session.loginIfNeeded();
    if (outcome !== 'signed-in') {
      return outcome;
    }
    try {
      const token = this.session.tokenSync() || (await this.session.token());
      const doc: any = await this.raw
        .get(cfg.SERVER_BASE_URL + 'users', { headers: new HttpHeaders({ Authorization: 'Bearer ' + token }) })
        .toPromise();
      const user = Array.isArray(doc) ? doc[0] : doc;
      if (!user || !user._id) {
        return 'failed';
      }
      this.user = { ...user, token: 'Bearer ' + token };
    } catch (err) {
      return 'failed';
    }
    // SERVER_BASE_URL may be relative (dev-env: `/api/`): hostRule only takes absolute entries.
    this.apiBase = new URL(cfg.SERVER_BASE_URL, document.baseURI).href;
    this.allowed = hostRule([this.apiBase]);
    this.session.onToken((t) => {
      // In place and without re-emitting user_bs: subscribers must not reload on every silent refresh.
      this.user.token = 'Bearer ' + t;
    });
    this.signedIn = true;
    return 'ready';
  }

  /**
   * The API no longer accepts the session (401 after a retry): one interactive login, guarded against a reload loop
   * (auth-web's marker: a second one within 60 s is 'failed'). Not for AuthExpired from token(): auth-web has already
   * redirected once in that case.
   */
  async expired(): Promise<void> {
    if (!this.session || this.expiredHandled) {
      return;
    }
    this.expiredHandled = true;
    let outcome: string;
    try {
      outcome = await this.session.reauthenticate({ redirectUri: window.location.href });
    } catch (err) {
      outcome = 'failed';
    }
    if (outcome === 'failed') {
      this.expiredHandled = false; // not stuck: a later attempt gets its own guard check
      this.showFailed();
    }
  }

  showFailed(): void {
    showSignInFailed(this);
  }

  isAuthExpired(err: unknown): boolean {
    return err instanceof AuthExpired;
  }
}

/**
 * APP_INITIALIZER step: resolves for `legacy` and for a signed-in Keycloak session; never resolves while the browser
 * is leaving for Keycloak (the app must not boot signed out); on `failed` it shows a plain page instead of redirecting again.
 */
export async function startKeycloakSession(ks: KeycloakSessionService): Promise<void> {
  const outcome = await ks.start();
  if (outcome === 'legacy' || outcome === 'ready') {
    return;
  }
  if (outcome === 'failed') {
    ks.showFailed();
  }
  await new Promise<void>(() => { /* halt the bootstrap */ });
}

function showSignInFailed(ks: KeycloakSessionService): void {
  const box = document.createElement('div');
  box.setAttribute('style', 'font-family:sans-serif;max-width:480px;margin:15vh auto;text-align:center');
  const msg = document.createElement('p');
  msg.textContent = 'Sign-in failed. Please try again.';
  const btn = document.createElement('button');
  btn.textContent = 'Sign in';
  btn.onclick = () => { ks.session?.login({ redirectUri: window.location.href }).catch(() => { }); };
  box.appendChild(msg);
  box.appendChild(btn);
  document.body.innerHTML = '';
  document.body.appendChild(box);
}
