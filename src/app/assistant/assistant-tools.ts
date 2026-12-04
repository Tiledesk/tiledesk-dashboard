import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { take } from 'rxjs/operators';
import { AuthService } from '../core/auth.service';
import { NotifyService } from '../core/notify.service';
import { PricingBaseComponent } from '../pricing/pricing-base/pricing-base.component';
import { AgentPromptsService } from '../services/agent-prompts.service';
import { AppConfigService } from '../services/app-config.service';
import { BotLocalDbService } from '../services/bot-local-db.service';
import { DepartmentService } from '../services/department.service';
import { FaqKbService } from '../services/faq-kb.service';
import { ProjectPlanService } from '../services/project-plan.service';
import { UsersService } from '../services/users.service';
import { isNewAnalyticsConfigured } from '../utils/analytics-config.util';
import { PERMISSIONS } from '../utils/permissions.constants';
import { publicKeyFlag, publicKeyValue } from '../utils/public-key-features';
import { MAX_PROMPT_LENGTH } from '../utils/agent-from-prompt.util';
import { StartAgentBuildError, startAgentBuild, withinChatbotLimit } from '../utils/start-agent-build';
import { openChatbotEditor } from '../utils/util';
import { HandoffAction, ToolHandler } from './agent-chat-loader';
import { readSuperadminEmail } from './assistant-state';
import { ResolveResult, matchRoute, resolveRoute } from './assistant-routes';

/** The sidebar opens the legacy analytics when the new one is not configured (getAnalyticsRouterLink). */
const ANALYTICS_PATH = '/analytics';
const LEGACY_ANALYTICS_PATH = '/analytics-legacy';

/** The Design Studio opens in this tab, which ends the chat iframe with it: the tool's answer
 *  gets this long to reach the chat (and the runtime) first. */
export const EDITOR_OPEN_DELAY_MS = 1500;

/** A chat that takes hand-offs says when the Design Studio may open (`agent-chat:handoff`): once the user
 *  has read or heard the agent's message. Without a word from it in this long, the editor never opens on
 *  its own (a navigation that late would come out of nowhere); the agent's link remains. */
export const HANDOFF_SAFETY_MS = 60000;
/** After a `cancel` the chat's card can still open the hand-off, for this long (re-armed by each cancel). */
export const HANDOFF_KEEP_MS = 10 * 60 * 1000;
/** Hand-offs held at once: only the latest few. */
const MAX_KEPT_HANDOFFS = 10;

interface PendingHandoff {
  open: () => void;
  /** The project the agent was created in: opened only while it is still the current one. */
  projectId: string;
  /** Forgets the hand-off: HANDOFF_SAFETY_MS until the chat's first word, HANDOFF_KEEP_MS after a cancel. */
  timer: ReturnType<typeof setTimeout>;
}

function newHandoffId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return 'hf_' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

export type StartAgentBuildResult =
  | { ok: true; bot_id: string; handoff_id?: string }
  | { ok: false; code: 'invalid_args' | 'not_allowed' | 'limit_reached' | 'failed'; error: string };

interface Viewer { projectId: string | null; role: string | null; permissions: string[]; }

/** The dashboard's client tools for the assistant: navigate_to, get_current_view, start_agent_build.
 *  Arguments arrive from the chat iframe, so each handler validates them and checks that the user
 *  could do the same thing in the dashboard (ruling R10). */
@Injectable({ providedIn: 'root' })
export class AssistantTools {
  private planLimits: PricingBaseComponent;
  private handoffsOn: () => boolean = () => false;
  private handoffs = new Map<string, PendingHandoff>();

  constructor(
    private router: Router,
    private auth: AuthService,
    private usersService: UsersService,
    private appConfigService: AppConfigService,
    private translate: TranslateService,
    private faqKbService: FaqKbService,
    private departmentService: DepartmentService,
    private botLocalDbService: BotLocalDbService,
    private agentPromptsService: AgentPromptsService,
    prjctPlanService: ProjectPlanService,
    notify: NotifyService,
  ) {
    // Same plan-limit source as Home and bots-list.
    this.planLimits = new PricingBaseComponent(prjctPlanService, notify);
    this.planLimits.getProjectPlan();
  }

  public handlers(): Record<string, ToolHandler> {
    return {
      navigate_to: (args) => this.navigateTo(args),
      get_current_view: () => this.getCurrentView(),
      start_agent_build: (args) => this.startAgentBuild(args),
    };
  }

  /** Whether the chat in the panel takes hand-offs right now (set by AssistantHostService). */
  public useHandoffs(on: () => boolean): void {
    this.handoffsOn = on;
  }

