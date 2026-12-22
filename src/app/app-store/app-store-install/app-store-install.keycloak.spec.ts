import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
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

  async function open(o: { active: boolean; mode?: string; params?: Observable<any>; byApp?: { [id: string]: Observable<any> }; credentials?: Observable<string>; detail?: Observable<any>; calledby?: string }) {
    navigate = jasmine.createSpy('navigate');
    const log = { log: () => { }, error: () => { }, warn: () => { } };
    TestBed.configureTestingModule({
      declarations: [AppStoreInstallComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: ActivatedRoute, useValue: { params: o.params || of({ projectid: 'P1', appid: 'A1', reason: 'run', calledby: o.calledby }) } },
        { provide: Location, useValue: {} },
        { provide: AppStoreService, useValue: { getAppDetail: (id: string) => (o.byApp && o.byApp[id]) || o.detail || of(V2) } },
        { provide: AppLaunchService, useValue: { iframeCredentials: () => o.credentials || of('token=t') } },
        { provide: AuthService, useValue: { user_bs: new BehaviorSubject({ token: 't' }), project_bs: of({ _id: 'P1' }), isChromeVerGreaterThan100: of(true) } },
        { provide: Router, useValue: { navigate } },
        { provide: LoggerService, useValue: log },
        { provide: RoleService, useValue: { checkRoleForCurrentProject: () => Promise.resolve(true) } },
        { provide: KeycloakSessionService, useValue: { active: o.active, mode: o.mode } },
      ]
    });
    const f = TestBed.createComponent(AppStoreInstallComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const q = (s: string) => f.nativeElement.querySelector(s);
    return { f, q, notice: () => q('.app-unavailable'), spinner: () => q('loading-spinner'), iframe: () => q('iframe') };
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
  [400, 404].forEach((status) => {
    it('keycloak mode: the apps API is not mounted (' + status + ') -> the notice, no spinner', async () => {
      const p = await open({ active: true, mode: 'keycloak', detail: throwError({ status }) });
      expect(p.notice()).not.toBeNull();
      expect(p.q('.app-unavailable-back')).not.toBeNull();
      expect(p.spinner()).toBeNull();
    });
    it('dual: ' + status + ' is an error like any other, no notice', async () => {
      const p = await open({ active: true, mode: 'dual', detail: throwError({ status }) });
      expect(p.notice()).toBeNull();
    });
  });
  it('keycloak mode: 500 makes no claim about the sign-in', async () => {
    const p = await open({ active: true, mode: 'keycloak', detail: throwError({ status: 500 }) });
    expect(p.notice()).toBeNull();
  });

  describe('going from one app to another', () => {
    const go = (id: string) => ({ projectid: 'P1', appid: id, reason: 'run' });
    async function two(byApp: { [id: string]: Observable<any> }, active = true) {
      const params = new BehaviorSubject<any>(go('A'));
      const p = await open({ active, params, byApp });
      const next = async () => { params.next(go('B')); p.f.detectChanges(); };
      return { ...p, next, cd: () => p.f.detectChanges() };
    }
    it('a late refusal of the first app does not put the notice on the second', async () => {
      const a = new Subject<any>();
      const p = await two({ A: a, B: of(V2) });
      await p.next();
      a.error({ status: 401 });
      p.cd();
      expect(p.notice()).toBeNull();
      expect(p.iframe()).not.toBeNull();
    });
    it('a late answer of the first app does not remove the notice of the second', async () => {
      const a = new Subject<any>();
      const p = await two({ A: a, B: throwError({ status: 401 }) });
      await p.next();
      a.next(V2);
      p.cd();
      expect(p.notice()).not.toBeNull();
      expect(p.iframe()).toBeNull();
    });
    [true, false].forEach((active) => {
      it('the spinner is back while the second app loads, without the first one\'s page or notice (keycloak session: ' + active + ')', async () => {
        const p = await two({ A: active ? throwError({ status: 401 }) : of(V2), B: new Subject<any>() }, active);
        await p.next();
        expect(p.spinner()).not.toBeNull();
        expect(p.notice()).toBeNull();
        expect(p.iframe()).toBeNull();
      });
    });
    it('the spinner hidden by the first app\'s load is visible again for the second', async () => {
      const p = await two({ A: of(V2), B: new Subject<any>() }, false);
      p.spinner().classList.add('hide-stretchspinner'); // what the load handler does
      await p.next();
      expect(p.spinner().classList.contains('hide-stretchspinner')).toBe(false);
    });
    it('a broken app record does not stop the next app from opening', async () => {
      const p = await two({ A: of({ ...V2, runURL: null }), B: of(V2) }, false);
      await p.next();
      expect(p.iframe()).not.toBeNull();
    });
    it('after the page is left, a late answer changes nothing', async () => {
      const a = new Subject<any>();
      const p = await two({ A: a });
      p.f.destroy();
      expect(a.observers.length).toBe(0);
    });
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
