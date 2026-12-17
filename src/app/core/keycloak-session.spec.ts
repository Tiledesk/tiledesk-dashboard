import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { HttpBackend, HttpRequest, HttpResponse, HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { AppConfigService } from '../services/app-config.service';
import { AUTH_SESSION_FACTORY, KeycloakSessionService, ensureKeycloakPolyfills } from './keycloak-session';
import { fakeAuthSession } from '../testing/fake-auth-session';

const USER_DOC = { _id: 'u1', email: 'a@b.c', firstname: 'A', lastname: 'B', emailverified: true };

describe('KeycloakSessionService (initializer)', () => {
  let config: any;
  let factory: jasmine.Spy;
  let fake: ReturnType<typeof fakeAuthSession>;
  let backend: { handle: jasmine.Spy };

  function build(cfg: any, sessionOver: any = {}, getUsers: any = () => of(new HttpResponse({ body: USER_DOC }))) {
    config = cfg;
    fake = fakeAuthSession(sessionOver);
    factory = jasmine.createSpy('factory').and.returnValue(fake.session);
    backend = { handle: jasmine.createSpy('handle').and.callFake((req: HttpRequest<any>) => getUsers(req)) };
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: AppConfigService, useValue: { getConfig: () => config } },
        { provide: AUTH_SESSION_FACTORY, useValue: factory },
        { provide: HttpBackend, useValue: backend },
        KeycloakSessionService,
      ],
    });
    return TestBed.inject(KeycloakSessionService);
  }
  const kcCfg = { SERVER_BASE_URL: 'http://api/', keycloak: { url: 'http://kc', realm: 'tiledesk', clientId: 'dashboard' } };

  beforeEach(() => { localStorage.removeItem('user'); localStorage.removeItem('tiledesk_token'); });
  afterEach(() => { localStorage.removeItem('user'); localStorage.removeItem('tiledesk_token'); });

  ['legacy', '', undefined, 'bogus', 'kerberos', null].forEach((mode) => {
    it('mode ' + JSON.stringify(mode) + ' is legacy: no session created, keycloak-js never touched', async () => {
      localStorage.setItem('user', '{"_id":"old"}');
      localStorage.setItem('tiledesk_token', 'JWT old');
      const ks = build({ ...kcCfg, authMode: mode });
      expect(await ks.start()).toBe('legacy');
      expect(factory).not.toHaveBeenCalled();
      expect(ks.active).toBe(false);
      expect(ks.matches('http://api/x')).toBe(false);
      expect(localStorage.getItem('user')).toBe('{"_id":"old"}');   // legacy untouched
      expect(localStorage.getItem('tiledesk_token')).toBe('JWT old');
    });
  });

  ['dual', 'keycloak'].forEach((mode) => {
    it(mode + ': creates the session with the runtime config and maps GET users to the user object', async () => {
      const ks = build({ ...kcCfg, authMode: mode });
      expect(await ks.start()).toBe('ready');
      const cfg = factory.calls.mostRecent().args[0];
      expect(cfg.url).toBe('http://kc');
      expect(cfg.realm).toBe('tiledesk');
      expect(cfg.clientId).toBe('dashboard');
      expect(cfg.silentCheckSsoRedirectUri).toMatch(/silent-check-sso\.html$/);
      const req: HttpRequest<any> = backend.handle.calls.mostRecent().args[0];
      expect(req.method).toBe('GET');
      expect(req.url).toBe('http://api/users');
      expect(req.headers.get('Authorization')).toBe('Bearer kc-token-1');
      expect(ks.active).toBe(true);
      expect(ks.user).toEqual({ ...USER_DOC, token: 'Bearer kc-token-1' });
    });
  });

  it('keeps user.token current on refresh (same object, no new user)', async () => {
    const ks = build({ ...kcCfg, authMode: 'keycloak' });
    await ks.start();
    const same = ks.user;
    fake.refresh('kc-token-2');
    expect(ks.user).toBe(same);
    expect(ks.user.token).toBe('Bearer kc-token-2');
  });

  it('never writes the legacy keys, and ignores stale ones without deleting them (a stale user does not skip Keycloak)', async () => {
    localStorage.setItem('user', '{"_id":"stale","token":"JWT stale"}');
    localStorage.setItem('tiledesk_token', 'JWT stale');
    const setItem = spyOn(Storage.prototype, 'setItem').and.callThrough();
    const ks = build({ ...kcCfg, authMode: 'keycloak' });
    expect(await ks.start()).toBe('ready');
    expect(fake.calls.loginIfNeeded).toBe(1);
    expect(ks.user._id).toBe('u1');
    expect(localStorage.getItem('user')).toBe('{"_id":"stale","token":"JWT stale"}');
    expect(localStorage.getItem('tiledesk_token')).toBe('JWT stale');
    fake.refresh('kc-token-2');
    const legacyWrites = setItem.calls.allArgs().filter((a) => a[0] === 'user' || a[0] === 'tiledesk_token');
    expect(legacyWrites).toEqual([]);
  });

  it('redirecting and failed outcomes are passed on (no user, not active)', async () => {
    let ks = build({ ...kcCfg, authMode: 'keycloak' }, { outcome: 'redirecting' });
    expect(await ks.start()).toBe('redirecting');
    expect(ks.active).toBe(false);
    TestBed.resetTestingModule();
    ks = build({ ...kcCfg, authMode: 'keycloak' }, { outcome: 'failed' });
    expect(await ks.start()).toBe('failed');
    expect(backend.handle).not.toHaveBeenCalled();
  });

  it('GET users failing is "failed" (no redirect loop, not active)', async () => {
    const ks = build({ ...kcCfg, authMode: 'keycloak' }, {}, () => throwError(new HttpErrorResponse({ status: 500 })));
    expect(await ks.start()).toBe('failed');
    expect(ks.active).toBe(false);
  });

  it('expired() reauthenticates once with the current route as redirectUri', async () => {
    const ks = build({ ...kcCfg, authMode: 'keycloak' });
    const failed = spyOn(ks, 'showFailed');
    await ks.start();
    await Promise.all([ks.expired(), ks.expired(), ks.expired()]);
    expect(fake.calls.reauth.length).toBe(1);
    expect(fake.calls.reauth[0].redirectUri).toBe(window.location.href);
    expect(fake.calls.login.length).toBe(0);
    expect(failed).not.toHaveBeenCalled();
  });

  it('expired() with reauthenticate "failed" shows the failed page and can try again later', async () => {
    const ks = build({ ...kcCfg, authMode: 'keycloak' }, { reauth: 'failed' });
    const failed = spyOn(ks, 'showFailed');
    await ks.start();
    await ks.expired();
    expect(failed).toHaveBeenCalledTimes(1);
    await ks.expired();
    expect(fake.calls.reauth.length).toBe(2); // not stuck
  });

  it('logout(before): the guard is on while "before" runs (no login, no reauthenticate), then one RP logout', async () => {
    const ks = build({ ...kcCfg, authMode: 'keycloak' });
    await ks.start();
    let release!: () => void;
    const before = new Promise<void>((r) => { release = r; });
    const done = ks.logout(before);
    await ks.goLogin();
    await ks.expired();
    expect(fake.calls.login.length).toBe(0);
    expect(fake.calls.reauth.length).toBe(0);
    expect(fake.calls.logout.length).toBe(0);
    release();
    await done;
    expect(fake.calls.logout.length).toBe(1);
  });

  it('logout(before): a failing "before" still logs out, once', async () => {
    const ks = build({ ...kcCfg, authMode: 'keycloak' });
    await ks.start();
    await Promise.all([ks.logout(Promise.reject(new Error('offline'))), ks.logout()]);
    expect(fake.calls.logout.length).toBe(1);
  });

  it('relative SERVER_BASE_URL (/api/) is resolved against the page for the host rule', async () => {
    const ks = build({ ...kcCfg, SERVER_BASE_URL: '/api/', authMode: 'keycloak' });
    await ks.start();
    expect(ks.matches('/api/P1/x')).toBe(true);
    expect(ks.matches(window.location.origin + '/api/users')).toBe(true);
    expect(ks.matches('/apix/P1/x')).toBe(false);
    expect(ks.matches('/other/api/P1')).toBe(false);
    expect(ks.matches('http://evil.example/api/P1')).toBe(false);
    expect(ks.apiPath('/api/auth/signin')).toBe('auth/signin');
    expect(ks.apiPath('/api/P1/x')).toBe('P1/x');
  });

  it('polyfills Promise.withResolvers and URLSearchParams.size only when missing', () => {
    const P: any = Promise;
    const saved = P.withResolvers;
    delete P.withResolvers;
    ensureKeycloakPolyfills();
    const r = P.withResolvers();
    r.resolve(1);
    expect(typeof r.promise.then).toBe('function');
    P.withResolvers = saved;
    expect((new URLSearchParams('a=1&b=2') as any).size).toBe(2);
  });
});
