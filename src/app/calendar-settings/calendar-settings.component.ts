import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import * as moment from 'moment-timezone';
import { AuthService } from 'app/core/auth.service';
import { NotifyService } from 'app/core/notify.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { CalendoGoogleResult, pageReturnUrl, readCalendoGoogleReturn } from './calendo-google-popup';
import {
  CalendoCalendar,
  CalendoGoogleAccount,
  CalendoSettings,
  CalendoSettingsService,
  CalendoVisitType,
  GoogleCalendarChoice,
  GoogleConnectOutcome,
  WorkingHours,
} from './calendo-settings.service';

interface DayHours { day: string; label: string; open: boolean; ranges: { from: string; to: string }[]; }

interface CalendarForm {
  name: string;
  description: string;
  color: string;
  timezone: string;
  visibility: 'busy_only' | 'full';
  duration_minutes: number;
  step_minutes: number;
  days: DayHours[];
}

export const STEP_CHOICES = [5, 10, 15, 20, 30, 45, 60];

/** ISO weekday → its name in the dashboard's language. */
function weekdayName(day: number, lang: string): string {
  // 2024-01-01 was a Monday
  const date = new Date(Date.UTC(2024, 0, day, 12));
  try {
    const name = new Intl.DateTimeFormat(lang || 'en', { weekday: 'long', timeZone: 'UTC' }).format(date);
    return name.charAt(0).toUpperCase() + name.slice(1);
  } catch (e) {
    return String(day);
  }
}

export function daysOf(hours: WorkingHours, lang: string): DayHours[] {
  return ['1', '2', '3', '4', '5', '6', '7'].map(day => {
    const ranges = (hours?.[day] || []).map(([from, to]) => ({ from, to }));
    return { day, label: weekdayName(Number(day), lang), open: ranges.length > 0, ranges: ranges.length ? ranges : [{ from: '09:00', to: '18:00' }] };
  });
}

/** The working hours to save, or the key of the error to show. */
export function workingHoursOf(days: DayHours[]): WorkingHours | string {
  const out: WorkingHours = {};
  for (const d of days) {
    if (!d.open) { continue; }
    let last = '';
    for (const r of d.ranges) {
      if (!/^\d{2}:\d{2}$/.test(r.from) || !/^\d{2}:\d{2}$/.test(r.to) || r.from >= r.to || r.from < last) {
        return 'CalendarSettings.ErrorHours';
      }
      last = r.to;
    }
    out[d.day] = d.ranges.map(r => [r.from, r.to] as [string, string]);
  }
  return Object.keys(out).length ? out : 'CalendarSettings.ErrorNoDay';
}

@Component({
  selector: 'appdashboard-calendar-settings',
  templateUrl: './calendar-settings.component.html',
  styleUrls: ['./calendar-settings.component.scss'],
})
export class CalendarSettingsComponent implements OnInit, OnDestroy {
  private unsubscribe$ = new Subject<void>();

  IS_OPEN_SETTINGS_SIDEBAR: boolean;
  projectId: string;
  loading = true;
  loadError: string | null = null;

  settings: CalendoSettings | null = null;
  selected: CalendoCalendar | null = null;
  form: CalendarForm | null = null;
  visitTypes: CalendoVisitType[] = [];
  newCalendarName = '';
  showNewCalendar = false;

  saving = false;
  savingTypes = false;
  googleBusy = false;
  /** Choosing the Google calendar of an account. */
  choice: { accountId: string; calendars: GoogleCalendarChoice[]; selected: string } | null = null;

  readonly timezones = moment.tz.names();
  readonly steps = STEP_CHOICES;
  private pendingReturn: CalendoGoogleResult | null = null;
  private wantsConnect = false;
  private wantedCalendar: string | null = null;

  constructor(
    private calendo: CalendoSettingsService,
    private auth: AuthService,
    private route: ActivatedRoute,
    private translate: TranslateService,
    private notify: NotifyService,
    private logger: LoggerService,
  ) {}

