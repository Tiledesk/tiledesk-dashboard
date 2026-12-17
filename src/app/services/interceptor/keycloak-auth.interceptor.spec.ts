import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpClient, HttpHeaders } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { AppConfigService } from '../app-config.service';
import { AUTH_SESSION_FACTORY, KeycloakSessionService } from '../../core/keycloak-session';
import { KeycloakAuthInterceptor } from './keycloak-auth.interceptor';
import { fakeAuthSession, fakeKeycloak } from '../../testing/fake-auth-session';
import { AuthExpired, AuthUnavailable, borrowParentSession, createAuthSession } from '@tiledesk/auth-web';

describe('KeycloakAuthInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let ks: KeycloakSessionService;
  let fake: ReturnType<typeof fakeAuthSession>;

  function setup(authMode: string, sessionOver: any = {}, base = 'http://api.tiledesk.com/v2/') {
    fake = fakeAuthSession(sessionOver);
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: KeycloakAuthInterceptor, multi: true },
        { provide: AppConfigService, useValue: { getConfig: () => ({ authMode, SERVER_BASE_URL: base, keycloak: { url: 'http://kc', realm: 'r', clientId: 'c' } }) } },
        { provide: AUTH_SESSION_FACTORY, useValue: () => fake.session },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    ks = TestBed.inject(KeycloakSessionService);
  }
  /** Make the service "signed in" without GET users: start() with a stubbed user fetch. */
  async function signIn() {
    (ks as any).raw = { get: () => ({ toPromise: () => Promise.resolve({ _id: 'u1' }) }) };
    expect(await ks.start()).toBe('ready');
  }
  const tick = () => new Promise((r) => setTimeout(r, 10)); // token() is async
  afterEach(() => { backend.verify(); delete (window as any).__tiledeskKeycloakBridge; });

  it('embedded in a page with a Keycloak session: the parent\'s token goes to the API, nothing is created or asked of Keycloak', async () => {
    setup('keycloak');
    const parent: any = {
      token: async () => 'parent-token-1', tokenSync: () => 'parent-token-1', isSessionToken: (v: string) => v === 'Bearer parent-token-1',
      onToken: () => () => { }, claims: () => ({ sub: 's' }), expired: async () => { }, logout: async () => { }
    };
    const win: any = { parent: { location: { origin: window.location.origin }, __tiledeskKeycloakBridge: parent }, location: { origin: window.location.origin }, addEventListener: () => { } };
    spyOn(ks, 'borrowParent').and.callFake(() => borrowParentSession(win));
    await signIn();
    http.get('http://api.tiledesk.com/v2/P1/requests').subscribe();
    await tick();
    const api = backend.expectOne('http://api.tiledesk.com/v2/P1/requests');
    expect(api.request.headers.get('Authorization')).toBe('Bearer parent-token-1');
    api.flush({});
    http.get('http://other.example/x', { headers: new HttpHeaders({ Authorization: 'Bearer parent-token-1' }) }).subscribe();
    await tick();
    const other = backend.expectOne('http://other.example/x');
    expect(other.request.headers.has('Authorization')).toBe(false); // the parent's token is a session token here too
    other.flush({});
    expect(fake.calls.loginIfNeeded).toBe(0);
    expect(fake.calls.login.length).toBe(0);
    expect(fake.calls.token).toBe(0);
  });

  const hosts: Array<[string, boolean]> = [
    ['http://api.tiledesk.com/v2/P1/requests', true],
    ['http://api.tiledesk.com/v2/users', true],
    ['http://api.tiledesk.com/v2', true],
    ['http://api.tiledesk.com/v2x/steal', false],            // prefix only as a string
    ['http://api.tiledesk.com.evil/v2/P1', false],
    ['http://api.tiledesk.com@evil.com/v2/P1', false],
    ['http://evil.com/?http://api.tiledesk.com/v2/', false],
    ['http://api.tiledesk.com/v2/../other', false],
    ['http://api.tiledesk.com/v2/%2e%2e/other', false],
    ['https://api.tiledesk.com/v2/P1', false],                // other scheme/origin
    ['http://api.tiledesk.com:8080/v2/P1', false],
    ['http://other.example/api', false],
    ['./assets/i18n/en.json', false],                         // relative -> the dashboard's own origin
    ['//evil.com/v2/', false],
  ];
  ['dual', 'keycloak'].forEach((mode) => {
    hosts.forEach(([url, gets]) => {
      it(mode + ': ' + url + (gets ? ' gets' : ' does not get') + ' the Keycloak token', async () => {
        setup(mode);
        await signIn();
        http.get(url, { headers: new HttpHeaders({ Authorization: 'x-user-supplied' }) }).subscribe();
        await tick();
        const req = backend.expectOne((r) => r.url === url);
        if (gets) {
          expect(req.request.headers.get('Authorization')).toBe('Bearer kc-token-1');
        } else {
          expect(req.request.headers.get('Authorization')).toBe('x-user-supplied');   // untouched
        }
        req.flush({});
      });
    });
  });

  // R9 / B-I1: services that hand-build Authorization for their own hosts (WhatsApp, the app store, bot credentials,
  // the analytics embed, executions) copy the person's token; off the allow-list the interceptor removes it.
  const offList = [
    'https://tiledesk-whatsapp-connector.example.com/ext/templates', 'https://tiledesk-apps.example.com/api/apps',
    'https://tiledesk-apps.example.comapi/apps', 'https://botcredentials.example.com/v1/x', 'https://rasa.example.com/creds',
    'https://analytics.example.com/embed', 'https://executions.example.com/api/runs',
    'http://api.tiledesk.com.evil/v2/P1', 'http://api.tiledesk.com/v2x/steal', './assets/i18n/en.json', '//evil.com/v2/',
  ];
  ['dual', 'keycloak'].forEach((mode) => {
    offList.forEach((url) => {
      it(mode + ': ' + url + ' loses a hand-built Keycloak token (Bearer, JWT, bare, Bearer<token>, stale) and keeps other credentials', async () => {
        setup(mode);
        await signIn();
        fake.setToken('kc-token-2'); // kc-token-1 is now a stale copy a service kept (user.token snapshot)
        const cases: Array<[string, string | null]> = [
          ['Bearer kc-token-2', null], ['JWT kc-token-2', null], ['kc-token-2', null], ['Bearerkc-token-2', null],
          ['Bearer kc-token-1', null],
          ['Bearer sk-third-party-key', 'Bearer sk-third-party-key'], ['Basic dXNlcjpwYXNz', 'Basic dXNlcjpwYXNz'],
        ];
        for (const [sent, expected] of cases) {
          http.get(url, { headers: new HttpHeaders({ Authorization: sent, 'x-other': 'kept' }) }).subscribe();
          await tick();
          const req = backend.expectOne((r) => r.url === url);
          expect(req.request.headers.get('Authorization')).toBe(expected);
          expect(req.request.headers.get('x-other')).toBe('kept');
          req.flush({});
        }
        expect(fake.calls.token).toBe(0);
      });
    });
  });

  it('legacy: a header that looks like a session token is not touched off the allow-list', () => {
    setup('legacy');
    http.get('https://tiledesk-apps.example.com/api/apps', { headers: new HttpHeaders({ Authorization: 'Bearer kc-token-1' }) }).subscribe();
    const r = backend.expectOne('https://tiledesk-apps.example.com/api/apps');
    expect(r.request.headers.get('Authorization')).toBe('Bearer kc-token-1');
    r.flush({});
  });

  it('Keycloak unreachable past exp (AuthUnavailable): request not sent, the "can\'t reach" page, never a login', async () => {
    setup('keycloak');
    await signIn();
    const unavailable = spyOn(ks, 'showUnavailable');
    fake.session.token = async () => { throw new AuthUnavailable(); };
    const errors: any[] = [];
    http.get('http://api.tiledesk.com/v2/P1/a').subscribe({ error: (e) => errors.push(e) });
    await tick();
    backend.expectNone(() => true);
    expect(errors).toEqual([]);
    expect(unavailable).toHaveBeenCalled();
    expect(fake.calls.login.length).toBe(0);
    expect(fake.calls.reauth.length).toBe(0);
  });

  it('overwrites a hand-built JWT header and adds the header when there is none', async () => {
    setup('keycloak');
    await signIn();
    http.get('http://api.tiledesk.com/v2/P1/requests', { headers: new HttpHeaders({ Authorization: 'JWT legacy.token' }) }).subscribe();
    http.get('http://api.tiledesk.com/v2/P1/bots').subscribe();
    await tick();
    const a = backend.expectOne('http://api.tiledesk.com/v2/P1/requests');
    const b = backend.expectOne('http://api.tiledesk.com/v2/P1/bots');
    expect(a.request.headers.getAll('Authorization')).toEqual(['Bearer kc-token-1']);
    expect(b.request.headers.get('Authorization')).toBe('Bearer kc-token-1');
    a.flush({}); b.flush({});
  });

  it('uses the current token at send time (after a refresh)', async () => {
    setup('keycloak');
    await signIn();
    fake.setToken('kc-token-2');
    http.get('http://api.tiledesk.com/v2/P1/x').subscribe();
    await tick();
    const r = backend.expectOne('http://api.tiledesk.com/v2/P1/x');
    expect(r.request.headers.get('Authorization')).toBe('Bearer kc-token-2');
    r.flush({});
  });

  it('legacy: pass-through (header untouched, session never asked for a token)', () => {
    setup('legacy');
    http.get('http://api.tiledesk.com/v2/P1/x', { headers: new HttpHeaders({ Authorization: 'JWT legacy' }) }).subscribe();
    const r = backend.expectOne('http://api.tiledesk.com/v2/P1/x');
    expect(r.request.headers.get('Authorization')).toBe('JWT legacy');
    expect(fake.calls.token).toBe(0);
    r.flush({});
  });

  it('relative base /api/: /api/... gets the token; /apix, other origins, other paths do not', async () => {
    setup('keycloak', {}, '/api/');
    await signIn();
    const cases: Array<[string, boolean]> = [
      ['/api/P1/x', true], ['/api/users', true], ['/apix/P1', false], ['/other/api/P1', false],
      ['http://evil.example/api/P1', false], ['./assets/i18n/en.json', false],
    ];
    for (const [url, gets] of cases) {
      http.get(url, { headers: new HttpHeaders({ Authorization: 'JWT legacy' }) }).subscribe();
      await tick();
      const r = backend.expectOne((q) => q.url === url);
      expect(r.request.headers.get('Authorization')).toBe(gets ? 'Bearer kc-token-1' : 'JWT legacy');
      r.flush({});
    }
  });

  it('refresh failure (AuthExpired): request not sent, no error burst, the adapter adds NO second login', async () => {
    setup('keycloak');
    await signIn();
    (fake.session as any).token = async () => { throw new AuthExpired(); };
    let errors = 0;
    for (let i = 0; i < 3; i++) { http.get('http://api.tiledesk.com/v2/P1/x' + i).subscribe({ error: () => errors++ }); }
    await tick();
    backend.expectNone((r) => true);
    expect(errors).toBe(0);
    expect(fake.calls.login.length).toBe(0);
    expect(fake.calls.reauth.length).toBe(0);
  });

  it('with the real session: a failed refresh makes exactly one kc.login (auth-web), none from the adapter', async () => {
    const kc = fakeKeycloak({ updateTokenFails: true });
    const real = createAuthSession({ url: 'u', realm: 'r', clientId: 'c', silentCheckSsoRedirectUri: 'http://x/s.html' }, { keycloakFactory: () => kc, storage: null });
    fake = { session: real } as any;
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: KeycloakAuthInterceptor, multi: true },
        { provide: AppConfigService, useValue: { getConfig: () => ({ authMode: 'keycloak', SERVER_BASE_URL: 'http://api.tiledesk.com/v2/', keycloak: { url: 'u', realm: 'r', clientId: 'c' } }) } },
        { provide: AUTH_SESSION_FACTORY, useValue: () => real },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    ks = TestBed.inject(KeycloakSessionService);
    await signIn();
    for (let i = 0; i < 3; i++) { http.get('http://api.tiledesk.com/v2/P1/x' + i).subscribe(); }
    await tick();
    backend.expectNone((r) => true);
    expect(kc.loginCalls.length).toBe(1);
  });
});
