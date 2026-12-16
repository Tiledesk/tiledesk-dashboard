import { AuthSession, AuthExpired, KeycloakLike } from '@tiledesk/auth-web';

/** A scripted @tiledesk/auth-web session for specs (no keycloak-js). */
export function fakeAuthSession(over: Partial<{ outcome: string; token: string; tokens: string[]; failToken: boolean; reauth: string }> = {}) {
  const calls = { login: [] as any[], reauth: [] as any[], loginIfNeeded: 0, token: 0 };
  const onTokenCbs: Array<(t: string) => void> = [];
  let current = over.token || 'kc-token-1';
  const session: any = {
    init: async () => true,
    loginIfNeeded: async () => { calls.loginIfNeeded++; return over.outcome || 'signed-in'; },
    login: async (o?: any) => { calls.login.push(o); },
    reauthenticate: async (o?: any) => { calls.reauth.push(o); return over.reauth || 'redirecting'; },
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


/** A scripted keycloak-js (KeycloakLike) to drive the REAL auth-web session in specs. */
export function fakeKeycloak(over: Partial<{ loginRejects: boolean; updateTokenFails: boolean }> = {}) {
  const kc: any = {
    authenticated: true, token: 'kc-token-1', tokenParsed: { sub: 's1' },
    loginCalls: [] as any[],
    init: async () => true,
    login: async (o?: any) => { kc.loginCalls.push(o); if (over.loginRejects) { throw new Error('login failed'); } },
    register: async () => { }, logout: async () => { },
    updateToken: async () => { if (over.updateTokenFails) { throw new Error('refresh failed'); } return false; },
    createLoginUrl: async () => 'http://kc/login',
  };
  return kc as KeycloakLike & { loginCalls: any[] };
}
