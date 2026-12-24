import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API, authStub, coreProviders, TOKEN, USER } from '../testing/service-mocks.testing';
import { FaqKbService } from './faq-kb.service';

const BOTS = API + 'p1/faq_kb/';

describe('FaqKbService', () => {
  let service: FaqKbService;
  let http: HttpTestingController;

  // as in the app: the sidebar creates the service before a project is selected
  function setup(config: any = {}, auth = authStub(USER, null)) {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [FaqKbService, ...coreProviders(auth, config)],
    });
    service = TestBed.inject(FaqKbService);
    auth.project_bs.next({ _id: 'p1' });
    http = TestBed.inject(HttpTestingController);
  }

  afterEach(() => http.verify());

  function created(subtype: string, namespace?: string): any {
    service.createChatbotFromScratch('Bot', 'tilebot', subtype, 'en', namespace).subscribe();
    const req = http.expectOne(BOTS);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe(TOKEN);
    return JSON.parse(req.request.body);
  }

  it('a chatbot from scratch gets the configured version, and the namespace when given', () => {
    setup({ chatbotVersion: ' v3 ' });
    expect(created('chatbot')).toEqual({
      name: 'Bot', id_project: 'p1', type: 'tilebot', subtype: 'chatbot', language: 'en', template: 'blank', ds_version: 'v3',
    });
    expect(created('chatbot', 'n1').namespace_id).toBe('n1');
  });

  it('webhook and copilot never get the version', () => {
    setup({ chatbotVersion: 'v3' });
    expect(created('webhook').ds_version).toBeUndefined();
    expect(created('copilot').ds_version).toBeUndefined();
  });

  it('no version when it is empty or an unreplaced placeholder', () => {
    setup({ chatbotVersion: '${CHATBOT_VERSION}' });
    expect(created('chatbot').ds_version).toBeUndefined();
  });

  it('webhook settings are updated only for internal bots', () => {
    setup();
    service.updateFaqKb('b1', 'n', 'u', 'tilebot', 'd', true, 'http://hook', 'it').subscribe();
    expect(JSON.parse(http.expectOne(BOTS + 'b1').request.body)).toEqual({
      name: 'n', url: 'u', type: 'tilebot', description: 'd', webhook_enabled: true, webhook_url: 'http://hook', language: 'it',
    });
    service.updateFaqKb('b1', 'n', 'u', 'external', 'd', true, 'http://hook', 'it').subscribe();
    expect(JSON.parse(http.expectOne(BOTS + 'b1').request.body)).toEqual({ name: 'n', url: 'u', type: 'external', description: 'd' });
  });

  it('deleting a bot marks it as trashed', () => {
    setup();
    service.updateFaqKbAsTrashed('b1', true).subscribe();
    const req = http.expectOne(BOTS + 'b1');
    expect([req.request.method, req.request.body]).toEqual(['PUT', '{"trashed":true}']);
  });

  // BUG-09 (fixed), it was: the constructor reads the project before the server URL, so the url starts with "undefined".
  it('BUG-09 works when it is created with the project already selected', () => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [FaqKbService, ...coreProviders(authStub())],
    });
    service = TestBed.inject(FaqKbService);
    http = TestBed.inject(HttpTestingController);
    expect(service.FAQKB_URL).toBe(BOTS);
  });
});
