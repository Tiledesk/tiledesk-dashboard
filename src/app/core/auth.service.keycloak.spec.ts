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

  it('signOut with pushEngine firebase: removes this browser\'s FCM instance first (as the legacy sign-out), then the RP logout', async () => {
    const s = svc(true);
    s.appConfigService = { getConfig: () => ({ pushEngine: 'firebase', firebaseAuth: false }) };
    s.APP_IS_DEV_MODE = false;
    s.FCM_Supported = true;
    s.FCMcurrentToken = 'fcm-1';
    let release!: () => void;
    const removed = spyOn(s, 'removeFcmInstance').and.returnValue(new Promise<void>((r) => { release = r; }));
    s.signOut('navbar');
    await new Promise((r) => setTimeout(r, 0));
    expect(removed).toHaveBeenCalledWith('u1', 'fcm-1');
    // The logout starts at once (its guard blocks a racing login) and waits for the cleanup it was given.
    expect(s.keycloakSession.logout).toHaveBeenCalledTimes(1);
    const before = s.keycloakSession.logout.calls.mostRecent().args[0];
    expect(before instanceof Promise).toBe(true);
    let settled = false;
    before.then(() => { settled = true; }, () => { settled = true; });
    await new Promise((r) => setTimeout(r, 0));
    expect(settled).toBe(false);
    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(settled).toBe(true);
    expect(s.firebaseSignout).not.toHaveBeenCalled();
  });

  it('signOut with pushEngine firebase: a failing FCM removal still logs out', async () => {
    const s = svc(true);
    s.appConfigService = { getConfig: () => ({ pushEngine: 'firebase', firebaseAuth: false }) };
    s.APP_IS_DEV_MODE = false;
    s.FCM_Supported = true;
    s.FCMcurrentToken = 'fcm-1';
    spyOn(s, 'removeFcmInstance').and.returnValue(Promise.reject(new Error('offline')));
    s.signOut('navbar');
    await new Promise((r) => setTimeout(r, 0));
    expect(s.keycloakSession.logout).toHaveBeenCalledTimes(1);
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
