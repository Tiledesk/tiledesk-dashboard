import { OnboardingWidgetComponent } from './onboarding-widget.component';

describe('OnboardingWidgetComponent.onLoaded (token posted to the onboarding iframe with targetOrigin *)', () => {
  function cmp(active: boolean) {
    const c: any = Object.create(OnboardingWidgetComponent.prototype);
    c.user = { token: 'Bearer SECRET' };
    c.projectId = 'P1';
    c.navigationBaseUrl = 'https://app.example.com/dashboard';
    c.keycloakSession = { active };
    const posted: any[] = [];
    c.widgetIframe = { nativeElement: { contentWindow: { postMessage: (m: any, o: string) => posted.push([m, o]) } } };
    return { c, posted };
  }
  it('legacy: posts the token, as today', () => {
    const { c, posted } = cmp(false);
    c.onLoaded({});
    expect(posted[0][0]).toEqual({ onBoardingProjectId: 'P1', token: 'Bearer SECRET', baseUrl: 'https://app.example.com/dashboard' });
  });
  it('keycloak: never posts the token', () => {
    const { c, posted } = cmp(true);
    c.onLoaded({});
    expect('token' in posted[0][0]).toBe(false);
    expect(JSON.stringify(posted)).not.toContain('SECRET');
    expect(posted[0][0].onBoardingProjectId).toBe('P1');
  });
});
