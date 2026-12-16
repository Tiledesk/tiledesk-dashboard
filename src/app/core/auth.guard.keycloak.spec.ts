import { AuthGuard } from './auth.guard';

describe('AuthGuard in a Keycloak session', () => {
  function guard(active: boolean, user: any) {
    const g: any = Object.create(AuthGuard.prototype);
    g.logger = { log: () => { }, error: () => { } };
    g.user = user;
    g.keycloakSession = { active, expired: jasmine.createSpy('expired') };
    g.router = { navigate: jasmine.createSpy('navigate') };
    g.localDbService = { getFromStorage: jasmine.createSpy('get'), removeFromStorage: jasmine.createSpy('rm'), setInStorage: jasmine.createSpy('set') };
    return g;
  }
  const state: any = { url: '/projects' };

  it('lets the user in, ignoring the legacy ?token=/JWT autologin query and wannago', () => {
    const g = guard(true, { _id: 'u1' });
    const next: any = { queryParams: { JWT: 'x', token: 'y' } };
    expect(g.canActivate(next, state)).toBe(true);
    expect(g.router.navigate).not.toHaveBeenCalled();
    expect(g.localDbService.getFromStorage).not.toHaveBeenCalled();
  });

  it('no user: one login, no legacy /login navigation, no wannago', () => {
    const g = guard(true, null);
    expect(g.canActivate({ queryParams: {} } as any, state)).toBe(false);
    expect(g.keycloakSession.expired).toHaveBeenCalledTimes(1);
    expect(g.router.navigate).not.toHaveBeenCalled();
    expect(g.localDbService.setInStorage).not.toHaveBeenCalled();
  });

  it('legacy: no user goes to /login as before', () => {
    const g = guard(false, null);
    g.canActivate({ queryParams: {} } as any, state);
    expect(g.router.navigate).toHaveBeenCalledWith(['/login']);
    expect(g.keycloakSession.expired).not.toHaveBeenCalled();
  });
});
