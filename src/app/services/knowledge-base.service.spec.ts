import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ANALYTICS_API, API, authStub, coreProviders, TOKEN } from '../testing/service-mocks.testing';
import { KnowledgeBaseService } from './knowledge-base.service';

describe('KnowledgeBaseService', () => {
  let service: KnowledgeBaseService;
  let http: HttpTestingController;
  let auth: ReturnType<typeof authStub>;

  beforeEach(() => {
    auth = authStub({ _id: 'u1', token: TOKEN }, { _id: 'p1', operatingHours: undefined });
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule], providers: coreProviders(auth) });
    service = TestBed.inject(KnowledgeBaseService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('namespaces: reads, creates and updates with the session token', () => {
    service.getAllNamespaces().subscribe();
    const list = http.expectOne(API + 'p1/kb/namespace/all?count=true');
    expect(list.request.headers.get('Authorization')).toBe(TOKEN);
    service.createNamespace('Docs', true).subscribe();
    const create = http.expectOne(API + 'p1/kb/namespace/');
    expect([create.request.method, create.request.body]).toEqual(['POST', '{"name":"Docs","hybrid":true}']);
    service.updateNamespace('{"name":"New"}', 'n1').subscribe();
    expect(http.expectOne(API + 'p1/kb/namespace/n1').request.method).toBe('PUT');
  });

  it('deleting only the contents never asks to delete the namespace', () => {
    service.deleteNamespace('n1', false).subscribe();
    expect(http.expectOne(API + 'p1/kb/namespace/n1?contents_only=true').request.method).toBe('DELETE');
    service.deleteNamespace('n1', true).subscribe();
    expect(http.expectOne(API + 'p1/kb/namespace/n1').request.method).toBe('DELETE');
  });

  it('FAQ upload: tags are sent only when present', () => {
    const withTags = new FormData(), without = new FormData();
    service.uploadFaqCsv(withTags, 'n1', ['a', 'b']).subscribe();
    service.uploadFaqCsv(without, 'n1', []).subscribe();
    expect(http.match(API + 'p1/kb/csv?namespace=n1').length).toBe(2);
    expect(withTags.get('tags')).toBe('["a","b"]');
    expect(without.has('tags')).toBe(false);
  });

  it('import, export and content deletion use the right routes', () => {
    service.importContents(new FormData(), 'n1').subscribe();
    expect(http.expectOne(API + 'p1/kb/namespace/import/n1').request.method).toBe('POST');
    service.exportContents('n1').subscribe();
    expect(http.expectOne(API + 'p1/kb/namespace/export/n1').request.method).toBe('GET');
    service.deleteKb({ id: 'k1' }).subscribe();
    expect(http.expectOne(API + 'p1/kb/k1').request.method).toBe('DELETE');
  });

  it('follows the current project', () => {
    auth.project_bs.next({ _id: 'p2' });
    service.getListOfKb('?namespace=n1').subscribe();
    http.expectOne(API + 'p2/kb?namespace=n1');
  });

  describe('charts', () => {
    const chart = (r: any) => r.url.startsWith(ANALYTICS_API + '/api/v1/p1/charts/');
    const token = () => http.expectOne(ANALYTICS_API + '/api/v1/embed-token');

    it('asks for the embed token first, then for the chart with that token', () => {
      let result: any;
      service.getAnwseredUnansweredQuestionsForCharts('F', 'T', 'k1,k2').subscribe((r) => result = r);
      http.expectNone(chart);
      token().flush({ token: 'embed', expires_in: 300 });
      const req = http.expectOne(chart);
      expect(req.request.headers.get('Authorization')).toBe('Bearer embed');
      expect(req.request.url).toContain('from=F&to=T');
      expect(req.request.url).toContain('kb=k1%2Ck2');
      req.flush({ ok: 1 });
      expect(result).toEqual({ ok: 1 });
    });

    it('a token error reaches the caller and no chart is requested', () => {
      let status: number;
      service.getAnwseredUnansweredQuestionsForCharts('F', 'T', 'k1').subscribe({ error: (e) => status = e.status });
      token().flush({}, { status: 401, statusText: 'error' });
      http.expectNone(chart);
      expect(status).toBe(401);
    });

    it('unsubscribing cancels the chart request', () => {
      const sub = service.getAnwseredUnansweredQuestionsForCharts('F', 'T', 'k1').subscribe();
      token().flush({ token: 'embed', expires_in: 300 });
      const req = http.expectOne(chart);
      sub.unsubscribe();
      expect(req.cancelled).toBe(true);
    });

    it('fails without any request when the session token is missing', () => {
      service.TOKEN = undefined;
      let error: any;
      service.getAnwseredUnansweredQuestionsForCharts('F', 'T', 'k1').subscribe({ error: (e) => error = e });
      expect(error.message).toContain('Missing project_id or auth token');
    });
  });
});
