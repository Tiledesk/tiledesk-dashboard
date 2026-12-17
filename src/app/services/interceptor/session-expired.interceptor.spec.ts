import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { AppConfigService } from '../app-config.service';
import { AuthService } from '../../core/auth.service';
import { SessionExpiredInterceptor } from './session-expired.interceptor';
import { AUTH_SESSION_FACTORY, KeycloakSessionService } from '../../core/keycloak-session';
import { fakeAuthSession, fakeKeycloak } from '../../testing/fake-auth-session';
import { AuthExpired, AuthUnavailable, createAuthSession } from '@tiledesk/auth-web';

const STORED_TOKEN = 'JWT stored';

describe('SessionExpiredInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: { signOut: jasmine.Spy };

  beforeEach(() => {
    auth = { signOut: jasmine.createSpy('signOut') };
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: SessionExpiredInterceptor, multi: true },
        { provide: AppConfigService, useValue: { getConfig: () => ({ SERVER_BASE_URL: 'http://api/' }) } },
        { provide: AuthService, useValue: auth }
      ]
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    localStorage.setItem('tiledesk_token', STORED_TOKEN);
  });

  afterEach(() => {
    backend.verify();
    localStorage.removeItem('tiledesk_token');
  });

  function failWith(url: string, status: number): any {
    let received: any;
    http.post(url, {}, { headers: new HttpHeaders({ Authorization: STORED_TOKEN }) }).subscribe(
      () => fail('the request should fail'),
      (err) => received = err
    );
    backend.expectOne(url).flush({ error: 'some_error' }, { status: status, statusText: 'error' });
    return received;
  }

  it('passes the http error to the caller unchanged', () => {
    const err = failWith('http://api/P1/apps/launch_codes', 503);
    expect(err instanceof HttpErrorResponse).toBe(true);
    expect(err.status).toBe(503);
    expect(err.error).toEqual({ error: 'some_error' });
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('signs out when the server rejects the stored token', () => {
    const err = failWith('http://api/P1/requests', 401);
    expect(err.status).toBe(401);
    expect(auth.signOut).toHaveBeenCalledWith('session-expired');
  });

  it('does not sign out on 401 from sign-in endpoints or other services', () => {
    expect(failWith('http://api/auth/signin', 401).status).toBe(401);
    expect(failWith('http://other/service', 401).status).toBe(401);
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});


describe('SessionExpiredInterceptor in a Keycloak session', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: { signOut: jasmine.Spy };
  let fake: ReturnType<typeof fakeAuthSession>;

  beforeEach(async () => {
    auth = { signOut: jasmine.createSpy('signOut') };
    fake = fakeAuthSession();
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: SessionExpiredInterceptor, multi: true },
        { provide: AppConfigService, useValue: { getConfig: () => ({ authMode: 'keycloak', SERVER_BASE_URL: 'http://api/', keycloak: { url: 'k', realm: 'r', clientId: 'c' } }) } },
        { provide: AuthService, useValue: auth },
        { provide: AUTH_SESSION_FACTORY, useValue: () => fake.session }
      ]
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    const ks = TestBed.inject(KeycloakSessionService);
    (ks as any).raw = { get: () => ({ toPromise: () => Promise.resolve({ _id: 'u1' }) }) };
    await ks.start();
    localStorage.setItem('tiledesk_token', STORED_TOKEN); // a stale legacy key must not trigger the legacy branch
  });

  afterEach(() => {
    localStorage.removeItem('tiledesk_token');
    backend.verify();
  });

  const tick = () => new Promise((r) => setTimeout(r, 10));

  it('401 from the API: one retry with token(); the retry succeeding hands the caller the response', async () => {
    let body: any;
    http.get('http://api/P1/requests', { headers: new HttpHeaders({ Authorization: STORED_TOKEN }) }).subscribe((b) => body = b);
    backend.expectOne('http://api/P1/requests').flush({}, { status: 401, statusText: 'x' });
    await tick();
    const retry = backend.match('http://api/P1/requests');
    // the retry carries the Bearer token of the session
    expect(retry.length).toBe(1);
    expect(retry[0].request.headers.get('Authorization')).toBe('Bearer kc-token-1');
    retry[0].flush({ ok: true });
    expect(body).toEqual({ ok: true });
    expect(fake.calls.login.length).toBe(0);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('401 again on the retry: exactly one reauthenticate, no legacy signOut, legacy keys untouched', async () => {
    let errors = 0;
    for (let i = 0; i < 3; i++) {
      http.get('http://api/P1/r' + i).subscribe({ error: () => errors++ });
      backend.expectOne('http://api/P1/r' + i).flush({}, { status: 401, statusText: 'x' });
    }
    await tick();
    backend.match((r) => true).forEach((r) => r.flush({}, { status: 401, statusText: 'x' }));
    expect(fake.calls.reauth.length).toBe(1);
    expect(fake.calls.login.length).toBe(0);
    expect(errors).toBe(0);
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem('tiledesk_token')).toBe(STORED_TOKEN);
  });

  it('refresh fails (AuthExpired) on the retry: no login from the adapter (auth-web already did it)', async () => {
    (fake.session as any).token = async () => { throw new AuthExpired(); };
    http.get('http://api/P1/requests').subscribe({ error: () => fail('no error burst') });
    backend.expectOne('http://api/P1/requests').flush({}, { status: 401, statusText: 'x' });
    await tick();
    expect(fake.calls.login.length).toBe(0);
    expect(fake.calls.reauth.length).toBe(0);
  });

  it('Keycloak unreachable on the retry (AuthUnavailable): the "can\'t reach" page, no login, no error burst', async () => {
    const ks = TestBed.inject(KeycloakSessionService);
    const unavailable = spyOn(ks, 'showUnavailable');
    (fake.session as any).token = async () => { throw new AuthUnavailable(); };
    http.get('http://api/P1/requests').subscribe({ error: () => fail('no error burst') });
    backend.expectOne('http://api/P1/requests').flush({}, { status: 401, statusText: 'x' });
    await tick();
    expect(unavailable).toHaveBeenCalledTimes(1);
    expect(fake.calls.login.length).toBe(0);
    expect(fake.calls.reauth.length).toBe(0);
  });

  it('401 from sign-in endpoints / other hosts, and non-401 errors, pass through', async () => {
    const errs: number[] = [];
    http.post('http://api/auth/signin', {}).subscribe({ error: (e) => errs.push(e.status) });
    backend.expectOne('http://api/auth/signin').flush({}, { status: 401, statusText: 'x' });
    http.get('http://other/service').subscribe({ error: (e) => errs.push(e.status) });
    backend.expectOne('http://other/service').flush({}, { status: 401, statusText: 'x' });
    http.get('http://api/P1/x').subscribe({ error: (e) => errs.push(e.status) });
    backend.expectOne('http://api/P1/x').flush({}, { status: 503, statusText: 'x' });
    await tick();
    expect(errs).toEqual([401, 401, 503]);
    expect(fake.calls.login.length).toBe(0);
  });

  it('401 from a server module with its own auth (modules/apps, modules/whatsapp): passes through, no retry, no reauthenticate', async () => {
    // tiledesk-server mounts its pubmodules without authenticate(): /modules/apps (tiledesk-apps) checks the legacy
    // secret only, so it answers 401 to every Keycloak token. That says nothing about the session; treating it as
    // "session rejected" sent the dashboard (and the agent app embedding it) into an endless login redirect loop.
    const errs: number[] = [];
    http.get('http://api/modules/apps/api/installation/P1').subscribe({ error: (e) => errs.push(e.status) });
    backend.expectOne('http://api/modules/apps/api/installation/P1').flush({}, { status: 401, statusText: 'x' });
    http.post('http://api/modules/whatsapp/newtest', {}).subscribe({ error: (e) => errs.push(e.status) });
    backend.expectOne('http://api/modules/whatsapp/newtest').flush({}, { status: 401, statusText: 'x' });
    await tick();
    backend.expectNone(() => true);
    expect(errs).toEqual([401, 401]);
    expect(fake.calls.reauth.length).toBe(0);
    expect(fake.calls.login.length).toBe(0);
  });

  it('401 from a project-scoped /<projectid>/modules/... route (behind authenticate()): retried, then one reauthenticate', async () => {
    // The modules exclusion is anchored at the API root: P1/modules/triggers is a normal API route.
    let errors = 0;
    http.get('http://api/P1/modules/triggers').subscribe({ error: () => errors++ });
    backend.expectOne('http://api/P1/modules/triggers').flush({}, { status: 401, statusText: 'x' });
    await tick();
    const retry = backend.match('http://api/P1/modules/triggers');
    expect(retry.length).toBe(1);
    retry[0].flush({}, { status: 401, statusText: 'x' });
    await tick();
    expect(fake.calls.reauth.length).toBe(1);
    expect(errors).toBe(0);
  });
});


