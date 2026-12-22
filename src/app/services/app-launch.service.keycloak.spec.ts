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
  it('keycloak: a launch code is used', async () => {
    const r = await get(svc(true, () => of({ code: 'c1', expires_in: 60 })).iframeCredentials('P', 'whatsapp', 'Bearer t'));
    expect(r.ok).toBe('code=c1');
  });
  it('keycloak: no app that supports codes -> error, never the token', async () => {
    const r = await get(svc(true, () => of({}) as any).iframeCredentials('P', undefined, 'Bearer t'));
    expect(r.ok).toBeUndefined();
    expect(r.err).toBeTruthy();
  });
  [404, 503].forEach((status) => {
    it('keycloak: launch code ' + status + ' -> error, never the token', async () => {
      const r = await get(svc(true, () => throwError({ status })).iframeCredentials('P', 'whatsapp', 'Bearer t'));
      expect(r.ok).toBeUndefined();
      expect(String(r.err && r.err.message)).not.toContain('Bearer t');
    });
  });

  it('keycloak mode: a launch code can never be exchanged (410), so none is asked for', async () => {
    const s: any = new AppLaunchService({ getConfig: () => ({ SERVER_BASE_URL: 'http://api/' }) } as any, { warn: () => { }, log: () => { } } as any, {} as any, { active: true, mode: 'keycloak' } as any);
    const create = spyOn(s, 'createLaunchCode').and.returnValue(of({ code: 'c1', expires_in: 60 }));
    const r = await get(s.iframeCredentials('P', 'whatsapp', 'Bearer t'));
    expect(r.ok).toBeUndefined();
    expect(r.err).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });
  it('dual: the launch code is kept', async () => {
    const s: any = new AppLaunchService({ getConfig: () => ({ SERVER_BASE_URL: 'http://api/' }) } as any, { warn: () => { }, log: () => { } } as any, {} as any, { active: true, mode: 'dual' } as any);
    spyOn(s, 'createLaunchCode').and.returnValue(of({ code: 'c1', expires_in: 60 }));
    expect((await get(s.iframeCredentials('P', 'whatsapp', 'Bearer t'))).ok).toBe('code=c1');
  });
});
