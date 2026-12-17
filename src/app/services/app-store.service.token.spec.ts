import { BehaviorSubject } from 'rxjs';
import { AppStoreService } from './app-store.service';

describe('AppStoreService token forms', () => {
  function svc(token: string) {
    const s: any = Object.create(AppStoreService.prototype);
    s.auth = { user_bs: new BehaviorSubject<any>({ _id: 'u1', token }) };
    s.getToken();
    return s;
  }

  it('legacy: "JWT <token>" loses only its prefix and spaces, as before', () => {
    expect(svc('JWT abc.def.ghi').TOKEN_NO_JWT_SUBSTRING).toBe('abc.def.ghi');
  });

  it('a token whose body contains "JWT" keeps its body intact (Keycloak "Bearer" form)', () => {
    const body = 'eyJhbGciOi.xJWTy.sig';
    expect(svc('Bearer ' + body).TOKEN_NO_JWT_SUBSTRING).toBe('Bearer' + body);
  });

  it('legacy: a body containing "JWT" after the prefix is not touched either', () => {
    expect(svc('JWT aJWTb.c.d').TOKEN_NO_JWT_SUBSTRING).toBe('aJWTb.c.d');
  });
});
