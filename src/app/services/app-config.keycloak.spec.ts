import { withKeycloakDefaults } from './app-config.service';

describe('withKeycloakDefaults (remote config replaces environment wholesale)', () => {
  it('unset KEYCLOAK_REALM / KEYCLOAK_CLIENT_ID ("" after envsubst) keep the defaults tiledesk / dashboard', () => {
    const c = withKeycloakDefaults({ authMode: 'keycloak', keycloak: { url: 'https://sso', realm: '', clientId: '' } });
    expect(c.keycloak).toEqual({ url: 'https://sso', realm: 'tiledesk', clientId: 'dashboard' });
  });
  it('a missing keycloak block gets the defaults; set values are kept (trimmed)', () => {
    expect(withKeycloakDefaults({ authMode: 'legacy' }).keycloak).toEqual({ url: '', realm: 'tiledesk', clientId: 'dashboard' });
    expect(withKeycloakDefaults({ keycloak: { url: ' https://sso ', realm: 'r2', clientId: 'c2' } }).keycloak)
      .toEqual({ url: 'https://sso', realm: 'r2', clientId: 'c2' });
  });
  it('dual/keycloak without KEYCLOAK_URL logs an error naming it; legacy does not', () => {
    const err = spyOn(console, 'error');
    withKeycloakDefaults({ authMode: 'legacy', keycloak: { url: '' } });
    expect(err).not.toHaveBeenCalled();
    withKeycloakDefaults({ authMode: 'dual', keycloak: { url: '' } });
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.calls.mostRecent().args.join(' '))).toContain('KEYCLOAK_URL');
  });
  it('the other keys are untouched', () => {
    const c = withKeycloakDefaults({ SERVER_BASE_URL: '/api/', authMode: '' });
    expect(c.SERVER_BASE_URL).toBe('/api/');
    expect(c.authMode).toBe('');
  });
});
