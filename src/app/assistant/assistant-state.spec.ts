import { BehaviorSubject } from 'rxjs';
import { AssistantState, ASSISTANT_OPEN_KEY } from './assistant-state';

describe('AssistantState', () => {
  let project_bs: BehaviorSubject<any>;
  let config: any;

  let made: AssistantState[] = [];
  const make = () => {
    const state = new AssistantState({ project_bs } as any, { getConfig: () => config } as any);
    made.push(state);
    return state;
  };
  afterEach(() => { made.forEach(s => s.destroy()); made = []; });
  const key = (init: KeyboardEventInit) => {
    const ev = new KeyboardEvent('keydown', { cancelable: true, bubbles: true, ...init });
    document.dispatchEvent(ev);
    return ev;
  };

  beforeEach(() => {
    localStorage.removeItem(ASSISTANT_OPEN_KEY);
    document.body.classList.remove('td-embed-mode');
    project_bs = new BehaviorSubject<any>({ _id: 'p1' });
    config = { assistantChatUrl: 'https://chat.example.com' };
  });

  it('toggle flips open$ and persists it', () => {
    const state = make();
    expect(state.open$.value).toBe(false);
    state.toggle();
    expect(state.open$.value).toBe(true);
    expect(localStorage.getItem(ASSISTANT_OPEN_KEY)).toBe('true');
    expect(make().open$.value).toBe(true);
    state.destroy();
  });

  it('is enabled with a chat url and a project', () => {
    const state = make();
    expect(state.enabled$.value).toBe(true);
    state.destroy();
  });

  it('is disabled when assistantChatUrl is empty or an unreplaced placeholder', () => {
    config = { assistantChatUrl: '' };
    expect(make().enabled$.value).toBe(false);
    config = { assistantChatUrl: '${ASSISTANT_CHAT_URL}' };
    expect(make().enabled$.value).toBe(false);
  });

  it('is disabled outside a project and follows project changes', () => {
    project_bs.next(null);
    const state = make();
    expect(state.enabled$.value).toBe(false);
    project_bs.next({ _id: 'p2' });
    expect(state.enabled$.value).toBe(true);
    state.destroy();
  });

  it('is disabled in embed mode', () => {
    document.body.classList.add('td-embed-mode');
    expect(make().enabled$.value).toBe(false);
  });

  it('stays disabled in embed mode even when it was left open', () => {
    localStorage.setItem(ASSISTANT_OPEN_KEY, 'true');
    document.body.classList.add('td-embed-mode');
    const state = make();
    expect(state.open$.value).toBe(true);
    expect(state.enabled$.value).toBe(false);
    document.body.classList.remove('td-embed-mode');
  });

  it('Ctrl+Shift+K and Cmd+Shift+K toggle and preventDefault', () => {
    const state = make();
    expect(key({ key: 'K', ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(true);
    expect(state.open$.value).toBe(true);
    key({ key: 'k', metaKey: true, shiftKey: true });
    expect(state.open$.value).toBe(false);
    key({ key: 'k', ctrlKey: true });
    expect(state.open$.value).toBe(false);
    state.destroy();
  });

  it('the shortcut does nothing while disabled', () => {
    config = { assistantChatUrl: '' };
    const state = make();
    const ev = key({ key: 'K', ctrlKey: true, shiftKey: true });
    expect(ev.defaultPrevented).toBe(false);
    expect(state.open$.value).toBe(false);
    state.destroy();
  });
});
