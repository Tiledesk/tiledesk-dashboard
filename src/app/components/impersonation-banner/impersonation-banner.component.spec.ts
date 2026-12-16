import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ImpersonationBannerComponent } from './impersonation-banner.component';
import { KeycloakSessionService } from '../../core/keycloak-session';

describe('ImpersonationBannerComponent', () => {
  function build(ks: any): ComponentFixture<ImpersonationBannerComponent> {
    TestBed.configureTestingModule({
      declarations: [ImpersonationBannerComponent],
      providers: [{ provide: KeycloakSessionService, useValue: ks }],
    });
    const f = TestBed.createComponent(ImpersonationBannerComponent);
    f.detectChanges();
    return f;
  }
  const text = (f: ComponentFixture<any>) => (f.nativeElement as HTMLElement).textContent.trim();

  it('hidden outside a Keycloak session', () => {
    const f = build({ active: false, user: undefined, impersonator: () => undefined });
    expect(text(f)).toBe('');
  });

  it('hidden when the token has no impersonator', () => {
    const f = build({ active: true, user: { firstname: 'Ann' }, impersonator: () => undefined });
    expect(text(f)).toBe('');
  });

  it('shows who is signed in as whom', () => {
    const f = build({ active: true, user: { firstname: 'Ann', lastname: 'Lee', email: 'a@b.c' }, impersonator: () => ({ username: 'admin1', id: 'k1' }) });
    expect(text(f)).toBe('You are signed in as Ann Lee by admin1. Changes are blocked.');
  });

  it('falls back to the email, and to the impersonator id', () => {
    const f = build({ active: true, user: { email: 'a@b.c' }, impersonator: () => ({ id: 'k1' }) });
    expect(text(f)).toBe('You are signed in as a@b.c by k1. Changes are blocked.');
  });
});