  ngOnInit(): void {
    this.auth.settingSidebarIsOpned.pipe(takeUntil(this.unsubscribe$)).subscribe(open => this.IS_OPEN_SETTINGS_SIDEBAR = open);
    // Back from a full-page consent: the outcome is in the query, then the address is cleaned
    this.pendingReturn = readCalendoGoogleReturn(window.location);
    if (this.pendingReturn) {
      history.replaceState(history.state, '', pageReturnUrl(window.location));
    }
    const query = this.route.snapshot.queryParamMap;
    this.wantsConnect = query.get('collega') === 'google';
    this.wantedCalendar = query.get('calendario');
    this.auth.project_bs.pipe(takeUntil(this.unsubscribe$)).subscribe(project => {
      if (project?._id && project._id !== this.projectId) {
        this.projectId = project._id;
        this.load(this.wantedCalendar);
      }
    });
  }

  ngOnDestroy(): void {
    this.unsubscribe$.next();
    this.unsubscribe$.complete();
  }

  get canEdit(): boolean {
    return this.settings?.can_edit === true;
  }

  load(selectId?: string | null): void {
    this.loading = !this.settings;
    this.calendo.settings(this.projectId).subscribe({
      next: (s) => {
        this.settings = s;
        this.loading = false;
        this.loadError = null;
        const keep = selectId || this.selected?.id;
        this.select(s.calendars.find(c => c.id === keep) || s.calendars.find(c => c.default) || s.calendars[0] || null);
        this.afterLoad();
      },
      error: (err) => {
        this.logger.error('[CALENDAR-SETTINGS] load', err);
        this.loading = false;
        this.loadError = this.errorKey(err, 'CalendarSettings.ErrorLoad');
      },
    });
  }

  /** Once: the outcome of a full-page consent, or the connection the vibe coder asked for (?collega=google). */
  private afterLoad(): void {
    if (this.pendingReturn) {
      const r = this.pendingReturn;
      this.pendingReturn = null;
      this.afterConnect(r);
      return;
    }
    if (this.wantsConnect) {
      this.wantsConnect = false;
      if (this.canEdit && this.settings?.google_enabled && this.selected && this.selected.google?.status !== 'attivo') {
        // No click here, so no popup: the whole page goes to Google and comes back
        this.googleBusy = true;
        this.calendo.connectInWindow(this.projectId, this.selected.id).catch(e => {
          this.googleBusy = false;
          this.toastError(e?.reason === 'google_off' ? 'CalendarSettings.GoogleOff' : 'CalendarSettings.GoogleError');
        });
      }
    }
  }

  select(cal: CalendoCalendar | null): void {
    this.selected = cal;
    this.choice = null;
    if (!cal) { this.form = null; this.visitTypes = []; return; }
    this.form = {
      name: cal.name,
      description: cal.description || '',
      color: cal.color,
      timezone: cal.timezone,
      visibility: cal.visibility,
      duration_minutes: cal.duration_minutes,
      step_minutes: cal.step_minutes,
      days: daysOf(cal.working_hours, this.translate.currentLang),
    };
    this.visitTypes = cal.visit_types.map(v => ({ ...v }));
  }

  // ------------------------------------------------------------ calendar

  addRange(d: DayHours): void {
    const last = d.ranges[d.ranges.length - 1];
    d.ranges.push({ from: last ? last.to : '09:00', to: '18:00' });
  }

  removeRange(d: DayHours, i: number): void {
    d.ranges.splice(i, 1);
    if (!d.ranges.length) { d.open = false; d.ranges.push({ from: '09:00', to: '18:00' }); }
  }

  saveCalendar(): void {
    if (!this.selected || !this.form) { return; }
    const hours = workingHoursOf(this.form.days);
    if (typeof hours === 'string') { this.toastError(hours); return; }
    const f = this.form;
    if (!f.name.trim()) { this.toastError('CalendarSettings.ErrorName'); return; }
    this.saving = true;
    this.calendo.updateCalendar(this.projectId, this.selected.id, {
      name: f.name.trim(),
      description: f.description.trim() || null,
      color: f.color,
      timezone: f.timezone,
      visibility: f.visibility,
      duration_minutes: Number(f.duration_minutes),
      step_minutes: Number(f.step_minutes),
      working_hours: hours,
    }).subscribe({
      next: () => { this.saving = false; this.toastOk('CalendarSettings.Saved'); this.load(); },
      error: (err) => { this.saving = false; this.toastError(this.errorKey(err, 'CalendarSettings.ErrorSave'), err); },
    });
  }

