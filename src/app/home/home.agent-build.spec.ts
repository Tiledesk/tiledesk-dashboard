import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { HomeComponent } from './home.component';
import { AGENT_FROM_PROMPT_KEY } from '../utils/agent-from-prompt.util';

/** Home's prompt box builds its agent through utils/start-agent-build (shared with the assistant). */
describe('HomeComponent createHomeAgentFromPrompt', () => {
  let home: any;
  let faqKbService: any;
  let agentPromptsService: any;

  const flush = () => new Promise(resolve => setTimeout(resolve));

  beforeEach(() => {
    faqKbService = {
      createChatbotFromScratch: jasmine.createSpy('create').and.returnValue(of({ _id: 'b1', name: 'Refunds' })),
      getFaqKbByProjectId: jasmine.createSpy('list').and.returnValue(of([{}, {}]))
    };
    agentPromptsService = { save: jasmine.createSpy('save').and.returnValue(of(null)) };
    home = Object.create(HomeComponent.prototype);
    Object.assign(home, {
      projectId: 'p1',
      unsubscribe$: new Subject<void>(),
      faqKbService,
      agentPromptsService,
      departmentService: {},
      botLocalDbService: { saveBotsInStorage: jasmine.createSpy('saveBotsInStorage') },
      auth: { user_bs: new BehaviorSubject<any>({ token: 'JWT t' }) },
      translate: { currentLang: 'it', instant: (k: string) => k },
      logger: { log: () => {}, error: () => {} },
      homeVibeCoderSource: 'website',
      homeVibeCoderOriginUrl: 'https://site.example.com',
    });
    spyOn(home, 'openAgentEditor');
  });

  afterEach(() => sessionStorage.removeItem(AGENT_FROM_PROMPT_KEY));

  it('creates the agent, saves the prompt with its origin and opens the editor', async () => {
    home.createHomeAgentFromPrompt('Refunds', 'a bot for refunds', 'chatbot', true, []);
    expect(home.vibeCoderBusy).toBe(true);
    await flush();
    expect(faqKbService.createChatbotFromScratch).toHaveBeenCalledWith('Refunds', 'tilebot', 'chatbot', 'it');
    expect(agentPromptsService.save).toHaveBeenCalledWith('p1', 'JWT t', jasmine.objectContaining({
      id_faq_kb: 'b1', text: 'a bot for refunds', source: 'website', origin: { kind: 'web', url: 'https://site.example.com' }
    }));
    expect(home.homeVibeCoderSource).toBe('home');
    expect(home.homeVibeCoderOriginUrl).toBeNull();
    expect(home.vibeCoderBusy).toBe(false);
    expect(home.openAgentEditor).toHaveBeenCalledWith({ _id: 'b1', name: 'Refunds' });
  });

  it('shows the error when the creation fails', async () => {
    faqKbService.createChatbotFromScratch.and.returnValue(throwError(new Error('500')));
    home.createHomeAgentFromPrompt('Refunds', 'x');
    await flush();
    expect(home.vibeCoderBusy).toBe(false);
    expect(home.vibeCoderError).toBe('SomethingWentWrongCreatingAIAgent');
    expect(home.openAgentEditor).not.toHaveBeenCalled();
  });

  it('shows the error when the agent comes back without an id', async () => {
    faqKbService.createChatbotFromScratch.and.returnValue(of({}));
    home.createHomeAgentFromPrompt('Refunds', 'x');
    await flush();
    expect(home.vibeCoderError).toBe('CouldNotCreateAIAgent');
  });
});
