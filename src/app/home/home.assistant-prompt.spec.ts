import { BehaviorSubject } from 'rxjs';
import { HomeComponent } from './home.component';

/** With the dashboard assistant here, Home's "What do you want to build?" box is the assistant's input. */
describe('HomeComponent prompt box with the assistant', () => {
  let home: any;
  let assistantHost: any;
  let travel: any;
  let vibeCoder: any;
  let assistantState: any;

  const flush = () => new Promise(resolve => setTimeout(resolve));

  beforeEach(() => {
    assistantHost = { sendPrompt: jasmine.createSpy('sendPrompt').and.returnValue(Promise.resolve('delivered')) };
    assistantState = { open$: new BehaviorSubject<boolean>(true), toggle: jasmine.createSpy('toggle') };
    assistantState.toggle.and.callFake(() => assistantState.open$.next(!assistantState.open$.value));
    travel = { play: jasmine.createSpy('play').and.returnValue(Promise.resolve()) };
    vibeCoder = { setPrompt: jasmine.createSpy('setPrompt'), clearAttachments: jasmine.createSpy('clearAttachments') };
    home = Object.create(HomeComponent.prototype);
    Object.assign(home, {
      assistantHost,
      assistantState,
      projectId: 'p1',
      assistantTravel: travel,
      assistantEnabled: true,
      assistantOpen: false,
      homeVibeCoder: vibeCoder,
      homeVibeCoderBox: { nativeElement: document.createElement('div') },
      vibeCoderBusy: false,
      PERMISSION_TO_ADD_FLOWS: true,
      USER_ROLE: 'owner',
      translate: { instant: (k: string) => k === 'AssistantCouldNotTakeMessage' ? 'ASSISTANT_FAILED' : k },
      logger: { log: () => {}, error: () => {} },
    });
    spyOn(home, 'createHomeAgentFromPrompt');
    spyOn(home, 'assertCanCreateChatbot').and.returnValue(true);
  });

  it('sends the message to the assistant with the travel, and empties the box', async () => {
    home.onHomeVibeCoderStart({ prompt: '  show me last week\'s conversations ', attachments: [] });
    expect(travel.play).toHaveBeenCalledWith(home.homeVibeCoderBox.nativeElement, 'show me last week\'s conversations');
    expect(assistantHost.sendPrompt).toHaveBeenCalledWith('show me last week\'s conversations');
    // The travel starts from the box before the panel opens (and the box hides).
    expect(travel.play).toHaveBeenCalledBefore(assistantHost.sendPrompt);
    expect(vibeCoder.setPrompt).toHaveBeenCalledWith('');
    await flush();
    expect(home.createHomeAgentFromPrompt).not.toHaveBeenCalled();
  });

  it('keeps the build path for a message with attachments (the assistant takes text only)', () => {
    const attachments = [{ name: 'a.pdf', type: 'application/pdf', size: 1, url: 'https://x/a.pdf' }];
    home.onHomeVibeCoderStart({ prompt: 'read this', attachments });
    expect(assistantHost.sendPrompt).not.toHaveBeenCalled();
    expect(home.createHomeAgentFromPrompt).toHaveBeenCalledWith(jasmine.any(String), 'read this', 'chatbot', true, attachments);
  });

  it('behaves as before when the assistant is not enabled here', () => {
    home.assistantEnabled = false;
    home.onHomeVibeCoderStart({ prompt: 'a bot for refunds', attachments: [] });
    expect(assistantHost.sendPrompt).not.toHaveBeenCalled();
    expect(travel.play).not.toHaveBeenCalled();
    expect(home.createHomeAgentFromPrompt).toHaveBeenCalledWith(jasmine.any(String), 'a bot for refunds', 'chatbot', true, []);
  });

  it('builds as before when the chat\'s adapter predates prompts (known before sending)', async () => {
    assistantHost.sendPrompt.and.returnValue(Promise.resolve('unsupported'));
    home.onHomeVibeCoderStart({ prompt: 'a bot for refunds', attachments: [] });
    await flush();
    expect(home.createHomeAgentFromPrompt).toHaveBeenCalledWith(jasmine.any(String), 'a bot for refunds', 'chatbot', true, []);
  });

  it('gives the message back to the box when it cannot be delivered: panel closed, error shown, nothing built', async () => {
    assistantHost.sendPrompt.and.returnValue(Promise.resolve('failed'));
    home.onHomeVibeCoderStart({ prompt: 'what changed yesterday?', attachments: [] });
    await flush();
    expect(home.createHomeAgentFromPrompt).not.toHaveBeenCalled();
    expect(assistantState.toggle).toHaveBeenCalledTimes(1);
    expect(assistantState.open$.value).toBe(false);
    expect(vibeCoder.setPrompt.calls.mostRecent().args).toEqual(['what changed yesterday?', true]);
    expect(home.vibeCoderError).toBe('ASSISTANT_FAILED');
  });

  it('does not toggle a panel the user already closed when the failure arrives', async () => {
    assistantHost.sendPrompt.and.returnValue(Promise.resolve('failed'));
    home.onHomeVibeCoderStart({ prompt: 'hello', attachments: [] });
    assistantState.open$.next(false);
    await flush();
    expect(assistantState.toggle).not.toHaveBeenCalled();
    expect(vibeCoder.setPrompt.calls.mostRecent().args).toEqual(['hello', true]);
  });

  it('falls back to the English text when the translation is missing', async () => {
    home.translate = { instant: (k: string) => k };
    assistantHost.sendPrompt.and.returnValue(Promise.resolve('failed'));
    home.onHomeVibeCoderStart({ prompt: 'hello', attachments: [] });
    await flush();
    expect(home.vibeCoderError).toBe('The assistant couldn\'t take your message. Try again.');
  });

  it('does nothing with a late failure once Home is gone', async () => {
    let settle: (r: string) => void;
    assistantHost.sendPrompt.and.returnValue(new Promise(r => settle = r));
    home.onHomeVibeCoderStart({ prompt: 'hello', attachments: [] });
    home.homeDestroyed = true;
    settle('failed');
    await flush();
    expect(assistantState.toggle).not.toHaveBeenCalled();
    expect(vibeCoder.setPrompt.calls.allArgs()).toEqual([['']]);
    expect(home.createHomeAgentFromPrompt).not.toHaveBeenCalled();
  });

  it('does nothing with a late failure once Home shows another project', async () => {
    let settle: (r: string) => void;
    assistantHost.sendPrompt.and.returnValue(new Promise(r => settle = r));
    home.onHomeVibeCoderStart({ prompt: 'hello', attachments: [] });
    home.projectId = 'p2';
    settle('failed');
    await flush();
    expect(assistantState.toggle).not.toHaveBeenCalled();
    expect(vibeCoder.setPrompt.calls.allArgs()).toEqual([['']]);
    expect(home.vibeCoderError).toBeFalsy();
  });

  it('hides the hero box only while the assistant is open', () => {
    expect(home.heroHiddenByAssistant).toBe(false);
    home.assistantOpen = true;
    expect(home.heroHiddenByAssistant).toBe(true);
    home.assistantEnabled = false;
    expect(home.heroHiddenByAssistant).toBe(false);
  });

  it('sends on Enter only when the box is the assistant\'s input', () => {
    expect(home.vibeCoderSubmitOnEnter).toBe(true);
    home.assistantEnabled = false;
    expect(home.vibeCoderSubmitOnEnter).toBe(false);
  });
});
