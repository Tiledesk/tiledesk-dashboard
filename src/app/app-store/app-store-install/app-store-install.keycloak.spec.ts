import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { KeycloakSessionService } from '../../core/keycloak-session';
import { AppLaunchService } from 'app/services/app-launch.service';
import { AppStoreService } from 'app/services/app-store.service';
import { LoggerService } from '../../services/logger/logger.service';
import { RoleService } from 'app/services/role.service';
import { AppStoreInstallComponent } from './app-store-install.component';

describe('AppStoreInstallComponent.installMessage', () => {
  function cmp(active: boolean) {
    const c: any = Object.create(AppStoreInstallComponent.prototype);
    c.project = { _id: 'P1' };
    c.TOKEN = 'Bearer SECRET';
    c.keycloakSession = { active };
    return c;
  }
  it('legacy: posts the token for apps without launch codes, as today', () => {
    expect(cmp(false).installMessage({ title: 'Some app' }).token).toBe('Bearer SECRET');
  });
  it('keycloak: never posts the token', () => {
    const m = cmp(true).installMessage({ title: 'Some app' });
    expect(m.token).toBeUndefined();
    expect(JSON.stringify(m)).not.toContain('SECRET');
    expect(m.appname).toBe('Some app');
  });
});

describe('AppStoreInstallComponent: an app that cannot open', () => {
  const V2 = { title: 'Some app', version: 'v2', runURL: 'about:blank', where: { appsstore: true } };
  let navigate: jasmine.Spy;

  async function open(o: { active: boolean; credentials?: Observable<string>; detail?: Observable<any>; calledby?: string }) {
    navigate = jasmine.createSpy('navigate');
    const log = { log: () => { }, error: () => { }, warn: () => { } };
    TestBed.configureTestingModule({
      declarations: [AppStoreInstallComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: ActivatedRoute, useValue: { params: of({ projectid: 'P1', appid: 'A1', reason: 'run', calledby: o.calledby }) } },
        { provide: Location, useValue: {} },
        { provide: AppStoreService, useValue: { getAppDetail: () => o.detail || of(V2) } },
        { provide: AppLaunchService, useValue: { iframeCredentials: () => o.credentials || of('token=t') } },
        { provide: AuthService, useValue: { user_bs: new BehaviorSubject({ token: 't' }), project_bs: of({ _id: 'P1' }), isChromeVerGreaterThan100: of(true) } },
        { provide: Router, useValue: { navigate } },
        { provide: LoggerService, useValue: log },
        { provide: RoleService, useValue: { checkRoleForCurrentProject: () => Promise.resolve(true) } },
        { provide: KeycloakSessionService, useValue: { active: o.active } },
      ]
    });
    const f = TestBed.createComponent(AppStoreInstallComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const q = (s: string) => f.nativeElement.querySelector(s);
    return { q, notice: () => q('.app-unavailable'), spinner: () => q('loading-spinner'), iframe: () => q('iframe') };
  }

  it('keycloak: no credential -> the notice with a back link, no spinner, no iframe', async () => {
    const p = await open({ active: true, credentials: throwError(new Error('no')) });
    expect(p.notice()).not.toBeNull();
    expect(p.notice().textContent).toContain('AppStoreAppUnavailable');
    expect(p.spinner()).toBeNull();
    expect(p.iframe()).toBeNull();
    p.q('.app-unavailable-back').click();
    expect(navigate).toHaveBeenCalledWith(['project/P1/app-store']);
  });
  it('keycloak: opened from the home, the back link goes to the home', async () => {
    const p = await open({ active: true, credentials: throwError(new Error('no')), calledby: 'h' });
    p.q('.app-unavailable-back').click();
    expect(navigate).toHaveBeenCalledWith(['project/P1/home']);
  });
  [401, 403].forEach((status) => {
    it('keycloak: the apps API refuses the session (' + status + ') -> the notice, no endless spinner', async () => {
      const p = await open({ active: true, detail: throwError({ status }) });
      expect(p.notice()).not.toBeNull();
      expect(p.spinner()).toBeNull();
    });
  });
  it('keycloak: the apps API is down (500) -> no spinner, and no claim about the sign-in', async () => {
    const p = await open({ active: true, detail: throwError({ status: 500 }) });
    expect(p.notice()).toBeNull();
    expect(p.spinner()).toBeNull();
  });
  it('keycloak: a launch code -> the app opens, no notice', async () => {
    const p = await open({ active: true, credentials: of('code=c') });
    expect(p.notice()).toBeNull();
    expect(p.iframe()).not.toBeNull();
  });
  it('legacy: the app opens, no notice', async () => {
    const p = await open({ active: false });
    expect(p.notice()).toBeNull();
    expect(p.iframe()).not.toBeNull();
  });
  it('legacy: an error stops the spinner and shows no notice, as today', async () => {
    const p = await open({ active: false, credentials: throwError(new Error('no')) });
    expect(p.notice()).toBeNull();
    expect(p.spinner()).toBeNull();
  });
  it('legacy: a refused apps API is unchanged (no notice)', async () => {
    const p = await open({ active: false, detail: throwError({ status: 401 }) });
    expect(p.notice()).toBeNull();
    expect(p.spinner()).not.toBeNull();
  });
});
