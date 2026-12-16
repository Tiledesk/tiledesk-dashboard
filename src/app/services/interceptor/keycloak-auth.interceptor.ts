import { Injectable } from '@angular/core';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { from, NEVER, Observable } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { KeycloakSessionService } from '../../core/keycloak-session';

/**
 * In a Keycloak session owns the Authorization header for the tiledesk-server API: sets
 * `Bearer <current token>` (overwriting the hand-built `JWT ...` headers of the services) and nothing else.
 * Other hosts, and everything in legacy mode, pass through untouched.
 */
@Injectable()
export class KeycloakAuthInterceptor implements HttpInterceptor {
  constructor(private keycloak: KeycloakSessionService) { }

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (!this.keycloak.active || !this.keycloak.matches(request.url)) {
      return next.handle(request);
    }
    return from(this.keycloak.session.token()).pipe(
      switchMap((token) => next.handle(request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }))),
      catchError((err) => {
        if (this.keycloak.isAuthExpired(err)) {
          // The session is gone: one login redirect, and no error burst for the callers while the page leaves.
          this.keycloak.expired();
          return NEVER;
        }
        throw err;
      })
    );
  }
}
