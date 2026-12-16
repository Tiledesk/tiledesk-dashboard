import { AppStoreComponent } from './app-store.component';

describe('AppStoreComponent.installationUrl', () => {
  function cmp(active: boolean) {
    const c: any = Object.create(AppStoreComponent.prototype);
    c.projectId = 'P1';
    c.TOKEN = 'Bearer SECRET';
    c.keycloakSession = { active };
    return c;
  }
  it('legacy: project_id and token, as today', () => {
    expect(cmp(false).installationUrlWithQuery('http://x/app', false)).toBe('http://x/app?project_id=P1&token=Bearer SECRET');
    expect(cmp(false).installationUrlWithQuery('http://x/app?a=1', true)).toBe('http://x/app?a=1&project_id=P1&token=Bearer SECRET');
  });
  it('keycloak: project_id only, no token in any URL', () => {
    expect(cmp(true).installationUrlWithQuery('http://x/app', false)).toBe('http://x/app?project_id=P1');
    expect(cmp(true).installationUrlWithQuery('http://x/app?a=1', true)).toBe('http://x/app?a=1&project_id=P1');
  });
});
