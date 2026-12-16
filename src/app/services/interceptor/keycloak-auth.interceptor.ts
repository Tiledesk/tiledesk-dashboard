import { Injectable } from '@angular/core';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { from, NEVER, Observable } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { KeycloakSessionService } from '../../core/keycloak-session';

/**
 * In a Keycloak session owns the Authorization header for the tiledesk-server API: sets
 * `Bearer <current token>` (overwriting the hand-built `JWT ...` headers of the services) and nothing else.
 * Everything in legacy mode passes through untouched.
 *
 * Central off-allow-list guard (R9): for any other host during a session, an `Authorization` header that carries the
 * Keycloak token (current or recently issued, in any `Bearer`/`JWT`/bare form) is removed, whichever service built it
 * (WhatsApp, the app store, bot credentials, the analytics embed, executions...); other credentials stay.
 * Keycloak unreachable past exp (AuthUnavailable): the request is not sent and the "can't reach" page is shown.
 */
@Injectable()
export class KeycloakAuthInterceptor implements HttpInterceptor {
  constructor(private keycloak: KeycloakSessionService) { }

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (!this.keycloak.active) {
      return next.handle(request);
    }
    if (!this.keycloak.matches(request.url)) {
      return next.handle(this.withoutSessionToken(request));
    }
    return from(this.keycloak.session.token()).pipe(
      switchMap((token) => next.handle(request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }))),
      catchError((err) => {
        if (this.keycloak.isAuthExpired(err)) {
          // auth-web has already started the one login redirect: no second login, no error burst for the callers.
          return NEVER;
        }
        if (this.keycloak.isAuthUnavailable(err)) {
          this.keycloak.showUnavailable(); // Keycloak unreachable past exp: never a redirect
          return NEVER;
        }
        throw err;
      })
    );
  }

  /** A request to a host outside the allow-list never carries the Keycloak token, whoever built the header. */
  private withoutSessionToken(request: HttpRequest<any>): HttpRequest<any> {
    const values = request.headers.getAll('Authorization');
    if (!values || !values.some((v) => this.keycloak.session.isSessionToken(v))) {
      return request;
    }
    return request.clone({ headers: request.headers.delete('Authorization') });
  }
}
