import { Injectable, Injector } from '@angular/core';
import {
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpInterceptor,
  HttpErrorResponse
} from '@angular/common/http';
import { from, NEVER, Observable, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AppConfigService } from '../app-config.service';
import { AuthService } from '../../core/auth.service';
import { KeycloakSessionService } from '../../core/keycloak-session';

/**
 * Signs the user out when tiledesk-server rejects the stored session token
 * (expired session, rotated signing key, revoked token...).
 *
 * Without it a stale token leaves the dashboard on half-loaded pages (e.g. an
 * empty "Your Projects" list) because most screens swallow the 401.
 *
 * Only a 401 to the Tiledesk API for a request that carried the stored token
 * counts: sign-in endpoints answer 401 for wrong credentials, and other
 * services may use 401 for their own reasons.
 */
@Injectable()
export class SessionExpiredInterceptor implements HttpInterceptor {

  private signingOut = false;

  constructor(private injector: Injector) { }

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    return next.handle(request).pipe(
      catchError((error: unknown) => {
        const keycloak = this.keycloakSession();
        if (keycloak && keycloak.active) {
          return this.onKeycloakError(keycloak, request, next, error);
        }
        if (error instanceof HttpErrorResponse && error.status === 401 && this.isStoredSessionRejected(request)) {
          this.signOut();
        }
        return throwError(error);
      })
    );
  }

  private keycloakSession(): KeycloakSessionService | undefined {
    try {
      return this.injector.get(KeycloakSessionService);
    } catch (err) {
      return undefined;
    }
  }

  /**
   * Keycloak session: a 401 from the API is retried once with token() (a refresh if it is due); if the retry is
   * rejected too, or the refresh fails (AuthExpired), there is exactly one login redirect. Never signs out through
   * the legacy path and never touches the legacy keys.
   */
  private onKeycloakError(keycloak: KeycloakSessionService, request: HttpRequest<any>, next: HttpHandler, error: unknown): Observable<HttpEvent<any>> {
    if (!(error instanceof HttpErrorResponse) || error.status !== 401 || !this.isApiRequest(keycloak, request)) {
      return throwError(error);
    }
    return from(keycloak.session.token()).pipe(
      switchMap((token) => next.handle(request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }))),
      catchError((retryError: unknown) => {
        if (keycloak.isAuthExpired(retryError)) {
          return NEVER; // auth-web already did the one login
        }
        if (keycloak.isAuthUnavailable(retryError)) {
          keycloak.showUnavailable(); // Keycloak unreachable past exp: never a redirect
          return NEVER;
        }
        if (retryError instanceof HttpErrorResponse && retryError.status === 401) {
          void keycloak.expired(); // guarded reauthenticate (or the failed page)
          return NEVER;
        }
        return throwError(retryError);
      })
    );
  }

  /**
   * A request whose 401 means "the server no longer accepts this session". Not the sign-in endpoints, and not the
   * server's modules (`modules/*`: tiledesk-server mounts them without its authenticate(), each checks tokens its own
   * way; tiledesk-apps knows only the legacy secret, so it answers 401 to every Keycloak token, which would otherwise
   * be one login redirect after another).
   */
  private isApiRequest(keycloak: KeycloakSessionService, request: HttpRequest<any>): boolean {
    const path = keycloak.apiPath(request.url);
    return path !== undefined && !/^\/?(auth|modules)\//.test(path);
  }

  private isStoredSessionRejected(request: HttpRequest<any>): boolean {
    if (this.signingOut) {
      return false;
    }
    const storedToken = localStorage.getItem('tiledesk_token');
    const sentToken = request.headers.get('Authorization');
    if (!storedToken || !sentToken || sentToken !== storedToken) {
      return false;
    }
    let serverBaseUrl: string;
    try {
      serverBaseUrl = this.injector.get(AppConfigService).getConfig().SERVER_BASE_URL;
    } catch (err) {
      return false;
    }
    if (!serverBaseUrl || request.url.indexOf(serverBaseUrl) !== 0) {
      return false;
    }
    const path = request.url.substring(serverBaseUrl.length);
    return !/^\/?auth\//.test(path);
  }

  private signOut() {
    this.signingOut = true;
    try {
      // Resolved lazily: AuthService depends on HttpClient, which depends on the interceptors.
      this.injector.get(AuthService).signOut('session-expired');
    } catch (err) {
      localStorage.removeItem('user');
      localStorage.removeItem('tiledesk_token');
      window.location.hash = '#/login';
    }
    // A later sign-in in this same page must be able to expire again.
    setTimeout(() => { this.signingOut = false; }, 5000);
  }
}
