import { LoggerService, redactTokens } from './logger.service';

const JWT = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJzMSJ9.c2lnbmF0dXJl';

describe('LoggerService token redaction', () => {
  function logger() {
    const l = new LoggerService({ getConfig: () => ({ logLevel: 'DEBUG' }) } as any);
    spyOn(console, 'info');
    l.initilaizeLoger();
    return l;
  }
  it('redacts Bearer / JWT / bare JWTs in strings', () => {
    expect(redactTokens('Bearer ' + JWT)).toBe('Bearer <redacted>');
    expect(redactTokens('x JWT ' + JWT + ' y')).toBe('x JWT <redacted> y');
    expect(redactTokens('{"token":"Bearer ' + JWT + '"}')).toBe('{"token":"Bearer <redacted>"}');
    expect(redactTokens(JWT)).toBe('<redacted>');
    expect(redactTokens('nothing here')).toBe('nothing here');
  });
  it('redacts token-like string fields of logged objects without touching the object itself', () => {
    const user = { _id: 'u1', email: 'a@b.c', token: 'Bearer ' + JWT };
    const out = redactTokens(user);
    expect(out).toEqual({ _id: 'u1', email: 'a@b.c', token: 'Bearer <redacted>' });
    expect(user.token).toBe('Bearer ' + JWT);
    const plain = { a: 1 };
    expect(redactTokens(plain)).toBe(plain);
  });
  it('log/debug/info/warn/error never print a token', () => {
    const l = logger();
    const spies = [spyOn(console, 'log'), spyOn(console, 'debug'), spyOn(console, 'warn'), spyOn(console, 'error')];
    (console.info as jasmine.Spy).calls.reset();
    l.log('[AUTH-GUARD] USER ', { token: 'Bearer ' + JWT });
    l.debug('[ROLE] storedUserJson', JSON.stringify({ token: 'JWT ' + JWT }));
    l.info('Bearer ' + JWT);
    l.warn('Bearer ' + JWT);
    l.error('Bearer ' + JWT);
    const printed = JSON.stringify([...spies, console.info as jasmine.Spy].map((s) => s.calls.allArgs()));
    expect(printed).not.toContain(JWT);
    expect(printed).toContain('<redacted>');
    expect(printed).toContain('[AUTH-GUARD] USER ');
  });
});
