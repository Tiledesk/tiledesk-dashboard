import { Location } from '@angular/common';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { LocalDbService } from 'app/services/users-local-db.service';
import { ProjectService } from '../services/project.service';
import { UsersService } from '../services/users.service';
import { authStub, coreProviders, USER } from '../testing/service-mocks.testing';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { NotifyService } from './notify.service';

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let auth: ReturnType<typeof authStub>;
  let router: { navigate: jasmine.Spy; events: Subject<any> };
  let store: Record<string, string>;

  function setup(user: any, initialPath = '/project/p1/home') {
    auth = authStub(user);
    router = { navigate: jasmine.createSpy('navigate'), events: new Subject() };
    store = {};
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        AuthGuard,
        ...coreProviders(auth),
        { provide: Router, useValue: router },
        { provide: Location, useValue: { path: () => initialPath } },
        { provide: NotifyService, useValue: {} },
        { provide: ProjectService, useValue: {} },
        { provide: UsersService, useValue: {} },
        {
          provide: LocalDbService, useValue: {
            getFromStorage: (k: string) => store[k] ?? null,
            setInStorage: (k: string, v: string) => { store[k] = v; },
            removeFromStorage: (k: string) => { delete store[k]; },
          },
        },
      ],
    });
    guard = TestBed.inject(AuthGuard);
  }

  const activate = (url: string, queryParams: any = {}) => guard.canActivate({ queryParams } as any, { url } as any);

  it('lets a signed-in user in, without redirects', () => {
    setup(USER);
    expect(activate('/project/p1/home')).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('sends a signed-out user to the login and remembers the page asked for', () => {
    setup(null);
    expect(activate('/project/p1/bots')).not.toBe(true);
    expect(router.navigate.calls.allArgs()).toEqual([[['/login']]]);
    expect(store['wannago']).toBe('/project/p1/bots');
  });

  it('does not remember /projects, nor overwrite a page already remembered', () => {
    setup(null);
    activate('/projects');
    expect(store['wannago']).toBeUndefined();
    store['wannago'] = '/project/p1/first';
    activate('/project/p1/second');
    expect(store['wannago']).toBe('/project/p1/first');
  });

  it('after an explicit logout does not remember the page, once', () => {
    setup(null);
    store[AuthService.LOGOUT_NO_WANNAGO_KEY] = 'true';
    activate('/project/p1/bots');
    expect(store['wannago']).toBeUndefined();
    expect(store[AuthService.LOGOUT_NO_WANNAGO_KEY]).toBeUndefined();
    activate('/project/p1/bots');
    expect(store['wannago']).toBe('/project/p1/bots');
  });

  it('forgets the remembered page once it is reached', () => {
    setup(USER);
    store['wannago'] = '/project/p1/bots';
    activate('/project/p1/bots');
    expect(store['wannago']).toBeUndefined();
  });

  it('a JWT in the URL goes through autologin even when a user is signed in', () => {
    setup(USER);
    expect(activate('/project/p1/home?token=JWT%20abc', { token: 'JWT abc' })).toBe(false);
    expect(router.navigate.calls.allArgs()).toEqual([[['/autologin', '/project/p1/home', 'JWT abc']]]);
  });

  it('follows sign-in and sign-out published by AuthService', () => {
    setup(null);
    expect(activate('/project/p1/home')).not.toBe(true);
    auth.user_bs.next(USER);
    expect(activate('/project/p1/home')).toBe(true);
    auth.user_bs.next(null);
    expect(activate('/project/p1/home')).not.toBe(true);
  });

  ['/signup', '/verify/email/u1/code', '/resetpassword/abc', '/handle-invitation/x', '/signup-on-invitation/x'].forEach((path) => {
    it('is open to signed-out users when the app starts on ' + path, () => {
      setup(null, path);
      expect(activate(path)).toBe(true);
    });
  });

  // BUG-01 (fixed), it was: canActivate() has no return on this branch, so the router receives undefined.
  it('BUG-01 refuses the navigation explicitly (false) when signed out', () => {
    setup(null);
    expect(activate('/project/p1/bots')).toBe(false);
  });

  // BUG-02 (fixed), it was: the public-page flags are computed once, in the constructor.
  it('BUG-02 starting on /signup does not leave protected pages open', () => {
    setup(null, '/signup');
    expect(activate('/project/p1/bots')).not.toBe(true);
  });
});
