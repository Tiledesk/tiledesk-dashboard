import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from 'app/core/auth.service';
import { KeycloakSessionService } from 'app/core/keycloak-session';
import { BrandService } from 'app/services/brand.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { ProjectService } from 'app/services/project.service';
import { UsersService } from 'app/services/users.service';
import { CnpIsMobileComponent } from './cnp-is-mobile.component';

describe('CnpIsMobileComponent: the emailed login link is a legacy credential', () => {
  function render(mode: string) {
    TestBed.configureTestingModule({
      declarations: [CnpIsMobileComponent],
      providers: [
        { provide: BrandService, useValue: { getBrand: () => ({}) } },
        { provide: LoggerService, useValue: { log: () => { }, warn: () => { }, error: () => { } } },
        { provide: UsersService, useValue: {} },
        { provide: AuthService, useValue: { project_bs: of({ _id: 'p1' }) } },
        { provide: ActivatedRoute, useValue: { params: of({}) } },
        { provide: ProjectService, useValue: { getProjectById: () => of({}) } },
        { provide: KeycloakSessionService, useValue: { mode } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    const fixture = TestBed.createComponent(CnpIsMobileComponent);
    fixture.detectChanges();
    return fixture;
  }

  const buttons = (fixture) => fixture.nativeElement.querySelectorAll('.send-login-link-btn').length;

  it('legacy: offers the emailed login link, and the resend', () => {
    const fixture = render('legacy');
    expect(buttons(fixture)).toBe(1);
    fixture.componentInstance.loginLinkSent = true;
    fixture.detectChanges();
    expect(buttons(fixture)).toBe(1);
  });

  ['dual', 'keycloak'].forEach((mode) => {
    it(mode + ': no login-email buttons, and no promise of an email', () => {
      const fixture = render(mode);
      expect(buttons(fixture)).toBe(0);
      expect(fixture.nativeElement.textContent).not.toContain('by email');
      expect(fixture.nativeElement.textContent).toContain('DESKTOP');
      fixture.componentInstance.loginLinkSent = true;
      fixture.detectChanges();
      expect(buttons(fixture)).toBe(0);
    });
  });
});
