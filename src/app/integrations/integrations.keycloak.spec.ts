import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { AuthService } from 'app/core/auth.service';
import { KeycloakSessionService } from 'app/core/keycloak-session';
import { AppLaunchService } from 'app/services/app-launch.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { IntegrationsComponent } from './integrations.component';
import { ExtIntegrationComponent } from './list/ext-integration/ext-integration.component';
import { INTEGRATIONS_CATEGORIES, INTEGRATIONS_KEYS } from './utils';

const LOG = { log: () => { }, error: () => { }, warn: () => { } };

describe('ExtIntegrationComponent: an app that cannot open', () => {
  function open(active: boolean, credentials: any, shown?: string) {
    TestBed.configureTestingModule({
      declarations: [ExtIntegrationComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: AuthService, useValue: { user_bs: of({ token: 't' }) } },
        { provide: AppLaunchService, useValue: { iframeCredentials: () => credentials } },
        { provide: LoggerService, useValue: LOG },
        { provide: KeycloakSessionService, useValue: { active } },
      ]
    });
    const f = TestBed.createComponent(ExtIntegrationComponent);
    f.componentInstance.renderUrl = 'about:blank';
    f.componentInstance.ngOnChanges();
    if (shown) { f.componentInstance.URL = TestBed.inject(DomSanitizer).bypassSecurityTrustResourceUrl(shown); }
    f.detectChanges();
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
  it('legacy: an error shows no notice, as today', () => {
    expect(open(false, throwError(new Error('no')), 'about:blank').notice).toBeNull();
  });
});

describe('IntegrationsComponent: the apps API refuses the session', () => {
  function cmp(active: boolean, error: any) {
    const c: any = Object.create(IntegrationsComponent.prototype);
    Object.assign(c, {
      logger: LOG, availableApps: [], integrations: [], keycloakSession: { active },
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
