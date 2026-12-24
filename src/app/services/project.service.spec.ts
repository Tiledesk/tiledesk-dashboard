import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { API, authStub, coreProviders, TOKEN } from '../testing/service-mocks.testing';
import { AllProjectsCacheService } from './cache/all-projects-cache.service';
import { ProjectCacheService } from './cache/project-cache.service';
import { ProjectService } from './project.service';

const FIVE_MINUTES = 5 * 60 * 1000;

describe('ProjectService cache', () => {
  let service: ProjectService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [ProjectService, ...coreProviders(authStub())],
    });
    service = TestBed.inject(ProjectService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getProjects: one request shared by simultaneous and later subscribers', () => {
    const log: any[] = [];
    service.getProjects().subscribe((p) => log.push(p));
    service.getProjects().subscribe((p) => log.push(p));
    const req = http.expectOne(API + 'projects/');
    expect(req.request.headers.get('Authorization')).toBe(TOKEN);
    req.flush([{ _id: 'p1' }]);
    service.getProjects().subscribe((p) => log.push(p));
    expect(log).toEqual([[{ _id: 'p1' }], [{ _id: 'p1' }], [{ _id: 'p1' }]] as any);
  });

  it('getProjects: asks again after five minutes, or when the cache is cleared', fakeAsync(() => {
    service.getProjects().subscribe();
    http.expectOne(API + 'projects/').flush([]);
    tick(FIVE_MINUTES);
    service.getProjects().subscribe();
    http.expectNone(API + 'projects/');
    tick(1);
    service.getProjects().subscribe();
    http.expectOne(API + 'projects/').flush([]);
    TestBed.inject(AllProjectsCacheService).clearAllProjectsCache();
    service.getProjects().subscribe();
    http.expectOne(API + 'projects/').flush([]);
  }));

  it('getProjects: a failed request does not stay in the cache', () => {
    let status: number;
    service.getProjects().subscribe({ error: (e) => status = e.status });
    http.expectOne(API + 'projects/').flush({}, { status: 500, statusText: 'error' });
    expect(status).toBe(500);
    let value: any;
    service.getProjects().subscribe((p) => value = p);
    http.expectOne(API + 'projects/').flush([{ _id: 'p1' }]);
    expect(value).toEqual([{ _id: 'p1' }]);
  });

  it('getProjectById: caches each project on its own', () => {
    const names: string[] = [];
    ['p1', 'p2', 'p1'].forEach((id) => service.getProjectById(id).subscribe((p: any) => names.push(p.name)));
    http.expectOne(API + 'projects/p1').flush({ name: 'one' });
    http.expectOne(API + 'projects/p2').flush({ name: 'two' });
    expect(names).toEqual(['one', 'one', 'two']);
    TestBed.inject(ProjectCacheService).clearProjectCache('p1');
    service.getProjectById('p2').subscribe();
    service.getProjectById('p1').subscribe();
    http.expectOne(API + 'projects/p1').flush({ name: 'one' });
  });
});
