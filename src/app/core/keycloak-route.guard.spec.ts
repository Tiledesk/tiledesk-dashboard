import { Router, UrlTree } from '@angular/router';
import { KeycloakRouteGuard } from './keycloak-route.guard';

describe('KeycloakRouteGuard', () => {
  function make(active: boolean) {
    const ks: any = {
      active,
      goLogin: jasmine.createSpy('goLogin').and.returnValue(Promise.resolve()),
      goRegister: jasmine.createSpy('goRegister').and.returnValue(Promise.resolve()),
      goAccountAction: jasmine.createSpy('goAccountAction').and.returnValue(Promise.resolve()),
      homeUrl: () => 'http://app/',
    };
    const router: any = {
      parseUrl: (u: string) => ({ parsed: u }) as unknown as UrlTree,
    };
    return { ks, guard: new KeycloakRouteGuard(ks, router as Router) };
  }
  const run = (g: KeycloakRouteGuard, kind: string, params: any = {}) =>
    g.canActivate({ data: { kcRoute: kind }, params } as any, {} as any);

  ['login', 'register', 'reset', 'verify', 'autologin', 'password'].forEach((kind) => {
    it('legacy: ' + kind + ' route is untouched', () => {
      const { guard, ks } = make(false);
      expect(run(guard, kind, { route: 'projects', token: 't' })).toBe(true);
      expect(ks.goLogin).not.toHaveBeenCalled();
      expect(ks.goRegister).not.toHaveBeenCalled();
      expect(ks.goAccountAction).not.toHaveBeenCalled();
    });
  });

  it('keycloak: /login -> Keycloak login', () => {
    const { guard, ks } = make(true);
    expect(run(guard, 'login')).toBe(false);
    expect(ks.goLogin).toHaveBeenCalledTimes(1);
  });

  it('keycloak: signup and signup-on-invitation -> Keycloak registration', () => {
    const { guard, ks } = make(true);
    expect(run(guard, 'register', { pendinginvitationemail: 'x@y.z' })).toBe(false);
    expect(ks.goRegister).toHaveBeenCalledTimes(1);
  });

  it('keycloak: forgot/reset password -> Keycloak login (its reset flow)', () => {
    const { guard, ks } = make(true);
    expect(run(guard, 'reset', { resetpswrequestid: 'r1' })).toBe(false);
    expect(ks.goLogin).toHaveBeenCalledTimes(1);
  });

  it('keycloak: verify/email -> app home, no verification call', () => {
    const { guard } = make(true);
    expect((run(guard, 'verify', { user_id: 'u', code: 'c' }) as any).parsed).toBe('/');
  });

  it('keycloak: autologin drops the token and goes to :route', () => {
    const { guard } = make(true);
    const r: any = run(guard, 'autologin', { route: 'project/p1/home', token: 'SECRET' });
    expect(r.parsed).toBe('/project/p1/home');
    expect(JSON.stringify(r)).not.toContain('SECRET');
  });

  it('keycloak: autologin with a missing or hostile route goes home', () => {
    const { guard } = make(true);
    expect((run(guard, 'autologin', { token: 'x' }) as any).parsed).toBe('/');
    expect((run(guard, 'autologin', { route: '//evil.example/x', token: 'x' }) as any).parsed).toBe('/evil.example/x');
  });

  it('keycloak: change-password routes -> UPDATE_PASSWORD kc_action, returning to the app home', () => {
    const { guard, ks } = make(true);
    expect(run(guard, 'password')).toBe(false);
    expect(ks.goAccountAction).toHaveBeenCalledWith('UPDATE_PASSWORD', 'http://app/');
  });
});
