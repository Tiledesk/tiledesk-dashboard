import { NO_ERRORS_SCHEMA, Pipe, PipeTransform } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthService } from 'app/core/auth.service';
import { KeycloakSessionService } from 'app/core/keycloak-session';
import { AppStoreService } from 'app/services/app-store.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { LocalDbService } from 'app/services/users-local-db.service';
import { WsSidebarAppsComponent } from './ws-sidebar-apps.component';

describe('WsSidebarAppsComponent.appMessage (token posted to third-party app iframes with targetOrigin *)', () => {
  function cmp(active: boolean) {
    const c: any = Object.create(WsSidebarAppsComponent.prototype);
    c.TOKEN = 'Bearer SECRET';
    c.keycloakSession = { active };
    return c;
  }
  it('legacy: posts the token, as today', () => {
    const m = cmp(false).appMessage('Some app', { _id: 'R1' });
    expect(m).toEqual({ appname: 'Some app', request: { _id: 'R1' }, token: 'Bearer SECRET' });
  });
  it('keycloak: never posts the token (first message and every requestHasChanged$ message)', () => {
    const m = cmp(true).appMessage('Some app', { _id: 'R1' });
    expect(m.token).toBeUndefined();
    expect('token' in m).toBe(false);
    expect(JSON.stringify(m)).not.toContain('SECRET');
    expect(m.appname).toBe('Some app');
    expect(m.request).toEqual({ _id: 'R1' });
  });
});

@Pipe({ name: 'sanitizeHtml' })
class SanitizeStubPipe implements PipeTransform {
  constructor(private s: DomSanitizer) { }
  transform(_: string) { return this.s.bypassSecurityTrustResourceUrl('about:blank'); }
}

describe('WsSidebarAppsComponent: an app that needs a token', () => {
  const WHATSAPP = { _id: 'A1', title: 'WhatsApp Business', version: 'v2', runURL: 'http://x/wa', where: { dashboard: true, webchat: true } };
  const OTHER = { _id: 'A2', title: 'Some CRM', version: 'v2', runURL: 'http://x/crm', where: { dashboard: true, webchat: true } };

  async function open(active: boolean, url: string, apps: any[]) {
    TestBed.configureTestingModule({
      declarations: [WsSidebarAppsComponent, SanitizeStubPipe],
      imports: [TranslateModule.forRoot(), NoopAnimationsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: LoggerService, useValue: { log: () => { }, error: () => { } } },
        { provide: Router, useValue: { url } },
        { provide: AppStoreService, useValue: { getInstallationWithApp: () => Promise.resolve(apps.map((app) => ({ app: { ...app } }))), requestHasChanged$: of(null), hasOpenAppsSidebar$: of(null) } },
        { provide: AuthService, useValue: { user_bs: of({ token: 't' }), project_bs: of({ _id: 'P1' }) } },
        { provide: LocalDbService, useValue: { getStoredIsWideAppSidebar: () => 'false' } },
        { provide: KeycloakSessionService, useValue: { active } },
      ]
    });
    const f = TestBed.createComponent(WsSidebarAppsComponent);
    f.componentInstance.request = { request_id: 'R1' } as any;
    f.componentInstance.apps_sidebar_height = '600px';
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return {
      notices: Array.from<HTMLElement>(f.nativeElement.querySelectorAll('.app-unavailable')).map((e) => e.textContent),
      iframes: Array.from<HTMLElement>(f.nativeElement.querySelectorAll('iframe')).map((e) => e.id)
    };
  }

  [['dashboard', '/project/P1/request/R1'], ['chat panel', '/project/P1/request-for-panel/R1']].forEach(([name, url]) => {
    it('keycloak, ' + name + ': the notice replaces the app that needs a token, the other one opens', async () => {
      const r = await open(true, url, [WHATSAPP, OTHER]);
      expect(r.notices.length).toBe(1);
      expect(r.notices[0]).toContain('WhatsApp Business');
      expect(r.notices[0]).toContain('AppStoreAppUnavailable');
      expect(r.iframes).toEqual(['A2']);
    });
    it('legacy, ' + name + ': both open, no notice', async () => {
      const r = await open(false, url, [WHATSAPP, OTHER]);
      expect(r.notices).toEqual([]);
      expect(r.iframes).toEqual(['A1', 'A2']);
    });
  });
  it('keycloak, a single app that needs a token: the notice only', async () => {
    const r = await open(true, '/project/P1/request/R1', [WHATSAPP]);
    expect(r.notices.length).toBe(1);
    expect(r.iframes).toEqual([]);
  });
});
