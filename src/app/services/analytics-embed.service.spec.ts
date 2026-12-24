import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ANALYTICS_API, authStub, coreProviders, TOKEN } from '../testing/service-mocks.testing';
import { AnalyticsEmbedService } from './analytics-embed.service';

const URL_TOKEN = ANALYTICS_API + '/api/v1/embed-token';

describe('AnalyticsEmbedService.getEmbedToken', () => {
  let service: AnalyticsEmbedService;
  let http: HttpTestingController;

  function setup(config: any = {}) {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule], providers: coreProviders(authStub(), config) });
    service = TestBed.inject(AnalyticsEmbedService);
    http = TestBed.inject(HttpTestingController);
  }

  afterEach(() => http.verify());

  const ask = (log: string[], project = 'p1') => service.getEmbedToken(project, TOKEN).subscribe({
    next: (r) => log.push(r.token), error: (e) => log.push('error ' + e.status), complete: () => log.push('complete'),
  });

  it('parallel callers share one POST, and each gets value then completion', () => {
    setup();
    const a: string[] = [], b: string[] = [];
    ask(a); ask(b);
    const req = http.expectOne(URL_TOKEN);
    expect(req.request.body).toEqual({ id_project: 'p1' });
    expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
    req.flush({ token: 't1', expires_in: 300, type: 'Bearer' });
    expect(a).toEqual(['t1', 'complete']);
    expect(b).toEqual(['t1', 'complete']);
  });

  it('caches until 30 seconds before the expiry, then asks again', fakeAsync(() => {
    setup();
    const log: string[] = [];
    ask(log);
    http.expectOne(URL_TOKEN).flush({ token: 't1', expires_in: 300, type: 'Bearer' });
    tick(269999);
    ask(log);
    http.expectNone(URL_TOKEN);
    tick(1);
    ask(log);
    http.expectOne(URL_TOKEN).flush({ token: 't2', expires_in: 300, type: 'Bearer' });
    expect(log).toEqual(['t1', 'complete', 't1', 'complete', 't2', 'complete']);
  }));

  it('an error reaches every caller and is not cached', () => {
    setup();
    const a: string[] = [], b: string[] = [];
    ask(a); ask(b);
    http.expectOne(URL_TOKEN).flush({}, { status: 503, statusText: 'error' });
    expect(a).toEqual(['error 503']);
    expect(b).toEqual(['error 503']);
    ask(a);
    http.expectOne(URL_TOKEN).flush({ token: 't2', expires_in: 300, type: 'Bearer' });
    expect(a).toEqual(['error 503', 't2', 'complete']);
  });

  it('one caller leaving does not cancel the request of the others', () => {
    setup();
    const a: string[] = [], b: string[] = [];
    const first = ask(a); ask(b);
    first.unsubscribe();
    const req = http.expectOne(URL_TOKEN);
    expect(req.cancelled).toBe(false);
    req.flush({ token: 't1', expires_in: 300, type: 'Bearer' });
    expect(a).toEqual([]);
    expect(b).toEqual(['t1', 'complete']);
  });

  it('keeps the tokens of different projects apart', () => {
    setup();
    ask([]); ask([], 'p2');
    expect(http.match(URL_TOKEN).map((r) => r.request.body.id_project)).toEqual(['p1', 'p2']);
  });

  it('fails without calling the server when the analytics API is not configured', () => {
    setup({ analyticsApiBase: '' });
    let error: any;
    service.getEmbedToken('p1', TOKEN).subscribe({ error: (e) => error = e });
    expect(error.message).toContain('not configured');
  });
});
