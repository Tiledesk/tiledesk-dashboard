import { NO_ERRORS_SCHEMA, Pipe, PipeTransform, SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AppConfigService } from './app-config.service';
import { AnalyticsEmbedService } from './analytics-embed.service';
import { LoggerService } from './logger/logger.service';
import { AuthService } from '../core/auth.service';
import { AUTH_SESSION_FACTORY, KeycloakSessionService } from '../core/keycloak-session';
import { KeycloakAuthInterceptor } from './interceptor/keycloak-auth.interceptor';
import { AnalyticsNewComponent } from '../analytics-new/analytics-new.component';
import { HomeAnalyticsEmbedComponent } from '../home-components/home-analytics-embed/home-analytics-embed.component';
import { fakeAuthSession } from '../testing/fake-auth-session';

@Pipe({ name: 'translate' })
class TranslateStubPipe implements PipeTransform { transform(v: string) { return v; } }

const EMBED = 'https://analytics.example.com/embed/';
const EMBED_ORIGIN = 'https://analytics.example.com';
const API = 'https://analytics.example.com/analyticsapi';

describe('Analytics + Keycloak session (Plan 9 T6)', () => {
  let fake: ReturnType<typeof fakeAuthSession>;
  let backend: HttpTestingController;
  let http: HttpClient;
  let ks: KeycloakSessionService;
  let claims: any;
  let user_bs: BehaviorSubject<any>;
  let route: any;
  let project_bs: BehaviorSubject<any>;

  function setup(authMode: string, signedIn: boolean, embedBase: string = EMBED) {
    fake = fakeAuthSession({ token: 'kc-session-token' });
    claims = { sub: 's1' };
    fake.session.claims = () => claims;
    route = { snapshot: { paramMap: convertToParamMap({ projectid: 'P1' }) }, parent: null };
    route.paramMap = new BehaviorSubject(route.snapshot.paramMap);
    const cfg = {
      authMode, SERVER_BASE_URL: 'http://api.tiledesk.com/v2/', analyticsApiBase: API, analyticsEmbedBase: embedBase,
      keycloak: { url: 'http://kc', realm: 'r', clientId: 'c' }
    };
    user_bs = new BehaviorSubject<any>({ _id: 'u1', token: signedIn ? 'Bearer kc-session-token' : 'JWT legacy.jwt.value' });
    project_bs = new BehaviorSubject<any>({ _id: 'P1' });
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      declarations: [AnalyticsNewComponent, HomeAnalyticsEmbedComponent, TranslateStubPipe],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: KeycloakAuthInterceptor, multi: true },
        { provide: AppConfigService, useValue: { getConfig: () => cfg } },
        { provide: AUTH_SESSION_FACTORY, useValue: () => fake.session },
        { provide: LoggerService, useValue: { log() { }, error() { }, warn() { }, debug() { } } },
        { provide: AuthService, useValue: { user_bs, project_bs } },
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: { navigate() { } } },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    ks = TestBed.inject(KeycloakSessionService);
  }
  async function signIn() {
    (ks as any).raw = { get: () => ({ toPromise: () => Promise.resolve({ _id: 'u1' }) }) };
    expect(await ks.start()).toBe('ready');
  }
  const tick = () => new Promise((r) => setTimeout(r, 10));
  afterEach(() => {
    backend.verify();
    // A signed-in session publishes its bridge on window; never leak it into other spec files (random order).
    delete (window as any).__tiledeskKeycloakBridge;
    for (const id of ['P1', 'P2', 'P3']) localStorage.removeItem(id); // the per-project JSON the dashboard stores
  });
  const BROWSER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
  /** Zones no test machine runs in, so a value can only come from the project. */
  const CHATHAM = 'Pacific/Chatham';
  const MARQUESAS = 'Pacific/Marquesas';
  const tzOf = (fixture: any) => new URL(srcOf(fixture)).searchParams.get('timezone');
  const projectOf = (fixture: any) => new URL(srcOf(fixture)).searchParams.get('project_id');

  it('keycloak session: no embed-token request', async () => {
    setup('keycloak', true);
    await signIn();
    const svc = TestBed.inject(AnalyticsEmbedService);
    let got: any;
    svc.getEmbedToken('P1', 'Bearer kc-session-token').subscribe((r) => (got = r));
    await tick();
    backend.expectNone(() => true);
    expect(!!got && got.token === 'kc-session-token').toBe(true);
  });

  it('keycloak session: analytics API request carries the session token', async () => {
    setup('keycloak', true);
    await signIn();
    http.get(API + '/api/v1/charts/x').subscribe();
    await tick();
    const req = backend.expectOne(API + '/api/v1/charts/x');
    expect(req.request.headers.get('Authorization')).toBe('Bearer kc-session-token');
    // an unrelated host still gets nothing, and the analytics API is not the tiledesk-server API
    http.get('https://other.example.com/x', { headers: { Authorization: 'Bearer kc-session-token' } }).subscribe();
    await tick();
    expect(backend.expectOne('https://other.example.com/x').request.headers.has('Authorization')).toBe(false);
    expect(ks.apiPath(API + '/api/v1/charts/x')).toBeUndefined();
  });

  function mountComponent() {
    const fixture = TestBed.createComponent(AnalyticsNewComponent);
    fixture.componentInstance.ngOnInit(); // user_bs -> fetchTokenAndSetUrl (not rendered: no real iframe)
    return fixture;
  }
  function fakeIframe(fixture: any) {
    const win = { postMessage: jasmine.createSpy('postMessage') };
    fixture.componentInstance.analyticsIframeRef = { nativeElement: { contentWindow: win } };
    return win;
  }

  const srcOf = (fixture: any) => (fixture.componentInstance.embedUrl as any).changingThisBreaksApplicationSecurity as string;
  /** The browser would go to another project without destroying the page (same route, new parameter). */
  function goToProject(id: string) {
    route.snapshot = { paramMap: convertToParamMap({ projectid: id }) };
    route.paramMap.next(route.snapshot.paramMap);
  }
  const REFRESH = { type: 'ANALYTICS_TOKEN_REFRESH_NEEDED' };

  // ── Plan 11: the iframe signs itself in, the dashboard only loads it ─────────────────────────

  describe('keycloakEmbedUrl', () => {
    async function service(embedBase?: string) {
      setup('keycloak', true, embedBase);
      await signIn();
      return TestBed.inject(AnalyticsEmbedService);
    }

    it('is <embedBase>?project_id=<id>[&context=home]#who=<identity>', async () => {
      const svc = await service();
      expect(svc.keycloakEmbedUrl('P1')).toBe(EMBED + '?project_id=P1#who=s1%7C');
      expect(svc.keycloakEmbedUrl('P1', 'home')).toBe(EMBED + '?project_id=P1&context=home#who=s1%7C');
      expect(svc.keycloakEmbedUrl('a&b=#c')).toBe(EMBED + '?project_id=a%26b%3D%23c#who=s1%7C');
    });

    it('keeps the query of analyticsEmbedBase, and drops its fragment', async () => {
      const svc = await service('https://analytics.example.com/embed?theme=dark&x=1#top');
      expect(svc.keycloakEmbedUrl('P1', 'home')).toBe(EMBED + '?theme=dark&x=1&project_id=P1&context=home#who=s1%7C');
    });

    it('accepts a same-origin relative base', async () => {
      const svc = await service('/analytics/embed/');
      expect(svc.keycloakEmbedUrl('P1')).toBe('/analytics/embed/?project_id=P1#who=s1%7C');
    });

    it('names the impersonator in who', async () => {
      const svc = await service();
      claims = { sub: 's1', impersonator: { id: 'admin1' } };
      expect(svc.keycloakEmbedUrl('P1')).toContain('#who=s1%7Cadmin1');
    });

    it("is '' without an identity, a project or a usable base", async () => {
      const svc = await service();
      expect(svc.keycloakEmbedUrl('')).toBe('');
      claims = undefined;
      expect(svc.keycloakEmbedUrl('P1')).toBe('');
      claims = {};
      expect(svc.keycloakEmbedUrl('P1')).toBe('');
      TestBed.resetTestingModule();
      expect((await service('http://')).keycloakEmbedUrl('P1')).toBe('');
    });

    it("is '' in a legacy session", () => {
      setup('legacy', false);
      expect(TestBed.inject(AnalyticsEmbedService).keycloakEmbedUrl('P1')).toBe('');
    });
  });

  for (const mode of ['dual', 'keycloak']) {
    it(`${mode}: the iframe gets project, timezone and identity in the URL, never a token`, async () => {
      setup(mode, true);
      await signIn();
      const fixture = mountComponent();
      backend.expectNone(() => true);
      const url = new URL(srcOf(fixture));
      expect(url.origin + url.pathname).toBe(EMBED);
      expect(url.searchParams.get('project_id')).toBe('P1');
      // The analytics ranges follow the project's timezone; this project has none saved: the browser's.
      expect(url.searchParams.get('timezone')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
      expect(url.hash).toBe('#who=s1%7C');
      expect(/token/i.test(url.href)).toBe(false);
      fixture.destroy();
      const home = mountHome();
      expect(srcOf(home)).toBe(EMBED + '?project_id=P1&context=home#who=s1%7C');
      home.destroy();
    });

    it(`${mode}: the iframe gets the project's exact timezone, encoded`, async () => {
      setup(mode, true);
      project_bs.next({ _id: 'P1', operatingHours: JSON.stringify({ tzname: 'Etc/GMT+5' }) });
      await signIn();
      const fixture = mountComponent();
      expect(new URL(srcOf(fixture)).searchParams.get('timezone')).toBe('Etc/GMT+5');
      expect(srcOf(fixture)).toBe(EMBED + '?project_id=P1&timezone=Etc%2FGMT%2B5#who=s1%7C');
      fixture.destroy();
    });

    it(`${mode}: no message with a token, on load or on a refresh request`, async () => {
      setup(mode, true);
      await signIn();
      const force = spyOn(fake.session as any, 'forceRefresh').and.callThrough();
      for (const fixture of [mountComponent(), mountHome()] as any[]) {
        const win = fakeIframe(fixture);
        fixture.componentInstance.onAnalyticsIframeLoad();
        fixture.componentInstance.handleMessage({ data: REFRESH, source: win, origin: EMBED_ORIGIN });
        await tick();
        expect(win.postMessage).not.toHaveBeenCalled();
        expect(fixture.componentInstance.loading).toBe(false);
        fixture.destroy();
      }
      expect(force).not.toHaveBeenCalled();
      backend.expectNone(() => true);
    });
  }

  it('keycloak: the KB chart click still reaches the iframe on load', async () => {
    setup('keycloak', true);
    await signIn();
    TestBed.inject(AnalyticsEmbedService).queueKbChartClick({ chartId: 'answered', kbId: 'kb1', projectId: 'P1', from: 'f', to: 't' });
    const fixture = mountComponent();
    const win = fakeIframe(fixture);
    fixture.componentInstance.onAnalyticsIframeLoad();
    expect(win.postMessage.calls.allArgs()).toEqual([[
      { type: 'ANALYTICS_KB_CHART_CLICK', source: 'knowledge-bases', chartId: 'answered', kbId: 'kb1', projectId: 'P1', from: 'f', to: 't' },
      EMBED_ORIGIN
    ]]);
    fixture.destroy();
  });

  it('keycloak: a project switch changes the iframe URL', async () => {
    setup('keycloak', true);
    await signIn();
    const fixture = mountComponent();
    fixture.componentInstance.onAnalyticsIframeLoad();
    goToProject('P2');
    project_bs.next({ _id: 'P2' });
    expect(new URL(srcOf(fixture)).searchParams.get('project_id')).toBe('P2');
    expect(fixture.componentInstance.loading).toBe(true);
    fixture.destroy();
    const home = mountHome();
    home.componentInstance.projectId = 'P2';
    home.componentInstance.ngOnChanges({ projectId: new SimpleChange('P1', 'P2', false) });
    expect(new URL(srcOf(home)).searchParams.get('project_id')).toBe('P2');
    home.destroy();
  });

  it("keycloak: after a project switch the iframe gets the new project's timezone, never the previous one's", async () => {
    setup('keycloak', true);
    project_bs.next({ _id: 'P1', operatingHours: JSON.stringify({ tzname: CHATHAM }) });
    await signIn();
    const fixture = mountComponent();
    fixture.componentInstance.onAnalyticsIframeLoad();
    expect(srcOf(fixture)).toBe(EMBED + '?project_id=P1&timezone=Pacific%2FChatham#who=s1%7C');
    // The route moves first; the project is still the previous one: never its timezone (none stored: the browser's).
    goToProject('P2');
    expect(projectOf(fixture)).toBe('P2');
    expect(tzOf(fixture)).toBe(BROWSER_TZ);
    expect(fixture.componentInstance.loading).toBe(true);
    // The project arrives with another timezone: corrected once.
    project_bs.next({ _id: 'P2', operatingHours: { tzname: 'Etc/GMT+5' } });
    expect(srcOf(fixture)).toBe(EMBED + '?project_id=P2&timezone=Etc%2FGMT%2B5#who=s1%7C');
    // The same project again keeps the same iframe source.
    const before = fixture.componentInstance.embedUrl;
    fixture.componentInstance.onAnalyticsIframeLoad();
    project_bs.next({ ...project_bs.value });
    expect(fixture.componentInstance.embedUrl === before).toBe(true);
    expect(fixture.componentInstance.loading).toBe(false);
    // The project first, then the route: the new project's timezone too.
    project_bs.next({ _id: 'P3', operatingHours: { tzname: 'Asia/Tokyo' } });
    expect(srcOf(fixture)).toBe(EMBED + '?project_id=P2&timezone=Etc%2FGMT%2B5#who=s1%7C');
    goToProject('P3');
    expect(srcOf(fixture)).toBe(EMBED + '?project_id=P3&timezone=Asia%2FTokyo#who=s1%7C');
    fixture.destroy();
  });

  it("keycloak: Back from P2 to P1 settles with P1's timezone, though project_bs stays P2 (I-R1)", async () => {
    setup('keycloak', true);
    const p1 = { _id: 'P1', operatingHours: JSON.stringify({ tzname: CHATHAM }) };
    project_bs.next(p1);
    localStorage.setItem('P1', JSON.stringify(p1));
    await signIn();
    const fixture = mountComponent();
    fixture.componentInstance.onAnalyticsIframeLoad();
    goToProject('P2');
    project_bs.next({ _id: 'P2', operatingHours: { tzname: MARQUESAS } });
    fixture.componentInstance.onAnalyticsIframeLoad();
    expect(tzOf(fixture)).toBe(MARQUESAS);
    goToProject('P1'); // nobody publishes P1 again
    expect(srcOf(fixture)).toBe(EMBED + '?project_id=P1&timezone=Pacific%2FChatham#who=s1%7C');
    fixture.componentInstance.onAnalyticsIframeLoad();
    expect(fixture.componentInstance.loading).toBe(false);
    fixture.destroy();
  });

  it('keycloak: the stored project JSON gives the timezone while project_bs holds no matching project', async () => {
    setup('keycloak', true);
    project_bs.next(null);
    localStorage.setItem('P1', JSON.stringify({ _id: 'P1', operatingHours: JSON.stringify({ tzname: CHATHAM }) }));
    await signIn();
    const fixture = mountComponent();
    expect(tzOf(fixture)).toBe(CHATHAM);
    fixture.destroy();
    // A stored JSON that names another project is not used.
    localStorage.setItem('P1', JSON.stringify({ _id: 'P2', operatingHours: JSON.stringify({ tzname: CHATHAM }) }));
    const other = mountComponent();
    expect(tzOf(other)).toBe(BROWSER_TZ);
    other.destroy();
  });

  it("keycloak: with neither, the browser's timezone, corrected once when the project arrives", async () => {
    setup('keycloak', true);
    project_bs.next({ _id: 'P2', operatingHours: { tzname: MARQUESAS } });
    localStorage.setItem('P1', 'not json');
    await signIn();
    const fixture = mountComponent();
    expect(srcOf(fixture)).toBe(EMBED + `?project_id=P1&timezone=${encodeURIComponent(BROWSER_TZ)}#who=s1%7C`);
    fixture.componentInstance.onAnalyticsIframeLoad();
    project_bs.next({ _id: 'P1', operatingHours: { tzname: CHATHAM } });
    expect(tzOf(fixture)).toBe(CHATHAM);
    expect(fixture.componentInstance.loading).toBe(true);
    fixture.componentInstance.onAnalyticsIframeLoad();
    const settled = fixture.componentInstance.embedUrl;
    project_bs.next({ ...project_bs.value });
    expect(fixture.componentInstance.embedUrl === settled).toBe(true);
    expect(fixture.componentInstance.loading).toBe(false);
    fixture.destroy();
  });

  it('keycloak: an unchanged URL keeps the same iframe source', async () => {
    setup('keycloak', true);
    await signIn();
    for (const fixture of [mountComponent(), mountHome()] as any[]) {
      const before = fixture.componentInstance.embedUrl;
      fixture.componentInstance.onAnalyticsIframeLoad();
      user_bs.next({ ...user_bs.value });
      goToProject('P1');
      expect(fixture.componentInstance.embedUrl === before).toBe(true); // a new object would reload the iframe
      expect(fixture.componentInstance.loading).toBe(false);
      fixture.destroy();
    }
  });

  it('keycloak: without an identity no iframe is built, and it appears when there is one', async () => {
    setup('keycloak', true);
    await signIn();
    claims = undefined;
    for (const fixture of [mountComponent(), mountHome()] as any[]) {
      claims = undefined;
      user_bs.next({ ...user_bs.value });
      expect(fixture.componentInstance.embedUrl).toBeNull();
      expect(fixture.componentInstance.tokenError).toBe(true);
      expect(fixture.componentInstance.loading).toBe(false);
      claims = { sub: 's1' };
      user_bs.next({ ...user_bs.value });
      expect(fixture.componentInstance.embedUrl).not.toBeNull();
      expect(fixture.componentInstance.tokenError).toBe(false);
      fixture.destroy();
    }
  });

  it('legacy: a project parameter change does nothing, as before', async () => {
    setup('legacy', false);
    const fixture = mountComponent();
    backend.expectOne(API + '/api/v1/embed-token').flush({ token: 'embed.jwt', expires_in: 3600, type: 'Bearer' });
    const before = fixture.componentInstance.embedUrl;
    goToProject('P2');
    backend.expectNone(() => true);
    expect(fixture.componentInstance.embedUrl === before).toBe(true);
    fixture.destroy();
  });

  it('legacy session: embed-token flow unchanged', async () => {
    setup('legacy', false);
    const fixture = mountComponent();
    const req = backend.expectOne(API + '/api/v1/embed-token');
    expect(req.request.method).toBe('POST');
    req.flush({ token: 'embed.jwt', expires_in: 3600, type: 'Bearer' });
    const src = (fixture.componentInstance.embedUrl as any).changingThisBreaksApplicationSecurity as string;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(src).toBe(`${EMBED}?token=embed.jwt&timezone=${encodeURIComponent(tz)}`);
    fixture.destroy();
  });

  // ── Plan 9 final fix wave ──────────────────────────────────────────────────────────────────

  function mountHome(projectId = 'P1') {
    const fixture = TestBed.createComponent(HomeAnalyticsEmbedComponent);
    fixture.componentInstance.projectId = projectId;
    fixture.componentInstance.ngOnInit();
    return fixture;
  }

  it('legacy: the refreshed embed token message carries projectId (A-I1)', async () => {
    setup('legacy', false);
    const fixture = mountComponent();
    backend.expectOne(API + '/api/v1/embed-token').flush({ token: 'embed.jwt', expires_in: 3600, type: 'Bearer' });
    const win = fakeIframe(fixture);
    (fixture.componentInstance as any).handleMessage({ data: { type: 'ANALYTICS_TOKEN_REFRESH_NEEDED' }, source: win, origin: EMBED_ORIGIN });
    await tick();
    expect(win.postMessage).toHaveBeenCalledTimes(1);
    const [msg] = win.postMessage.calls.mostRecent().args;
    expect(msg.type).toBe('ANALYTICS_TOKEN');
    expect(msg.projectId).toBe('P1');
    fixture.destroy();
  });

  it('home embed, legacy: the refreshed embed token message carries projectId (A-I1)', async () => {
    setup('legacy', false);
    const fixture = mountHome();
    backend.expectOne(API + '/api/v1/embed-token').flush({ token: 'embed.jwt', expires_in: 3600, type: 'Bearer' });
    const win = fakeIframe(fixture);
    (fixture.componentInstance as any).handleMessage({ data: { type: 'ANALYTICS_TOKEN_REFRESH_NEEDED' }, source: win, origin: EMBED_ORIGIN });
    await tick();
    expect(win.postMessage.calls.mostRecent().args[0].projectId).toBe('P1');
    fixture.destroy();
  });

  it('keycloak: an unusable embed origin shows configError and builds no iframe', async () => {
    setup('keycloak', true, 'http://');
    await signIn();
    const fixture = mountComponent();
    expect(fixture.componentInstance.configError).toBe(true);
    expect(fixture.componentInstance.embedUrl).toBeNull();
    fixture.destroy();
    const home = mountHome();
    expect(home.componentInstance.configError).toBe(true);
    expect(home.componentInstance.embedUrl).toBeNull();
    home.destroy();
  });
});
