import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { AppConfigService } from '../app-config.service';
import { AuthService } from '../../core/auth.service';
import { SessionExpiredInterceptor } from './session-expired.interceptor';

const STORED_TOKEN = 'JWT stored';

describe('SessionExpiredInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: { signOut: jasmine.Spy };

  beforeEach(() => {
    auth = { signOut: jasmine.createSpy('signOut') };
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: SessionExpiredInterceptor, multi: true },
        { provide: AppConfigService, useValue: { getConfig: () => ({ SERVER_BASE_URL: 'http://api/' }) } },
        { provide: AuthService, useValue: auth }
      ]
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    localStorage.setItem('tiledesk_token', STORED_TOKEN);
  });

  afterEach(() => {
    backend.verify();
    localStorage.removeItem('tiledesk_token');
  });

  function failWith(url: string, status: number): any {
    let received: any;
    http.post(url, {}, { headers: new HttpHeaders({ Authorization: STORED_TOKEN }) }).subscribe(
      () => fail('the request should fail'),
      (err) => received = err
    );
    backend.expectOne(url).flush({ error: 'some_error' }, { status: status, statusText: 'error' });
    return received;
  }

  it('passes the http error to the caller unchanged', () => {
    const err = failWith('http://api/P1/apps/launch_codes', 503);
    expect(err instanceof HttpErrorResponse).toBe(true);
    expect(err.status).toBe(503);
    expect(err.error).toEqual({ error: 'some_error' });
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('signs out when the server rejects the stored token', () => {
    const err = failWith('http://api/P1/requests', 401);
    expect(err.status).toBe(401);
    expect(auth.signOut).toHaveBeenCalledWith('session-expired');
  });

  it('does not sign out on 401 from sign-in endpoints or other services', () => {
    expect(failWith('http://api/auth/signin', 401).status).toBe(401);
    expect(failWith('http://other/service', 401).status).toBe(401);
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});
