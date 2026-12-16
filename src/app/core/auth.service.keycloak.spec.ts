import { BehaviorSubject } from 'rxjs';
import { AuthService } from './auth.service';

describe('AuthService in a Keycloak session', () => {
  function svc(active: boolean) {
    const s: any = Object.create(AuthService.prototype);
    s.logger = { log: () => { }, error: () => { } };
    s.cacheService = { clearAllProjectsCache: () => { } };
    s.projectCacheService = { clearAllProjectCache: () => { } };
    s.cachePuService = { clearPuCache: () => { } };
    s.departmentsCacheService = { clearDepartmentsCache: () => { } };
    s.closeSleekplanWidget = () => { };
    s.localDbService = { setInStorage: jasmine.createSpy('set'), removeFromStorage: jasmine.createSpy('rm'), getFromStorage: () => null };
    s.webSocketJs = { close: jasmine.createSpy('wsClose') };
    s.router = { url: '/projects', navigate: jasmine.createSpy('navigate'), navigateByUrl: jasmine.createSpy('nbu') };
    s.appConfigService = { getConfig: () => ({ pushEngine: 'x', firebaseAuth: false }) };
    s.user_bs = new BehaviorSubject<any>({ _id: 'u1', token: 'Bearer a' });
    s.project_bs = new BehaviorSubject<any>(null);
    s.keycloakSession = { active, user: { _id: 'u1', token: 'Bearer kc' }, logout: jasmine.createSpy('logout').and.returnValue(Promise.resolve()) };
    spyOn(s, 'signoutNoFirebase');
    spyOn(s, 'firebaseSignout');
    return s;
  }

  beforeEach(() => { localStorage.setItem('user', '{"_id":"legacy"}'); });
  afterEach(() => { localStorage.removeItem('user'); });

  it('signOut: closes the websocket, clears state, one RP-initiated logout, no legacy sign-out path', () => {
    const s = svc(true);
    s.signOut('navbar');
    expect(s.webSocketJs.close).toHaveBeenCalledTimes(1);
    expect(s.keycloakSession.logout).toHaveBeenCalledTimes(1);
    expect(s.user_bs.value).toBeNull();
    expect(s.signoutNoFirebase).not.toHaveBeenCalled();
    expect(s.firebaseSignout).not.toHaveBeenCalled();
    expect(s.router.navigate).not.toHaveBeenCalled();
    expect(localStorage.getItem('user')).toBe('{"_id":"legacy"}');   // not ours to touch in this session
  });

  it('legacy: signOut goes the legacy way and never calls Keycloak', () => {
    const s = svc(false);
    s.signOut('navbar');
    expect(s.keycloakSession.logout).not.toHaveBeenCalled();
    expect(s.signoutNoFirebase).toHaveBeenCalled();
  });

  it('publishUpdatedUser keeps the same user object (and its current token) in a Keycloak session', () => {
    const s = svc(true);
    const seen: any[] = [];
    s.user_bs.subscribe((u: any) => seen.push(u));
    s.publishUpdatedUser({ _id: 'u1', firstname: 'New', token: 'stale' });
    const published = seen[seen.length - 1];
    expect(published).toBe(s.keycloakSession.user);
    expect(published.firstname).toBe('New');
    expect(published.token).toBe('Bearer kc');
    s.keycloakSession.user.token = 'Bearer refreshed';          // onToken updates in place
    expect(s.user_bs.value.token).toBe('Bearer refreshed');
    expect(localStorage.getItem('user')).toBe('{"_id":"legacy"}');
  });

  it('legacy: publishUpdatedUser publishes and stores the object as today', () => {
    const s = svc(false);
    s.publishUpdatedUser({ _id: 'u1', firstname: 'New', token: 'JWT x' });
    expect(s.user_bs.value.firstname).toBe('New');
    expect(JSON.parse(localStorage.getItem('user')).firstname).toBe('New');
  });
});
