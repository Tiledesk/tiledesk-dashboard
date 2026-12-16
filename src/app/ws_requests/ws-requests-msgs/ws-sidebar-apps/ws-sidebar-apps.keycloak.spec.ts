import { WsSidebarAppsComponent } from './ws-sidebar-apps.component';

describe('WsSidebarAppsComponent.appMessage (token posted to third-party app iframes with targetOrigin *)', () => {
  function cmp(active: boolean) {
    const c: any = Object.create(WsSidebarAppsComponent.prototype);
    c.TOKEN = 'Bearer SECRET';
    c.keycloakSession = { active };
    return c;
  }
  it('legacy: posts the token, as today', () => {
    const m = cmp(false).appMessage('Some app', { _id: 'R1' });
    expect(m).toEqual({ appname: 'Some app', request: { _id: 'R1' }, token: 'Bearer SECRET' });
  });
  it('keycloak: never posts the token (first message and every requestHasChanged$ message)', () => {
    const m = cmp(true).appMessage('Some app', { _id: 'R1' });
    expect(m.token).toBeUndefined();
    expect('token' in m).toBe(false);
    expect(JSON.stringify(m)).not.toContain('SECRET');
    expect(m.appname).toBe('Some app');
    expect(m.request).toEqual({ _id: 'R1' });
  });
});
