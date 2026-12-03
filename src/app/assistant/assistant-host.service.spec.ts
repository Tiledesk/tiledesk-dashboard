import { BehaviorSubject } from 'rxjs';
import { AssistantHostService, PROMPT_DELIVERY_TIMEOUT_MS } from './assistant-host.service';
import { moduleImporter } from './agent-chat-loader';

describe('AssistantHostService', () => {
  let user_bs: BehaviorSubject<any>;
  let project_bs: BehaviorSubject<any>;
  let host: any;
  let events: string[];
  let createOpts: any;
  let iframe: HTMLIFrameElement;
  let service: AssistantHostService;
  let originalLoad: any;

  beforeEach(() => {
    localStorage.setItem('tiledesk_token', 'JWT abc.def');
    user_bs = new BehaviorSubject<any>({ token: 'JWT abc.def' });
    project_bs = new BehaviorSubject<any>({ _id: 'p1' });
    events = [];
    iframe = document.createElement('iframe');
    host = {
      registerTool: jasmine.createSpy('registerTool'),
      setContext: jasmine.createSpy('setContext'),
      setToken: jasmine.createSpy('setToken'),
      onOpenPage: jasmine.createSpy('onOpenPage').and.returnValue(() => {}),
      destroy: jasmine.createSpy('destroy')
    };
    originalLoad = moduleImporter.load;
    moduleImporter.load = async () => ({
      PROTOCOL_VERSION: 1,
      createAgentChatHost: (opts: any) => {
        createOpts = opts;
        events.push('create:' + (iframe.getAttribute('src') || 'no-src'));
        return host;
      }
    });
    service = new AssistantHostService(
      { user_bs, project_bs } as any,
      { getConfig: () => ({ assistantChatUrl: 'https://chat.example.com/' }) } as any
    );
  });

  afterEach(() => {
    moduleImporter.load = originalLoad;
    localStorage.removeItem('tiledesk_token');
  });

  it('creates the host before setting the iframe src', async () => {
    await service.attach(iframe);
    expect(events).toEqual(['create:no-src']);
    expect(iframe.getAttribute('src')).toBe(
      `https://chat.example.com/?hostOrigin=${encodeURIComponent(location.origin)}&theme=light`);
    expect(createOpts.chatOrigin).toBe('https://chat.example.com');
  });

  it('tells the chat the dashboard language in the iframe URL', async () => {
    service = new AssistantHostService(
      { user_bs, project_bs } as any,
      { getConfig: () => ({ assistantChatUrl: 'https://chat.example.com/' }) } as any,
      undefined,
      { currentLang: 'it', getBrowserLang: () => 'en' } as any
    );
    await service.attach(iframe);
    expect(iframe.getAttribute('src')).toBe(
      `https://chat.example.com/?hostOrigin=${encodeURIComponent(location.origin)}&theme=light&lang=it`);
  });

  it('hands the chat its config: token without the JWT scheme, project, features', async () => {
    await service.attach(iframe);
    const cfg = createOpts.getConfig();
    expect(cfg.token).toBe('abc.def');
    expect(cfg.projectId).toBe('p1');
    expect(cfg.baseUrl).toBe('https://chat.example.com');
    const accent = '#123456';
    document.body.style.setProperty('--blue-20', accent); // the theme variables live on body
    const withBrand = createOpts.getConfig();
    expect(withBrand.theme).toEqual({ mode: 'light', palette: { accent } });
    document.body.style.removeProperty('--blue-20');
    expect(createOpts.getConfig().theme).toEqual({ mode: 'light' }); // no brand colour: no palette
    expect(cfg.generateTitle).toBe(true);
    expect(cfg.hostFeatures).toEqual(['inline-approvals', 'open-page:page', 'panel-controls', 'prompt', 'handoff']);
    expect(cfg.flowId).toBeUndefined();
    expect(cfg.dashboardUrl).toBe(new URL(document.baseURI).origin + new URL(document.baseURI).pathname);
  });

  it('pushes a refreshed token', async () => {
    await service.attach(iframe);
    user_bs.next({ token: 'JWT new.tok' });
    expect(host.setToken).toHaveBeenCalledWith('new.tok');
  });

  it('pushes a project change', async () => {
    await service.attach(iframe);
    project_bs.next({ _id: 'p2' });
    expect(host.setContext).toHaveBeenCalledWith({ projectId: 'p2' });
  });

  it('ignores repeated emissions of the same project id', async () => {
    await service.attach(iframe);
    project_bs.next({ _id: 'p1' });
    project_bs.next({ _id: 'p1', name: 'full' });
    expect(host.setContext).not.toHaveBeenCalled();
  });

  it('registers tools queued before the host existed, and later ones directly', async () => {
    const early = async () => 1;
    service.registerTool('early', early);
    await service.attach(iframe);
    expect(host.registerTool).toHaveBeenCalledWith('early', early);
    const late = async () => 2;
    service.registerTool('late', late);
    expect(host.registerTool).toHaveBeenCalledWith('late', late);
  });

  it('forwards open-page requests to the registered callback', async () => {
    const cb = jasmine.createSpy('cb');
    service.onOpenPage(cb);
    await service.attach(iframe);
    const handler = host.onOpenPage.calls.mostRecent().args[0];
    handler('page', 'route1', { a: 'b' });
    expect(cb).toHaveBeenCalledWith('page', 'route1', { a: 'b' });
  });

  it('registers the client tools and routes page links to them', async () => {
    const handlers = { navigate_to: async () => 1, get_current_view: async () => 2, start_agent_build: async () => 3 };
    const tools: any = { handlers: () => handlers, openPage: jasmine.createSpy('openPage'), useHandoffs: () => {},
                         clearHandoffs: () => {} };
    service = new AssistantHostService(
      { user_bs, project_bs } as any,
      { getConfig: () => ({ assistantChatUrl: 'https://chat.example.com/' }) } as any,
      tools
    );
    await service.attach(iframe);
    Object.entries(handlers).forEach(([name, h]) => expect(host.registerTool).toHaveBeenCalledWith(name, h));
    host.onOpenPage.calls.mostRecent().args[0]('page', 'departments', { a: 'b' });
    expect(tools.openPage).toHaveBeenCalledWith('page', 'departments', { a: 'b' });
  });

  describe('hand-offs', () => {
    let tools: any;
    let supported: () => boolean;
    let offHandoff: jasmine.Spy;
    beforeEach(() => {
      tools = {
        handlers: () => ({}), openPage: () => {},
        useHandoffs: (fn: () => boolean) => { supported = fn; },
        handoff: jasmine.createSpy('handoff'),
        clearHandoffs: jasmine.createSpy('clearHandoffs')
      };
      offHandoff = jasmine.createSpy('offHandoff');
      host.onHandoff = jasmine.createSpy('onHandoff').and.returnValue(offHandoff);
      host.features = () => ['prompt', 'handoff'];
      service = new AssistantHostService(
        { user_bs, project_bs } as any,
        { getConfig: () => ({ assistantChatUrl: 'https://chat.example.com/' }) } as any,
        tools
      );
    });

    it('routes the chat\'s hand-off messages to the tools, until detach', async () => {
      await service.attach(iframe);
      host.onHandoff.calls.mostRecent().args[0]('hf_1', 'proceed');
      expect(tools.handoff).toHaveBeenCalledWith('hf_1', 'proceed');
      service.detach();
      expect(offHandoff).toHaveBeenCalled();
    });

    it('tells the tools hand-offs are on only with a host whose chat announced them', async () => {
      expect(supported()).toBe(false); // no host yet
      await service.attach(iframe);
      expect(supported()).toBe(true);
      host.features = () => ['prompt'];
      expect(supported()).toBe(false);
      service.detach();
      host.features = () => ['handoff'];
      expect(supported()).toBe(false);
    });

    it('clears the held hand-offs on detach and on a project change', async () => {
      await service.attach(iframe);
      tools.clearHandoffs.calls.reset();
      project_bs.next({ _id: 'p1' }); // same project: nothing
      expect(tools.clearHandoffs).not.toHaveBeenCalled();
      project_bs.next({ _id: 'p2' });
      expect(tools.clearHandoffs).toHaveBeenCalledTimes(1);
      service.detach();
      expect(tools.clearHandoffs).toHaveBeenCalledTimes(2);
    });

    it('an older adapter without onHandoff/features: hand-offs stay off', async () => {
      delete host.onHandoff;
      delete host.features;
      await service.attach(iframe);
      expect(supported()).toBe(false);
    });
  });

  describe('panel controls', () => {
    let offPanel: jasmine.Spy;
    beforeEach(() => {
      offPanel = jasmine.createSpy('offPanel');
      host.onPanel = jasmine.createSpy('onPanel').and.returnValue(offPanel);
      host.setPanelState = jasmine.createSpy('setPanelState');
    });

    it('forwards expand/restore/close from the chat header to the registered callback', async () => {
      const cb = jasmine.createSpy('cb');
      service.onPanel(cb);
      await service.attach(iframe);
      const handler = host.onPanel.calls.mostRecent().args[0];
      handler('expand'); handler('restore'); handler('close');
      expect(cb.calls.allArgs()).toEqual([['expand'], ['restore'], ['close']]);
    });

    it('sends the panel state set before attach to the new host, then every change', async () => {
      service.setPanelState('expanded');
      await service.attach(iframe);
      expect(host.setPanelState).toHaveBeenCalledWith('expanded');
      service.setPanelState('side');
      expect(host.setPanelState.calls.mostRecent().args).toEqual(['side']);
    });

    it('detach unsubscribes the panel handler', async () => {
      await service.attach(iframe);
      service.detach();
      expect(offPanel).toHaveBeenCalled();
    });

    it('an older chat without onPanel/setPanelState still attaches', async () => {
      delete host.onPanel;
      delete host.setPanelState;
      service.onPanel(jasmine.createSpy('cb'));
      await service.attach(iframe);
      expect(iframe.getAttribute('src')).toContain('hostOrigin=');
      expect(() => service.setPanelState('expanded')).not.toThrow();
      expect(() => service.detach()).not.toThrow();
    });
  });

  describe('sendPrompt', () => {
    let state: any;
    const withState = () => new AssistantHostService(
      { user_bs, project_bs } as any,
      { getConfig: () => ({ assistantChatUrl: 'https://chat.example.com/' }) } as any,
      undefined, undefined, state
    );
    beforeEach(() => {
      state = { open$: new BehaviorSubject<boolean>(false), toggle: jasmine.createSpy('toggle') };
      state.toggle.and.callFake(() => state.open$.next(!state.open$.value));
      host.sendPrompt = jasmine.createSpy('sendPrompt').and.returnValue(Promise.resolve(true));
    });

    it('opens the panel first, then hands the prompt to the host once it exists', async () => {
      service = withState();
      const sent = service.sendPrompt('build an agent');
      expect(state.toggle).toHaveBeenCalledTimes(1);
      expect(state.open$.value).toBe(true);
      expect(host.sendPrompt).not.toHaveBeenCalled();
      await service.attach(iframe);
      expect(await sent).toBe('delivered');
      expect(host.sendPrompt).toHaveBeenCalledWith('build an agent', { newConversation: false });
    });

    it('goes straight to a host that exists, without toggling an open panel', async () => {
      state.open$.next(true);
      service = withState();
      await service.attach(iframe);
      expect(await service.sendPrompt('hi', { newConversation: true })).toBe('delivered');
      expect(state.toggle).not.toHaveBeenCalled();
      expect(host.sendPrompt).toHaveBeenCalledWith('hi', { newConversation: true });
    });

    it('reports an older chat adapter without sendPrompt as unsupported', async () => {
      delete host.sendPrompt;
      service = withState();
      await service.attach(iframe);
      expect(await service.sendPrompt('hi')).toBe('unsupported');
    });

    it('reports a failure when the chat refuses it or the adapter throws', async () => {
      service = withState();
      await service.attach(iframe);
      host.sendPrompt.and.returnValue(Promise.resolve(false));
      expect(await service.sendPrompt('hi')).toBe('failed');
      host.sendPrompt.and.returnValue(Promise.reject(new Error('boom')));
      expect(await service.sendPrompt('hi')).toBe('failed');
    });

    it('reports a failure when the attach fails', async () => {
      moduleImporter.load = async () => { throw new Error('unreachable'); };
      service = withState();
      const sent = service.sendPrompt('hi');
      let failed = false;
      await service.attach(iframe).catch(() => { failed = true; });
      expect(failed).toBe(true);
      expect(await sent).toBe('failed');
    });

    it('reports a failure when no host comes in time', async () => {
      jasmine.clock().install();
      try {
        service = withState();
        const sent = service.sendPrompt('hi');
        jasmine.clock().tick(PROMPT_DELIVERY_TIMEOUT_MS + 1);
        expect(await sent).toBe('failed');
        await service.attach(iframe);
        expect(host.sendPrompt).not.toHaveBeenCalled();
      } finally {
        jasmine.clock().uninstall();
      }
    });
  });

  it('detach destroys the host', async () => {
    await service.attach(iframe);
    service.detach();
    expect(host.destroy).toHaveBeenCalled();
    project_bs.next({ _id: 'p3' });
    expect(host.setContext).not.toHaveBeenCalledWith({ projectId: 'p3' });
  });
});
