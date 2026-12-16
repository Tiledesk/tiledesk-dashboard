import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { HttpBackend, HttpResponse } from '@angular/common/http';
import { of } from 'rxjs';
import { AppConfigService } from '../services/app-config.service';
import { AUTH_SESSION_FACTORY, KeycloakSessionService } from './keycloak-session';
import { fakeAuthSession } from '../testing/fake-auth-session';

describe('KeycloakSessionService (pages, account actions, logout, failed page)', () => {
  async function ready(sessionOver: any = {}) {
    const fake = fakeAuthSession(sessionOver);
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: AppConfigService, useValue: { getConfig: () => ({ authMode: 'keycloak', SERVER_BASE_URL: 'http://api/', keycloak: { url: 'http://kc', realm: 'tiledesk', clientId: 'dashboard' } }) } },
        { provide: AUTH_SESSION_FACTORY, useValue: () => fake.session },
        { provide: HttpBackend, useValue: { handle: () => of(new HttpResponse({ body: { _id: 'u1', firstname: 'Ann', lastname: 'Lee', email: 'a@b.c' } })) } },
        KeycloakSessionService,
      ],
    });
    const ks = TestBed.inject(KeycloakSessionService);
    expect(await ks.start()).toBe('ready');
    spyOn(ks, 'navigate');
    return { ks, fake };
  }

  it('homeUrl is the app base without hash or query', async () => {
    const { ks } = await ready();
    const u = new URL(ks.homeUrl());
    expect(u.hash).toBe('');
    expect(u.search).toBe('');
    expect(u.href).toBe(new URL(document.baseURI).origin + new URL(document.baseURI).pathname);
  });

  it('goLogin logs in and returns to the app home', async () => {
    const { ks, fake } = await ready();
    await ks.goLogin();
    expect(fake.calls.login.length).toBe(1);
    expect(fake.calls.login[0].redirectUri).toBe(ks.homeUrl());
  });

  it('goRegister uses the registration page', async () => {
    const { ks, fake } = await ready();
    await ks.goRegister();
    expect(fake.calls.register).toBe(1);
  });

  ['UPDATE_PASSWORD', 'CONFIGURE_TOTP', 'UPDATE_EMAIL'].forEach((action) => {
    it('goAccountAction(' + action + ') builds the kc_action URL on the call and navigates to it', async () => {
      const { ks, fake } = await ready();
      expect(fake.calls.actions.length).toBe(0);           // nothing built on render
      await ks.goAccountAction(action as any, 'http://app/back');
      expect(fake.calls.actions).toEqual([[action, 'http://app/back']]);
      expect((ks.navigate as jasmine.Spy)).toHaveBeenCalledWith('http://kc/action?kc_action=' + action);
    });
  });

  it('logout calls RP-initiated logout once, back to the app home', async () => {
    const { ks, fake } = await ready();
    await ks.logout();
    await ks.logout();
    expect(fake.calls.logout).toEqual([ks.homeUrl()]);
  });

  it('impersonator comes from the token claims', async () => {
    const a = await ready({ claims: { sub: 's', impersonator: { username: 'admin1', id: 'k1' } } });
    expect(a.ks.impersonator()).toEqual({ username: 'admin1', id: 'k1' });
    TestBed.resetTestingModule();
    const b = await ready();
    expect(b.ks.impersonator()).toBeUndefined();
  });

  it('Keycloak unreachable: the failed page says the sign-in service cannot be reached, offers Retry (a reload), never redirects', async () => {
    const { ks, fake } = await ready();
    const saved = Array.from(document.body.childNodes);
    const reload = spyOn(ks, 'reload');
    ks.showUnavailable();
    ks.showUnavailable(); // idempotent
    expect(document.body.textContent).toContain("Can't reach the sign-in service");
    const buttons = Array.from(document.body.querySelectorAll('button'));
    expect(buttons.map((b) => b.textContent)).toEqual(['Retry']);
    (buttons[0] as HTMLButtonElement).click();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(fake.calls.login.length).toBe(0);
    expect(fake.calls.reauth.length).toBe(0);
    document.body.innerHTML = '';
    saved.forEach((n) => document.body.appendChild(n));
  });

  it('the failed page offers Sign in and Sign out; Sign out is the RP logout', async () => {
    const { ks, fake } = await ready();
    const saved = Array.from(document.body.childNodes);   // the failed page replaces the body: give it back to jasmine
    ks.showFailed();
    const buttons = Array.from(document.body.querySelectorAll('button')).map((b) => b.textContent);
    expect(buttons).toEqual(['Sign in', 'Sign out']);
    (document.body.querySelectorAll('button')[1] as HTMLButtonElement).click();
    await Promise.resolve();
    expect(fake.calls.logout.length).toBe(1);
    document.body.innerHTML = '';
    saved.forEach((n) => document.body.appendChild(n));
  });
});

