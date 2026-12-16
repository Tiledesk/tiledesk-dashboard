import { AppComponent } from './app.component';

describe('AppComponent.startWebSocket', () => {
  function cmp(active: boolean) {
    const c: any = Object.create(AppComponent.prototype);
    c.logger = { log: () => { } };
    c.appConfigService = { getConfig: () => ({ wsUrl: 'ws://h/' }) };
    c.webSocketJs = { init: jasmine.createSpy('init'), setProtocolsProvider: jasmine.createSpy('setProtocolsProvider') };
    c.keycloakSession = { active, session: { token: async () => 'T1' } };
    return c;
  }

  it('legacy: ?token= in the URL, as today, no provider', () => {
    const c = cmp(false);
    c.startWebSocket({ token: 'JWT abc' });
    expect(c.webSocketJs.init.calls.mostRecent().args[0]).toBe('ws://h/?token=JWT abc');
    expect(c.webSocketJs.setProtocolsProvider).not.toHaveBeenCalled();
  });

  it('keycloak: plain URL, and a provider that returns ["tiledesk", "bearer.<fresh token>"]', async () => {
    const c = cmp(true);
    c.startWebSocket({ token: 'Bearer old' });
    const url = c.webSocketJs.init.calls.mostRecent().args[0];
    expect(url).toBe('ws://h/');
    expect(url).not.toContain('token');
    const provider = c.webSocketJs.setProtocolsProvider.calls.mostRecent().args[0];
    expect(await provider()).toEqual(['tiledesk', 'bearer.T1']);
    c.keycloakSession.session.token = async () => 'T2';
    expect(await provider()).toEqual(['tiledesk', 'bearer.T2']);
  });
});