  makeDefault(): void {
    if (!this.selected) { return; }
    this.calendo.updateCalendar(this.projectId, this.selected.id, { default: true }).subscribe({
      next: () => this.load(),
      error: (err) => this.toastError(this.errorKey(err, 'CalendarSettings.ErrorSave'), err),
    });
  }

  archive(): void {
    if (!this.selected || this.selected.default) { return; }
    if (!window.confirm(this.translate.instant('CalendarSettings.ConfirmArchive', { name: this.selected.name }))) { return; }
    const id = this.selected.id;
    this.calendo.updateCalendar(this.projectId, id, { archived: true }).subscribe({
      next: () => { this.selected = null; this.load(); },
      error: (err) => this.toastError(this.errorKey(err, 'CalendarSettings.ErrorSave'), err),
    });
  }

  createCalendar(): void {
    const name = this.newCalendarName.trim();
    if (!name) { return; }
    this.calendo.createCalendar(this.projectId, name).subscribe({
      next: (r) => {
        this.newCalendarName = '';
        this.showNewCalendar = false;
        this.load(r.calendar.id);
      },
      error: (err) => this.toastError(this.errorKey(err, 'CalendarSettings.ErrorSave'), err),
    });
  }

  // ------------------------------------------------------------ visit types

  addVisitType(): void {
    this.visitTypes.push({ name: '', duration_minutes: this.form?.duration_minutes || 30, pause_after_minutes: 0, instructions: null, bookable_by_agent: true });
  }

  removeVisitType(i: number): void {
    this.visitTypes.splice(i, 1);
  }

  moveVisitType(i: number, delta: number): void {
    const j = i + delta;
    if (j < 0 || j >= this.visitTypes.length) { return; }
    [this.visitTypes[i], this.visitTypes[j]] = [this.visitTypes[j], this.visitTypes[i]];
  }

  saveVisitTypes(): void {
    if (!this.selected) { return; }
    const names = this.visitTypes.map(v => (v.name || '').trim().toLowerCase());
    if (names.some(n => !n)) { this.toastError('CalendarSettings.ErrorTypeName'); return; }
    if (new Set(names).size !== names.length) { this.toastError('CalendarSettings.ErrorTypeDuplicate'); return; }
    if (this.visitTypes.some(v => !(v.duration_minutes >= 5 && v.duration_minutes <= 1440) || !(v.pause_after_minutes >= 0 && v.pause_after_minutes <= 240))) {
      this.toastError('CalendarSettings.ErrorTypeDuration');
      return;
    }
    this.savingTypes = true;
    this.calendo.setVisitTypes(this.projectId, this.selected.id, this.visitTypes.map(v => ({ ...v, name: v.name.trim() }))).subscribe({
      next: () => { this.savingTypes = false; this.toastOk('CalendarSettings.Saved'); this.load(); },
      error: (err) => { this.savingTypes = false; this.toastError(this.errorKey(err, 'CalendarSettings.ErrorSave'), err); },
    });
  }

  // ------------------------------------------------------------ Google

  get activeAccount(): CalendoGoogleAccount | null {
    return this.settings?.google_accounts.find(a => a.status === 'attivo') || null;
  }

  /** From the click: popup; refused by the browser → the whole page goes to Google. */
  async connectGoogle(): Promise<void> {
    if (!this.selected) { return; }
    this.googleBusy = true;
    const outcome = await this.calendo.connectInPopup(this.projectId, this.selected.id);
    if (outcome.status === 'blocked') {
      try {
        await this.calendo.connectInWindow(this.projectId, this.selected.id);
      } catch (e) {
        this.googleBusy = false;
        this.toastError(e?.reason === 'google_off' ? 'CalendarSettings.GoogleOff' : 'CalendarSettings.GoogleError');
      }
      return;
    }
    this.googleBusy = false;
    if (outcome.status === 'closed') { this.load(); return; }
    this.afterConnect(outcome);
  }

