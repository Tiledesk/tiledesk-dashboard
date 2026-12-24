import {
  appSsoRoute, clearPendingAppSso, PENDING_APP_SSO_MAX_AGE_MS, pendingAppSsoRoute, readAppSsoRequest, readPendingAppSso,
  returnWithCode, returnWithError, savePendingAppSso
} from './app-sso.util';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  removeItem(k: string) { this.data.delete(k); }
  setItem(k: string, v: string) { this.data.set(k, String(v)); }
}

const STATE = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const RETURN = 'https://calendo-stage.vercel.app/accesso/ritorno';
const PROJECT = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const QUERY = { progetto: PROJECT, state: STATE, code_challenge: CHALLENGE, return_to: RETURN };

describe('app-sso.util', () => {
  it('reads a well formed request of a known app only', () => {
    expect(readAppSsoRequest('calendo', QUERY, 1)).toEqual({
      app: 'calendo', progetto: PROJECT, state: STATE, challenge: CHALLENGE, returnTo: RETURN, createdAt: 1
    });
    expect(readAppSsoRequest('calendo', { ...QUERY, progetto: undefined })!.progetto).toBeNull();
    expect(readAppSsoRequest('other', QUERY)).toBeNull();
    expect(readAppSsoRequest('calendo', { ...QUERY, state: 'short' })).toBeNull();
    expect(readAppSsoRequest('calendo', { ...QUERY, code_challenge: undefined })).toBeNull();
    expect(readAppSsoRequest('calendo', { ...QUERY, progetto: '../users' })).toBeNull();
    expect(readAppSsoRequest('calendo', { ...QUERY, return_to: 'javascript:alert(1)' })).toBeNull();
    expect(readAppSsoRequest('calendo', null)).toBeNull();
  });

  it('keeps the request for this tab while the person signs in, and only while fresh', () => {
    const storage = new MemoryStorage();
    const request = readAppSsoRequest('calendo', QUERY, 1000)!;
    savePendingAppSso(request, storage);
    expect(readPendingAppSso('calendo', storage, 2000)).toEqual(request);
    expect(readPendingAppSso('other', storage, 2000)).toBeNull();
    expect(pendingAppSsoRoute(storage, 2000)).toBe('/sso/calendo');
    expect(readPendingAppSso('calendo', storage, 1000 + PENDING_APP_SSO_MAX_AGE_MS)).toBeNull();
    expect(storage.length).toBe(0);
    expect(pendingAppSsoRoute(storage)).toBeNull();
  });

  it('drops a malformed saved request', () => {
    const storage = new MemoryStorage();
    storage.setItem('tiledesk-pending-app-sso', '{not json');
    expect(readPendingAppSso('calendo', storage)).toBeNull();
    savePendingAppSso({ ...readAppSsoRequest('calendo', QUERY, Date.now())!, state: 'x' }, storage);
    expect(readPendingAppSso('calendo', storage)).toBeNull();
    expect(storage.length).toBe(0);
    clearPendingAppSso(storage);
  });

  it('builds the way back with the code or the error in the fragment', () => {
    expect(appSsoRoute('calendo')).toBe('/sso/calendo');
    expect(returnWithCode(RETURN, 'abc', STATE)).toBe(`${RETURN}#code=abc&state=${STATE}`);
    expect(returnWithError(RETURN, 'non_membro', STATE)).toBe(`${RETURN}#errore=non_membro&state=${STATE}`);
  });
});
