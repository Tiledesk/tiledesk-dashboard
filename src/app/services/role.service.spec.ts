import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from 'app/core/auth.service';
import { PERMISSIONS } from 'app/utils/permissions.constants';

import { LoggerService } from './logger/logger.service';
import { RoleService } from './role.service';
import { UsersService } from './users.service';

describe('RoleService', () => {
  let service: RoleService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(RoleService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});

describe('RoleService credits', () => {
  let service: RoleService;
  let router: { navigate: jasmine.Spy };
  let role$: BehaviorSubject<string>;
  let projectUser$: BehaviorSubject<any>;

  beforeEach(() => {
    role$ = new BehaviorSubject<string>('');
    projectUser$ = new BehaviorSubject<any>(null);
    router = { navigate: jasmine.createSpy('navigate') };
    TestBed.configureTestingModule({
      providers: [
        RoleService,
        { provide: Router, useValue: router },
        { provide: LoggerService, useValue: { log: () => { } } },
        { provide: AuthService, useValue: { project_bs: new BehaviorSubject<any>({ _id: 'p1' }) } },
        { provide: UsersService, useValue: { project_user_role_bs: role$, projectUser_bs: projectUser$ } },
      ]
    });
    service = TestBed.inject(RoleService);
    localStorage.setItem('user', JSON.stringify({ _id: 'u1' }));
  });

  afterEach(() => localStorage.removeItem('user'));

  describe('canViewCredits', () => {
    it('is true while the role is not known: the page checks the role again', () => {
      expect(service.canViewCredits()).toBe(true);
    });

    it('is true for the owner and the admin', () => {
      role$.next('owner');
      expect(service.canViewCredits()).toBe(true);
      role$.next('admin');
      expect(service.canViewCredits()).toBe(true);
    });

    it('is false for the agent, which has no way to the credits page', () => {
      role$.next('agent');
      expect(service.canViewCredits()).toBe(false);
    });

    it('follows the permission of the credits chip for a custom role', () => {
      role$.next('supervisor');
      projectUser$.next({ rolePermissions: [PERMISSIONS.INBOX_READ] });
      expect(service.canViewCredits()).toBe(false);
      projectUser$.next({ rolePermissions: [PERMISSIONS.INBOX_READ, PERMISSIONS.QUOTA_USAGE_READ] });
      expect(service.canViewCredits()).toBe(true);
    });

    it('is true for a custom role whose permissions are not loaded yet', () => {
      role$.next('supervisor');
      expect(service.canViewCredits()).toBe(true);
    });
  });

  describe('checkRoleForCurrentProject credits', () => {
    it('sends a custom role without the permission to the no-auth page of the credits', async () => {
      role$.next('supervisor');
      projectUser$.next({ rolePermissions: [PERMISSIONS.INBOX_READ] });
      await service.checkRoleForCurrentProject('credits');
      expect(router.navigate).toHaveBeenCalledWith(['project/p1/credits/no-auth']);
    });

    it('lets a custom role with the permission in', async () => {
      role$.next('supervisor');
      projectUser$.next({ rolePermissions: [PERMISSIONS.QUOTA_USAGE_READ] });
      await service.checkRoleForCurrentProject('credits');
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('sends the agent to the unauthorized page', async () => {
      role$.next('agent');
      const result = await service.checkRoleForCurrentProject('credits');
      expect(result).toBe(false);
      expect(router.navigate).toHaveBeenCalledWith(['project/p1/unauthorized']);
    });

    it('lets the owner in', async () => {
      role$.next('owner');
      await service.checkRoleForCurrentProject('credits');
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });
});
