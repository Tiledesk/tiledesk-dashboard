import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Subscription } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { AppConfigService } from '../services/app-config.service';

export const ASSISTANT_OPEN_KEY = 'dashboard.assistant.open';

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

/** Whether the assistant panel is open, and whether the assistant exists at all here
 *  (configured, a project selected, not in embed mode). The only UI the dashboard owns. */
@Injectable({ providedIn: 'root' })
export class AssistantState implements OnDestroy {
  public readonly open$ = new BehaviorSubject<boolean>(false);
  public readonly enabled$ = new BehaviorSubject<boolean>(false);

  private hasProject = false;
  private embed = false;
  private readonly subscription = new Subscription();
  private observer: MutationObserver | null = null;
  private readonly onKeydown = (event: KeyboardEvent) => this.handleKeydown(event);

  constructor(private auth: AuthService, private appConfigService: AppConfigService) {
    try { this.open$.next(localStorage.getItem(ASSISTANT_OPEN_KEY) === 'true'); } catch { /* storage blocked */ }

    this.readEmbed();
    if (typeof MutationObserver !== 'undefined') {
      this.observer = new MutationObserver(() => { this.readEmbed(); this.recompute(); });
      this.observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    this.subscription.add(this.auth.project_bs.subscribe(project => {
      this.hasProject = !!project?._id;
      this.recompute();
    }));
    document.addEventListener('keydown', this.onKeydown);
  }

  public toggle(): void {
    const next = !this.open$.value;
    this.open$.next(next);
    try { localStorage.setItem(ASSISTANT_OPEN_KEY, String(next)); } catch { /* storage blocked */ }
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
    const enabled = !!readAssistantChatUrl(this.appConfigService.getConfig()) && this.hasProject && !this.embed;
    if (enabled !== this.enabled$.value) { this.enabled$.next(enabled); }
  }

  public destroy(): void { this.ngOnDestroy(); }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onKeydown);
    this.observer?.disconnect();
    this.subscription.unsubscribe();
  }
}
