import { publicKeyFlag, publicKeyValue } from './public-key-features';

describe('publicKeyFlag', () => {
  it('reads a code as the sidebar does', () => {
    expect(publicKeyFlag('ANA:T-MON:F', 'ANA')).toBe(true);
    expect(publicKeyFlag('ANA:T-MON:F', 'MON')).toBe(false);
    expect(publicKeyFlag('ANA:T', 'CNT')).toBe(false);
    expect(publicKeyFlag('', 'ANA')).toBe(false);
    expect(publicKeyFlag(undefined, 'ANA')).toBe(false);
    expect(publicKeyFlag('DTB:T', 'DTB')).toBe(true);
    expect(publicKeyFlag('XDTB:T', 'DTB')).toBe(false);
  });

  it('gives the raw value of a code', () => {
    expect(publicKeyValue('KNB:T-ANA:F', 'KNB')).toBe('T');
    expect(publicKeyValue('ANA:F', 'KNB')).toBeUndefined();
  });
});
