import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { NotifyService } from 'app/core/notify.service';
import { AppConfigService } from 'app/services/app-config.service';
import { AppStoreService } from 'app/services/app-store.service';
import { BrandService } from 'app/services/brand.service';
import { IntegrationService } from 'app/services/integration.service';
import { ProjectPlanService } from 'app/services/project-plan.service';
import { RoleService } from 'app/services/role.service';
import { RolesService } from 'app/services/roles.service';
import { UsersService } from 'app/services/users.service';
import { AuthService } from 'app/core/auth.service';
import { KeycloakSessionService } from 'app/core/keycloak-session';
import { AppLaunchService } from 'app/services/app-launch.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { IntegrationsComponent } from './integrations.component';
import { ExtIntegrationComponent } from './list/ext-integration/ext-integration.component';
import { INTEGRATIONS_CATEGORIES, INTEGRATIONS_KEYS } from './utils';

const LOG = { log: () => { }, error: () => { }, warn: () => { } };

describe('ExtIntegrationComponent: an app that cannot open', () => {
  function render(active: boolean, credentials: () => any) {
    TestBed.configureTestingModule({
      declarations: [ExtIntegrationComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: AuthService, useValue: { user_bs: of({ token: 't' }) } },
        { provide: AppLaunchService, useValue: { iframeCredentials: credentials } },
        { provide: LoggerService, useValue: LOG },
        { provide: KeycloakSessionService, useValue: { active } },
      ]
    });
    const f = TestBed.createComponent(ExtIntegrationComponent);
    f.componentInstance.renderUrl = 'about:blank';
    f.componentInstance.ngOnChanges();
    f.detectChanges();
    return f;
  }
  function open(active: boolean, credentials: any) {
    const f = render(active, () => credentials);
    const q = (s: string) => f.nativeElement.querySelector(s);
    return { notice: q('.app-unavailable'), iframe: q('iframe'), spinner: q('loading-spinner') };
  }
  it('keycloak: no credential -> the notice, no iframe, no spinner', () => {
    const p = open(true, throwError(new Error('no')));
    expect(p.notice && p.notice.textContent).toContain('AppStoreAppUnavailable');
    expect(p.iframe).toBeNull();
    expect(p.spinner).toBeNull();
  });
  it('keycloak: a launch code -> the app opens, no notice', () => {
    const p = open(true, of('code=c'));
    expect(p.notice).toBeNull();
    expect(p.iframe).not.toBeNull();
  });
  [true, false].forEach((active) => {
    it('while the next app waits for its credential the previous one is gone (keycloak session: ' + active + ')', () => {
      let credentials: any = of('code=a');
      const f = render(active, () => credentials);
      const src = () => { const i = f.nativeElement.querySelector('iframe'); return i && i.getAttribute('src'); };
      expect(src()).toContain('code=a');
      const pending = new Subject<string>();
      credentials = pending;
      f.componentInstance.ngOnChanges();
      f.detectChanges();
      expect(src()).toBeNull();
      expect(f.nativeElement.querySelector('loading-spinner')).not.toBeNull();
      pending.next('code=b');
      f.detectChanges();
      expect(src()).toContain('code=b');
    });
  });
  it('legacy: an error shows no notice, as today', () => {
    expect(open(false, throwError(new Error('no'))).notice).toBeNull();
  });
});

