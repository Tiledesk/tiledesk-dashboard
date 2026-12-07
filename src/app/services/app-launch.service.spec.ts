import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { APPS_TITLE } from 'app/integrations/utils';
import { AppConfigService } from './app-config.service';
import { AppLaunchService } from './app-launch.service';
import { LoggerService } from './logger/logger.service';

const LAUNCH_URL = 'http://api/P1/apps/launch_codes';

describe('AppLaunchService', () => {
  let service: AppLaunchService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: AppConfigService, useValue: { getConfig: () => ({ SERVER_BASE_URL: 'http://api/' }) } },
        { provide: LoggerService, useValue: { log: () => {}, debug: () => {}, error: () => {}, warn: () => {}, info: () => {} } }
      ]
    });
    service = TestBed.inject(AppLaunchService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('knows which apps use launch codes', () => {
    expect(AppLaunchService.appForChannel('whatsapp')).toBe('whatsapp');
    expect(AppLaunchService.appForChannel('telegram')).toBe('telegram');
    expect(AppLaunchService.appForChannel('messenger')).toBe('messenger');
    expect(AppLaunchService.appForChannel('sms')).toBe('sms');
    expect(AppLaunchService.appForChannel('voice')).toBeUndefined();
    expect(AppLaunchService.appForStoreApp({ version: 'v2', title: APPS_TITLE.WHATSAPP })).toBe('whatsapp');
    expect(AppLaunchService.appForStoreApp({ version: 'v2', title: APPS_TITLE.TELEGRAM })).toBe('telegram');
    expect(AppLaunchService.appForStoreApp({ version: 'v2', title: APPS_TITLE.MESSENGER })).toBe('messenger');
    expect(AppLaunchService.appForStoreApp({ version: 'v2', title: APPS_TITLE.TWILIO_SMS })).toBe('sms');
    expect(AppLaunchService.appForStoreApp({ version: 'v1', title: APPS_TITLE.WHATSAPP })).toBeUndefined();
    expect(AppLaunchService.appForStoreApp({ version: 'v2', title: APPS_TITLE.VXML_VOICE })).toBeUndefined();
    expect(AppLaunchService.appForStoreApp({ version: 'v2', title: 'toString' })).toBeUndefined();
  });

  it('passes the token to apps without launch codes', () => {
    let credentials: string;
    service.iframeCredentials('P1', undefined, 'JWT abc').subscribe((value) => credentials = value);
    http.expectNone(LAUNCH_URL);
    expect(credentials).toBe('token=JWT abc');
  });

  it('asks the server for a launch code', () => {
    let credentials: string;
    service.iframeCredentials('P1', 'whatsapp', 'JWT abc').subscribe((value) => credentials = value);
    const req = http.expectOne(LAUNCH_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe('JWT abc');
    expect(req.request.body).toEqual({ app: 'whatsapp' });
    req.flush({ code: 'a+b/c', expires_in: 60 });
    expect(credentials).toBe('code=a%2Bb%2Fc');
  });

  [404, 503].forEach((status) => {
    it('falls back to the token when the server answers ' + status, () => {
      let credentials: string;
      service.iframeCredentials('P1', 'whatsapp', 'JWT abc').subscribe((value) => credentials = value);
      http.expectOne(LAUNCH_URL).flush({}, { status: status, statusText: 'error' });
      expect(credentials).toBe('token=JWT abc');
    });
  });

  it('does not fall back to the token on other errors', () => {
    let credentials: string;
    let failed = false;
    service.iframeCredentials('P1', 'whatsapp', 'JWT abc').subscribe((value) => credentials = value, () => failed = true);
    http.expectOne(LAUNCH_URL).flush({}, { status: 403, statusText: 'Forbidden' });
    expect(failed).toBe(true);
    expect(credentials).toBeUndefined();
  });
});
