import { of } from 'rxjs';
import { UsersService } from './users.service';

describe('UsersService in a Keycloak session', () => {
  function svc(active: boolean, postResult: any = { success: true }) {
    const s: any = Object.create(UsersService.prototype);
    s.logger = { log: () => { }, error: () => { } };
    s.SERVER_BASE_PATH = 'http://api/';
    s.INVITE_USER_URL = 'http://api/P1/project_users/invite';
    s.project = { _id: 'P1' };
    s.TOKEN = 'Bearer old';
    s.keycloakSession = { active };
    s.cachePuService = { clearPuCache: jasmine.createSpy('clear') };
    s._httpClient = { post: jasmine.createSpy('post').and.returnValue(of(postResult)) };
    s._rawHttpClient = { put: jasmine.createSpy('put').and.returnValue(of({})) };
    return s;
  }

  it('legacy: invite goes to project_users/invite as today', () => {
    const s = svc(false);
    s.inviteUser('a@b.c', 'agent').subscribe();
    const [url, body] = s._httpClient.post.calls.mostRecent().args;
    expect(url).toBe('http://api/P1/project_users/invite');
    expect(JSON.parse(body)).toEqual({ email: 'a@b.c', role: 'agent', user_available: false });
  });

  it('keycloak: invite goes to the identity route with email and role', () => {
    const s = svc(true);
    s.inviteUser('a@b.c', 'admin').subscribe();
    const [url, body] = s._httpClient.post.calls.mostRecent().args;
    expect(url).toBe('http://api/P1/identity/invites');
    expect(JSON.parse(body)).toEqual({ email: 'a@b.c', role: 'admin', user_available: false });
  });

  it('keycloak: the response is mapped back to the project user / pending invitation the callers read', (done) => {
    const s = svc(true, { success: true, projectUser: { _id: 'pu1', role: 'agent' } });
    s.inviteUser('a@b.c', 'agent').subscribe((r: any) => { expect(r._id).toBe('pu1'); done(); });
  });

  it('keycloak: a pending invitation response is mapped too', (done) => {
    const s = svc(true, { success: true, pendingInvitation: { _id: 'pi1', email: 'a@b.c' } });
    s.inviteUser('a@b.c', 'agent').subscribe((r: any) => { expect(r._id).toBe('pi1'); done(); });
  });

  it('legacy: GET users_util/:id carries the session token (the route needs authentication)', () => {
    const s = svc(false);
    s._httpClient.get = jasmine.createSpy('get').and.returnValue(of([]));
    s.getCurrentUserCommunityProfile('u1').subscribe();
    const [url, options] = s._httpClient.get.calls.mostRecent().args;
    expect(url).toBe('http://api/users_util/u1');
    expect(options.headers.get('Authorization') === 'Bearer old').toBe(true);
  });

  it('keycloak: changePassword is not available (account action instead)', (done) => {
    const s = svc(true);
    s.changePassword('u1', 'old', 'new').subscribe({ next: () => fail('no call'), error: () => { expect(s._rawHttpClient.put).not.toHaveBeenCalled(); done(); } });
  });
});
