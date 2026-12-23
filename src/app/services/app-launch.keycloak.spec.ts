import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { KeycloakSessionService } from '../core/keycloak-session';
import { AppConfigService } from './app-config.service';
import { AppLaunchService, isRefusedByAppsApi, isSelfSsoApp } from './app-launch.service';
import { AppStoreService } from './app-store.service';
import { LoggerService } from './logger/logger.service';
import { RoleService } from './role.service';
import { AppStoreInstallComponent } from '../app-store/app-store-install/app-store-install.component';
import { ExtIntegrationComponent } from '../integrations/list/ext-integration/ext-integration.component';

/**
 * Plan 12 Task 11: the four channel apps carry `attributes.auth: 'self-sso'` (D8) and sign the person in themselves.
 * In a Keycloak session the dashboard opens them with project_id and app_id only; the others keep the P11 notice;
 * legacy keeps the launch code.
 */
const LOG = { log: () => { }, error: () => { }, warn: () => { } };
const SECRET = 'Bearer SECRET-TOKEN';
const SELF_SSO_APP = { _id: 'A1', title: 'WhatsApp Business', version: 'v2', where: { appsstore: true }, attributes: { auth: 'self-sso' }, installActionURL: 'http://wa.test/configure', runURL: 'http://wa.test/configure', learnMore: JSON.stringify({ url: 'http://wa.test/detail?x=1' }) };
const PLAIN_APP = { _id: 'A2', title: 'Some app', version: 'v2', where: { appsstore: true }, installActionURL: 'http://app.test/configure', runURL: 'http://app.test/run' };

const get = (o: any) => new Promise<{ ok?: string; err?: any }>((res) => o.subscribe({ next: (v: string) => res({ ok: v }), error: (e: any) => res({ err: e }) }));

function launchSvc(session: any, create = jasmine.createSpy('createLaunchCode').and.returnValue(of({ code: 'c1', expires_in: 60 }))) {
  const s: any = new AppLaunchService({ getConfig: () => ({ SERVER_BASE_URL: 'http://api/' }) } as any, LOG as any, {} as any, session);
  s.createLaunchCode = create;
  return { s: s as AppLaunchService, create };
}

describe('Task 11: isSelfSsoApp', () => {
  it('reads attributes.auth, never the title', () => {
    expect(isSelfSsoApp(SELF_SSO_APP)).toBe(true);
    expect(isSelfSsoApp({ title: 'WhatsApp Business', version: 'v2' })).toBe(false);
    expect(isSelfSsoApp({ attributes: { auth: 'launch-code' } })).toBe(false);
    expect(isSelfSsoApp(undefined)).toBe(false);
    expect(AppLaunchService.isSelfSso(SELF_SSO_APP)).toBe(true);
  });
});

describe('Task 11: AppLaunchService.iframeCredentials for self-sso apps', () => {
  ['dual', 'keycloak'].forEach((mode) => {
    it(mode + ': a self-sso app gets no credential and no launch code is asked for', async () => {
      const { s, create } = launchSvc({ active: true, mode });
      const r = await get(s.iframeCredentials('P', 'whatsapp', SECRET, true));
      expect(r.ok).toBe('');
      expect(create).not.toHaveBeenCalled();
    });
    it(mode + ': a self-sso detail page (no launch app) opens too', async () => {
      const { s } = launchSvc({ active: true, mode });
      expect((await get(s.iframeCredentials('P', undefined, SECRET, true))).ok).toBe('');
    });
  });
  it('keycloak: an app without the field keeps refusing (P11 notice)', async () => {
    const { s } = launchSvc({ active: true, mode: 'keycloak' });
    const r = await get(s.iframeCredentials('P', undefined, SECRET, false));
    expect(r.ok).toBeUndefined();
    expect(r.err).toBeTruthy();
  });
  it('legacy: the self-sso field changes nothing, the four channels still get a launch code', async () => {
    const { s, create } = launchSvc({ active: false, mode: 'legacy' });
    expect((await get(s.iframeCredentials('P', 'whatsapp', SECRET, true))).ok).toBe('code=c1');
    expect(create).toHaveBeenCalledWith('P', 'whatsapp', SECRET);
  });
});