describe('IntegrationsComponent: the apps API refuses the session', () => {
  function cmp(active: boolean, error: any, mode?: string) {
    const c: any = Object.create(IntegrationsComponent.prototype);
    Object.assign(c, {
      logger: LOG, availableApps: [], integrations: [], keycloakSession: { active, mode },
      appService: { getApps: () => throwError(error) },
      checkPlan: () => Promise.resolve(true), initializeIntegration: () => ({}), changeRoute: () => { },
    });
    return c;
  }
  const settled = (p: Promise<any>) => Promise.race([p.then(() => true), new Promise((r) => setTimeout(() => r(false), 20))]);
  const select = async (c: any, key: string, category: string) => {
    c.onIntegrationSelect({ key, category });
    await new Promise((r) => setTimeout(r));
    return c.integrationSelectedType;
  };

  it('keycloak: the page goes on without the apps, and a channel app shows the notice', async () => {
    const c = cmp(true, { status: 401 });
    expect(await settled(c.getApps())).toBe(true);
    expect(await select(c, INTEGRATIONS_KEYS.WHATSAPP, INTEGRATIONS_CATEGORIES.CHANNEL)).toBe('unavailable');
  });
  it('keycloak: integrations that are not apps show no notice', async () => {
    const c = cmp(true, { status: 401 });
    await settled(c.getApps());
    expect(await select(c, INTEGRATIONS_KEYS.OPENAI, INTEGRATIONS_CATEGORIES.AI)).toBe('none');
    expect(await select(c, INTEGRATIONS_KEYS.ELEVENLABS, INTEGRATIONS_CATEGORIES.VOICE)).toBe('none');
  });
  it('keycloak: the apps API is down (500) -> the page goes on, no claim about the sign-in', async () => {
    const c = cmp(true, { status: 500 });
    expect(await settled(c.getApps())).toBe(true);
    expect(await select(c, INTEGRATIONS_KEYS.WHATSAPP, INTEGRATIONS_CATEGORIES.CHANNEL)).toBe('none');
  });
  it('keycloak mode: the apps API is not mounted (400) -> the notice; in dual a 400 is not a refusal', async () => {
    const kc = cmp(true, { status: 400 }, 'keycloak');
    await settled(kc.getApps());
    expect(await select(kc, INTEGRATIONS_KEYS.WHATSAPP, INTEGRATIONS_CATEGORIES.CHANNEL)).toBe('unavailable');
    const dual = cmp(true, { status: 400 }, 'dual');
    await settled(dual.getApps());
    expect(await select(dual, INTEGRATIONS_KEYS.WHATSAPP, INTEGRATIONS_CATEGORIES.CHANNEL)).toBe('none');
  });
  it('keycloak: a later list that loads clears the refusal', async () => {
    const c = cmp(true, { status: 401 });
    await settled(c.getApps());
    c.appService = { getApps: () => of({ apps: [] }) };
    await settled(c.getApps());
    expect(await select(c, INTEGRATIONS_KEYS.WHATSAPP, INTEGRATIONS_CATEGORIES.CHANNEL)).toBe('none');
  });
  it('keycloak: on the page, the notice is visible and the spinner is gone', async () => {
    TestBed.configureTestingModule({
      declarations: [IntegrationsComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: LoggerService, useValue: LOG },
        { provide: BrandService, useValue: { getBrand: () => ({}) } },
        { provide: KeycloakSessionService, useValue: { active: true, mode: 'keycloak' } },
        { provide: AppStoreService, useValue: { getApps: () => throwError({ status: 400 }) } },
        { provide: IntegrationService, useValue: { getAllIntegrations: () => of([]) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
        ...[AuthService, UsersService, NotifyService, Router, ProjectPlanService, AppConfigService, RoleService, RolesService]
          .map((provide) => ({ provide, useValue: {} })),
      ]
    });
    spyOn(IntegrationsComponent.prototype, 'ngOnInit');
    const f = TestBed.createComponent(IntegrationsComponent);
    const c: any = f.componentInstance;
    Object.assign(c, { permissionChecked: true, isAuthorized: true, project: { _id: 'P1' }, checkPlan: () => Promise.resolve(true), changeRoute: () => { }, initializeIntegration: () => ({}) });
    f.detectChanges();
    expect(f.nativeElement.querySelector('loading-spinner')).not.toBeNull();
    await settled(c.getApps());
    c.getIntegrations();
    await select(c, INTEGRATIONS_KEYS.WHATSAPP, INTEGRATIONS_CATEGORIES.CHANNEL);
    f.detectChanges();
    const notice = f.nativeElement.querySelector('.app-unavailable');
    expect(notice && notice.textContent).toContain('AppStoreAppUnavailable');
    expect(f.nativeElement.querySelector('loading-spinner')).toBeNull();
  });
  it('legacy: unchanged', async () => {
    const c = cmp(false, { status: 401 });
    expect(await settled(c.getApps())).toBe(false);
    expect(await select(c, INTEGRATIONS_KEYS.WHATSAPP, INTEGRATIONS_CATEGORIES.CHANNEL)).toBe('none');
  });
});

describe('AppStoreAppUnavailable copy', () => {
  it('English and Italian texts are the agreed ones', async () => {
    const get = (l: string) => fetch('/assets/i18n/' + l + '.json').then((r) => r.json());
    expect((await get('en')).AppStoreAppUnavailable).toBe("This app isn't available with the new sign-in yet.");
    expect((await get('it')).AppStoreAppUnavailable).toBe('Questa app non è ancora disponibile con il nuovo accesso.');
  });
});
