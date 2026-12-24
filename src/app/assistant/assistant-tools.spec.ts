import { BehaviorSubject, of, throwError } from 'rxjs';
import { AssistantTools, HANDOFF_KEEP_MS } from './assistant-tools';
import { AGENT_FROM_PROMPT_KEY } from '../utils/agent-from-prompt.util';

const KEY = 'ANA:T-ACT:T-MON:T-CNT:T-AUT:T-DTB:T-KNB:T-VBC:T';

describe('AssistantTools', () => {
  let router: any;
  let project_bs: BehaviorSubject<any>;
  let projectUser_bs: BehaviorSubject<any>;
  let user_bs: BehaviorSubject<any>;
  let projectPlan$: BehaviorSubject<any>;
  let config: any;
  let faqKbService: any;
  let agentPromptsService: any;
  let tools: AssistantTools;
  let reuseDuringNavigation: boolean | undefined;
  const originalReuse = () => true;

  function asUser(role: string, rolePermissions: string[] = [], id_project: any = 'p1') {
    projectUser_bs.next({ role, rolePermissions, id_project });
  }

  beforeEach(() => {
    reuseDuringNavigation = undefined;
    router = {
      url: '/project/p1/home',
      routeReuseStrategy: { shouldReuseRoute: originalReuse },
      navigateByUrl: jasmine.createSpy('navigateByUrl').and.callFake(async () => {
        reuseDuringNavigation = router.routeReuseStrategy.shouldReuseRoute({}, {});
        return true;
      })
    };
    project_bs = new BehaviorSubject<any>({ _id: 'p1' });
    projectUser_bs = new BehaviorSubject<any>(null);
    user_bs = new BehaviorSubject<any>({ token: 'JWT t', email: 'someone@example.com' });
    projectPlan$ = new BehaviorSubject<any>(null);
    config = { t2y12PruGU9wUtEGzBJfolMIgK: KEY };
    faqKbService = {
      getFaqKbByProjectId: jasmine.createSpy('getFaqKbByProjectId').and.returnValue(of([{}, {}])),
      createChatbotFromScratch: jasmine.createSpy('createChatbotFromScratch').and.returnValue(of({ _id: 'b1', name: 'n' }))
    };
    agentPromptsService = { save: jasmine.createSpy('save').and.returnValue(of(null)) };
    tools = new AssistantTools(
      router,
      { project_bs, user_bs } as any,
      { projectUser_bs } as any,
      { getConfig: () => config } as any,
      { currentLang: 'it' } as any,
      faqKbService,
      {} as any,
      { saveBotsInStorage: () => {} } as any,
      agentPromptsService,
      { projectPlan$ } as any,
      {} as any,
    );
    asUser('owner');
  });

  describe('navigate_to', () => {
    it('navigates to the resolved url', async () => {
      const res = await tools.navigateTo({ route_id: 'department_edit', params: { deptid: 'd9' } });
      expect(res).toEqual({ ok: true, url: '/project/p1/department/edit/d9' });
      expect(router.navigateByUrl).toHaveBeenCalledWith('/project/p1/department/edit/d9');
    });

    it('reloads the page the user is already on', async () => {
      router.url = '/project/p1/departments';
      const res = await tools.navigateTo({ route_id: 'departments' });
      expect(res).toEqual({ ok: true, url: '/project/p1/departments' });
      expect(router.navigateByUrl).toHaveBeenCalledWith('/project/p1/departments', { onSameUrlNavigation: 'reload' });
      expect(reuseDuringNavigation).toBe(false);
      expect(router.routeReuseStrategy.shouldReuseRoute).toBe(originalReuse);
    });

    it('does not navigate when refused', async () => {
      asUser('agent');
      expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: false, code: 'not_allowed' });
      expect(await tools.navigateTo({ route_id: 'department_edit', params: {} }))
        .toEqual({ ok: false, code: 'not_allowed' });
      asUser('owner');
      expect(await tools.navigateTo({ route_id: 'department_edit' })).toEqual({ ok: false, code: 'missing_param' });
      expect(await tools.navigateTo({ route_id: 'nope' })).toEqual({ ok: false, code: 'unknown_route' });
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('rejects malformed arguments without building a url', async () => {
      expect(await tools.navigateTo({ route_id: 42 } as any)).toEqual({ ok: false, code: 'unknown_route' });
      expect(await tools.navigateTo({ route_id: '../departments' })).toEqual({ ok: false, code: 'unknown_route' });
      expect(await tools.navigateTo({ route_id: 'department_edit', params: { deptid: 9 } } as any))
        .toEqual({ ok: false, code: 'missing_param' });
      expect(await tools.navigateTo({ route_id: 'department_edit', params: 'deptid=9' } as any))
        .toEqual({ ok: false, code: 'missing_param' });
      expect(await tools.navigateTo(null as any)).toEqual({ ok: false, code: 'unknown_route' });
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('applies the custom role permissions', async () => {
      asUser('supervisor', ['department_list_read']);
      expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: true, url: '/project/p1/departments' });
      expect(await tools.navigateTo({ route_id: 'department_create' })).toEqual({ ok: false, code: 'not_allowed' });
    });

    it('refuses when the project user belongs to another project', async () => {
      asUser('owner', [], 'p2');
      expect(await tools.navigateTo({ route_id: 'home' })).toEqual({ ok: false, code: 'not_allowed' });
      asUser('owner', [], { _id: 'p1' });
      expect(await tools.navigateTo({ route_id: 'home' })).toEqual({ ok: true, url: '/project/p1/home' });
    });

    it('opens the legacy analytics when the new one is not configured', async () => {
      expect(await tools.navigateTo({ route_id: 'analytics' }))
        .toEqual({ ok: true, url: '/project/p1/analytics-legacy' });
      config = { t2y12PruGU9wUtEGzBJfolMIgK: KEY, analyticsApiBase: 'https://a.example.com', analyticsEmbedBase: 'https://e.example.com' };
      expect(await tools.navigateTo({ route_id: 'analytics' })).toEqual({ ok: true, url: '/project/p1/analytics' });
    });

    it('refuses a page the sidebar hides behind a switch, even to the owner', async () => {
      config = { t2y12PruGU9wUtEGzBJfolMIgK: 'ANA:F-MON:T' };
      expect(await tools.navigateTo({ route_id: 'analytics' })).toEqual({ ok: false, code: 'not_allowed' });
      expect(await tools.navigateTo({ route_id: 'contacts' })).toEqual({ ok: false, code: 'not_allowed' }); // CNT absent
      expect(await tools.navigateTo({ route_id: 'monitor' })).toEqual({ ok: true, url: '/project/p1/wsrequests' });
      expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: true, url: '/project/p1/departments' });
    });

    it('follows the plan customization for knowledge bases and flows', async () => {
      expect(await tools.navigateTo({ route_id: 'knowledge_bases' })).toEqual({ ok: true, url: '/project/p1/knowledge-bases' });
      expect(await tools.navigateTo({ route_id: 'flows' })).toEqual({ ok: true, url: '/project/p1/bots/my-chatbots/all' });
      projectPlan$.next({ _id: 'p1', customization: { knowledgeBases: false, chatbot: false } });
      expect(await tools.navigateTo({ route_id: 'knowledge_bases' })).toEqual({ ok: false, code: 'not_allowed' });
      expect(await tools.navigateTo({ route_id: 'flows' })).toEqual({ ok: false, code: 'not_allowed' });
      projectPlan$.next({ _id: 'p1' });
      config = { t2y12PruGU9wUtEGzBJfolMIgK: 'KNB:F' };
      expect(await tools.navigateTo({ route_id: 'knowledge_bases' })).toEqual({ ok: false, code: 'not_allowed' });
    });
  });

  describe('superadmin', () => {
    beforeEach(() => { config.superadminEmail = 'admin@tiledesk.com'; });
    const asSuperadmin = (email = 'admin@tiledesk.com') => {
      projectUser_bs.next(null);
      user_bs.next({ token: 'JWT t', email });
    };

    it('opens owner routes without a project user', async () => {
      asSuperadmin();
      expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: true, url: '/project/p1/departments' });
      expect(await tools.navigateTo({ route_id: 'department_create' })).toEqual({ ok: true, url: '/project/p1/department/create' });
    });

    it('is the owner when the project user is of another project', async () => {
      asSuperadmin();
      asUser('agent', [], 'p2');
      expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: true, url: '/project/p1/departments' });
    });

    it('reports the owner role in get_current_view', async () => {
      asSuperadmin();
      router.url = '/project/p1/departments';
      expect(await tools.getCurrentView()).toEqual(jasmine.objectContaining({ project_id: 'p1', role: 'owner' }));
    });

    it('matches the email exactly, like the server', async () => {
      asSuperadmin('Admin@Tiledesk.com');
      expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: false, code: 'not_allowed' });
      asSuperadmin('other@example.com');
      expect(await tools.navigateTo({ route_id: 'home' })).toEqual({ ok: false, code: 'not_allowed' });
    });

    it('does not override a real project user of the project', async () => {
      user_bs.next({ token: 'JWT t', email: 'admin@tiledesk.com' });
      asUser('agent');
      expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: false, code: 'not_allowed' });
    });

    it('is off without a configured superadminEmail: empty, missing or unreplaced', async () => {
      for (const v of [undefined, '', '  ', '${SUPERADMIN_EMAIL}']) {
        config.superadminEmail = v;
        asSuperadmin('admin@tiledesk.com');
        expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: false, code: 'not_allowed' });
      }
    });

    it('uses the configured superadminEmail (trimmed), exact match', async () => {
      config.superadminEmail = ' root@corp.io ';
      asSuperadmin('admin@tiledesk.com');
      expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: false, code: 'not_allowed' });
      asSuperadmin('root@corp.io');
      expect(await tools.navigateTo({ route_id: 'departments' })).toEqual({ ok: true, url: '/project/p1/departments' });
    });

    it('may start an agent build when VBC is on, not when it is off', async () => {
      jasmine.clock().install();
      spyOn<any>(tools, 'openEditorNow');
      try {
        asSuperadmin();
        expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual({ ok: true, bot_id: 'b1' });
        config.t2y12PruGU9wUtEGzBJfolMIgK = 'VBC:F';
        expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual(jasmine.objectContaining({ ok: false, code: 'not_allowed' }));
      } finally {
        jasmine.clock().uninstall();
        sessionStorage.removeItem(AGENT_FROM_PROMPT_KEY);
      }
    });
  });

  describe('get_current_view', () => {
    beforeEach(() => { document.title = 'Department · Tiledesk'; });

    it('describes the page the user is on', async () => {
      router.url = '/project/p1/department/edit/d9';
      asUser('admin');
      expect(await tools.getCurrentView()).toEqual({
        route_id: 'department_edit', params: { deptid: 'd9' }, title: 'Department · Tiledesk',
        project_id: 'p1', role: 'admin'
      });
    });

    it('answers null for a page outside the index', async () => {
      router.url = '/project/p1/unknown/page';
      expect(await tools.getCurrentView()).toEqual(jasmine.objectContaining({ route_id: null, params: {} }));
    });

    it('describes a page behind a switch that is off', async () => {
      config = { t2y12PruGU9wUtEGzBJfolMIgK: 'ANA:F' };
      router.url = '/project/p1/contacts';
      expect(await tools.getCurrentView()).toEqual(jasmine.objectContaining({ route_id: 'contacts' }));
    });

    it('knows the legacy analytics as analytics', async () => {
      router.url = '/project/p1/analytics-legacy';
      expect(await tools.getCurrentView()).toEqual(jasmine.objectContaining({ route_id: 'analytics' }));
    });
  });

  describe('start_agent_build', () => {
    let openEditor: jasmine.Spy;
    beforeEach(() => {
      jasmine.clock().install();
      openEditor = spyOn<any>(tools, 'openEditorNow');
    });
    afterEach(() => {
      jasmine.clock().uninstall();
      sessionStorage.removeItem(AGENT_FROM_PROMPT_KEY);
    });

    it('creates the agent through the shared util and returns its id', async () => {
      const res = await tools.startAgentBuild({ prompt: '  a bot for refunds  ' });
      expect(res).toEqual({ ok: true, bot_id: 'b1' });
      expect(faqKbService.createChatbotFromScratch).toHaveBeenCalledWith('a bot for refunds', 'tilebot', 'chatbot', 'it');
      expect(agentPromptsService.save).toHaveBeenCalledWith('p1', 'JWT t', jasmine.objectContaining(
        { id_faq_kb: 'b1', text: 'a bot for refunds', language: 'it' }));
      expect(JSON.parse(sessionStorage.getItem(AGENT_FROM_PROMPT_KEY))).toEqual(jasmine.objectContaining(
        { botId: 'b1', prompt: 'a bot for refunds', provisionalName: 'n' }));
    });

    it('opens the editor only after answering', async () => {
      await tools.startAgentBuild({ prompt: 'x' });
      expect(openEditor).not.toHaveBeenCalled();
      jasmine.clock().tick(5000);
      expect(openEditor).toHaveBeenCalledWith({ _id: 'b1', name: 'n' }, 'p1');
    });

    it('refuses a user who cannot create a chatbot', async () => {
      asUser('agent');
      expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual(jasmine.objectContaining({ ok: false, code: 'not_allowed' }));
      asUser('supervisor', ['flows_read']);
      expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual(jasmine.objectContaining({ ok: false, code: 'not_allowed' }));
      projectUser_bs.next(null);
      expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual(jasmine.objectContaining({ ok: false, code: 'not_allowed' }));
      expect(faqKbService.createChatbotFromScratch).not.toHaveBeenCalled();
      asUser('supervisor', ['flow_add']);
      expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual({ ok: true, bot_id: 'b1' });
    });

    it('refuses when the Home prompt box is switched off (VBC)', async () => {
      config = { t2y12PruGU9wUtEGzBJfolMIgK: 'VBC:F' };
      expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual(jasmine.objectContaining({ ok: false, code: 'not_allowed' }));
      config = { t2y12PruGU9wUtEGzBJfolMIgK: 'ANA:T' };
      expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual(jasmine.objectContaining({ ok: false, code: 'not_allowed' }));
      expect(faqKbService.createChatbotFromScratch).not.toHaveBeenCalled();
    });

    it('refuses past the plan chatbot limit', async () => {
      projectPlan$.next({ _id: 'p1', profile_type: 'free', trial_expired: true, profile_name: 'free', payActive: true });
      faqKbService.getFaqKbByProjectId.and.returnValue(of(new Array(500).fill({})));
      expect<any>(await tools.startAgentBuild({ prompt: 'x' }))
        .toEqual(jasmine.objectContaining({ ok: false, code: 'limit_reached' }));
      expect(faqKbService.createChatbotFromScratch).not.toHaveBeenCalled();
    });

    it('rejects a missing or empty prompt', async () => {
      expect<any>(await tools.startAgentBuild({} as any)).toEqual(jasmine.objectContaining({ ok: false, code: 'invalid_args' }));
      expect<any>(await tools.startAgentBuild({ prompt: '   ' })).toEqual(jasmine.objectContaining({ ok: false, code: 'invalid_args' }));
      expect<any>(await tools.startAgentBuild({ prompt: 3 } as any)).toEqual(jasmine.objectContaining({ ok: false, code: 'invalid_args' }));
      expect(faqKbService.createChatbotFromScratch).not.toHaveBeenCalled();
    });

    it('reports a failed creation', async () => {
      spyOn(console, 'error');
      faqKbService.createChatbotFromScratch.and.returnValue(throwError(new Error('500')));
      expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual(jasmine.objectContaining({ ok: false, code: 'failed' }));
      expect(openEditor).not.toHaveBeenCalled();
    });
  });

  describe('start_agent_build hand-off', () => {
    let openEditor: jasmine.Spy;
    beforeEach(() => {
      jasmine.clock().install();
      openEditor = spyOn<any>(tools, 'openEditorNow');
      tools.useHandoffs(() => true);
    });
    afterEach(() => {
      jasmine.clock().uninstall();
      sessionStorage.removeItem(AGENT_FROM_PROMPT_KEY);
    });

    async function build(): Promise<string> {
      const res: any = await tools.startAgentBuild({ prompt: 'x' });
      expect(res).toEqual({ ok: true, bot_id: 'b1', handoff_id: jasmine.any(String) });
      expect(res.handoff_id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
      return res.handoff_id;
    }

    it('returns a handoff id and opens nothing on a timer', async () => {
      await build();
      jasmine.clock().tick(59000);
      expect(openEditor).not.toHaveBeenCalled();
    });

    it('opens the editor on proceed, once', async () => {
      const id = await build();
      tools.handoff(id, 'proceed');
      expect(openEditor).toHaveBeenCalledWith({ _id: 'b1', name: 'n' }, 'p1');
      tools.handoff(id, 'proceed');
      expect(openEditor).toHaveBeenCalledTimes(1);
    });

    it('cancel stops the hand-off on its own; a later proceed (the card button) still opens it', async () => {
      const id = await build();
      tools.handoff(id, 'cancel');
      jasmine.clock().tick(120000);
      expect(openEditor).not.toHaveBeenCalled();
      tools.handoff(id, 'proceed');
      expect(openEditor).toHaveBeenCalledTimes(1);
    });

    it('with no word from the chat in 60 s, nothing opens, ever', async () => {
      const id = await build();
      jasmine.clock().tick(60000);
      tools.handoff(id, 'proceed');
      expect(openEditor).not.toHaveBeenCalled();
    });

    it('a cancelled hand-off expires 10 minutes after the cancel', async () => {
      const id = await build();
      jasmine.clock().tick(30000);
      tools.handoff(id, 'cancel');
      jasmine.clock().tick(HANDOFF_KEEP_MS - 1);
      tools.handoff(id, 'cancel'); // re-armed
      jasmine.clock().tick(HANDOFF_KEEP_MS - 1);
      tools.handoff(id, 'proceed');
      expect(openEditor).toHaveBeenCalledTimes(1);
      const other = await build();
      tools.handoff(other, 'cancel');
      jasmine.clock().tick(HANDOFF_KEEP_MS);
      tools.handoff(other, 'proceed');
      expect(openEditor).toHaveBeenCalledTimes(1);
    });

    it('clearHandoffs forgets every hand-off', async () => {
      const a = await build();
      const b = await build();
      tools.handoff(b, 'cancel');
      tools.clearHandoffs();
      tools.handoff(a, 'proceed');
      tools.handoff(b, 'proceed');
      expect(openEditor).not.toHaveBeenCalled();
    });

    it('never opens a hand-off of another project', async () => {
      const id = await build();
      project_bs.next({ _id: 'p2' });
      tools.handoff(id, 'proceed');
      expect(openEditor).not.toHaveBeenCalled();
    });

    it('keeps only the latest 10 hand-offs', async () => {
      const ids: string[] = [];
      for (let i = 0; i < 11; i++) { ids.push(await build()); }
      tools.handoff(ids[0], 'proceed');
      expect(openEditor).not.toHaveBeenCalled();
      tools.handoff(ids[1], 'proceed');
      tools.handoff(ids[10], 'proceed');
      expect(openEditor).toHaveBeenCalledTimes(2);
    });

    it('ignores an unknown id', async () => {
      await build();
      tools.handoff('hf_unknown', 'proceed');
      expect(openEditor).not.toHaveBeenCalled();
    });

    it('a chat without hand-offs keeps the timed open', async () => {
      tools.useHandoffs(() => false);
      expect<any>(await tools.startAgentBuild({ prompt: 'x' })).toEqual({ ok: true, bot_id: 'b1' });
      jasmine.clock().tick(5000);
      expect(openEditor).toHaveBeenCalledTimes(1);
    });
  });

  describe('open-page links', () => {
    it('opens a page link through the same resolver', () => {
      tools.openPage('page', 'department_edit', { deptid: 'd9' });
      expect(router.navigateByUrl).toHaveBeenCalledWith('/project/p1/department/edit/d9');
    });

    it('ignores other link kinds and refused pages', async () => {
      spyOn(console, 'warn');
      tools.openPage('flow', 'department_edit', { deptid: 'd9' });
      asUser('agent');
      tools.openPage('page', 'departments');
      await Promise.resolve();
      expect(router.navigateByUrl).not.toHaveBeenCalled();
      expect(console.warn).toHaveBeenCalledWith('[ASSISTANT] page link not opened', 'departments', 'not_allowed');
    });
  });

  it('exposes the three client tools', () => {
    expect(Object.keys(tools.handlers()).sort()).toEqual(['get_current_view', 'navigate_to', 'start_agent_build']);
  });
});