describe('Task 11: isRefusedByAppsApi counts only apps API errors', () => {
  const APPS = 'http://api.test/modules/apps/';
  it('an error of another API is not a refusal', () => {
    expect(isRefusedByAppsApi({ active: true, mode: 'dual' }, { status: 401, url: 'http://api.test/P1/requests' }, APPS)).toBe(false);
    expect(isRefusedByAppsApi({ active: true, mode: 'keycloak' }, { status: 400, url: 'http://wa.test/configure' }, APPS)).toBe(false);
  });
  it('an apps API error still is, as in P11', () => {
    expect(isRefusedByAppsApi({ active: true, mode: 'dual' }, { status: 401, url: APPS + 'api/apps?sort=score' }, APPS)).toBe(true);
    expect(isRefusedByAppsApi({ active: true, mode: 'keycloak' }, { status: 400, url: APPS + 'api/apps/A1' }, APPS)).toBe(true);
  });
  it('without a url (or a base) the P11 rule is unchanged', () => {
    expect(isRefusedByAppsApi({ active: true, mode: 'dual' }, { status: 403 }, APPS)).toBe(true);
    expect(isRefusedByAppsApi({ active: true, mode: 'dual' }, { status: 403, url: 'http://x/' })).toBe(true);
    expect(isRefusedByAppsApi({ active: false }, { status: 401, url: APPS }, APPS)).toBe(false);
  });
});

describe('Task 11: AppStoreService sends the Keycloak bearer', () => {
  function setup(session: any) {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        AppStoreService,
        { provide: AuthService, useValue: { user_bs: new BehaviorSubject<any>({ _id: 'u1', token: session.active ? session.user.token : 'JWT legacy.tok.en' }) } },
        { provide: LoggerService, useValue: LOG },
        { provide: AppConfigService, useValue: { getConfig: () => ({ appsUrl: 'http://api.test/modules/apps/' }) } },
        { provide: KeycloakSessionService, useValue: session },
      ]
    });
    return { svc: TestBed.inject(AppStoreService), http: TestBed.inject(HttpTestingController) };
  }
  const auth = (req: any) => req.request.headers.get('Authorization');

  it('keycloak session: list, detail, installation list, install and uninstall carry the current session bearer', () => {
    const session: any = { active: true, mode: 'keycloak', user: { token: 'Bearer kc-1' } };
    const { svc, http } = setup(session);
    session.user.token = 'Bearer kc-2'; // refreshed in place by the session
    svc.getApps().subscribe();
    svc.getAppDetail('A1').subscribe();
    svc.getInstallation('P1');
    svc.installAppVersionTwo('P1', 'A1').subscribe();
    svc.unistallNewApp('P1', 'A1').subscribe();
    const reqs = [
      http.expectOne('http://api.test/modules/apps/api/apps?sort=score'),
      http.expectOne('http://api.test/modules/apps/api/apps/A1'),
      http.expectOne('http://api.test/modules/apps/api/installation/P1'),
      http.expectOne((r) => r.method === 'POST' && r.url === 'http://api.test/modules/apps/api/installation'),
      http.expectOne((r) => r.method === 'DELETE' && r.url === 'http://api.test/modules/apps/api/installation/P1/A1'),
    ];
    reqs.forEach((r) => expect(auth(r) === 'Bearer kc-2').toBe(true));
  });

  it('legacy: the stored token as before (installs without the "JWT" prefix)', () => {
    const { svc, http } = setup({ active: false, mode: 'legacy' });
    svc.getApps().subscribe();
    svc.installAppVersionTwo('P1', 'A1').subscribe();
    expect(auth(http.expectOne('http://api.test/modules/apps/api/apps?sort=score')) === 'JWT legacy.tok.en').toBe(true);
    expect(auth(http.expectOne((r) => r.method === 'POST')) === 'legacy.tok.en').toBe(true);
  });
});

