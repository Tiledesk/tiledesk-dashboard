import { NavigationEnd } from '@angular/router';
import { BehaviorSubject, Subject } from 'rxjs';
import { AssistantState, ASSISTANT_MODE_KEY, ASSISTANT_OPEN_KEY, isProjectUrl, readSuperadminEmail } from './assistant-state';

describe('AssistantState', () => {
  let project_bs: BehaviorSubject<any>;
  let user_bs: BehaviorSubject<any>;
  let config: any;
  let router: { url: string; events: Subject<any> };
  const navigate = (url: string) => { router.url = url; router.events.next(new NavigationEnd(1, url, url)); };

  let made: AssistantState[] = [];
  const make = () => {
    const state = new AssistantState({ project_bs, user_bs } as any, { getConfig: () => config } as any, router as any);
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
    localStorage.removeItem(ASSISTANT_MODE_KEY);
    document.body.classList.remove('td-embed-mode');
    project_bs = new BehaviorSubject<any>({ _id: 'p1' });
    user_bs = new BehaviorSubject<any>({ _id: 'u1', token: 't1' });
    config = { assistantChatUrl: 'https://chat.example.com' };
    router = { url: '/project/p1/home', events: new Subject<any>() };
  });

  it('isProjectUrl: only routes under project/:projectid', () => {
    for (const u of ['/project/p1/home', '/project/p1', '/project/p1/bots/my-chatbots/all?x=1', '/project/p1#frag']) {
      expect(isProjectUrl(u)).toBe(true, u);
    }
    for (const u of ['/projects', '/', '', '/login', '/create-new-project', '/onboarding', '/user-profile', '/project/', '/projects/p1/home', null as any]) {
      expect(isProjectUrl(u)).toBe(false, String(u));
    }
  });

  it('is disabled outside project routes even with a stale project_bs (projects list by URL or back)', () => {
    localStorage.setItem(ASSISTANT_OPEN_KEY, 'true');
    router.url = '/projects';
    const state = make();
    expect(state.enabled$.value).toBe(false);
    navigate('/project/p1/home');
    expect(state.enabled$.value).toBe(true);
    navigate('/projects');
    expect(state.enabled$.value).toBe(false);
    navigate('/create-new-project');
    expect(state.enabled$.value).toBe(false);
    navigate('/project/p1/knowledge-bases');
    expect(state.enabled$.value).toBe(true);
    expect(state.open$.value).toBe(true);
  });

  it('the shortcut does nothing outside a project route', () => {
    router.url = '/projects';
    const state = make();
    key({ key: 'K', ctrlKey: true, shiftKey: true });
    expect(state.open$.value).toBe(false);
  });

  it('is enabled for the superadmin in a project they are not a member of (project id only, no project user)', () => {
    config.superadminEmail = 'admin@tiledesk.com';
    user_bs.next({ _id: 'u0', token: 't0', email: 'admin@tiledesk.com' });
    project_bs.next(null);
    const state = make();
    expect(state.enabled$.value).toBe(false);
    project_bs.next({ _id: 'p-other' });
    expect(state.enabled$.value).toBe(true);
    project_bs.next({ _id: 'p-other', name: 'Other', role: undefined });
    expect(state.enabled$.value).toBe(true);
  });

  it('reads the superadmin email: trimmed; empty, missing or unreplaced is null (no default)', () => {
    expect(readSuperadminEmail({ superadminEmail: ' a@b.c ' })).toBe('a@b.c');
    for (const v of [undefined, null, '', '  ', '${SUPERADMIN_EMAIL}', 42]) {
      expect(readSuperadminEmail({ superadminEmail: v })).toBeNull();
    }
    expect(readSuperadminEmail(null)).toBeNull();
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

  it('mode defaults to side, and expand/restore set and persist it', () => {
    const state = make();
    expect(state.mode$.value).toBe('side');
    state.panelAction('expand');
    expect(state.mode$.value).toBe('expanded');
    expect(localStorage.getItem(ASSISTANT_MODE_KEY)).toBe('expanded');
    expect(make().mode$.value).toBe('expanded');
    state.panelAction('restore');
    expect(state.mode$.value).toBe('side');
    expect(make().mode$.value).toBe('side');
  });

  it('close from the chat closes like the toggle and keeps the mode for the next open', () => {
    const state = make();
    state.toggle();
    state.panelAction('expand');
    state.panelAction('close');
    expect(state.open$.value).toBe(false);
    expect(localStorage.getItem(ASSISTANT_OPEN_KEY)).toBe('false');
    expect(state.mode$.value).toBe('expanded');
    state.panelAction('close');
    expect(state.open$.value).toBe(false);
    state.toggle();
    expect(state.open$.value).toBe(true);
    expect(state.mode$.value).toBe('expanded');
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

  it('userId$ follows the signed-in user and ignores same-user token refreshes', () => {
    const state = make();
    const seen: any[] = [];
    state.userId$.subscribe(v => seen.push(v));
    user_bs.next({ _id: 'u1', token: 't2' });
    user_bs.next({ _id: 'u2', token: 't3' });
    user_bs.next(null);
    expect(seen).toEqual(['u1', 'u2', null]);
  });
});
