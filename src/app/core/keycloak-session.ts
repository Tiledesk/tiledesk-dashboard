import { Injectable, InjectionToken, Inject } from '@angular/core';
import { HttpBackend, HttpClient, HttpHeaders } from '@angular/common/http';
import {
  AuthSession,
  AuthSessionConfig,
  createAuthSession,
  hostRule,
  resolveMode,
  usesKeycloak,
  AuthMode,
  LoginOutcome,
  AccountAction,
  ImpersonatorInfo,
  borrowParentSession,
  isAuthExpired,
  isAuthUnavailable,
  publishSessionBridge,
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
  private loggingOut = false;
  private unavailableShown = false;
  private raw: HttpClient;
  private allowed: ((url: string, base?: string) => boolean) | undefined;
  private allowedApi: ((url: string, base?: string) => boolean) | undefined;
  private apiBase = '';
  private isBorrowed = false;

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

  /** Does the Keycloak token go to this URL (the tiledesk-server API and the analytics API)? */
  matches(url: string): boolean {
    return !!this.allowed && this.allowed(url, window.location.href);
  }

  /** The API-relative path of an API URL (`P1/x`, `auth/signin`), or undefined when the URL is not the API. */
  apiPath(url: string): string | undefined {
    if (!this.allowedApi || !this.allowedApi(url, window.location.href)) {
      return undefined; // the analytics API is allowed for the token but is not the tiledesk-server API
    }
    const abs = new URL(url, window.location.href).href;
    return abs.indexOf(this.apiBase) === 0 ? abs.substring(this.apiBase.length) : '';
  }

  /**
   * The same-origin parent's session (auth-web's bridge) when this page is embedded in a page that has a Keycloak session
   * (the studio, the agent app); undefined for a top page, a cross-origin parent, or a parent without a bridge (e.g. in legacy).
   */
  borrowParent(): AuthSession | undefined {
    return borrowParentSession(window);
  }

  /** Resolve the mode, create the session, sign in (check-sso, else the Keycloak login page) and load the user. */
  async start(): Promise<KeycloakStartOutcome> {
    const cfg: any = this.appConfigService.getConfig() || {};
    this.mode = resolveMode(cfg.authMode);
    if (!usesKeycloak(this.mode)) {
      return 'legacy';
    }
    ensureKeycloakPolyfills();
    this.stripAutologinFromUrl();
    const kc = cfg.keycloak || {};
    // A stale legacy `user`/`tiledesk_token` is simply ignored here (and never read in a Keycloak session):
    // it is not deleted, other apps on this origin may still be in a legacy session.

    // Embedded in a same-origin page that has a Keycloak session: BORROW it (no keycloak-js, no login in the frame, no
    // loop marker of our own). Without one, this page runs its own session as it always did.
    const borrowed = this.borrowParent();
    let outcome: LoginOutcome;
    if (borrowed) {
      this.session = borrowed;
      this.isBorrowed = true;
      outcome = 'signed-in';
    } else {
      const sessionCfg: AuthSessionConfig = {
        url: kc.url,
        realm: kc.realm,
        clientId: kc.clientId,
        silentCheckSsoRedirectUri: new URL('silent-check-sso.html', document.baseURI).href,
      };
      if (this.mode === 'keycloak') {
        // The embedded agent app borrows this session: its realtime chat needs the chat21 scope. dual passes no scope.
        sessionCfg.scope = 'openid chat21';
      }
      this.session = this.factory(sessionCfg);
      outcome = await this.session.loginIfNeeded();
    }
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
    this.allowedApi = hostRule([this.apiBase]);
    const allow = [this.apiBase];
    if (typeof cfg.analyticsApiBase === 'string' && cfg.analyticsApiBase.trim()) {
      try {
        // Absolute or relative (resolved against the page); the analytics API accepts the Keycloak person token.
        allow.push(new URL(cfg.analyticsApiBase.trim().replace(/\/+$/, '') + '/', document.baseURI).href);
      } catch (err) { /* an unusable analyticsApiBase simply stays off the list */ }
    }
    this.allowed = hostRule(allow);
    // (A borrowed session drops this subscription on pagehide by itself.)
    this.session.onToken((t) => {
      // In place and without re-emitting user_bs: subscribers must not reload on every silent refresh.
      this.user.token = 'Bearer ' + t;
    });
    if (!this.isBorrowed) {
      // Same-origin frames of this page (the dashboard is embedded by the studio and the agent app) borrow from here.
      publishSessionBridge(this.session, window, { expired: () => this.expired(), logout: () => this.logout() });
    }
    this.signedIn = true;
    return 'ready';
  }

  /**
   * The API no longer accepts the session (401 after a retry): one interactive login, guarded against a reload loop
   * (auth-web's marker: a second one within 60 s is 'failed'). Not for AuthExpired from token(): auth-web has already
   * redirected once in that case.
   */
  async expired(): Promise<void> {
    if (!this.session || this.expiredHandled || this.loggingOut) {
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

  /**
   * An old `autologin/<route>/<token>` link opened without a Keycloak session: the URL (which Keycloak would be told to
   * come back to) is replaced by the target route before anything redirects, so the token never leaves this page.
   */
  private stripAutologinFromUrl(): void {
    const base = new URL(document.baseURI).pathname;
    const re = /^autologin\/([^/]*(?:%2F[^/]*)*)\/[^/?]+\/?(?:\?.*)?$/i;
    const routeOf = (m: RegExpExecArray): string => {
      try { return decodeURIComponent(m[1]).replace(/^[\/\\]+/, ''); } catch (e) { return ''; }
    };
    // HashLocationStrategy (the dashboard's): `.../dashboard/#/autologin/<route>/<token>`.
    const hm = re.exec(window.location.hash.replace(/^#\/?/, ''));
    if (hm) {
      this.replaceUrl(window.location.pathname + window.location.search + '#/' + routeOf(hm), base);
      return;
    }
    // Path form (a server rewrite or an old link): `.../dashboard/autologin/<route>/<token>`.
    const path = window.location.pathname;
    const rest = path.indexOf(base) === 0 ? path.substring(base.length) : path.replace(/^\//, '');
    const m = re.exec(rest);
    if (!m) {
      return;
    }
    this.replaceUrl(base + routeOf(m), base);
  }

  /** replaceState that never throws (a route like `\\evil.com` would be cross-origin: SecurityError); falls back to the base. */
  private replaceUrl(url: string, base: string): void {
    try {
      window.history.replaceState(window.history.state, '', url);
    } catch (err) {
      try { window.history.replaceState(window.history.state, '', base); } catch (e) { /* leave it */ }
    }
  }

  showFailed(): void {
    showSignInFailed(this);
  }

  isAuthExpired(err: unknown): boolean {
    return isAuthExpired(err);
  }

  /** token() failed because Keycloak cannot be reached and the access token is past its expiry (not a sign-out). */
  isAuthUnavailable(err: unknown): boolean {
    return isAuthUnavailable(err);
  }

  /** The failed page for an unreachable Keycloak: "Can't reach the sign-in service" + Retry (a reload). Once. */
  showUnavailable(): void {
    if (this.unavailableShown) {
      return;
    }
    this.unavailableShown = true;
    showSignInFailed(this, 'unavailable');
  }

  /** Retry of the unavailable page: reload the app (a fresh check-sso; never a redirect from here). */
  reload(): void {
    window.location.reload();
  }

  /** The app's own base URL (no hash, no query): where Keycloak sends people back after login, logout or an account action. */
  homeUrl(): string {
    const u = new URL(document.baseURI);
    return u.origin + u.pathname;
  }

  /** Test seam for leaving the app (the account action page). */
  navigate(url: string): void {
    window.location.assign(url);
  }

  /** The Keycloak login page (also where its reset-password flow starts). */
  async goLogin(): Promise<void> {
    if (this.loggingOut) {
      return; // a logout is under way: do not race it with a login
    }
    await this.session?.login({ redirectUri: this.homeUrl() });
  }

  /** The Keycloak registration page. */
  async goRegister(): Promise<void> {
    await this.session?.register();
  }

  /**
   * Starts a Keycloak required action for the signed-in person (`kc_action`). The URL is built here, on the call,
   * never on render: each call stores a callback record in auth-web.
   */
  async goAccountAction(action: AccountAction, redirectUri?: string): Promise<void> {
    if (!this.session) {
      return;
    }
    const url = await this.session.accountActionUrl(action, redirectUri || window.location.href);
    this.navigate(url);
  }

  /**
   * RP-initiated logout (ends the SSO session for the other apps too), once. `before` (e.g. the push cleanup) runs
   * with the logout guard already on, so no login or reauthenticate can start while it is pending; its failure
   * never stops the logout.
   */
  async logout(before?: Promise<unknown>): Promise<void> {
    if (!this.session || this.loggingOut) {
      return;
    }
    this.loggingOut = true;
    if (before) {
      try {
        await before;
      } catch {
        // the logout goes on
      }
    }
    try {
      await this.session.logout(this.homeUrl());
    } catch (err) {
      this.loggingOut = false; // not stuck: the person can try again
    }
  }

  /** Set while an admin is acting as this person (from the token's claims). */
  impersonator(): ImpersonatorInfo | undefined {
    return this.session?.claims()?.impersonator;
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

function showSignInFailed(ks: KeycloakSessionService, reason: 'failed' | 'unavailable' = 'failed'): void {
  const box = document.createElement('div');
  box.setAttribute('style', 'font-family:sans-serif;max-width:480px;margin:15vh auto;text-align:center');
  const msg = document.createElement('p');
  if (reason === 'unavailable') {
    // Keycloak is unreachable and the token has expired: not a sign-out, so no Sign in redirect; a reload retries.
    msg.textContent = "Can't reach the sign-in service. Check your connection and retry.";
    const retry = document.createElement('button');
    retry.textContent = 'Retry';
    retry.onclick = () => { ks.reload(); };
    box.appendChild(msg);
    box.appendChild(retry);
    document.body.innerHTML = '';
    document.body.appendChild(box);
    return;
  }
  // Also shown when the page is not a secure context (plain HTTP other than localhost): keycloak-js cannot run there.
  msg.textContent = 'Sign-in failed. Please try again.';
  const btn = document.createElement('button');
  btn.textContent = 'Sign in';
  btn.onclick = () => { ks.session?.login({ redirectUri: window.location.href }).catch(() => { }); };
  // Someone signed in as the wrong account needs a way out that does not loop back into the same session.
  const out = document.createElement('button');
  out.textContent = 'Sign out';
  out.setAttribute('style', 'margin-left:8px');
  out.onclick = () => { void ks.logout(); };
  box.appendChild(msg);
  box.appendChild(btn);
  box.appendChild(out);
  document.body.innerHTML = '';
  document.body.appendChild(box);
}