  private afterConnect(r: GoogleConnectOutcome): void {
    if (r.status === 'error') {
      const key = r.reason === 'denied' ? 'CalendarSettings.GoogleDenied'
        : r.reason === 'scopes' ? 'CalendarSettings.GoogleScopes'
          : r.reason === 'google_off' ? 'CalendarSettings.GoogleOff' : 'CalendarSettings.GoogleError';
      this.toastError(key);
      return;
    }
    if (r.status !== 'connected') { return; }
    this.toastOk('CalendarSettings.GoogleConnected');
    const calendarId = (r as CalendoGoogleResult).calendar || this.selected?.id;
    if ((r as CalendoGoogleResult).linked === false && (r as CalendoGoogleResult).account) {
      this.load(calendarId);
      this.chooseGoogleCalendar((r as CalendoGoogleResult).account);
    } else {
      this.load(calendarId);
    }
  }

  /** The writable calendars of the account, the primary preselected (or the free one). */
  chooseGoogleCalendar(accountId: string): void {
    this.googleBusy = true;
    this.calendo.googleCalendars(this.projectId, accountId).subscribe({
      next: (r) => {
        this.googleBusy = false;
        const mine = this.selected?.id;
        const free = r.calendars.filter(c => !c.linked_to || c.linked_to === mine);
        const pick = free.find(c => c.primary) || free[0];
        this.choice = { accountId, calendars: r.calendars, selected: pick ? pick.id : '' };
      },
      error: (err) => { this.googleBusy = false; this.toastError(this.errorKey(err, 'CalendarSettings.GoogleError'), err); },
    });
  }

  linkedName(c: GoogleCalendarChoice): string | null {
    if (!c.linked_to || c.linked_to === this.selected?.id) { return null; }
    return this.settings?.calendars.find(x => x.id === c.linked_to)?.name || '…';
  }

  linkChosen(): void {
    if (!this.selected || !this.choice?.selected) { return; }
    this.googleBusy = true;
    this.calendo.linkGoogle(this.projectId, this.selected.id, this.choice.accountId, this.choice.selected).subscribe({
      next: () => { this.googleBusy = false; this.choice = null; this.toastOk('CalendarSettings.GoogleLinked'); this.load(); },
      error: (err) => {
        this.googleBusy = false;
        this.toastError(err?.error?.code === 'taken' ? 'CalendarSettings.GoogleTaken' : this.errorKey(err, 'CalendarSettings.GoogleError'), err);
      },
    });
  }

  unlinkGoogle(): void {
    if (!this.selected?.google) { return; }
    if (!window.confirm(this.translate.instant('CalendarSettings.ConfirmUnlink'))) { return; }
    this.googleBusy = true;
    this.calendo.unlinkGoogle(this.projectId, this.selected.id).subscribe({
      next: () => { this.googleBusy = false; this.load(); },
      error: (err) => { this.googleBusy = false; this.toastError(this.errorKey(err, 'CalendarSettings.ErrorSave'), err); },
    });
  }

  removeAccount(account: CalendoGoogleAccount): void {
    if (!window.confirm(this.translate.instant('CalendarSettings.ConfirmRemoveAccount', { email: account.email }))) { return; }
    this.googleBusy = true;
    this.calendo.removeGoogleAccount(this.projectId, account.id).subscribe({
      next: () => { this.googleBusy = false; this.load(); },
      error: (err) => { this.googleBusy = false; this.toastError(this.errorKey(err, 'CalendarSettings.ErrorSave'), err); },
    });
  }

  // ------------------------------------------------------------ messages

  private errorKey(err: any, fallback: string): string {
    const code = err?.error?.code;
    if (err?.status === 0 || code === 'unavailable') { return 'CalendarSettings.ErrorUnavailable'; }
    if (code === 'readonly' || code === 'forbidden') { return 'CalendarSettings.ErrorReadonly'; }
    if (code === 'limit') { return 'CalendarSettings.ErrorLimit'; }
    if (code === 'taken') { return 'CalendarSettings.ErrorTypeDuplicate'; }
    if (code === 'google_error') { return 'CalendarSettings.GoogleError'; }
    if (code === 'google_off') { return 'CalendarSettings.GoogleOff'; }
    return fallback;
  }

  private toastOk(key: string): void {
    this.notify.showWidgetStyleUpdateNotification(this.translate.instant(key), 2, 'done');
  }

  private toastError(key: string, err?: any): void {
    if (err) { this.logger.error('[CALENDAR-SETTINGS]', err); }
    this.notify.showWidgetStyleUpdateNotification(this.translate.instant(key), 4, 'report_problem');
  }
}
