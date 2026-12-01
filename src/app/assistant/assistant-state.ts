import { Injectable, OnDestroy } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { BehaviorSubject, Subscription } from 'rxjs';
import { distinctUntilChanged, filter, map } from 'rxjs/operators';
import { AuthService } from '../core/auth.service';
import { AppConfigService } from '../services/app-config.service';
import { PanelAction, PanelState } from './agent-chat-loader';

export const ASSISTANT_OPEN_KEY = 'dashboard.assistant.open';
export const ASSISTANT_MODE_KEY = 'dashboard.assistant.mode';

/** The chat's address from the config, or null when the feature is off (empty, or an
 *  `${ASSISTANT_CHAT_URL}` the deployment never replaced). Without a trailing slash. */
export function readAssistantChatUrl(appConfig: any): string | null {
  const raw = appConfig?.assistantChatUrl;
  if (!raw || typeof raw !== 'string' || raw.includes('${') || raw === 'CHANGEIT') { return null; }
  try {
    if (new URL(raw).origin === 'null') { return null; }
  } catch { return null; }
  return raw.replace(/\/+$/, '');
}

/** The Tiledesk superadmin's email from the config (`superadminEmail`), or null when it is empty or an
 *  unreplaced `${SUPERADMIN_EMAIL}`: there is no default, the server's role guards have none either. */
export function readSuperadminEmail(appConfig: any): string | null {
  const raw = appConfig?.superadminEmail;
  const value = typeof raw === 'string' ? raw.trim() : '';
  return !value || value.includes('${') ? null : value;
}

/** A route under project/:projectid (the only place the assistant exists). The projects list,
 *  onboarding, login and the user's own pages are not, even while project_bs still holds the last project. */
export function isProjectUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') { return false; }
  return /^\/project\/[^/?#]+(?:[/?#]|$)/.test(url);
}

/** Whether the assistant panel is open, and whether the assistant exists at all here
 *  (configured, on a project route with a project selected, not in embed mode). The only UI the dashboard owns. */
@Injectable({ providedIn: 'root' })
export class AssistantState implements OnDestroy {
  public readonly open$ = new BehaviorSubject<boolean>(false);
  public readonly enabled$ = new BehaviorSubject<boolean>(false);
  /** Who is signed in (null: nobody). Emits only when the identity changes, not on token refreshes:
   *  the chat's iframe holds one user's conversation, so a different id means a fresh iframe. */
  public readonly userId$ = new BehaviorSubject<string | null>(null);
  /** Side column beside the dashboard, or expanded to the whole window. Kept across close/open. */
  public readonly mode$ = new BehaviorSubject<PanelState>('side');

  private hasProject = false;
  private inProjectRoute = false;
  private embed = false;
  private readonly subscription = new Subscription();
  private observer: MutationObserver | null = null;
  private readonly onKeydown = (event: KeyboardEvent) => this.handleKeydown(event);

  constructor(private auth: AuthService, private appConfigService: AppConfigService, private router: Router) {
    try { this.open$.next(localStorage.getItem(ASSISTANT_OPEN_KEY) === 'true'); } catch { /* storage blocked */ }
    try { this.mode$.next(localStorage.getItem(ASSISTANT_MODE_KEY) === 'expanded' ? 'expanded' : 'side'); } catch { /* storage blocked */ }

    this.readEmbed();
    if (typeof MutationObserver !== 'undefined') {
      this.observer = new MutationObserver(() => { this.readEmbed(); this.recompute(); });
      this.observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    this.inProjectRoute = isProjectUrl(this.router.url);
    this.subscription.add(this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe((e: NavigationEnd) => {
      this.inProjectRoute = isProjectUrl(e.urlAfterRedirects || e.url);
      this.recompute();
    }));
    this.subscription.add(this.auth.project_bs.subscribe(project => {
      this.hasProject = !!project?._id;
      this.recompute();
    }));
    this.subscription.add(this.auth.user_bs.pipe(
      map(user => user?._id ?? null), distinctUntilChanged()
    ).subscribe(id => this.userId$.next(id)));
    document.addEventListener('keydown', this.onKeydown);
  }

  public toggle(): void {
    const next = !this.open$.value;
    this.open$.next(next);
    try { localStorage.setItem(ASSISTANT_OPEN_KEY, String(next)); } catch { /* storage blocked */ }
  }

  public setMode(mode: PanelState): void {
    if (mode !== this.mode$.value) { this.mode$.next(mode); }
    try { localStorage.setItem(ASSISTANT_MODE_KEY, mode); } catch { /* storage blocked */ }
  }

  /** A control in the chat's header. Closing is the navbar toggle's close: the mode is kept. */
  public panelAction(action: PanelAction): void {
    if (action === 'expand') { this.setMode('expanded'); }
    else if (action === 'restore') { this.setMode('side'); }
    else if (action === 'close' && this.open$.value) { this.toggle(); }
  }

  /** Ctrl/Cmd+Shift+K. It uses modifiers, so it also works while typing in a field. */
  private handleKeydown(event: KeyboardEvent): void {
    if (!this.enabled$.value) { return; }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.toggle();
    }
  }

  private readEmbed(): void {
    this.embed = document.body.classList.contains('td-embed-mode');
  }

  private recompute(): void {
    const enabled = !!readAssistantChatUrl(this.appConfigService.getConfig()) && this.hasProject && this.inProjectRoute && !this.embed;
    if (enabled !== this.enabled$.value) { this.enabled$.next(enabled); }
  }

  public destroy(): void { this.ngOnDestroy(); }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onKeydown);
    this.observer?.disconnect();
    this.subscription.unsubscribe();
  }
}
