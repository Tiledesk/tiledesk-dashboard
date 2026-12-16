import { of } from 'rxjs';
import { ActivateAppsumoProductComponent } from './activate-appsumo-product.component';

describe('ActivateAppsumoProductComponent: no stored user check through localStorage in a Keycloak session', () => {
  function cmp(storedUserJson: string | null) {
    const c: any = Object.create(ActivateAppsumoProductComponent.prototype);
    c.logger = { log: () => { } };
    c.route = { params: of({ activation_email: 'a@b.c', plan_id: 'tiledesk_tier1', licenseproductkeyuuid: 'k', invoice_item_uuid: 'i' }) };
    c.auth = { storedUserJson: jasmine.createSpy('storedUserJson').and.returnValue(storedUserJson) };
    spyOn(c, 'reloadPage');
    return c;
  }
  beforeEach(() => localStorage.removeItem('user'));

  it('keycloak: the in-memory user counts (localStorage.user is absent), so no reload loop', () => {
    const c = cmp('{"_id":"u1"}');
    c.getRouteParams();
    expect(c.auth.storedUserJson).toHaveBeenCalled();
    expect(c.reloadPage).not.toHaveBeenCalled();
  });
  it('no user at all: reloads once, as today', () => {
    const c = cmp(null);
    c.getRouteParams();
    expect(c.reloadPage).toHaveBeenCalledTimes(1);
  });
});
