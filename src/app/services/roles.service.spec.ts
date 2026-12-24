import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { API, authStub, coreProviders, TOKEN } from '../testing/service-mocks.testing';
import { RolesService } from './roles.service';
import { UsersService } from './users.service';

describe('RolesService', () => {
  let service: RolesService;
  let http: HttpTestingController;
  let auth: ReturnType<typeof authStub>;
  let projectUser: BehaviorSubject<any>;
  let seen: any[];

  beforeEach(() => {
    auth = authStub();
    projectUser = new BehaviorSubject<any>(null);
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [...coreProviders(auth), { provide: UsersService, useValue: { projectUser_bs: projectUser } }],
    });
    service = TestBed.inject(RolesService);
    http = TestBed.inject(HttpTestingController);
    seen = [];
    service.getUpdateRequestPermission().subscribe((s) => seen.push(s));
  });

  afterEach(() => http.verify());

  const EMPTY = { role: '', matchedPermissions: [] };

  it('publishes role and permissions in order, skipping users without a role', () => {
    service.listenToProjectUserPermissions(new Subject<void>());
    projectUser.next({});
    projectUser.next({ role: 'agent', rolePermissions: ['kb_read'] });
    projectUser.next({ role: 'owner' });
    expect(seen).toEqual([
      EMPTY,
      { role: 'agent', matchedPermissions: ['kb_read'] },
      { role: 'owner', matchedPermissions: [] },
    ]);
  });

  it('resetPermissions clears the permissions of the previous project', () => {
    service.listenToProjectUserPermissions(new Subject<void>());
    projectUser.next({ role: 'admin', rolePermissions: ['kb_delete'] });
    service.resetPermissions();
    expect(seen[seen.length - 1]).toEqual(EMPTY);
  });

  it('stops listening, and leaves no subscription behind, when the caller is destroyed', () => {
    const destroy$ = new Subject<void>();
    service.listenToProjectUserPermissions(destroy$);
    expect(projectUser.observers.length).toBe(1);
    destroy$.next();
    expect(projectUser.observers.length).toBe(0);
    projectUser.next({ role: 'owner' });
    expect(seen).toEqual([EMPTY]);
  });

  it('calls the roles API of the current project, also after a project change', () => {
    service.getAllRoles().subscribe();
    const list = http.expectOne(API + 'p1/roles/');
    expect(list.request.method).toBe('GET');
    expect(list.request.headers.get('Authorization')).toBe(TOKEN);
    auth.project_bs.next({ _id: 'p2' });
    service.updateRole({ name: 'x' }, 'r1').subscribe();
    const put = http.expectOne(API + 'p2/roles/r1');
    expect(put.request.method).toBe('PUT');
    expect(JSON.parse(put.request.body)).toEqual({ name: 'x' });
    service.deleteRole('r1').subscribe();
    expect(http.expectOne(API + 'p2/roles/r1').request.method).toBe('DELETE');
  });
});
