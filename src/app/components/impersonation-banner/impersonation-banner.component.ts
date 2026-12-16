import { Component } from '@angular/core';
import { KeycloakSessionService } from '../../core/keycloak-session';

/** Shown on every page while an admin is signed in as another person (Keycloak session only). */
@Component({
  selector: 'appdashboard-impersonation-banner',
  template: `<div *ngIf="who as w" class="impersonation-banner" role="status">You are signed in as {{ w.user }} by {{ w.by }}. Changes are blocked.</div>`,
  styles: [`
    .impersonation-banner { position: fixed; top: 0; left: 0; right: 0; z-index: 99999; padding: 6px 12px;
      text-align: center; font-size: 13px; font-weight: 500; background: #b45309; color: #fff; }
  `]
})
export class ImpersonationBannerComponent {
  constructor(private keycloakSession: KeycloakSessionService) { }

  get who(): { user: string; by: string } | undefined {
    if (!this.keycloakSession.active) {
      return undefined;
    }
    const imp = this.keycloakSession.impersonator();
    if (!imp) {
      return undefined;
    }
    const u: any = this.keycloakSession.user || {};
    const name = [u.firstname, u.lastname].filter((x) => !!x).join(' ') || u.email || '';
    return { user: name, by: imp.username || imp.id || '' };
  }
}
