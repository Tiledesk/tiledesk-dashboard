import { BehaviorSubject, NEVER, of, throwError } from 'rxjs';
import { RoleService } from './role.service';

/**
 * The page's role check must settle (granted, refused or error) even when no project is published yet: a page loaded
 * directly runs it before NavigationEnd publishes the project, and a URL navigation from the project list never gets
 * one (the project JSON is stored, so the auth guard publishes nothing, and the restore has stopped listening).
 */
describe('RoleService.checkRoleForCurrentProject without a published project', () => {
  const LOG = { log: () => { }, error: () => { }, warn: () => { } };
  function svc(o: { project?: any; role?: string; url?: string; me?: any; user?: any }) {
    const navigate = jasmine.createSpy('navigate');
    const getMe = jasmine.createSpy('me').and.returnValue(o.me || of([{ role: 'owner', rolePermissions: [] }]));
    const users: any = {
      project_user_role_bs: new BehaviorSubject(o.role === undefined ? '' : o.role),
      projectUser_bs: new BehaviorSubject(null),
      getProjectUserByUserIdPassingProjectId: getMe,
    };
    const auth: any = {
      storedUserJson: () => JSON.stringify(o.user === undefined ? { _id: 'u1' } : o.user),
      project_bs: new BehaviorSubject(o.project === undefined ? null : o.project),
    };
    const s = new RoleService({ url: o.url || '/project/0123456789abcdef01234567/app-store', navigate } as any, LOG as any, auth, users);
    return { s, getMe, navigate };
  }
  const settled = (p: Promise<any>) => Promise.race([p.then((v) => ({ v }), (e) => ({ e })), new Promise((r) => setTimeout(() => r('pending'), 50))]);

  it('no project yet: the project of the page address is used, and the check settles granted', async () => {
    const t = svc({});
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: true });
    expect(t.getMe.calls.mostRecent().args[1]).toBe('0123456789abcdef01234567');
  });
  it('no project yet: a role left from another project is not trusted, the role is read for this one', async () => {
    const t = svc({ role: 'owner', me: of([{ role: 'agent', rolePermissions: [] }]) });
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: false });
    expect(t.getMe).toHaveBeenCalled();
  });
  [
    ['a crafted id that decodes into another path', '/project/0123456789abcdef01234567%2Fproject_users%2Fme%3Fx%3D/app-store'],
    ['a malformed id', '/project/not-an-id/app-store'],
    ['an id that is too long', '/project/0123456789abcdef012345678/app-store'],
  ].forEach(([name, url]) => {
    it(name + ' in the address: no project, refused, nothing asked', async () => {
      const t = svc({ url });
      expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: false });
      expect(t.getMe).not.toHaveBeenCalled();
    });
  });
  it('a valid id followed by a query string in the address: that id is used, as is', async () => {
    const t = svc({ url: '/project/0123456789abcdef01234567?x=%2F' });
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: true });
    expect(t.getMe.calls.mostRecent().args[1]).toBe('0123456789abcdef01234567');
  });
  it('no project anywhere: refused, not an error', async () => {
    const t = svc({ url: '/projects' });
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: false });
  });
  it('the role cannot be read: refused, not an error', async () => {
    const t = svc({ project: { _id: 'P2' }, me: throwError({ status: 500 }) });
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: false });
  });
  it('an unexpected answer: refused, not an error', async () => {
    const t = svc({ project: { _id: 'P2' }, me: of({}) });
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: false });
  });
  it('a published project and role: as before, no remote call', async () => {
    const t = svc({ project: { _id: 'P2' }, role: 'owner' });
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: true });
    expect(t.getMe).not.toHaveBeenCalled();
  });
  it('a published project without a role yet: the role is read for the published project, as before', async () => {
    const t = svc({ project: { _id: 'P2' } });
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: true });
    expect(t.getMe.calls.mostRecent().args[1]).toBe('P2');
  });
  it('no signed-in user: unchanged (nothing returned)', async () => {
    const t = svc({ user: null });
    t.s['auth'].storedUserJson = () => null;
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toEqual({ v: undefined });
  });
  it('a request that never answers (the session is being renewed): no extra failure, the page waits', async () => {
    const t = svc({ me: NEVER });
    expect(await settled(t.s.checkRoleForCurrentProject('app-store'))).toBe('pending');
  });
});
