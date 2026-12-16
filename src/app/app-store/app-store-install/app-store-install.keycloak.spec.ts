import { AppStoreInstallComponent } from './app-store-install.component';

describe('AppStoreInstallComponent.installMessage', () => {
  function cmp(active: boolean) {
    const c: any = Object.create(AppStoreInstallComponent.prototype);
    c.project = { _id: 'P1' };
    c.TOKEN = 'Bearer SECRET';
    c.keycloakSession = { active };
    return c;
  }
  it('legacy: posts the token for apps without launch codes, as today', () => {
    expect(cmp(false).installMessage({ title: 'Some app' }).token).toBe('Bearer SECRET');
  });
  it('keycloak: never posts the token', () => {
    const m = cmp(true).installMessage({ title: 'Some app' });
    expect(m.token).toBeUndefined();
    expect(JSON.stringify(m)).not.toContain('SECRET');
    expect(m.appname).toBe('Some app');
  });
});
