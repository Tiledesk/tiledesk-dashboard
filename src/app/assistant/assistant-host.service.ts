import { Injectable, Optional } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { distinctUntilChanged, map, skip } from 'rxjs/operators';
import { AuthService } from '../core/auth.service';
import { AppConfigService } from '../services/app-config.service';
import {
  AgentChatHost, HostConfig, HostTheme, OpenPageHandler, PanelHandler, PanelState, ToolHandler, loadAgentChatAdapter
} from './agent-chat-loader';
import { readAssistantChatUrl } from './assistant-state';
import { AssistantTools } from './assistant-tools';

/** `JWT <token>` is how the dashboard stores it; the chat wants the bare token. */
export function stripTokenScheme(token: string): string {
  return token.replace(/^\s*jwt\s+/i, '');
}

function storedToken(): string | undefined {
  try {
    const stored = localStorage.getItem('tiledesk_token');
    return stored ? stripTokenScheme(stored) : undefined;
  } catch { return undefined; }
}

/** The dashboard's absolute base URL: origin + base href. */
function dashboardBaseUrl(): string {
  const base = new URL(document.baseURI);
  return base.origin + base.pathname;
}

/** The dashboard's brand colour as the chat's accent. It is the primary action colour the whole UI
 *  uses (--blue-20, defined on body), read at runtime so a white-label theme that overrides it is followed. */
export function brandAccent(): string | undefined {
  try {
    const value = getComputedStyle(document.body).getPropertyValue('--blue-20').trim();
    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : undefined;
  } catch { return undefined; }
}

/** Owns the host side of the assistant chat iframe: token, project context and client tools.
 *  Everything visible is the chat's own UI. */
@Injectable({ providedIn: 'root' })
export class AssistantHostService {
  private host: AgentChatHost | null = null;
  private subscriptions = new Subscription();
  private unsubscribeOpenPage: (() => void) | null = null;
  private tools = new Map<string, ToolHandler>();
  private openPageCallback: OpenPageHandler | null = null;
  private unsubscribePanel: (() => void) | null = null;
  private panelCallback: PanelHandler | null = null;
  private panelState: PanelState = 'side';
  private attachSeq = 0;

  constructor(private auth: AuthService, private appConfigService: AppConfigService, @Optional() tools?: AssistantTools,
              @Optional() private translate?: TranslateService) {
    if (tools) {
      Object.entries(tools.handlers()).forEach(([name, handler]) => this.registerTool(name, handler));
      this.onOpenPage((page, id, params) => tools.openPage(page, id, params));
    }
  }

  /** Queued when the host does not exist yet; registered when it is created. */
  public registerTool(name: string, handler: ToolHandler): void {
    this.tools.set(name, handler);
    this.host?.registerTool(name, handler);
  }

  /** The chat asked the dashboard to open one of its pages. */
  public onOpenPage(callback: OpenPageHandler): void {
    this.openPageCallback = callback;
  }

  /** The chat's header asked to expand, restore or close the panel. */
  public onPanel(callback: PanelHandler): void {
    this.panelCallback = callback;
  }

  /** Tell the chat how its panel is shown; remembered and sent again to every new host. */
  public setPanelState(state: PanelState): void {
    this.panelState = state;
    if (typeof this.host?.setPanelState === 'function') { this.host.setPanelState(state); }
  }

  /** Create the host, THEN point the iframe at the chat: the chat sends `ready` the moment it
   *  loads, and a src set first could beat the listener into existence. */
  public async attach(iframe: HTMLIFrameElement): Promise<void> {
    this.detach();
    const seq = ++this.attachSeq;
    const chatUrl = readAssistantChatUrl(this.appConfigService.getConfig());
    if (!chatUrl) { throw new Error('The assistant chat is not configured (assistantChatUrl).'); }
    const adapter = await loadAgentChatAdapter(chatUrl);
    if (seq !== this.attachSeq) { return; } // detached or re-attached while loading

    const host = adapter.createAgentChatHost({
      iframe,
      chatOrigin: new URL(chatUrl).origin,
      getConfig: (): HostConfig => ({
        theme: this.theme(),
        baseUrl: chatUrl,
        token: storedToken(),
        projectId: this.auth.project_bs.value?._id,
        dashboardUrl: dashboardBaseUrl(),
        hostFeatures: ['inline-approvals', 'open-page:page', 'panel-controls'],
        generateTitle: true
      })
    });
    this.host = host;
    this.tools.forEach((handler, name) => host.registerTool(name, handler));
    this.unsubscribeOpenPage = host.onOpenPage?.((page, id, params) => this.openPageCallback?.(page, id, params)) ?? null;
    // An older chat has no panel controls: the dashboard works the same without them.
    if (typeof host.onPanel === 'function') {
      const off = host.onPanel(action => this.panelCallback?.(action));
      this.unsubscribePanel = typeof off === 'function' ? off : null;
    }
    if (typeof host.setPanelState === 'function') { host.setPanelState(this.panelState); }

    // The chat gets the token once, at hello; a session that outlives its JWT would start failing.
    this.subscriptions.add(this.auth.user_bs.subscribe(user => {
      const token = user?.token ? stripTokenScheme(user.token) : storedToken();
      if (token) { host.setToken(token); }
    }));
    // The hello already carries the current project: only a different id is news.
    this.subscriptions.add(this.auth.project_bs.pipe(
      map(project => project?._id as string | undefined),
      distinctUntilChanged()
    ).pipe(skip(1)).subscribe(projectId => {
      if (projectId) { host.setContext({ projectId }); }
    }));

    // The dashboard's language: the chat's hands-free voice listens and speaks in it.
    const lang = this.translate?.currentLang || this.translate?.getBrowserLang?.();
    const langParam = lang ? `&lang=${encodeURIComponent(lang)}` : '';
    iframe.src = `${chatUrl}/?hostOrigin=${encodeURIComponent(location.origin)}&theme=light${langParam}`;
  }

  private theme(): HostTheme {
    const accent = brandAccent();
    return accent ? { mode: 'light', palette: { accent } } : { mode: 'light' };
  }

  /** Tear the host down (the panel is gone). Closing the panel does not call this. */
  public detach(): void {
    this.attachSeq++;
    this.subscriptions.unsubscribe();
    this.subscriptions = new Subscription();
    this.unsubscribeOpenPage?.();
    this.unsubscribeOpenPage = null;
    this.unsubscribePanel?.();
    this.unsubscribePanel = null;
    this.host?.destroy();
    this.host = null;
  }
}
