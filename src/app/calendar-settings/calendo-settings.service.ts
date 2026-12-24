import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, Subject } from 'rxjs';
import { AuthService } from 'app/core/auth.service';
import { AppConfigService } from 'app/services/app-config.service';
import { CALENDO_GOOGLE_CHANNEL, CalendoGoogleResult, pageReturnUrl, parseCalendoGoogleMessage, popupReturnUrl } from './calendo-google-popup';

export type WorkingHours = { [isoWeekday: string]: [string, string][] };

export interface CalendoVisitType {
  id?: string;
  name: string;
  duration_minutes: number;
  pause_after_minutes: number;
  instructions: string | null;
  bookable_by_agent: boolean;
  order?: number;
}

export interface CalendoGoogleLink {
  account_id: string;
  account_email: string;
  calendar_id: string;
  calendar_name: string | null;
  /** attivo | errore | revocato */
  status: string;
  error: string | null;
  last_sync: string | null;
}

export interface CalendoCalendar {
  id: string;
  name: string;
  description: string | null;
  default: boolean;
  timezone: string;
  working_hours: WorkingHours;
  duration_minutes: number;
  step_minutes: number;
  visibility: 'busy_only' | 'full';
  color: string;
  visit_types: CalendoVisitType[];
  google: CalendoGoogleLink | null;
}

export interface CalendoGoogleAccount {
  id: string;
  email: string;
  status: string;
  error: string | null;
}

export interface CalendoSettings {
  can_edit: boolean;
  google_enabled: boolean;
  calendars: CalendoCalendar[];
  google_accounts: CalendoGoogleAccount[];
  app_url: string | null;
}

export interface GoogleCalendarChoice {
  id: string;
  name: string;
  primary: boolean;
  linked_to: string | null;
}

export type GoogleConnectOutcome = CalendoGoogleResult | { type: 'calendo-google'; status: 'closed' | 'blocked' };

/**
 * Calendo's settings for the «Calendario» section (MCP-Calendo-Tools `/calendo/api`), with the person's Tiledesk token
 * and the project. The server is on this host under `/mcp-tools/calendo/api`; `calendoApiUrl` in the dashboard config
 * replaces it (local development).
 */
@Injectable({ providedIn: 'root' })
export class CalendoSettingsService {
  private activeConnect: (() => void) | null = null;

  constructor(
    private http: HttpClient,
    private auth: AuthService,
    private appConfigService: AppConfigService,
  ) {}

  get baseUrl(): string {
    const override = this.appConfigService.getConfig()?.calendoApiUrl;
    const base = typeof override === 'string' && override ? override : window.location.origin + '/mcp-tools/calendo/api';
    return base.replace(/\/+$/, '');
  }

  private options(projectId: string) {
    const token = this.auth.user_bs?.value?.token || '';
    return { headers: new HttpHeaders({ 'Content-Type': 'application/json', Authorization: token, 'x-project-id': projectId }) };
  }

  settings(projectId: string): Observable<CalendoSettings> {
    return this.http.get<CalendoSettings>(this.baseUrl + '/impostazioni', this.options(projectId));
  }

  createCalendar(projectId: string, name: string): Observable<{ created: boolean; calendar: CalendoCalendar }> {
    return this.http.post<any>(this.baseUrl + '/calendari', { name }, this.options(projectId));
  }

  updateCalendar(projectId: string, calendarId: string, patch: Partial<Record<string, unknown>>): Observable<{ calendar: CalendoCalendar }> {
    return this.http.patch<any>(this.baseUrl + '/calendari/' + encodeURIComponent(calendarId), patch, this.options(projectId));
  }

  /** The whole list: matched by name, the others archived. */
  setVisitTypes(projectId: string, calendarId: string, visitTypes: CalendoVisitType[]): Observable<{ visit_types: CalendoVisitType[] }> {
    const body = {
      visit_types: visitTypes.map(v => ({
        name: v.name,
        duration_minutes: v.duration_minutes,
        pause_after_minutes: v.pause_after_minutes,
        instructions: v.instructions || null,
        bookable_by_agent: v.bookable_by_agent,
      })),
    };
    return this.http.put<any>(this.baseUrl + '/calendari/' + encodeURIComponent(calendarId) + '/tipologie', body, this.options(projectId));
  }