  /** The chat's word on a hand-off: `proceed` opens it (once), if it belongs to the current project;
   *  `cancel` stops it from opening on its own, and a later `proceed` (the user pressing the card's button)
   *  still opens it within HANDOFF_KEEP_MS. Unknown ids are ignored. */
  public handoff(id: string, action: HandoffAction): void {
    const pending = this.handoffs.get(id);
    if (!pending) { return; }
    clearTimeout(pending.timer);
    if (action === 'proceed') {
      this.handoffs.delete(id);
      if (pending.projectId === this.auth.project_bs.value?._id) { pending.open(); }
      return;
    }
    pending.timer = this.forgetLater(id, pending, HANDOFF_KEEP_MS);
  }

  /** Forget every hand-off (the chat went away, or the project changed). */
  public clearHandoffs(): void {
    this.handoffs.forEach(pending => clearTimeout(pending.timer));
    this.handoffs.clear();
  }

  private forgetLater(id: string, pending: PendingHandoff, ms: number): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      if (this.handoffs.get(id) === pending) { this.handoffs.delete(id); }
    }, ms);
  }

  private holdHandoff(id: string, projectId: string, open: () => void): void {
    const pending = { open, projectId } as PendingHandoff;
    pending.timer = this.forgetLater(id, pending, HANDOFF_SAFETY_MS);
    this.handoffs.set(id, pending);
    while (this.handoffs.size > MAX_KEPT_HANDOFFS) {
      const [oldest, old] = this.handoffs.entries().next().value;
      clearTimeout(old.timer);
      this.handoffs.delete(oldest);
    }
  }

  /** `tiledesk:page/<route_id>?k=v` links in the chat; anything refused is ignored. */
  public openPage(page: string, id?: string, params?: Record<string, string>): void {
    if (page !== 'page') { return; }
    this.navigateTo({ route_id: id, params }).then(result => {
      if (!result.ok) { console.warn('[ASSISTANT] page link not opened', id, (result as { code: string }).code); }
    });
  }

  public async navigateTo(args: Record<string, unknown>): Promise<ResolveResult> {
    const routeId = args && typeof args === 'object' ? args.route_id : undefined;
    const params = args && typeof args === 'object' ? args.params : undefined;
    if (params !== undefined && params !== null && !isStringRecord(params)) {
      // Resolve first so an unknown or refused route reports that instead.
      const check = this.resolve(routeId, {});
      return check.ok ? { ok: false, code: 'missing_param' } : check;
    }
    const result = this.resolve(routeId, (params as Record<string, string>) || {});
    if (!result.ok) { return result; }

    let url = result.url;
    if (routeId === 'analytics' && !isNewAnalyticsConfigured(this.appConfigService.getConfig())) {
      url = url.slice(0, -ANALYTICS_PATH.length) + LEGACY_ANALYTICS_PATH;
    }
    await this.navigate(url);
    return { ok: true, url };
  }

  public async getCurrentView(): Promise<{
    route_id: string | null; params: Record<string, string>; title: string; project_id: string | null; role: string | null;
  }> {
    let url = this.router.url || '';
    const path = url.split(/[?#;]/)[0];
    if (path.endsWith(LEGACY_ANALYTICS_PATH)) {
      url = path.slice(0, -LEGACY_ANALYTICS_PATH.length) + ANALYTICS_PATH;
    }
    const view = matchRoute(url);
    const viewer = this.viewer();
    return {
      route_id: view.route_id,
      params: view.params,
      title: document.title,
      project_id: viewer.projectId ?? view.project_id,
      role: viewer.role,
    };
  }

  public async startAgentBuild(args: Record<string, unknown>): Promise<StartAgentBuildResult> {
    const raw = args && typeof args === 'object' ? args.prompt : undefined;
    const prompt = typeof raw === 'string' ? raw.trim().slice(0, MAX_PROMPT_LENGTH) : '';
    if (!prompt) {
      return { ok: false, code: 'invalid_args', error: 'prompt must be a non-empty string' };
    }
    const viewer = this.viewer();
    // Home shows its prompt box only with VBC on (isVisibleVBC) and permission to add flows.
    if (!viewer.projectId || !publicKeyFlag(this.publicKey(), 'VBC') || !canCreateChatbot(viewer)) {
      return { ok: false, code: 'not_allowed', error: 'this user cannot create chatbots' };
    }
    try {
      const bots = await this.faqKbService.getFaqKbByProjectId().pipe(take(1)).toPromise();
      const count = Array.isArray(bots) ? bots.length : 0;
      if (!withinChatbotLimit(count, this.planLimits.chatBotLimit)) {
        return { ok: false, code: 'limit_reached', error: 'the plan chatbot limit is reached' };
      }

      const projectId = viewer.projectId;
      // The chat says when the studio may open; an older chat gets the timed open.
      const handoffId = this.handoffsOn() ? newHandoffId() : null;
      const built = await startAgentBuild(prompt, {
        projectId,
        token: this.auth.user_bs.value?.token,
        language: this.translate.currentLang || 'en',
        faqKbService: this.faqKbService,
        departmentService: this.departmentService,
        botLocalDbService: this.botLocalDbService,
        agentPromptsService: this.agentPromptsService,
        openEditor: (faqKb) => handoffId
          ? this.holdHandoff(handoffId, projectId, () => this.openEditorNow(faqKb, projectId))
          : setTimeout(() => this.openEditorNow(faqKb, projectId), EDITOR_OPEN_DELAY_MS),
      },
      // No promptOrigin: the prompt is saved with source 'home', because the server's
      // AgentPromptSource has no 'assistant' value yet (follow-up: tiledesk-server
      // models/agentPrompt.js and AgentPromptSource in agent-prompts.service.ts).
      { provisionalName: true });
      if (!built) { return { ok: false, code: 'failed', error: 'The chatbot could not be created.' }; }
      return handoffId && this.handoffs.has(handoffId)
        ? { ok: true, bot_id: built.botId, handoff_id: handoffId }
        : { ok: true, bot_id: built.botId };
    } catch (error) {
      console.error('[ASSISTANT] start_agent_build failed', error);
      const message = error instanceof StartAgentBuildError ? error.message : 'The chatbot could not be created.';
      return { ok: false, code: 'failed', error: message };
    }
  }

  private openEditorNow(faqKb: any, projectId: string): void {
    openChatbotEditor(this.router, faqKb, projectId, this.appConfigService.getConfig());
  }

  private resolve(routeId: unknown, params: Record<string, string>): ResolveResult {
    const viewer = this.viewer();
    if (!viewer.projectId) { return resolveRoute(routeId, params, null, [], ''); }
    return resolveRoute(routeId, params, viewer.role, viewer.permissions, viewer.projectId,
      (feature) => this.featureOn(feature));
  }

  private publicKey(): string {
    return this.appConfigService.getConfig()?.t2y12PruGU9wUtEGzBJfolMIgK || '';
  }

  /** The sidebar's visibility switches (SidebarComponent: getOSCODE, getBaseUrlAndThenProjectPlan,
   *  manageChatbotVisibility, manageknowledgeBasesVisibility). Where the sidebar's outcome is
   *  unclear, the page counts as hidden. */
  private featureOn(feature: string): boolean {
    const customization = this.planLimits.projectProfileData?.customization;
    const onTiledeskCom = location.href.split('/#/')[0].includes('tiledesk.com');
    switch (feature) {
      case 'CHATBOT':
        return onTiledeskCom || customization?.chatbot !== false;
      case 'KNB':
        return onTiledeskCom
          || (publicKeyValue(this.publicKey(), 'KNB') === 'T' && customization?.knowledgeBases !== false);
      default:
        return publicKeyFlag(this.publicKey(), feature);
    }
  }

  private superadminEmail(): string | null {
    return readSuperadminEmail(this.appConfigService.getConfig());
  }

  /** Who is looking, in which project. A project user of another project counts as nobody, except
   *  that the superadmin (no project user) counts as owner in every project (product decision). */
  private viewer(): Viewer {
    const projectId: string | null = this.auth.project_bs.value?._id || null;
    const projectUser = this.usersService.projectUser_bs.value;
    const ofProject = projectUser?.id_project && typeof projectUser.id_project === 'object'
      ? projectUser.id_project._id
      : projectUser?.id_project;
    if (!projectId || !projectUser || (ofProject && ofProject !== projectId)) {
      const email = this.auth.user_bs.value?.email;
      if (projectId && typeof email === 'string' && email === this.superadminEmail()) {
        return { projectId, role: 'owner', permissions: [] };
      }
      return { projectId, role: null, permissions: [] };
    }
    return {
      projectId,
      role: typeof projectUser.role === 'string' ? projectUser.role : null,
      permissions: Array.isArray(projectUser.rolePermissions) ? projectUser.rolePermissions : [],
    };
  }

  /** navigateByUrl to `url`; on the page already shown, rebuild it so data a tool changed shows. */
  private async navigate(url: string): Promise<void> {
    if (this.router.url !== url) {
      await this.router.navigateByUrl(url);
      return;
    }
    // 'reload' alone re-runs the navigation but keeps the component (and the data it loaded in
    // ngOnInit). Turning route reuse off, router-wide but only for this one navigation, makes
    // Angular rebuild the page; the strategy is put back as soon as the navigation settles.
    const strategy = this.router.routeReuseStrategy;
    const shouldReuseRoute = strategy.shouldReuseRoute;
    strategy.shouldReuseRoute = () => false;
    try {
      await this.router.navigateByUrl(url, { onSameUrlNavigation: 'reload' });
    } finally {
      strategy.shouldReuseRoute = shouldReuseRoute;
    }
  }
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.values(value).every(v => typeof v === 'string');
}

/** Home's prompt box gate (PERMISSION_TO_ADD_FLOWS): owner/admin, or a custom role with flow_add. */
function canCreateChatbot(viewer: Viewer): boolean {
  if (viewer.role === 'owner' || viewer.role === 'admin') { return true; }
  if (!viewer.role || viewer.role === 'agent') { return false; }
  return viewer.permissions.includes(PERMISSIONS.FLOW_ADD);
}