describe('SessionExpiredInterceptor Keycloak session: relative base and the reload-loop guard', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let ks: KeycloakSessionService;
  const tick = () => new Promise((r) => setTimeout(r, 60));

  async function setup(base: string, kc: any) {
    const mem = new Map<string, string>(); // the marker store, independent of the real sessionStorage
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
    const real = createAuthSession({ url: 'u', realm: 'r', clientId: 'c', silentCheckSsoRedirectUri: 'http://x/s.html' }, { keycloakFactory: () => kc, storage });
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: SessionExpiredInterceptor, multi: true },
        { provide: AppConfigService, useValue: { getConfig: () => ({ authMode: 'keycloak', SERVER_BASE_URL: base, keycloak: { url: 'u', realm: 'r', clientId: 'c' } }) } },
        { provide: AuthService, useValue: { signOut: jasmine.createSpy('signOut') } },
        { provide: AUTH_SESSION_FACTORY, useValue: () => real }
      ]
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    ks = TestBed.inject(KeycloakSessionService);
    (ks as any).raw = { get: () => ({ toPromise: () => Promise.resolve({ _id: 'u1' }) }) };
    await ks.start();
  }
  async function unauthorized(url: string) {
    http.get(url).subscribe();
    backend.expectOne(url).flush({}, { status: 401, statusText: 'x' });
    await tick();
    backend.match(url).forEach((r) => r.flush({}, { status: 401, statusText: 'x' }));
    await tick();
  }

  it('relative base /api/: a 401 on /api/P1/x is handled (retry then reauth); /api/auth/signin and /apix are not', async () => {
    const kc = fakeKeycloak();
    await setup('/api/', kc);
    spyOn(ks, 'showFailed');
    for (const u of ['/api/auth/signin', '/apix/P1/x']) {
      http.get(u).subscribe({ error: () => { } });
      backend.expectOne(u).flush({}, { status: 401, statusText: 'x' });
    }
    await tick();
    backend.expectNone((r) => true);
    expect(kc.loginCalls.length).toBe(0);
    await unauthorized('/api/P1/x');
    expect(kc.loginCalls.length).toBe(1);
  });

  it('401 after the retry twice within 60 s: one redirect, then the failed page', async () => {
    const kc = fakeKeycloak();
    await setup('http://api/', kc);
    const failed = spyOn(ks, 'showFailed');
    await unauthorized('http://api/P1/a');
    expect(kc.loginCalls.length).toBe(1);
    expect(failed).not.toHaveBeenCalled();
    (ks as any).expiredHandled = false; // the page reloaded after Keycloak (the marker lives in sessionStorage)
    await unauthorized('http://api/P1/b');
    expect(kc.loginCalls.length).toBe(1);
    expect(failed).toHaveBeenCalledTimes(1);
  });

  it('login() rejecting: failed page, and the handler is not stuck', async () => {
    const kc = fakeKeycloak({ loginRejects: true });
    await setup('http://api/', kc);
    const failed = spyOn(ks, 'showFailed');
    await unauthorized('http://api/P1/a');
    expect(failed).toHaveBeenCalledTimes(1);
    expect((ks as any).expiredHandled).toBe(false);
  });
});
