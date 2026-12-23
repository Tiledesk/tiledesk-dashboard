import { of, throwError } from 'rxjs';
import { AppLaunchService } from './app-launch.service';

describe('AppLaunchService.iframeCredentials in a Keycloak session', () => {
  function svc(active: boolean, create: any) {
    const s: any = new AppLaunchService({ getConfig: () => ({ SERVER_BASE_URL: 'http://api/' }) } as any, { warn: () => { }, log: () => { } } as any, {} as any, { active } as any);
    spyOn(s, 'createLaunchCode').and.callFake(create);
    return s as AppLaunchService;
  }
  const get = (o: any) => new Promise<{ ok?: string; err?: any }>((res) => o.subscribe({ next: (v: string) => res({ ok: v }), error: (e: any) => res({ err: e }) }));

  it('legacy: no app -> token, as today', async () => {
    expect(await get(svc(false, () => of({}) as any).iframeCredentials('P', undefined, 'Bearer t'))).toEqual({ ok: 'token=Bearer t' });
  });
  it('legacy: 404 falls back to the token, as today', async () => {
    const r = await get(svc(false, () => throwError({ status: 404 })).iframeCredentials('P', 'whatsapp', 'Bearer t'));
    expect(r.ok).toBe('token=Bearer t');
  });
  it('keycloak: no app that supports codes -> error, never the token', async () => {
    const r = await get(svc(true, () => of({}) as any).iframeCredentials('P', undefined, 'Bearer t'));
    expect(r.ok).toBeUndefined();
    expect(r.err).toBeTruthy();
  });

  // Plan Q D2: the server retires launch codes (410) in dual as in keycloak.
  ['dual', 'keycloak'].forEach((mode) => {
    it(mode + ': a launch code can never be exchanged (410), so none is asked for', async () => {
      const s: any = new AppLaunchService({ getConfig: () => ({ SERVER_BASE_URL: 'http://api/' }) } as any, { warn: () => { }, log: () => { } } as any, {} as any, { active: true, mode } as any);
      const create = spyOn(s, 'createLaunchCode').and.returnValue(of({ code: 'c1', expires_in: 60 }));
      const r = await get(s.iframeCredentials('P', 'whatsapp', 'Bearer t'));
      expect(r.ok).toBeUndefined();
      expect(String(r.err && r.err.message)).toContain('retired');
      expect(String(r.err && r.err.message)).not.toContain('Bearer t');
      expect(create).not.toHaveBeenCalled();
    });
  });
});