describe('Task 11: AppStoreInstallComponent opens a self-sso app', () => {
  async function open(o: { active: boolean; mode?: string; app: any; reason: string; launch: AppLaunchService }) {
    TestBed.configureTestingModule({
      declarations: [AppStoreInstallComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: ActivatedRoute, useValue: { params: of({ projectid: 'P1', appid: o.app._id, reason: o.reason }) } },
        { provide: Location, useValue: {} },
        { provide: AppStoreService, useValue: { getAppDetail: () => of(o.app), APPS_BASE_URL: 'http://api.test/modules/apps/' } },
        { provide: AppLaunchService, useValue: o.launch },
        { provide: AuthService, useValue: { user_bs: new BehaviorSubject({ token: SECRET }), project_bs: of({ _id: 'P1' }), isChromeVerGreaterThan100: of(true) } },
        { provide: Router, useValue: { navigate: () => { } } },
        { provide: LoggerService, useValue: LOG },
        { provide: RoleService, useValue: { checkRoleForCurrentProject: () => Promise.resolve(true) } },
        { provide: KeycloakSessionService, useValue: { active: o.active, mode: o.mode } },
      ]
    });
    const f = TestBed.createComponent(AppStoreInstallComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const iframe = f.nativeElement.querySelector('iframe');
    return { f, c: f.componentInstance, src: iframe ? iframe.getAttribute('src') : null, notice: f.nativeElement.querySelector('.app-unavailable') };
  }

  ['dual', 'keycloak'].forEach((mode) => {
    it(mode + ': configure opens with project_id and app_id only, no code, no token', async () => {
      const { s, create } = launchSvc({ active: true, mode });
      const p = await open({ active: true, mode, app: SELF_SSO_APP, reason: 'configure', launch: s });
      expect(p.notice).toBeNull();
      expect(p.src).toBe('http://wa.test/configure?project_id=P1&app_id=A1');
      expect(create).not.toHaveBeenCalled();
    });
    it(mode + ': detail opens with project_id and app_id only, keeping the declared path and query', async () => {
      const { s } = launchSvc({ active: true, mode });
      const p = await open({ active: true, mode, app: SELF_SSO_APP, reason: 'detail', launch: s });
      expect(p.notice).toBeNull();
      expect(p.src).toBe('http://wa.test/detail?x=1&project_id=P1&app_id=A1');
    });
    it(mode + ': the message posted to the iframe carries no token', async () => {
      const { s } = launchSvc({ active: true, mode });
      const p = await open({ active: true, mode, app: SELF_SSO_APP, reason: 'configure', launch: s });
      const msg = p.c.installMessage(SELF_SSO_APP);
      expect(msg.token).toBeUndefined();
      expect(JSON.stringify(msg).indexOf('SECRET') === -1).toBe(true);
    });
  });

  it('keycloak: an app without the field keeps the P11 notice', async () => {
    const { s } = launchSvc({ active: true, mode: 'keycloak' });
    const p = await open({ active: true, mode: 'keycloak', app: PLAIN_APP, reason: 'run', launch: s });
    expect(p.notice).not.toBeNull();
    expect(p.src).toBeNull();
  });

  it('legacy: the four channels keep the launch code, the field changes nothing', async () => {
    const { s, create } = launchSvc({ active: false, mode: 'legacy' });
    const p = await open({ active: false, mode: 'legacy', app: SELF_SSO_APP, reason: 'configure', launch: s });
    expect(create).toHaveBeenCalledWith('P1', 'whatsapp', SECRET);
    expect(p.src).toBe('http://wa.test/configure?project_id=P1&app_id=A1&code=c1');
  });
});

describe('Task 11: the integrations page opens a self-sso channel', () => {
  function render(o: { active: boolean; mode?: string; selfSso: boolean; launchApp?: string; launch: AppLaunchService }) {
    TestBed.configureTestingModule({
      declarations: [ExtIntegrationComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: AuthService, useValue: { user_bs: of({ token: SECRET }) } },
        { provide: AppLaunchService, useValue: o.launch },
        { provide: LoggerService, useValue: LOG },
        { provide: KeycloakSessionService, useValue: { active: o.active, mode: o.mode } },
      ]
    });
    const f = TestBed.createComponent(ExtIntegrationComponent);
    Object.assign(f.componentInstance, { renderUrl: 'http://wa.test/configure', id_project: 'P1', launchApp: o.launchApp, selfSso: o.selfSso, appId: 'A1' });
    f.componentInstance.ngOnChanges();
    f.detectChanges();
    const iframe = f.nativeElement.querySelector('iframe');
    return { src: iframe ? iframe.getAttribute('src') : null, notice: f.nativeElement.querySelector('.app-unavailable') };
  }

  ['dual', 'keycloak'].forEach((mode) => {
    it(mode + ': project_id and app_id only', () => {
      const { s, create } = launchSvc({ active: true, mode });
      const p = render({ active: true, mode, selfSso: true, launchApp: 'whatsapp', launch: s });
      expect(p.src).toBe('http://wa.test/configure?project_id=P1&app_id=A1');
      expect(p.notice).toBeNull();
      expect(create).not.toHaveBeenCalled();
    });
  });
  it('keycloak: a channel app without the field keeps the notice', () => {
    const { s } = launchSvc({ active: true, mode: 'keycloak' });
    const p = render({ active: true, mode: 'keycloak', selfSso: false, launchApp: 'whatsapp', launch: s });
    expect(p.notice).not.toBeNull();
    expect(p.src).toBeNull();
  });
  it('legacy: unchanged, the launch code and no app_id', () => {
    const { s } = launchSvc({ active: false, mode: 'legacy' });
    expect(render({ active: false, mode: 'legacy', selfSso: true, launchApp: 'whatsapp', launch: s }).src).toBe('http://wa.test/configure?project_id=P1&code=c1');
  });
});
