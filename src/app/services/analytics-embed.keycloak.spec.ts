import { Component, NO_ERRORS_SCHEMA, Pipe, PipeTransform } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AppConfigService } from './app-config.service';
import { AnalyticsEmbedService } from './analytics-embed.service';
import { LoggerService } from './logger/logger.service';
import { AuthService } from '../core/auth.service';
import { AUTH_SESSION_FACTORY, KeycloakSessionService } from '../core/keycloak-session';
import { KeycloakAuthInterceptor } from './interceptor/keycloak-auth.interceptor';
import { AnalyticsNewComponent } from '../analytics-new/analytics-new.component';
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

  function setup(authMode: string, signedIn: boolean) {
    fake = fakeAuthSession({ token: 'kc-session-token' });
    const cfg = {
      authMode, SERVER_BASE_URL: 'http://api.tiledesk.com/v2/', analyticsApiBase: API, analyticsEmbedBase: EMBED,
      keycloak: { url: 'http://kc', realm: 'r', clientId: 'c' }
    };
    const user_bs = new BehaviorSubject<any>({ _id: 'u1', token: signedIn ? 'Bearer kc-session-token' : 'JWT legacy.jwt.value' });
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      declarations: [AnalyticsNewComponent, TranslateStubPipe],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: KeycloakAuthInterceptor, multi: true },
        { provide: AppConfigService, useValue: { getConfig: () => cfg } },
        { provide: AUTH_SESSION_FACTORY, useValue: () => fake.session },
        { provide: LoggerService, useValue: { log() { }, error() { }, warn() { }, debug() { } } },
        { provide: AuthService, useValue: { user_bs, project_bs: new BehaviorSubject<any>({ _id: 'P1' }) } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'P1' } }, parent: null } },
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
  afterEach(() => backend.verify());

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

  it('keycloak session: iframe src has no token parameter', async () => {
    setup('keycloak', true);
    await signIn();
    const fixture = mountComponent();
    backend.expectNone(() => true);
    const src = (fixture.componentInstance.embedUrl as any).changingThisBreaksApplicationSecurity as string;
    expect(src.indexOf(EMBED)).toBe(0);
    expect(/token/i.test(src)).toBe(false);
    fixture.destroy();
  });

  it('posts ANALYTICS_TOKEN to the embed origin only', async () => {
    setup('keycloak', true);
    await signIn();
    const fixture = mountComponent();
    const win = fakeIframe(fixture);
    fixture.componentInstance.onAnalyticsIframeLoad();
    await tick();
    expect(win.postMessage.calls.count()).toBe(1);
    const [msg, target] = win.postMessage.calls.mostRecent().args;
    expect(msg.type).toBe('ANALYTICS_TOKEN');
    expect(msg.token === 'kc-session-token').toBe(true);
    expect(msg.projectId).toBe('P1');
    expect(target).toBe(EMBED_ORIGIN);
    // after a refresh the NEXT post carries the new current token (not a cached one)
    fake.refresh('kc-session-token-2');
    (fixture.componentInstance as any).handleMessage({ data: { type: 'ANALYTICS_TOKEN_REFRESH_NEEDED' }, source: win, origin: EMBED_ORIGIN });
    await tick();
    expect(win.postMessage.calls.count()).toBe(2);
    expect(win.postMessage.calls.mostRecent().args[0].token === 'kc-session-token-2').toBe(true);
    fixture.destroy();
  });

  it('ignores refresh requests from other origins', async () => {
    setup('keycloak', true);
    await signIn();
    const fixture = mountComponent();
    const win = fakeIframe(fixture);
    const h = (e: any) => (fixture.componentInstance as any).handleMessage(e);
    h({ data: { type: 'ANALYTICS_TOKEN_REFRESH_NEEDED' }, source: win, origin: 'https://evil.example.com' });
    h({ data: { type: 'ANALYTICS_TOKEN_REFRESH_NEEDED' }, source: {}, origin: EMBED_ORIGIN }); // not the iframe's window
    await tick();
    expect(win.postMessage).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('legacy session: embed-token flow unchanged', async () => {
    setup('legacy', false);
    const fixture = mountComponent();
    const req = backend.expectOne(API + '/api/v1/embed-token');
    expect(req.request.method).toBe('POST');
    req.flush({ token: 'embed.jwt', expires_in: 3600, type: 'Bearer' });
    const src = (fixture.componentInstance.embedUrl as any).changingThisBreaksApplicationSecurity as string;
    expect(src).toContain('?token=embed.jwt');
    fixture.destroy();
  });
});