describe('KeycloakSessionService (autologin URL, logout race)', () => {
  async function ready2(path?: string) {
    const fake = fakeAuthSession();
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: AppConfigService, useValue: { getConfig: () => ({ authMode: 'keycloak', SERVER_BASE_URL: 'http://api/', keycloak: { url: 'http://kc', realm: 'tiledesk', clientId: 'dashboard' } }) } },
        { provide: AUTH_SESSION_FACTORY, useValue: () => fake.session },
        { provide: HttpBackend, useValue: { handle: () => of(new HttpResponse({ body: { _id: 'u1' } })) } },
        KeycloakSessionService,
      ],
    });
    const ks = TestBed.inject(KeycloakSessionService);
    let seen = '';
    const orig = fake.session.loginIfNeeded;
    fake.session.loginIfNeeded = async () => { seen = window.location.pathname; return orig.call(fake.session); };
    if (path) { window.history.replaceState(null, '', path); }
    await ks.start();
    return { ks, fake, seen: () => seen };
  }
  const original = window.location.pathname;
  afterEach(() => window.history.replaceState(null, '', original));

  it('an autologin link loses its token before anything redirects', async () => {
    const base = new URL(document.baseURI).pathname;
    const r = await ready2(base + 'autologin/project%2Fp1%2Fhome/SECRETTOKEN');
    expect(r.seen()).toBe(base + 'project/p1/home');
    expect(window.location.href).not.toContain('SECRET');
  });

  it('a hash-routed autologin link (#/autologin/<route>/<token>, the dashboard\'s HashLocationStrategy) loses its token too', async () => {
    const base = new URL(document.baseURI).pathname;
    let seenHash = '';
    const fake = fakeAuthSession();
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: AppConfigService, useValue: { getConfig: () => ({ authMode: 'keycloak', SERVER_BASE_URL: 'http://api/', keycloak: { url: 'http://kc', realm: 'tiledesk', clientId: 'dashboard' } }) } },
        { provide: AUTH_SESSION_FACTORY, useValue: () => fake.session },
        { provide: HttpBackend, useValue: { handle: () => of(new HttpResponse({ body: { _id: 'u1' } })) } },
        KeycloakSessionService,
      ],
    });
    const ks = TestBed.inject(KeycloakSessionService);
    const orig = fake.session.loginIfNeeded;
    fake.session.loginIfNeeded = async () => { seenHash = window.location.href; return orig.call(fake.session); };
    window.history.replaceState(null, '', base + '#/autologin/project%2Fp1%2Fhome/SECRETTOKEN');
    await ks.start();
    expect(seenHash).not.toContain('SECRET');
    expect(window.location.hash).toBe('#/project/p1/home');
  });

  it('an autologin route that would leave the origin (%5Cevil.com) never throws and never leaves the token', async () => {
    const base = new URL(document.baseURI).pathname;
    const r = await ready2(base + 'autologin/%5Cevil.com/SECRETTOKEN');
    expect(window.location.href).not.toContain('SECRET');
    expect(window.location.origin).toBe(new URL(document.baseURI).origin);
    expect(r.ks.active).toBe(true);
  });

  it('other URLs are left alone', async () => {
    const base = new URL(document.baseURI).pathname;
    const r = await ready2(base + 'projects');
    expect(r.seen()).toBe(base + 'projects');
  });

  it('while a logout is under way, login and reauthenticate are no-ops', async () => {
    const r = await ready2();
    await r.ks.logout();
    await r.ks.goLogin();
    await r.ks.expired();
    expect(r.fake.calls.login.length).toBe(0);
    expect(r.fake.calls.reauth.length).toBe(0);
  });
});
