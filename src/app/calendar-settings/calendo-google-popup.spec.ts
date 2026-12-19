import { pageReturnUrl, parseCalendoGoogleMessage, popupReturnUrl, readCalendoGoogleReturn, relayCalendoGooglePopupReturn } from './calendo-google-popup';

describe('calendo-google-popup', () => {
  const loc = { origin: 'https://dash.example', pathname: '/dashboard/', hash: '#/project/p1/calendar?collega=google' };

  it('marks the popup return page and keeps the route without its query', () => {
    expect(popupReturnUrl(loc)).toBe('https://dash.example/dashboard/?calendo_popup=1#/project/p1/calendar');
    expect(pageReturnUrl(loc)).toBe('https://dash.example/dashboard/#/project/p1/calendar');
  });

  it('reads the outcome Calendo appends, before the #', () => {
    const r = readCalendoGoogleReturn({ search: '?calendo_popup=1&calendo_google=connected&account=a-1&linked=1&calendar=c-1', hash: '#/x' });
    expect(r).toEqual({ type: 'calendo-google', status: 'connected', account: 'a-1', linked: true, calendar: 'c-1' });
    expect(readCalendoGoogleReturn({ search: '?calendo_google=error&reason=denied', hash: '' })).toEqual({ type: 'calendo-google', status: 'error', reason: 'denied' });
  });

  it('ignores anything else', () => {
    expect(readCalendoGoogleReturn({ search: '', hash: '#/project/p1/calendar' })).toBeNull();
    expect(readCalendoGoogleReturn({ search: '?calendo_google=maybe', hash: '' })).toBeNull();
    const r = readCalendoGoogleReturn({ search: '?calendo_google=connected&account=<script>&reason=Bad Reason', hash: '' });
    expect(r).toEqual({ type: 'calendo-google', status: 'connected' });
  });

  it('checks the messages of the channel', () => {
    expect(parseCalendoGoogleMessage({ type: 'calendo-google', status: 'connected', linked: false, account: 'a1' }))
      .toEqual({ type: 'calendo-google', status: 'connected', linked: false, account: 'a1' });
    expect(parseCalendoGoogleMessage({ type: 'ms365-connect', status: 'connected' })).toBeNull();
    expect(parseCalendoGoogleMessage(null)).toBeNull();
  });

  it('does not take over a normal page', () => {
    const win = { location: { search: '?calendo_google=connected', hash: '' } } as any;
    expect(relayCalendoGooglePopupReturn(win)).toBe(false);
  });

  it('relays and closes in the popup', () => {
    const body = document.createElement('div');
    const win = {
      location: { search: '?calendo_popup=1&calendo_google=connected&linked=1', hash: '#/x' },
      close: jasmine.createSpy('close'),
      document: { body, createElement: (t: string) => document.createElement(t) },
    } as any;
    expect(relayCalendoGooglePopupReturn(win)).toBe(true);
    expect(win.close).toHaveBeenCalled();
    expect(body.textContent).toContain('Google Calendar connected');
  });
});
