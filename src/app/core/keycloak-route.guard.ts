import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { KeycloakSessionService } from './keycloak-session';

/**
 * Sign-in related routes. Legacy: untouched (always true). In a Keycloak session the page is replaced by the
 * Keycloak equivalent: the route's `data.kcRoute` says which one.
 */
@Injectable({ providedIn: 'root' })
export class KeycloakRouteGuard implements CanActivate {
  constructor(private keycloakSession: KeycloakSessionService, private router: Router) { }

  canActivate(route: ActivatedRouteSnapshot, _state?: RouterStateSnapshot): boolean | UrlTree {
    const ks = this.keycloakSession;
    if (!ks.active) {
      return true;
    }
    const swallow = () => { /* the failed page is shown by the session */ };
    switch (route.data && route.data['kcRoute']) {
      case 'login':
      case 'reset':
        ks.goLogin().catch(swallow);
        return false;
      case 'register':
        ks.goRegister().catch(swallow);
        return false;
      case 'password':
        ks.goAccountAction('UPDATE_PASSWORD', ks.homeUrl()).catch(swallow);
        return false;
      case 'verify':
        // Keycloak verifies the email itself.
        return this.router.parseUrl('/');
      case 'autologin': {
        // The Keycloak session is the sign-in: the token in the URL is never read (and the URL is replaced).
        const target = String((route.params && route.params['route']) || '').replace(/^\/+/, '');
        return this.router.parseUrl('/' + target);
      }
      default:
        return true;
    }
  }
}
