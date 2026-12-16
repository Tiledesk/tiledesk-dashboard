import { AuthSession, AuthExpired } from '@tiledesk/auth-web';

/** A scripted @tiledesk/auth-web session for specs (no keycloak-js). */
export function fakeAuthSession(over: Partial<{ outcome: string; token: string; tokens: string[]; failToken: boolean }> = {}) {
  const calls = { login: [] as any[], loginIfNeeded: 0, token: 0 };
  const onTokenCbs: Array<(t: string) => void> = [];
  let current = over.token || 'kc-token-1';
  const session: any = {
    init: async () => true,
    loginIfNeeded: async () => { calls.loginIfNeeded++; return over.outcome || 'signed-in'; },
    login: async (o?: any) => { calls.login.push(o); },
    register: async () => { },
    logout: async () => { },
    token: async () => {
      calls.token++;
      if (over.failToken) { throw new AuthExpired(); }
      return current;
    },
    tokenSync: () => current,
    onToken: (cb: (t: string) => void) => { onTokenCbs.push(cb); return () => { }; },
    onExpired: () => () => { },
    claims: () => ({ sub: 's1' }),
    accountActionUrl: async () => 'http://kc/action',
  } as AuthSession;
  return {
    session, calls,
    refresh: (t: string) => { current = t; onTokenCbs.forEach((cb) => cb(t)); },
    setToken: (t: string) => { current = t; },
  };
}