  googleCalendars(projectId: string, accountId: string): Observable<{ calendars: GoogleCalendarChoice[] }> {
    return this.http.get<any>(this.baseUrl + '/google/account/' + encodeURIComponent(accountId) + '/calendari', this.options(projectId));
  }

  linkGoogle(projectId: string, calendarId: string, accountId: string, googleCalendarId: string): Observable<{ google: CalendoGoogleLink }> {
    return this.http.put<any>(
      this.baseUrl + '/calendari/' + encodeURIComponent(calendarId) + '/collegamento',
      { account_id: accountId, google_calendar_id: googleCalendarId },
      this.options(projectId));
  }

  unlinkGoogle(projectId: string, calendarId: string): Observable<any> {
    return this.http.delete(this.baseUrl + '/calendari/' + encodeURIComponent(calendarId) + '/collegamento', this.options(projectId));
  }

  removeGoogleAccount(projectId: string, accountId: string): Observable<any> {
    return this.http.delete(this.baseUrl + '/google/account/' + encodeURIComponent(accountId), this.options(projectId));
  }

  private authorizeUrl(projectId: string, calendarId: string | null, returnUrl: string): Observable<{ authorize_url: string }> {
    return this.http.post<any>(this.baseUrl + '/google/collega', { return_url: returnUrl, calendar_id: calendarId }, this.options(projectId));
  }

  /**
   * Google's consent in a popup. MUST be called from the click handler: the popup opens before any HTTP call, so the
   * browser does not block it. Resolves once: connected | error (Calendo's outcome), closed (the person closed the
   * popup) or blocked (the browser refused it: use connectInWindow).
   */
  connectInPopup(projectId: string, calendarId: string | null): Promise<GoogleConnectOutcome> {
    if (this.activeConnect) { this.activeConnect(); }
    const popup = window.open('', 'calendo-google', 'width=520,height=680');
    if (!popup) { return Promise.resolve({ type: 'calendo-google', status: 'blocked' }); }

    return new Promise<GoogleConnectOutcome>((resolve) => {
      let done = false;
      let channel: BroadcastChannel | null = null;
      const finish = (result: GoogleConnectOutcome) => {
        if (done) { return; }
        done = true;
        clearInterval(timer);
        try { channel?.close(); } catch (e) { /* already closed */ }
        if (this.activeConnect === cancel) { this.activeConnect = null; }
        resolve(result);
      };
      const cancel = () => {
        try { popup.close(); } catch (e) { /* already gone */ }
        finish({ type: 'calendo-google', status: 'closed' });
      };
      this.activeConnect = cancel;
      try {
        channel = new BroadcastChannel(CALENDO_GOOGLE_CHANNEL);
        channel.onmessage = (event) => {
          const result = parseCalendoGoogleMessage(event.data);
          if (result) { finish(result); }
        };
      } catch (e) { /* no BroadcastChannel: only the closed popup is seen */ }
      // The relay closes the popup a moment after posting: give the message time to arrive
      const timer = setInterval(() => {
        if (popup.closed) { setTimeout(() => finish({ type: 'calendo-google', status: 'closed' }), 500); }
      }, 1000);

      this.authorizeUrl(projectId, calendarId, popupReturnUrl(window.location)).subscribe({
        next: (res) => {
          if (done) { return; }
          if (res && typeof res.authorize_url === 'string' && /^https:\/\//.test(res.authorize_url)) {
            popup.location.href = res.authorize_url;
          } else {
            popup.close();
            finish({ type: 'calendo-google', status: 'error', reason: 'connect_failed' });
          }
        },
        error: (err) => {
          try { popup.close(); } catch (e) { /* already gone */ }
          finish({ type: 'calendo-google', status: 'error', reason: err?.error?.code === 'google_off' ? 'google_off' : 'connect_failed' });
        },
      });
    });
  }

  /** Full page: this window goes to Google and comes back here with `calendo_google=…`. */
  connectInWindow(projectId: string, calendarId: string | null): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.authorizeUrl(projectId, calendarId, pageReturnUrl(window.location)).subscribe({
        next: (res) => {
          if (res && typeof res.authorize_url === 'string' && /^https:\/\//.test(res.authorize_url)) {
            window.location.href = res.authorize_url;
            resolve();
          } else {
            reject({ reason: 'connect_failed' });
          }
        },
        error: (err) => reject({ reason: err?.error?.code === 'google_off' ? 'google_off' : 'connect_failed' }),
      });
    });
  }
}
