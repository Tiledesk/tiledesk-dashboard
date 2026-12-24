import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { UsersService } from 'app/services/users.service';
import { authStub, coreProviders } from '../testing/service-mocks.testing';
import { AuthService } from './auth.service';
import { RoleGuard } from './role.guard';

const KEY = 'current_project_user';

describe('RoleGuard', () => {
  let guard: RoleGuard;
  let router: { navigate: jasmine.Spy };
  let fetch: jasmine.Spy;

  beforeEach(() => {
    localStorage.removeItem(KEY);
    router = { navigate: jasmine.createSpy('navigate') };
    fetch = jasmine.createSpy('getProjectUserByUserIdPassingProjectId').and.returnValue(of([{ id_project: 'p1', role: 'admin' }]));
    TestBed.configureTestingModule({
      providers: [
        ...coreProviders(authStub()),
        { provide: Router, useValue: router },
        { provide: UsersService, useValue: { getProjectUserByUserIdPassingProjectId: fetch } },
      ],
    });
    guard = TestBed.inject(RoleGuard);
  });

  afterEach(() => localStorage.removeItem(KEY));

  const activate = (roles: string[], projectid = 'p1') =>
    guard.canActivate({ params: { projectid }, data: { 0: { roles } } } as any, {} as any);

  it('lets an enabled role in and caches the project user', async () => {
    expect(await activate(['owner', 'admin'])).toBe(true);
    expect(fetch.calls.allArgs()).toEqual([['u1', 'p1']]);
    expect(JSON.parse(localStorage.getItem(KEY)).role).toBe('admin');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('sends a role that is not enabled to the unauthorized page', async () => {
    expect(await activate(['owner'])).toBe(false);
    expect(router.navigate.calls.allArgs()).toEqual([[['project/p1/unauthorized']]]);
  });

  it('uses the cached user of the same project without calling the server', async () => {
    localStorage.setItem(KEY, JSON.stringify({ id_project: 'p1', role: 'owner' }));
    expect(await activate(['owner'])).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('ignores the role cached for another project', async () => {
    localStorage.setItem(KEY, JSON.stringify({ id_project: 'p2', role: 'owner' }));
    expect(await activate(['owner'])).toBe(false);
    expect(fetch.calls.allArgs()).toEqual([['u1', 'p1']]);
  });

  it('falls back to the server when the cache is corrupted', async () => {
    localStorage.setItem(KEY, '{not json');
    expect(await activate(['admin'])).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('refuses when the user is not in the project or the request fails, even after a success', async () => {
    expect(await activate(['admin'])).toBe(true);
    localStorage.removeItem(KEY);
    fetch.and.returnValue(of([]));
    expect(await activate(['admin'])).toBe(false);
    fetch.and.returnValue(throwError({ status: 500 }));
    expect(await activate(['admin'])).toBe(false);
  });

  // BUG-10 (fixed), it was: the redirect to "unauthorized" won over the one to the login.
  it('BUG-10 leaves a signed-out user to AuthGuard', async () => {
    TestBed.inject(AuthService).user_bs.next(null);
    expect(await activate(['admin'])).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
