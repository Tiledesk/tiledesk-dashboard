import { HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpStatsService } from '../http-stats.service';
import { LogRequestsInterceptor } from './log-requests.interceptor';

describe('LogRequestsInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let stats: HttpStatsService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: HTTP_INTERCEPTORS, useClass: LogRequestsInterceptor, multi: true }],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    stats = TestBed.inject(HttpStatsService);
  });

  afterEach(() => backend.verify());

  it('measures each successful response by method and endpoint', () => {
    const now = spyOn(Date, 'now').and.returnValue(1000);
    http.get('/a').subscribe();
    const first = backend.expectOne('/a');
    now.and.returnValue(1100);
    first.flush({});
    http.get('/a').subscribe();
    const second = backend.expectOne('/a');
    now.and.returnValue(1400);
    second.flush({});
    expect(stats.getStats()).toEqual({ 'GET /a': { count: 2, totalTime: 400, avgTime: 200 } });
  });

  it('hands the original error over and does not count it', () => {
    let received: any;
    let completed = false;
    http.get('/a').subscribe({ next: () => fail('no value expected'), error: (e) => received = e, complete: () => completed = true });
    backend.expectOne('/a').flush({ msg: 'boom' }, { status: 500, statusText: 'error' });
    expect(received.status).toBe(500);
    expect(received.error).toEqual({ msg: 'boom' });
    expect(completed).toBe(false);
    expect(stats.getStats()).toEqual({});
  });

  it('unsubscribing cancels the request', () => {
    const sub = http.get('/a').subscribe();
    const req = backend.expectOne('/a');
    sub.unsubscribe();
    expect(req.cancelled).toBe(true);
  });
});
