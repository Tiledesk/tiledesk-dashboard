import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { NotifyService } from 'app/core/notify.service';
import { AppConfigService } from 'app/services/app-config.service';
import { BrandService } from 'app/services/brand.service';
import { FaqKbService } from 'app/services/faq-kb.service';
import { ProjectPlanService } from 'app/services/project-plan.service';
import { RoleService } from 'app/services/role.service';
import { RolesService } from 'app/services/roles.service';
import { UsersService } from 'app/services/users.service';
import { AuthService } from '../core/auth.service';
import { KeycloakSessionService } from '../core/keycloak-session';
import { AppStoreService } from '../services/app-store.service';
import { LoggerService } from '../services/logger/logger.service';
import { AppStoreComponent } from './app-store.component';

describe('AppStoreComponent.installationUrl', () => {
  function cmp(active: boolean) {
    const c: any = Object.create(AppStoreComponent.prototype);
    c.projectId = 'P1';
    c.TOKEN = 'Bearer SECRET';
    c.keycloakSession = { active };
    return c;
  }
  it('legacy: project_id and token, as today', () => {
    expect(cmp(false).installationUrlWithQuery('http://x/app', false)).toBe('http://x/app?project_id=P1&token=Bearer SECRET');
    expect(cmp(false).installationUrlWithQuery('http://x/app?a=1', true)).toBe('http://x/app?a=1&project_id=P1&token=Bearer SECRET');
  });
  it('keycloak: project_id only, no token in any URL', () => {
    expect(cmp(true).installationUrlWithQuery('http://x/app', false)).toBe('http://x/app?project_id=P1');
    expect(cmp(true).installationUrlWithQuery('http://x/app?a=1', true)).toBe('http://x/app?a=1&project_id=P1');
  });
});

describe('AppStoreComponent: the apps API refuses the app list', () => {
  const APP = { _id: 'A1', title: 'Some app', description: 'd', createdBy: 'someone', version: 'v2', where: { appsstore: true } };

  async function open(active: boolean, apps: Observable<any>, mode?: string, realRoleCheck = false) {
    TestBed.configureTestingModule({
      declarations: [AppStoreComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: AppStoreService, useValue: { getApps: () => apps, getInstallation: () => Promise.resolve([]) } },
        { provide: LoggerService, useValue: { log: () => { }, error: () => { }, warn: () => { } } },
        { provide: BrandService, useValue: { getBrand: () => ({ DOCS: true }) } },
        { provide: KeycloakSessionService, useValue: { active, mode } },
        ...[Router, AuthService, NotifyService, ProjectPlanService, UsersService, AppConfigService, ActivatedRoute, FaqKbService,
          MatDialog, RolesService].map((provide) => ({ provide, useValue: {} })),
        realRoleCheck
          ? { provide: RoleService, useFactory: () => new RoleService({ url: '/project/0123456789abcdef01234567/app-store' } as any, { log: () => { }, error: () => { } } as any,
            { storedUserJson: () => '{"_id":"u1"}', project_bs: new BehaviorSubject(null) } as any,
            { project_user_role_bs: new BehaviorSubject(''), projectUser_bs: new BehaviorSubject(null), getProjectUserByUserIdPassingProjectId: () => of([{ role: 'owner' }]) } as any) }
          : { provide: RoleService, useValue: {} },
      ]
    });
    spyOn(AppStoreComponent.prototype, 'ngOnInit'); // only the list matters here
    const f = TestBed.createComponent(AppStoreComponent);
    if (realRoleCheck) {
      Object.assign(f.componentInstance, { projectId: 'P1' });
      await f.componentInstance.checkPermissions();
    } else {
      Object.assign(f.componentInstance, { permissionChecked: true, isAuthorized: true, projectId: 'P1' });
    }
    f.componentInstance.getApps();
    await new Promise((r) => setTimeout(r)); // the installations come after the list
    f.detectChanges();
    const q = (s: string) => f.nativeElement.querySelector(s);
    return { notice: q('.app-unavailable'), spinner: q('loading-spinner'), text: f.nativeElement.textContent };
  }

  [401, 403].forEach((status) => {
    it('keycloak: ' + status + ' -> the notice, no spinner', async () => {
      const p = await open(true, throwError({ status }));
      expect(p.notice && p.notice.textContent).toContain('AppStoreAppsUnavailable');
      expect(p.spinner).toBeNull();
    });
  });
  it('keycloak mode: the apps API is not mounted (400) -> the notice, no spinner', async () => {
    const p = await open(true, throwError({ status: 400 }), 'keycloak');
    expect(p.notice && p.notice.textContent).toContain('AppStoreAppsUnavailable');
    expect(p.spinner).toBeNull();
  });
  it('keycloak: before the dashboard has published the project, the page still opens its permission gate and shows the notice', async () => {
    const p = await open(true, throwError({ status: 401 }), 'keycloak', true);
    expect(p.notice && p.notice.textContent).toContain('AppStoreAppsUnavailable');
    expect(p.spinner).toBeNull();
  });
  it('dual: 400 stays as it is, no notice', async () => {
    expect((await open(true, throwError({ status: 400 }), 'dual')).notice).toBeNull();
  });
  it('keycloak: another error (500) stays as it is, no notice', async () => {
    const p = await open(true, throwError({ status: 500 }));
    expect(p.notice).toBeNull();
    expect(p.spinner).toBeNull();
  });
  it('keycloak: a list that loads shows the apps, no notice', async () => {
    const p = await open(true, of({ apps: [{ ...APP }] }));
    expect(p.notice).toBeNull();
    expect(p.text).toContain('Some app');
  });
  [401, 403].forEach((status) => {
    it('legacy: ' + status + ' stays as it is, no notice', async () => {
      const p = await open(false, throwError({ status }));
      expect(p.notice).toBeNull();
      expect(p.spinner).toBeNull();
    });
  });
  it('the English and Italian texts are the agreed ones, the other locales have the English one', async () => {
    const get = (l: string) => fetch('/assets/i18n/' + l + '.json').then((r) => r.json()).then((j) => j.AppStoreAppsUnavailable);
    const en = "Apps aren't available with the new sign-in yet.";
    expect(await get('it')).toBe('Le app non sono ancora disponibili con il nuovo accesso.');
    for (const l of ['en', 'ar', 'az', 'de', 'es', 'fr', 'kk', 'pt', 'ru', 'sr', 'sv', 'tr', 'uk', 'uz']) {
      expect(l + ': ' + await get(l)).toBe(l + ': ' + en);
    }
  });
});
