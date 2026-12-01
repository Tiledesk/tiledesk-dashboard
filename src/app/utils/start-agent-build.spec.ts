import { EMPTY, NEVER, Subject, of, throwError } from 'rxjs';
import { AGENT_FROM_PROMPT_KEY } from './agent-from-prompt.util';
import { StartAgentBuildDeps, StartAgentBuildError, startAgentBuild, withinChatbotLimit } from './start-agent-build';

async function rejection(p: Promise<unknown>): Promise<any> {
  try { await p; } catch (e) { return e; }
  throw new Error('expected a rejection');
}

describe('startAgentBuild', () => {
  let deps: StartAgentBuildDeps;
  let faqKbService: any;
  let agentPromptsService: any;
  let botLocalDbService: any;
  let openEditor: jasmine.Spy;
  let events: string[];

  beforeEach(() => {
    sessionStorage.removeItem(AGENT_FROM_PROMPT_KEY);
    events = [];
    faqKbService = {
      createChatbotFromScratch: jasmine.createSpy('create').and.returnValue(of({ _id: 'b1', name: 'Refund bot' })),
      // hookFirstFlowToDefaultDepartment: two bots → no department hook
      getFaqKbByProjectId: jasmine.createSpy('list').and.returnValue(of([{}, {}]))
    };
    agentPromptsService = {
      save: jasmine.createSpy('save').and.callFake(() => { events.push('save'); return of(null); })
    };
    botLocalDbService = { saveBotsInStorage: jasmine.createSpy('saveBotsInStorage') };
    openEditor = jasmine.createSpy('openEditor').and.callFake(() => events.push('open'));
    deps = {
      projectId: 'p1',
      token: 'JWT t',
      language: 'it',
      faqKbService,
      departmentService: {} as any,
      botLocalDbService,
      agentPromptsService,
      openEditor
    };
  });

  afterEach(() => sessionStorage.removeItem(AGENT_FROM_PROMPT_KEY));

  it('creates the chatbot, leaves the prompt for the studio, saves it, then opens the editor', async () => {
    const res = await startAgentBuild('a bot for refunds', deps, {
      chatbotName: 'Refund bot', provisionalName: true, promptOrigin: () => ({ source: 'website', originUrl: 'https://x.y' })
    });
    expect(res).toEqual({ botId: 'b1' });
    expect(faqKbService.createChatbotFromScratch).toHaveBeenCalledWith('Refund bot', 'tilebot', 'chatbot', 'it');
    expect(botLocalDbService.saveBotsInStorage).toHaveBeenCalledWith('b1', { _id: 'b1', name: 'Refund bot' });
    const note = JSON.parse(sessionStorage.getItem(AGENT_FROM_PROMPT_KEY));
    expect(note).toEqual(jasmine.objectContaining({ botId: 'b1', prompt: 'a bot for refunds', language: 'it', provisionalName: 'Refund bot' }));
    expect(agentPromptsService.save).toHaveBeenCalledWith('p1', 'JWT t', jasmine.objectContaining({
      id_faq_kb: 'b1', text: 'a bot for refunds', source: 'website', origin: { kind: 'web', url: 'https://x.y' }
    }));
    expect(events).toEqual(['save', 'open']);
    expect(openEditor).toHaveBeenCalledWith({ _id: 'b1', name: 'Refund bot' });
  });

  it('names the agent from the prompt when no name is given', async () => {
    await startAgentBuild('a bot for refunds', deps);
    expect(faqKbService.createChatbotFromScratch.calls.mostRecent().args[0]).toBe('a bot for refunds');
    expect(agentPromptsService.save.calls.mostRecent().args[2]).toEqual(jasmine.objectContaining(
      { source: 'home', origin: { kind: 'dashboard' } }));
  });

  it('opens the editor straight away without a prompt', async () => {
    const res = await startAgentBuild('', deps, { chatbotName: 'Blank' });
    expect(res).toEqual({ botId: 'b1' });
    expect(agentPromptsService.save).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(AGENT_FROM_PROMPT_KEY)).toBeNull();
    expect(openEditor).toHaveBeenCalled();
  });

  it('opens the editor when the prompt save ends without an answer', async () => {
    agentPromptsService.save.and.returnValue(EMPTY);
    expect(await startAgentBuild('x', deps)).toEqual({ botId: 'b1' });
    expect(openEditor).toHaveBeenCalled();
  });

  it('fails with no_bot when the creation ends without an answer', async () => {
    faqKbService.createChatbotFromScratch.and.returnValue(EMPTY);
    expect(await rejection(startAgentBuild('x', deps))).toEqual(jasmine.objectContaining({ code: 'no_bot' }));
  });

  it('fails with no_bot when the server returns no id', async () => {
    faqKbService.createChatbotFromScratch.and.returnValue(of({}));
    expect(await rejection(startAgentBuild('x', deps))).toEqual(jasmine.objectContaining({ code: 'no_bot' }));
    expect(openEditor).not.toHaveBeenCalled();
  });

  it('fails with create_failed when the creation errors', async () => {
    faqKbService.createChatbotFromScratch.and.returnValue(throwError(new Error('500')));
    const error = await rejection(startAgentBuild('x', deps));
    expect(error instanceof StartAgentBuildError).toBe(true);
    expect(error.code).toBe('create_failed');
  });

  it('stops quietly when the caller goes away', async () => {
    const until$ = new Subject<void>();
    faqKbService.createChatbotFromScratch.and.returnValue(NEVER);
    const pending = startAgentBuild('x', { ...deps, until$ });
    until$.next();
    expect(await pending).toBeNull();
    expect(openEditor).not.toHaveBeenCalled();
  });
});

describe('withinChatbotLimit', () => {
  it('allows below the cap and without one', () => {
    expect(withinChatbotLimit(1, 2)).toBe(true);
    expect(withinChatbotLimit(2, 2)).toBe(false);
    expect(withinChatbotLimit(0, 0)).toBe(false);
    expect(withinChatbotLimit(99, null)).toBe(true);
    expect(withinChatbotLimit(99, undefined)).toBe(true);
  });
});
