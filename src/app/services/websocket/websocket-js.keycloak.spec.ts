import { fakeAsync, tick } from '@angular/core/testing';
import { WebSocketJs } from './websocket-js';

describe('WebSocketJs in a Keycloak session', () => {
  let created: Array<{ url: string; protocols: any; ws: any }>;
  let realWS: any;
  const logger: any = { log: () => { }, error: () => { }, warn: () => { } };

  beforeEach(() => {
    created = [];
    realWS = (window as any).WebSocket;
    const Fake: any = function (this: any, url: string, protocols?: any) {
      this.url = url; this.readyState = 0; this.sent = [];
      this.send = (m: string) => this.sent.push(m);
      this.close = () => { };
      this.addEventListener = () => { };
      created.push({ url, protocols, ws: this });
    };
    Fake.OPEN = 1;
    (window as any).WebSocket = Fake;
  });
  afterEach(() => { (window as any).WebSocket = realWS; });

  it('legacy (no provider): new WebSocket(url) exactly as today', () => {
    const w = new WebSocketJs(logger);
    w.init('ws://h/?token=JWT x', undefined, undefined, undefined);
    expect(created.length).toBe(1);
    expect(created[0].url).toBe('ws://h/?token=JWT x');
    expect(created[0].protocols).toBeUndefined();
  });

  it('keycloak: the token goes in the subprotocol and never in the URL', fakeAsync(() => {
    const w = new WebSocketJs(logger);
    w.setProtocolsProvider(async () => ['tiledesk', 'bearer.T1']);
    w.init('ws://h/', undefined, undefined, undefined);
    tick();
    expect(created.length).toBe(1);
    expect(created[0].url).toBe('ws://h/');
    expect(created[0].protocols).toEqual(['tiledesk', 'bearer.T1']);
  }));

  it('keycloak: every reconnect asks for a fresh token', fakeAsync(() => {
    const w = new WebSocketJs(logger);
    let n = 0;
    const provider = jasmine.createSpy('provider').and.callFake(async () => ['tiledesk', 'bearer.T' + (++n)]);
    w.setProtocolsProvider(provider);
    w.init('ws://h/', undefined, undefined, undefined);
    tick();
    created[0].ws.onclose({});         // the server closed it
    tick(60000);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(created.length).toBe(2);
    expect(created[1].protocols).toEqual(['tiledesk', 'bearer.T2']);
    expect(created[1].url).toBe('ws://h/');
  }));

  it('keycloak: topics registered before the socket exists are subscribed on open', fakeAsync(() => {
    const w = new WebSocketJs(logger);
    w.setProtocolsProvider(async () => ['tiledesk', 'bearer.T1']);
    w.init('ws://h/', undefined, undefined, undefined);
    w.ref('/p1/requests', 'test', () => { }, () => { }, () => { });   // socket not created yet
    tick();
    created[0].ws.readyState = 1;
    created[0].ws.onopen({});
    expect(created[0].ws.sent.some((m: string) => m.indexOf('/p1/requests') > -1)).toBe(true);
    w.close();   // stops the heartbeat timers
  }));

  it('keycloak: closed while waiting for the token -> no socket', fakeAsync(() => {
    const w = new WebSocketJs(logger);
    w.setProtocolsProvider(async () => ['tiledesk', 'bearer.T1']);
    w.init('ws://h/', undefined, undefined, undefined);
    w.close();
    tick();
    expect(created.length).toBe(0);
  }));

  it('keycloak: a token failure ends the attempt quietly (auth-web already redirected)', fakeAsync(() => {
    const w = new WebSocketJs(logger);
    w.setProtocolsProvider(async () => { throw new Error('expired'); });
    w.init('ws://h/', undefined, undefined, undefined);
    tick(60000);
    expect(created.length).toBe(0);
  }));
});
