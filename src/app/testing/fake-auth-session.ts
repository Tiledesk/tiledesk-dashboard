import { AuthSession, AuthExpired, AuthUnavailable, KeycloakLike } from '@tiledesk/auth-web';

/** A scripted @tiledesk/auth-web session for specs (no keycloak-js). */
export function fakeAuthSession(over: Partial<{ outcome: string; token: string; tokens: string[]; failToken: boolean; unavailable: boolean; reauth: string; claims: any }> = {}) {
  const calls = { login: [] as any[], reauth: [] as any[], register: 0, logout: [] as any[], actions: [] as any[], loginIfNeeded: 0, token: 0 };
  const onTokenCbs: Array<(t: string) => void> = [];
  let current = over.token || 'kc-token-1';
  const issued: string[] = [current]; // like auth-web's ring of recently issued tokens
  const session: any = {
    init: async () => true,
    loginIfNeeded: async () => { calls.loginIfNeeded++; return over.outcome || 'signed-in'; },
    signInSilently: async () => 'signed-in',
    login: async (o?: any) => { calls.login.push(o); },
    reauthenticate: async (o?: any) => { calls.reauth.push(o); return over.reauth || 'redirecting'; },
    register: async () => { calls.register++; },
    logout: async (r?: any) => { calls.logout.push(r); },
    token: async () => {
      calls.token++;
      if (over.failToken) { throw new AuthExpired(); }
      if (over.unavailable) { throw new AuthUnavailable(); }
      return current;
    },
    forceRefresh: async () => current,
    tokenSync: () => current,
    isSessionToken: (v: string) => {
      if (typeof v !== 'string') { return false; }
      const bare = v.trim().replace(/^(bearer|jwt)\s*/i, '');
      return !!bare && issued.slice(-5).indexOf(bare) !== -1;
    },
    onToken: (cb: (t: string) => void) => { onTokenCbs.push(cb); return () => { const i = onTokenCbs.indexOf(cb); if (i !== -1) { onTokenCbs.splice(i, 1); } }; },
    onExpired: () => () => { },
    claims: () => over.claims || ({ sub: 's1' }),
    accountActionUrl: async (a: any, r: any) => { calls.actions.push([a, r]); return 'http://kc/action?kc_action=' + a; },
  } as AuthSession;
  return {
    session, calls,
    refresh: (t: string) => { current = t; issued.push(t); onTokenCbs.forEach((cb) => cb(t)); },
    setToken: (t: string) => { current = t; issued.push(t); },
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
