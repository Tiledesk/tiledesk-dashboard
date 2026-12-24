import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  isDevMode,
} from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from 'app/core/auth.service';
import { NotifyService } from 'app/core/notify.service';
import { KB, KbSettings } from 'app/models/kbsettings-model';
import { Project } from 'app/models/project-model';
import { AnalyticsEmbedService, AnalyticsKbChartId } from 'app/services/analytics-embed.service';
import { KnowledgeBaseService } from 'app/services/knowledge-base.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { OpenaiService } from 'app/services/openai.service';
import { ProjectService } from 'app/services/project.service';
import { TranslateService } from '@ngx-translate/core';
import { forkJoin, Observable, of, Subject } from 'rxjs';
import { catchError, map, switchMap, takeUntil } from 'rxjs/operators';
import { FaqKbService } from 'app/services/faq-kb.service';
import { KB_DEFAULT_PARAMS, PLAN_NAME, URL_kb, containsXSS, goToCDSSettings, expandKbListTypeFilter, kbListParamsWithType, parseKbListQueryParam, openChatbotEditor, isV3Chatbot, v3AgentOrStub } from 'app/utils/util';
import { AppConfigService } from 'app/services/app-config.service';
import { isNewAnalyticsConfigured } from 'app/utils/analytics-config.util';
import { isCreditsRefusal } from 'app/utils/metering.util';
import { PricingBaseComponent } from 'app/pricing/pricing-base/pricing-base.component';
import { ProjectPlanService } from 'app/services/project-plan.service';
import { UsersService } from 'app/services/users.service';
import { BrandService } from 'app/services/brand.service';
import { LocalDbService } from 'app/services/users-local-db.service';
import { ModalAddNamespaceComponent } from './modals/modal-add-namespace/modal-add-namespace.component';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ModalUploadFileComponent } from './modals/modal-upload-file/modal-upload-file.component';
import { ModalPreviewSettingsComponent } from './modals/modal-preview-settings/modal-preview-settings.component';
import { ModalPreviewKnowledgeBaseComponent } from './modals/modal-preview-knowledge-base/modal-preview-knowledge-base.component';
import { ModalDeleteNamespaceComponent } from './modals/modal-delete-namespace/modal-delete-namespace.component';
import { ModalDetailKnowledgeBaseComponent } from './modals/modal-detail-knowledge-base/modal-detail-knowledge-base.component';
import { ModalTextFileComponent } from './modals/modal-text-file/modal-text-file.component';
import { ModalUrlsKnowledgeBaseComponent } from './modals/modal-urls-knowledge-base/modal-urls-knowledge-base.component';
import { importPickedFiles, PickedFile } from './modals/kb-find-pages/kb-find-pages.util';
import { ModalSiteMapComponent } from './modals/modal-site-map/modal-site-map.component';
import { KbMs365ConnectionsComponent } from './components/kb-ms365-connections/kb-ms365-connections.component';
import { buildMs365AccountMap, isMs365Folder, isMs365File, ms365DeleteErrorKey, ms365ErrorCode, sourceProviderOf } from './modals/knowledge-base-table/kb-ms365-row.util';
import { KbSourceConnection, KbSourceProviderId } from 'app/models/kb-sources.model';
import { sourceMessageKey } from './utils/kb-source-keys';
import { asProvider } from 'app/knowledge-bases/utils/ms365-popup-return';
import { ModalMs365ImportComponent } from './modals/modal-ms365-import/modal-ms365-import.component';
import { ModalMs365AccountsComponent } from './modals/modal-ms365-accounts/modal-ms365-accounts.component';
import { KbSourcesService } from 'app/services/kb-sources.service';
import { ModalDeleteKnowledgeBaseComponent } from './modals/modal-delete-knowledge-base/modal-delete-knowledge-base.component';
import { ChatbotModalComponent } from 'app/bots/bots-list/chatbot-modal/chatbot-modal.component';
import { ModalChatbotNameComponent } from './modals/modal-chatbot-name/modal-chatbot-name.component';
import { FaqService } from 'app/services/faq.service';
import { DepartmentService } from 'app/services/department.service';
import { ModalHookBotComponent } from './modals/modal-hook-bot/modal-hook-bot.component';
import { ModalNsLimitReachedComponent } from './modals/modal-ns-limit-reached/modal-ns-limit-reached.component';
import { ModalConfirmGotoCdsComponent } from './modals/modal-confirm-goto-cds/modal-confirm-goto-cds.component';
// import { ShepherdService } from 'angular-shepherd';
// import { getSteps as defaultSteps, defaultStepOptions } from './knowledge-bases.tour.config';
// import Step from 'shepherd.js/src/types/step';
import { ModalFaqsComponent } from './modals/modal-faqs/modal-faqs.component';
import { ModalAddContentComponent } from './modals/modal-add-content/modal-add-content.component';
import { KnowledgeBaseTableComponent } from './modals/knowledge-base-table/knowledge-base-table.component';
import { UnansweredQuestionsService, UnansweredQuestion } from 'app/services/unanswered-questions.service';
import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import {
  alignPointsToDayKeys,
  buildAnsweredBarChartOption,
  buildAnswerRateChartOption,
  buildLastNLocalDayKeys,
  buildUnansweredBarChartOption,
  computeKbBarChartsSharedCountMax,
  computeKbOverTimeTotals,
  KbOverTimePoint,
  parseKbOverTimeResponse,
} from './kb-analytics-charts.util';

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer]);
import { QuotesService } from 'app/services/quotes.service';
import { RoleService } from 'app/services/role.service';
import { RolesService } from 'app/services/roles.service';
import { PERMISSIONS } from 'app/utils/permissions.constants';

const Swal = require('sweetalert2')


//import { Router } from '@angular/router';

@Component({
  selector: 'appdashboard-knowledge-bases',
  templateUrl: './knowledge-bases.component.html',
  styleUrls: ['./knowledge-bases.component.scss']
})

export class KnowledgeBasesComponent extends PricingBaseComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild(KnowledgeBaseTableComponent) kbTableComponent: KnowledgeBaseTableComponent;
  @ViewChild(KbMs365ConnectionsComponent) ms365Connections: KbMs365ConnectionsComponent;

  PLAN_NAME = PLAN_NAME;
  public IS_OPEN_SETTINGS_SIDEBAR: boolean;
  public isChromeVerGreaterThan100: boolean;
  typeKnowledgeBaseModal: string;
  addKnowledgeBaseModal = 'none';
  previewKnowledgeBaseModal = 'none';
  deleteKnowledgeBaseModal = 'none';
  baseModalDelete: boolean = false;
  showDeleteNamespaceModal: boolean = false;
  baseModalPreview: boolean = false;
  baseModalPreviewSettings: boolean = false;
  baseModalError: boolean = false;
  baseModalDetail: boolean = false;

  secretsModal = 'none';
  missingGptkeyModal = 'none';
  showSpinner: boolean = true;
  showKBTableSpinner: boolean = false;
  showUQTableSpinner: boolean = false;
  buttonDisabled: boolean = true;
  currentSortParams: any = null; // Store current sort params to sync with table component
  addButtonDisabled: boolean = false;
  gptkeyVisible: boolean = false;
  //analytics
  // SHOW_TABLE: boolean = false;
  CURRENT_USER: any;
  CURRENT_USER_ID: string
  project: Project;
  project_name: string;
  id_project: string;



  profile_name: string;

  isAvailableRefreshRateFeature: boolean;
  t_params: any
  ms365Available = false;
  gdriveAvailable = false;
  ms365Accounts: { [connectionId: string]: string } = {};
  ms365ConnectionsCount = 0;
  ms365NeedsReconnect = false;
  private ms365AccountsLoaded = false;
  private providersLoadedFor: string | undefined;
  private ms365Return: { status: string; reason: string; connectionId: string; provider: KbSourceProviderId } | null = null;
  kbMaxFileSize: number;
  private ms365ReloadTimers: any[] = [];

  callingPage: string;
  errorMessage: string;

  kbFormUrl: FormGroup;
  kbFormContent: FormGroup;

  // kbs: any;
  kbsList: Array<any>;
  kbsListCount: number = 0;
  /** Totale contenuti nel namespace senza filtri lista (search/status/type); KPI e badge sidebar. */
  kbsContentTotalCount = 0;
  /** KPI sopra le main tab: conteggi domande (stesso namespace). */
  kbStatsAnsweredCount = 0;
  kbStatsUnansweredCount = 0;
  kbChartsLoading = false;

  @ViewChild('kbAnsweredChart') kbAnsweredChartRef?: ElementRef<HTMLDivElement>;
  @ViewChild('kbUnansweredChart') kbUnansweredChartRef?: ElementRef<HTMLDivElement>;
  @ViewChild('kbAnswerRateChart') kbAnswerRateChartRef?: ElementRef<HTMLDivElement>;
  private kbChartPoints: KbOverTimePoint[] = [];
  private answeredChart?: echarts.ECharts;
  private unansweredChart?: echarts.ECharts;
  private answerRateChart?: echarts.ECharts;
  private kbChartsRequestId = 0;
  
  refreshKbsList: boolean = true;
  numberPage: number = 0;

  kbid_selected: any;
  interval_id;
  ARE_NEW_KB: boolean

  // messages
  msgSuccesUpdateKb: string; // 'KB modificato con successo';
  msgSuccesAddKb: string; // = 'KB aggiunto con successo';
  msgSuccesDeleteKb: string; // = 'KB eliminato con successo';
  msgErrorDeleteKb: string; // = 'Non è stato possibile eliminare il kb';
  msgErrorIndexingKb: string; // = 'Indicizzazione non riuscita';
  msgSuccesIndexingKb: string; // = 'Indicizzazione terminata con successo';
  msgErrorAddUpdateKb: string; // = 'Non è stato possibile aggiungere o modificare il kb';
  msgErrorAddUpdateKbLimit: string // = "Non è possibile superare il numero di risorse previste nel piano corrente";
  warningTitle: string;

  allTemplatesCount: number;
  allCommunityTemplatesCount: number;
  customerSatisfactionTemplatesCount: number;
  increaseSalesTemplatesCount: number;
  customerSatisfactionBotsCount: number;
  myChatbotOtherCount: number;
  increaseSalesBotsCount: number;
  kbCount: number;
  listSitesOfSitemap: any = [];

  payIsVisible: boolean = false;
  hybridIsVisible: boolean = false;
  onlyOwnerCanManageTheAccountPlanMsg: string;
  learnMoreAboutDefaultRoles: string;
  anErrorOccurredWhileUpdating: string;
  salesEmail: string;
  contactUsToUpgrade: string;
  contactUs: string;
  upgrade: string;
  cancel: string;
  paramsDefault: string // = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION;
  selectedNamespace: any;
  hasChangedNameSpace: boolean = false;

  selectedNamespaceName: any;
  // selectedNamespaceID: string;
  // selectedNamespaceIsDefault: boolean = false;


  is0penDropDown: boolean = false
  namespaces: any; // [{ name: 'Namespaces_1', id: 111111, default: true }, { name: 'Namespaces_2', id: 222222, default: false }, { name: 'Namespaces_3', id: 333333, default: false }]

  namespaceIsEditable: boolean = false;
  newNamespaceName: string;
  namespaceNameOutputElWidth: any;
  namespaceValueOnFocus: string;
  newNamespaceNameIndex: number;
  msgNamespaceHasBeenSuccessfullyUpdated: string;
  hasRemovedKb: boolean = false
  hasUpdatedKb: boolean = false
  // Stores the last search/filter params used by the table, so we can
  // re-apply them after an update without causing loops
  lastKbSearchParams: any;
  getKbCompleted: boolean = false;
  chatbotsUsingNamespace: any;
  /** Full project faqKb list (includes ds_version) used to enrich namespace chatbot stubs. */
  projectFaqKbList: any[] = [];
  botid: string;
  nameSpaceId: string;
  totalCount: Number;
  quotas: any;
  isActiveHybrid: boolean = false;


  storageBucket: string;
  baseUrl: string;
  UPLOAD_ENGINE_IS_FIREBASE: boolean;

  // Hook bot to dept
  dept_id: string;
  depts_length: any
  depts_without_bot_array = [];
  kbOfficialResponderTag = "kb-official-responder"

  public hoveredChatbot: any;
  private unsubscribe$: Subject<any> = new Subject<any>();
  hasAlreadyVisitedKb: string = 'false'

  private dialogRefHookBoot: MatDialogRef<any>;
  timer: number = 500;
  hasClickedAiSettingsModalBackdrop: boolean = false;
  hasClickedPreviewModalBackdrop: boolean = false;
  public hideHelpLink: boolean;
  esportingKBChatBotTemplate: boolean = false;
  refreshRateIsEnabled: boolean;

  hasDefaultRole: boolean;
  ROLE: string;
  PERMISSIONS: any;
  // PERMISSION_TO_DELETE_CONTENTS: boolean;
  // PERMISSION_TO_DELETE_NAMESPACE: boolean;
  
  PERMISSION_TO_DELETE: boolean;
  PERMISSION_TO_ADD_KB: boolean;
  PERMISSION_TO_ADD_FLOWS: boolean;
  PERMISSION_TO_ADD_CONTENTS: boolean;
  PERMISSION_TO_EXPORT_CONTENTS: boolean;
  PERMISSION_TO_EDIT_FLOWS:boolean
  PERMISSION_TO_VIEW_ANALYTICS: boolean;

  // --- TAB SWITCHER ---
  selectedTab: 'contents' | 'unanswered' = 'contents';
  /** Sotto-tab dentro "Domande": default answered al primo ingresso */
  questionsSubTab: 'answered' | 'unanswered' = 'answered';

  /** true se la query GET /kb non applica filtri sui contenuti (count = totale namespace). */
  private isKbListQueryWithoutListFilters(params: string | undefined): boolean {
    if (params == null || params === '') {
      return true;
    }
    const qs = params.trim().startsWith('?') ? params.trim().slice(1) : params.trim();
    try {
      const sp = new URLSearchParams(qs);
      const meaningful = (key: string) => {
        const v = sp.get(key);
        return v != null && String(v).trim() !== '';
      };
      return !meaningful('search') && !meaningful('status') && !meaningful('type');
    } catch {
      return false;
    }
  }

  /** Allinea `count` sul namespace selezionato e nella lista sinistra (totale contenuti). */
  private syncNamespaceContentCount(total: number): void {
    if (!this.selectedNamespace?.id || !this.namespaces?.length) {
      return;
    }
    const id = String(this.selectedNamespace.id);
    const ns = this.namespaces.find((n: any) => String(n.id) === id);
    if (ns) {
      ns.count = total;
    }
    this.selectedNamespace.count = total;
    this.totalCount = this.namespaces.reduce((acc: number, n: any) => acc + (Number(n.count) || 0), 0);
  }



  /** Allinea il campo `answer` per la UI (varianti API / serializzazione). */
  private normalizeAnsweredQuestionItem(item: any): any {
    if (!item || typeof item !== 'object') {
      return item;
    }
    let raw =
      item.answer ??
      item.Answer ??
      item.response ??
      item.responseText;
    if (raw != null && typeof raw === 'object') {
      raw = raw.text ?? raw.content ?? raw.body ?? '';
    }
    const answerStr = raw != null ? String(raw).trim() : '';
    return answerStr ? { ...item, answer: answerStr } : { ...item };
  }

 
  /** Valore numerico del tasso di risposta (0–100). */
  get kbStatsAnswerRatePercentValue(): number {
    const a = this.kbStatsAnsweredCount;
    const u = this.kbStatsUnansweredCount;
    const d = a + u;
    if (d <= 0) {
      return 0;
    }
    return Math.round((1000 * a) / d) / 10;
  }

  /** When true (query ?embed / ?Embed), hide chrome for CDS iframe embed. */
  isEmbedMode = false;

  /** KB stats charts require embedded analytics (same gate as new analytics vs legacy). */
  get isKbStatsChartsEnabled(): boolean {
    return !this.isEmbedMode && isNewAnalyticsConfigured(this.appConfigService.getConfig());
  }

  
  
  private applyKbChartStatsFromPoints(points: KbOverTimePoint[]): void {
    const totals = computeKbOverTimeTotals(points);
    this.kbStatsAnsweredCount = totals.answered;
    this.kbStatsUnansweredCount = totals.unanswered;
  }

  switchTab(tab: 'contents' | 'unanswered') {
    this.selectedTab = tab;
    if (tab === 'contents') {
      this.clearKbQuestionsDeepLinkQueryParams();
    }
    if (tab === 'unanswered') {
      this.questionsSubTab = 'answered';
      this.loadAnsweredQuestions(0, false);
    }
  }

  /** KPI contenuti: apre il tab Contenuti. */
  onKbStatsContentsClick(): void {
    this.switchTab('contents');
  }

  /** KPI conteggio risposte: apre Domande → Risposte (stessa logica del tab principale). */
  onKbStatsAnsweredClick(): void {
    this.switchTab('unanswered');
  }

  /** KPI senza risposta: apre Domande → Non risposte. */
  onKbStatsUnansweredClick(): void {
    this.selectedTab = 'unanswered';
    if (this.questionsSubTab !== 'unanswered') {
      this.switchQuestionsSubTab('unanswered');
    } else {
      this.loadUnansweredQuestions(0, false);
    }
  }

  /** Rimuove `tab` / `questionsSub` dall’URL (stato obsoleto rispetto alla tab Contenuti). */
  private clearKbQuestionsDeepLinkQueryParams(): void {
    const qpm = this.route.snapshot.queryParamMap;
    if (!qpm.get('tab') && !qpm.get('questionsSub')) {
      return;
    }
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: null, questionsSub: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Dopo import JSON contenuti: resta su Contenuti e allinea URL (evita riapertura tab Domande da ?tab=questions). */
  private afterKbContentsImportSuccess(): void {
    this.selectedTab = 'contents';
    this.clearKbQuestionsDeepLinkQueryParams();
  }

  switchQuestionsSubTab(sub: 'answered' | 'unanswered') {
    if (this.questionsSubTab === sub) {
      return;
    }
    this.questionsSubTab = sub;
    if (sub === 'answered') {
      this.loadAnsweredQuestions(0, false);
    } else {
      this.loadUnansweredQuestions(0, false);
    }
  }

  unansweredQuestions: UnansweredQuestion[] = [];
  unansweredQuestionsPage: number = 0;
  unansweredQuestionsCount: number = 0;
  isLoadingUnanswered = false;
  isLoadingMoreUnanswered: boolean = false;
  hasMoreUnansweredQuestions: boolean = false;

  answeredQuestions: UnansweredQuestion[] = [];
  answeredQuestionsPage: number = 0;
  answeredQuestionsCount: number = 0;
  isLoadingAnswered = false;
  isLoadingMoreAnswered: boolean = false;
  hasMoreAnsweredQuestions: boolean = false;
  /** Ordinamento per data (API): -1 = più recenti prima, 1 = più vecchie prima — frecce come in Activities. */
  answeredQuestionsDirection = -1;
  unansweredQuestionsDirection = -1;
  /** Ricerca full-text (`search` query) — stato separato per sotto-tab. */
  answeredQuestionsSearch = '';
  unansweredQuestionsSearch = '';
  private questionsSearchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  isLoadingNamespaces = true;
  pineconeReranking: boolean

  // ---------------------------------------------------------------
  // KB sidebar — alphabetical sort toggle.
  // The user can flip the namespace list between A->Z (default) and
  // Z->A via the icon next to the "Your Knowledge Bases" title.
  // The chosen direction is persisted in localStorage so it survives
  // reloads. The default KB (the one with `default: true`, shown with
  // a star in the sidebar) is always pinned on top regardless of the
  // direction (see `sortNamespacesInPlace()`); only the remaining
  // KBs follow the alphabetical order.
  // ---------------------------------------------------------------
  /** Persisted localStorage key for the sort direction. Global (not
   * scoped per project) because users typically want one stable
   * preference across all projects. */
  private readonly KB_SORT_ORDER_STORAGE_KEY = 'tiledesk-kb-sort-order';
  /** Current sort direction for the namespace list in the sidebar. */
  kbSortOrder: 'asc' | 'desc' = 'asc';


  fakeUnansered = [
      { _id: '68b92286f81418001303bfcf', question: 'How can I reset my password?' },
      { _id: '68b92286f81418001303bfcf', question: 'What is the refund policy?' },
      { _id: '68b92286f81418001303bfcf', question: 'How do I contact support?' },
      { _id: '68b92286f81418001303bfcf', question: 'Where can I find my invoices?' }
    ]

  constructor(
    private auth: AuthService,
    private formBuilder: FormBuilder,
    private logger: LoggerService,
    private openaiService: OpenaiService,
    private kbService: KnowledgeBaseService,
    private analyticsEmbedService: AnalyticsEmbedService,
    private projectService: ProjectService,
    private router: Router,
    public route: ActivatedRoute,
    //private router: Router,
    public notify: NotifyService,
    private translate: TranslateService,
    private faqKbService: FaqKbService,
    public appConfigService: AppConfigService,
    public prjctPlanService: ProjectPlanService,
    private usersService: UsersService,
    public brandService: BrandService,
    public localDbService: LocalDbService,
    public dialog: MatDialog,
    public faqService: FaqService,
    private departmentService: DepartmentService,
    private unansweredQuestionsService: UnansweredQuestionsService,
    private quotasService: QuotesService,
    private roleService: RoleService,
    private rolesService: RolesService,
    private cdr: ChangeDetectorRef,
    private kbSources: KbSourcesService,

  ) {
    super(prjctPlanService, notify);
    const brand = brandService.getBrand();
    this.salesEmail = brand['CONTACT_SALES_EMAIL'];
    this.hideHelpLink = brand['DOCS'];

  }

  ngOnInit(): void {
    this.roleService.checkRoleForCurrentProject('kb')
    performance.mark('kb-parent-init');
    this.readMs365Return();

    // Restore the user's preferred KB sort direction from localStorage.
    // Done in ngOnInit (instead of constructor) to keep the constructor
    // free of side effects (and matching the pattern of other init logic
    // here). Falls back to the default 'asc' if missing or malformed.
    this.restoreKbSortOrderPreference();

    // Misura il tempo dal click nella sidebar all'inizializzazione
    const clickTime = (window as any).kbNavigationStartTime;
    if (clickTime) {
      const currentTime = performance.now();
      const timeFromClick = currentTime - clickTime;
      this.logger.log('[KNOWLEDGE-BASES-COMP][PERF] init time from click:', timeFromClick.toFixed(2), 'ms', `(${(timeFromClick/1000).toFixed(2)} seconds from sidebar click)`);
    } else {
      // Fallback se non c'è il timestamp del click
      const currentTime = performance.now();
      this.logger.log('[KNOWLEDGE-BASES-COMP][PERF] init at:', currentTime.toFixed(2), 'ms - ', `${(currentTime/1000).toFixed(2)} seconds`, `no click timestamp available`);
    }

    this.kbsList = [];
    // this.getBrowserVersion();
    this.isChromeVerGreaterThan100 = this.checkChromeVersion();

    this.initEmbedModeFromQuery();
   
    this.getLoggedUser();
    this.getCurrentProject();
    this.getRouteParams();
    this.getProjectPlan();
    this.getProjectUserRole();
    this.listenToOnSenSitemapEvent();
    // this.getAllNamespaces()
    // this.getDeptsByProjectId()
     // this.listenSidebarIsOpened();
    // this.listenSidebarIsOpened();
    // this.getTemplates();
    // this.getCommunityTemplates()
    // this.getOSCODE();
    this.getFaqKbByProjectId();
    // this.trackPage();
    // this.getTranslations();
    this.logger.log('[KNOWLEDGE-BASES-COMP] - HELLO !!!!', this.kbLimit);
    // this.openDialogHookBot(this.depts_Without_BotArray, this.chat_bot)
    this.listenToProjectUser()
  }

  ngAfterViewInit() {
    // const tourShowed = this.localDbService.getFromStorage(`tour-shown-${this.id_project}`)
    setTimeout(() => {
      this.kbFormUrl = this.createConditionGroupUrl();
      this.kbFormContent = this.createConditionGroupContent();
      this.getOSCODE();
      this.trackPage();
      this.getTranslations();
    }, 0);
  }

  ngOnDestroy(): void {
    clearInterval(this.interval_id);
    this.clearMs365ReloadTimers();
    if (this.questionsSearchDebounceTimer != null) {
      clearTimeout(this.questionsSearchDebounceTimer);
      this.questionsSearchDebounceTimer = null;
      this.showUQTableSpinner = false;
    }
    this.setEmbedChrome(false);
    this.unsubscribe$.next();   
    this.unsubscribe$.complete();
  }

  /**
   * CDS can open KB in an iframe with ?embed / ?Embed (optionally =true/1).
   * Hides dashboard navbar, black sidebar, and kb-stats-charts.
   */
  private initEmbedModeFromQuery(): void {
    this.isEmbedMode = this.queryHasEmbedFlag(this.route.snapshot.queryParamMap);
    this.setEmbedChrome(this.isEmbedMode);
    this.route.queryParamMap
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((qpm) => {
        const next = this.queryHasEmbedFlag(qpm);
        if (next === this.isEmbedMode) {
          return;
        }
        this.isEmbedMode = next;
        this.setEmbedChrome(this.isEmbedMode);
      });
  }

  private queryHasEmbedFlag(qpm: { keys: string[]; get(name: string): string | null }): boolean {
    const embedKey = (qpm.keys || []).find((k) => k && k.toLowerCase() === 'embed');
    if (!embedKey) {
      return false;
    }
    const raw = (qpm.get(embedKey) || '').trim().toLowerCase();
    // Bare ?embed / ?Embed → ''; also accept true/1
    if (raw === '' || raw === 'true' || raw === '1') {
      return true;
    }
    if (raw === 'false' || raw === '0') {
      return false;
    }
    return true;
  }

  private setEmbedChrome(enabled: boolean): void {
    try {
      document.body.classList.toggle('td-embed-mode', enabled);
    } catch (e) {
      this.logger.warn('[KNOWLEDGE-BASES-COMP] setEmbedChrome body class failed', e);
    }
  }

  listenToProjectUser() {
    this.rolesService.listenToProjectUserPermissions(this.unsubscribe$);

    this.rolesService.getUpdateRequestPermission()
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe(status => {
        this.ROLE = status.role;
        this.PERMISSIONS = status.matchedPermissions;
        this.logger.log('[KNOWLEDGE-BASES-COMP] - this.ROLE:', this.ROLE);
        this.logger.log('[KNOWLEDGE-BASES-COMP] - this.PERMISSIONS', this.PERMISSIONS);
        this.hasDefaultRole = ['owner', 'admin', 'agent'].includes(status.role);
        this.logger.log('[KNOWLEDGE-BASES-COMP] - hasDefaultRole', this.hasDefaultRole);

    


        // PERMISSION_TO_DELETE
        if (status.role === 'owner' || status.role === 'admin') {
          // Owner and Admin always has permission
          this.PERMISSION_TO_DELETE = true;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is owner or admin (1)', 'PERMISSION_TO_DELETE:', this.PERMISSION_TO_DELETE);

        } else if (status.role === 'agent') {
          // Agent never have permission
          this.PERMISSION_TO_DELETE = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is agent (2)', 'PERMISSION_TO_DELETE:', this.PERMISSION_TO_DELETE);

        } else {
          // Custom roles: permission depends on matchedPermissions
          this.PERMISSION_TO_DELETE = status.matchedPermissions.includes(PERMISSIONS.KB_DELETE);
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Custom role (3)', status.role, 'PERMISSION_TO_DELETE:', this.PERMISSION_TO_DELETE);
        }

          // PERMISSION_TO_DELETE_NAMESPACE
          // if (status.role === 'owner' || status.role === 'admin') {
          //   // Owner and Admin always has permission
          //   this.PERMISSION_TO_DELETE_NAMESPACE = true;
          //   this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is owner or admin (1)', 'PERMISSION_TO_DELETE_NAMESPACE:', this.PERMISSION_TO_DELETE_NAMESPACE);
  
          // } else if (status.role === 'agent') {
          //   // Agent never have permission
          //   this.PERMISSION_TO_DELETE_NAMESPACE = false;
          //   this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is agent (2)', 'PERMISSION_TO_DELETE_NAMESPACE:', this.PERMISSION_TO_DELETE_NAMESPACE);
  
          // } else {
          //   // Custom roles: permission depends on matchedPermissions
          //   this.PERMISSION_TO_DELETE_NAMESPACE = status.matchedPermissions.includes(PERMISSIONS.KB_NAMESPACE_DELETE);
          //   this.logger.log('[KNOWLEDGE-BASES-COMP] - Custom role (3)', status.role, 'PERMISSION_TO_DELETE_NAMESPACE:', this.PERMISSION_TO_DELETE_NAMESPACE);
          // }

        // PERMISSION_TO_ADD_KB
        if (status.role === 'owner' || status.role === 'admin') {
          // Owner and Admin always has permission
          this.PERMISSION_TO_ADD_KB = true;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is owner or admin (1)', 'PERMISSION_TO_ADD_KB:', this.PERMISSION_TO_ADD_KB);

        } else if (status.role === 'agent') {
          // Agent never have permission
          this.PERMISSION_TO_ADD_KB = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is agent (2)', 'PERMISSION_TO_ADD_KB:', this.PERMISSION_TO_ADD_KB);

        } else {
          // Custom roles: permission depends on matchedPermissions
          this.PERMISSION_TO_ADD_KB = status.matchedPermissions.includes(PERMISSIONS.KB_NAMESPACE_ADD);
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Custom role (3)', status.role, 'PERMISSION_TO_ADD_KB:', this.PERMISSION_TO_ADD_KB);
        }

        // ---------------------------------
        // PERMISSION TO VIEW FLOWS
        // ---------------------------------
        if (status.role === 'owner' || status.role === 'admin') {
          // Owner and admin always has permission
          this.PERMISSION_TO_EDIT_FLOWS = true;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is owner or admin (1)', 'PERMISSION_TO_EDIT_FLOWS:', this.PERMISSION_TO_EDIT_FLOWS);

        } else if (status.role === 'agent') {
          // Agent never have permission
          this.PERMISSION_TO_EDIT_FLOWS = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user agent (2)', 'PERMISSION_TO_EDIT_FLOWS:', this.PERMISSION_TO_EDIT_FLOWS);

        } else {
          // Custom roles: permission depends on matchedPermissions
          this.PERMISSION_TO_EDIT_FLOWS = status.matchedPermissions.includes(PERMISSIONS.FLOW_EDIT);
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Custom role (3) role', status.role, 'PERMISSION_TO_EDIT_FLOWS:', this.PERMISSION_TO_EDIT_FLOWS);
        }

        // PERMISSION_TO_ADD_FLOWS
        if (status.role === 'owner' || status.role === 'admin') {
          // Owner and Admin always has permission
          this.PERMISSION_TO_ADD_FLOWS = true;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is owner or admin (1)', 'PERMISSION_TO_ADD_FLOWS:', this.PERMISSION_TO_ADD_FLOWS);

        } else if (status.role === 'agent') {
          // Agent never have permission
          this.PERMISSION_TO_ADD_FLOWS = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is agent (2)', 'PERMISSION_TO_ADD_FLOWS:', this.PERMISSION_TO_ADD_FLOWS);

        } else {
          // Custom roles: permission depends on matchedPermissions
          this.PERMISSION_TO_ADD_FLOWS = status.matchedPermissions.includes(PERMISSIONS.FLOW_ADD);
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Custom role (3)', status.role, 'PERMISSION_TO_ADD_FLOWS:', this.PERMISSION_TO_ADD_FLOWS);
        }

        // PERMISSION_TO_ADD_CONTENTS
        if (status.role === 'owner' || status.role === 'admin') {
          // Owner and Admin always has permission
          this.PERMISSION_TO_ADD_CONTENTS = true;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is owner or admin (1)', 'PERMISSION_TO_ADD_CONTENTS:', this.PERMISSION_TO_ADD_CONTENTS);

        } else if (status.role === 'agent') {
          // Agent never have permission
          this.PERMISSION_TO_ADD_CONTENTS = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is agent (2)', 'PERMISSION_TO_ADD_CONTENTS:', this.PERMISSION_TO_ADD_CONTENTS);

        } else {
          // Custom roles: permission depends on matchedPermissions
          this.PERMISSION_TO_ADD_CONTENTS = status.matchedPermissions.includes(PERMISSIONS.KB_CONTENTS_ADD);
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Custom role (3)', status.role, 'PERMISSION_TO_ADD_CONTENTS:', this.PERMISSION_TO_ADD_CONTENTS);
        }

        // -------------------------------
        // PERMISSION_TO_VIEW_ANALYTICS
        // -------------------------------
        if (status.role === 'owner' || status.role === 'admin') {
          // Owner and admin always has permission
          this.PERMISSION_TO_VIEW_ANALYTICS = true;
          this.logger.log('[SIDEBAR] - Project user is owner or admin (1)', 'PERMISSION_TO_VIEW_ANALYTICS:', this.PERMISSION_TO_VIEW_ANALYTICS);

        } else if (status.role === 'agent') {
          // Agent never have permission
          this.PERMISSION_TO_VIEW_ANALYTICS = false;
          this.logger.log('[SIDEBAR] - Project user agent (2)', 'PERMISSION_TO_VIEW_ANALYTICS:', this.PERMISSION_TO_VIEW_ANALYTICS);

        } else {
          // Custom roles: permission depends on matchedPermissions
          this.PERMISSION_TO_VIEW_ANALYTICS = status.matchedPermissions.includes(PERMISSIONS.ANALYTICS_READ);
          this.logger.log('[SIDEBAR] - Custom role (3) role', status.role, 'PERMISSION_TO_VIEW_ANALYTICS:', this.PERMISSION_TO_VIEW_ANALYTICS);
        }


        // PERMISSION_TO_EXPORT_CONTENTS
        if (status.role === 'owner' || status.role === 'admin') {
          // Owner and Admin always has permission
          this.PERMISSION_TO_EXPORT_CONTENTS = true;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is owner or admin (1)', 'PERMISSION_TO_EXPORT_CONTENTS:', this.PERMISSION_TO_ADD_CONTENTS);

        } else if (status.role === 'agent') {
          // Agent never have permission
          this.PERMISSION_TO_EXPORT_CONTENTS = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Project user is agent (2)', 'PERMISSION_TO_EXPORT_CONTENTS:', this.PERMISSION_TO_EXPORT_CONTENTS);

        } else {
          // Custom roles: permission depends on matchedPermissions
          this.PERMISSION_TO_EXPORT_CONTENTS = status.matchedPermissions.includes(PERMISSIONS.KB_CONTENTS_EXPORT);
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Custom role (3)', status.role, 'PERMISSION_TO_EXPORT_CONTENTS:', this.PERMISSION_TO_EXPORT_CONTENTS);
        }

      });

  }

  checkChromeVersion(): boolean {
    const ua = navigator.userAgent;
    const match = ua.match(/Chrome\/(\d+)/);
    if (match && match[1]) {
      return parseInt(match[1], 10) > 100;
    }
    return false;
  }

  // presentKBTour() {
  //   const tourShowed = this.localDbService.getFromStorage(`tour-shown-${this.CURRENT_USER_ID}`)
  //   this.logger.log('[KNOWLEDGE-BASES-COMP] tourShowed ', tourShowed)
  //   if (!tourShowed) {
  //     setTimeout(() => {
  //       const addButtonEl = <HTMLElement>document.querySelector('#kb-add-content');
  //       this.logger.log('[KNOWLEDGE-BASES-COMP] addButtonEl ', addButtonEl)
  //       if (addButtonEl) {
  //         this.shepherdService.defaultStepOptions = defaultStepOptions;
  //         this.shepherdService.modal = true;
  //         this.shepherdService.confirmCancel = false;
  //         const steps = defaultSteps(this.router, this.shepherdService, this.translate, this.brandService);
  //         if (!this.chatbotsUsingNamespace) {
  //           steps.splice(3, 1);
  //         } else {
  //           steps.splice(4, 1);
  //         }
  //         this.shepherdService.addSteps(steps as Array<Step.StepOptions>);
  //         this.shepherdService.start();

  //         // this.localDbService.setInStorage(`tour-shown-${this.id_project}`, 'true')
  //         this.localDbService.setInStorage(`tour-shown-${this.CURRENT_USER_ID}`, 'true')
  //       }
  //     }, this.timer);
  //   }
  // }

  // restartTour() {
  //   this.timer = 0
  //   this.localDbService.removeFromStorage(`tour-shown-${this.CURRENT_USER_ID}`)
  //   this.presentKBTour()
  // }

  listenToOnSenSitemapEvent() {
    document.addEventListener(
      "on-send-sitemap", (e: CustomEvent) => {
        // this.logger.log("[KNOWLEDGE-BASES-COMP] on-send-sitemap :", e);

        // this.logger.log("[KNOWLEDGE-BASES-COMP] on-send-sitemap sitemap:", e.detail.sitemap);
        if (e.detail && e.detail) {
          let sitemap = e.detail.sitemap
          let body = { 'sitemap': sitemap }
          this.onSendSitemap(body)
        }
      }
    );
  }


  getCurrentProject() {
    this.auth.project_bs.subscribe((project) => {
      this.project = project

      this.logger.log('[KNOWLEDGE-BASES-COMP] - GET CURRENT PROJECT ', this.project)
      if (this.project) {
        this.project_name = project.name;
        this.id_project = project._id;
        this.loadKbSourceProviders();
        this.getProjectById(this.id_project)
        this.logger.log('[KNOWLEDGE-BASES-COMP] - GET CURRENT PROJECT - PROJECT-NAME ', this.project_name, ' PROJECT-ID ', this.id_project)
      }
    });
  }

  getProjectById(projectId) {
    this.projectService.getProjectById(projectId).subscribe((project: any) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - GET PROJECT BY ID - PROJECT: ', project);
      this.profile_name = project.profile.name
      const isActiveSubscription = project.isActiveSubscription
      const trialExpired = project.trialExpired
      const projectProfileType = project.profile.type
      this.isActiveHybrid = project.profile?.customization?.hybrid ? true : false;
      this.managePlanRefreshRateAvailability(this.profile_name, isActiveSubscription, trialExpired, projectProfileType)
      const projectProfile = project.profile
      this.getIfRefreshRateIsEnabledInCustomization(projectProfile)
      this.logger.log('[KNOWLEDGE-BASES-COMP] - GET PROJECT BY ID - profile_name: ', this.profile_name);
      this.logger.log('[KNOWLEDGE-BASES-COMP] - GET PROJECT BY ID - isActiveSubscription: ', isActiveSubscription);
    }, error => {
      this.logger.error('[KNOWLEDGE-BASES-COMP] - GET PROJECT BY ID - ERROR ', error);
    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - GET PROJECT BY ID * COMPLETE * ');

      const currentUrl = this.router.url;
      this.logger.log('[KNOWLEDGE-BASES-COMP] - currentUrl ', currentUrl)
      if (currentUrl.indexOf('/knowledge-bases') !== -1) {
        this.logger.log('[KNOWLEDGE-BASES-COMP] - is knowledge-bases route')
        const storedHasAlreadyVisitedKb = this.localDbService.getFromStorage(`has-visited-kb-${this.id_project}`)
        if (storedHasAlreadyVisitedKb) {
          this.hasAlreadyVisitedKb = 'true'
        }
        this.logger.log('[KNOWLEDGE-BASES-COMP] - hasAlreadyVisitedKb ', this.hasAlreadyVisitedKb)
        this.localDbService.setInStorage(`has-visited-kb-${this.id_project}`, 'true')

        this.getAllNamespaces()
        this.getQuotas();
      }
    });
  }

  async getQuotas() {
    // Credits metering: no KB cap, the quotes are only used for the "total / cap" label
    if (this.isCreditsMetering) {
      return;
    }
    this.quotas = await this.quotasService.getProjectQuotes(this.id_project).catch((err) => {
      
      this.logger.error("[KNOWLEDGE-BASES-COMP] - Error getting project quotas: ", err);
    })
    this.logger.log('[KNOWLEDGE-BASES-COMP] ', this.quotas)
  }


  getIfRefreshRateIsEnabledInCustomization(projectProfile) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] - getIfRefreshRateIsEnabledInCustomization - projectProfile: ', projectProfile);
    if (projectProfile && projectProfile['customization']) {

      if (projectProfile && projectProfile['customization']['reindex'] && projectProfile['customization']['reindex'] !== undefined) {

        if (projectProfile && projectProfile['customization']['reindex'] && projectProfile['customization']['reindex'] === true) {

          this.refreshRateIsEnabled = true
          this.logger.log('[KNOWLEDGE-BASES-COMP] - getIfRefreshRateIsEnabledInCustomization - refreshRateIsEnabled 1: ', this.refreshRateIsEnabled);

        } else if (projectProfile && projectProfile['customization']['reindex'] && projectProfile['customization']['reindex'] === false) {

          this.refreshRateIsEnabled = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - getIfRefreshRateIsEnabledInCustomization - refreshRateIsEnabled 2: ', this.refreshRateIsEnabled);
        }

      } else {
        this.refreshRateIsEnabled = false
        this.logger.log('[KNOWLEDGE-BASES-COMP] - getIfRefreshRateIsEnabledInCustomization - refreshRateIsEnabled 3: ', this.refreshRateIsEnabled);
      }

    } else {
      this.refreshRateIsEnabled = false
      this.logger.log('[KNOWLEDGE-BASES-COMP] - getIfRefreshRateIsEnabledInCustomization - refreshRateIsEnabled 4: ', this.refreshRateIsEnabled);
    }
  }

  managePlanRefreshRateAvailability(profileName, isActiveSubscription, trialExpired, projectProfileType) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] - managePlanRefreshRateAvailability - profile_name: ', profileName);
    this.logger.log('[KNOWLEDGE-BASES-COMP] - managePlanRefreshRateAvailability - isActiveSubscription: ', isActiveSubscription);
    this.logger.log('[KNOWLEDGE-BASES-COMP] - managePlanRefreshRateAvailability - isActiveSubscription: ', trialExpired);
    this.logger.log('[KNOWLEDGE-BASES-COMP] - managePlanRefreshRateAvailability - isActiveSubscription: ', projectProfileType);
    this.t_params = { 'plan_name': PLAN_NAME.EE }
    // Credits metering: the synchronized sitemap / refresh rate is free, no plan gating
    if (this.isCreditsMetering) {
      this.isAvailableRefreshRateFeature = true;
      return;
    }
    if (projectProfileType === 'free') {
      if (trialExpired === false) {
        // Trial active
        if (profileName === 'free') {
          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)


        } else if (profileName === 'Sandbox') {

          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

        }

      } else {
        // Trial expired
        if (profileName === 'free') {

          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

        } else if (this.profile_name === 'Sandbox') {

          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

        }

      }
    } else if (projectProfileType === 'payment') {

      if (isActiveSubscription === true) {
        // Growth sub active
        if (profileName === PLAN_NAME.A) {
          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Scale sub active
        } else if (profileName === PLAN_NAME.B) {
          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Plus sub active
        } else if (profileName === PLAN_NAME.C) {

          this.isAvailableRefreshRateFeature = true;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Basic sub active
        } else if (profileName === PLAN_NAME.D) {
          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Premium sub active
        } else if (profileName === PLAN_NAME.E) {
          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Team sub active
        } else if (profileName === PLAN_NAME.EE) {
          this.isAvailableRefreshRateFeature = true;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Custom sub active
        } else if (profileName === PLAN_NAME.F) {
          this.isAvailableRefreshRateFeature = true;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

        }

      } else if (isActiveSubscription === false) {
        // Growth sub expired
        if (profileName === PLAN_NAME.A) {
          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Scale sub expired
        } else if (profileName === PLAN_NAME.B) {

          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Plus sub expired
        } else if (profileName === PLAN_NAME.C) {

          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Basic sub expired
        } else if (profileName === PLAN_NAME.D) {
          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Premium sub expired
        } else if (profileName === PLAN_NAME.E) {

          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Team sub expired
        } else if (profileName === PLAN_NAME.EE) {

          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

          // Custom sub expired
        } else if (profileName === PLAN_NAME.F) {

          this.isAvailableRefreshRateFeature = false;
          this.logger.log('[KNOWLEDGE-BASES-COMP]  isAvailableRefreshRateFeature', this.isAvailableRefreshRateFeature, '  profileName  ', profileName, 'trialExpired ', trialExpired, 'projectProfileType ', projectProfileType, 'isActiveSubscription ', isActiveSubscription)

        }

      }
    }
  }



  getAllNamespaces() {
    this.isLoadingNamespaces = true;
    this.kbService.getAllNamespaces().subscribe((res: any) => {
      if (res) {
        this.kbCount = res.length
        this.logger.log('[KNOWLEDGE-BASES-COMP] - GET ALL NAMESPACES', res);
        this.namespaces = res
      }
    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP]  GET GET ALL NAMESPACES ERROR ', error);
      this.isLoadingNamespaces = false; 
    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP]  GET ALL NAMESPACES * COMPLETE *');
      if (this.namespaces) {
        // Apply the persisted sort BEFORE selecting the "last used" KB so
        // both the rendered order in the sidebar and any default selection
        // logic agree on the same canonical ordering.
        this.sortNamespacesInPlace();
        this.selectLastUsedNamespaceAndGetKbList(this.namespaces);
        this.totalCount = this.namespaces.reduce((acc, ns) => acc + (ns.count || 0), 0);
        this.isLoadingNamespaces = false;
      }
    });
  }

  // ---------------------------------------------------------------
  // KB sidebar sort: toggle + sort + persistence helpers.
  // ---------------------------------------------------------------

  /**
   * Toggle the namespace list between A->Z and Z->A, persist the
   * choice and re-sort in place. Triggered by the arrow icon next to
   * the "Your Knowledge Bases" sidebar title.
   */
  toggleKbSortOrder(): void {
    this.kbSortOrder = this.kbSortOrder === 'asc' ? 'desc' : 'asc';
    this.persistKbSortOrderPreference();
    this.sortNamespacesInPlace();
  }

  /**
   * Sort `this.namespaces` in place according to `kbSortOrder`.
   * Pinning rule: the default KB (`default === true`, the starred one
   * in the sidebar) is always kept at index 0 regardless of direction.
   * Comparison uses `localeCompare` with `sensitivity: 'base'` so the
   * order is locale-aware and case-/accent-insensitive (e.g. "École"
   * sits next to "ecole", not after "Z").
   */
  private sortNamespacesInPlace(): void {
    if (!Array.isArray(this.namespaces) || this.namespaces.length < 2) {
      return;
    }
    const direction = this.kbSortOrder === 'asc' ? 1 : -1;
    this.namespaces.sort((a: any, b: any) => {
      // Pin the default KB on top regardless of the chosen direction.
      if (a?.default && !b?.default) return -1;
      if (!a?.default && b?.default) return 1;
      const nameA = (a?.name ?? '').toString();
      const nameB = (b?.name ?? '').toString();
      return direction * nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
    });
  }

  /**
   * Read the persisted sort preference from localStorage (if any).
   * Defensive: ignores invalid values so a corrupted entry doesn't
   * throw and just falls back to the default 'asc'.
   */
  private restoreKbSortOrderPreference(): void {
    try {
      const stored = localStorage.getItem(this.KB_SORT_ORDER_STORAGE_KEY);
      if (stored === 'asc' || stored === 'desc') {
        this.kbSortOrder = stored;
      }
    } catch (_) {
      // localStorage may be unavailable (private mode, restricted
      // contexts): silently keep the default direction.
    }
  }

  /**
   * Persist the user's sort preference to localStorage. Failures are
   * swallowed so a quota / privacy error never breaks the UI flow.
   */
  private persistKbSortOrderPreference(): void {
    try {
      localStorage.setItem(this.KB_SORT_ORDER_STORAGE_KEY, this.kbSortOrder);
    } catch (_) {
      // No-op: persistence is a nice-to-have, not a hard requirement.
    }
  }

  isAlphaNumeric(str) {
    var code, i, len;

    for (i = 0, len = str.length; i < len; i++) {
      code = str.charCodeAt(i);
      if (!(code > 47 && code < 58) && // numeric (0-9)
        !(code > 64 && code < 91) && // upper alpha (A-Z)
        !(code > 96 && code < 123)) { // lower alpha (a-z)
        return false;
      }
    }
    return true;
  };

  /** Preserva tab Domande / sotto-tab (e embed) nel navigate verso knowledge-bases. */
  private buildKbDeepLinkNavExtras(): { queryParams: Record<string, string> } | undefined {
    const qpm = this.route.snapshot.queryParamMap;
    const tab = qpm.get('tab');
    const questionsSub = qpm.get('questionsSub');
    const qp: Record<string, string> = {};
    if (tab === 'questions') {
      qp.tab = 'questions';
    }
    if (questionsSub === 'answered' || questionsSub === 'unanswered') {
      qp.questionsSub = questionsSub;
    }
    if (this.queryHasEmbedFlag(qpm)) {
      qp.embed = 'true';
    }
    return Object.keys(qp).length ? { queryParams: qp } : undefined;
  }

  /** Solo `embed`: cambiando namespace non va perso, altrimenti navbar e sidebar tornano visibili nell'iframe di CDS. */
  private buildEmbedNavExtras(): { queryParams: Record<string, string> } | undefined {
    return this.isEmbedMode ? { queryParams: { embed: 'true' } } : undefined;
  }

  selectLastUsedNamespaceAndGetKbList(namespaces) {
    const qpmInit = this.route.snapshot.queryParamMap;
    const deepTab = qpmInit.get('tab');
    const deepQuestionsSub = qpmInit.get('questionsSub');
    const kbNavExtras = this.buildKbDeepLinkNavExtras();

    const storedNamespace = this.localDbService.getFromStorage(`last_kbnamespace-${this.id_project}`)
    //  this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespaceAndGetKbList storedNamespace ', storedNamespace)
    if (!storedNamespace) {
      this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespace on init NOT EXIST storedNamespace', storedNamespace, ' RUN FILTER FOR DEFAULT')

      const currentUrl = this.router.url;

      this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespaceAndGetKbList currentUrl ', currentUrl)
      let currentUrlSegment = currentUrl.split('/');

      this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespaceAndGetKbList stringBeforeLastBackslash ', currentUrlSegment)
      currentUrlSegment.forEach(segment => {
        if (segment === 'knowledge-bases') {
          this.nameSpaceId = currentUrl.substring(currentUrl.lastIndexOf('/') + 1).split('?')[0];
          // this.logger.log('[KNOWLEDGE-BASES-COMP] this.nameSpaceId' , this.nameSpaceId)
          let nameSpaceIdisAlphaNumeric = this.isAlphaNumeric(this.nameSpaceId)
          // this.logger.log('[KNOWLEDGE-BASES-COMP] nameSpaceIdisAlphaNumeric' , nameSpaceIdisAlphaNumeric)
          if (nameSpaceIdisAlphaNumeric === false) {
            this.nameSpaceId = '0'
          }
        }

      });



      // const nameSpaceId = currentUrl.substring(currentUrl.lastIndexOf('/') + 1)
      //  this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespaceAndGetKbList currentUrl > nameSpaceId ', this.nameSpaceId)

      if (this.nameSpaceId === '0') {
        this.selectedNamespace = namespaces.find((el) => {
          return el.default === true
        });
        if (this.selectedNamespace) {
          this.selectedNamespaceName = this.selectedNamespace.name

          this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespace on init this.selectedNamespace', this.selectedNamespace);
          this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespace on init  selectedNamespace', this.selectedNamespaceName);

          this.router.navigate(['project/' + this.project._id + '/knowledge-bases/' + this.selectedNamespace.id], kbNavExtras);
          this.localDbService.setInStorage(`last_kbnamespace-${this.id_project}`, JSON.stringify(this.selectedNamespace))
          this.getChatbotUsingNamespace(this.selectedNamespace.id)
        }
      } else {
        this.selectedNamespace = namespaces.find((el) => {
          return el.id === this.nameSpaceId;
        });
        if (!this.selectedNamespace) {
          // Fall back to default
          this.selectedNamespace = namespaces.find((el) => {
            return el.default === true
          });
          this.router.navigate(['project/' + this.project._id + '/knowledge-bases/' + this.selectedNamespace.id], kbNavExtras);
        }
        this.selectedNamespaceName = this.selectedNamespace.name
        this.router.navigate(['project/' + this.project._id + '/knowledge-bases/' + this.selectedNamespace.id], kbNavExtras);
        this.localDbService.setInStorage(`last_kbnamespace-${this.id_project}`, JSON.stringify(this.selectedNamespace))
        this.getChatbotUsingNamespace(this.selectedNamespace.id)
      }

    } else {
      this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespace on init EXIST storedNamespace')
      const storedNamespaceObjct = JSON.parse(storedNamespace)
      this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespace storedNamespaceObjct ', storedNamespaceObjct),


        this.selectedNamespace = namespaces.find((el) => {
          return el.id === storedNamespaceObjct['id'];
        });
      this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespace on init  selectedNamespace (FIND WITH ID GET FROM STORAGE)', this.selectedNamespace)


      if (this.selectedNamespace) {
        this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespace on init  selectedNamespace (FIND WITH ID GET FROM STORAGE) ID', this.selectedNamespace.id)
        this.selectedNamespaceName = this.selectedNamespace.name
        this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespace on init  selectedNamespace (FIND WITH ID GET FROM STORAGE)', this.selectedNamespaceName)
        this.router.navigate(['project/' + this.project._id + '/knowledge-bases/' + this.selectedNamespace.id], kbNavExtras);
        this.getChatbotUsingNamespace(this.selectedNamespace.id)
      } else {
        this.logger.log('[KNOWLEDGE-BASES-COMP] selectLastUsedNamespace on init  selectedNamespace (NOT EXIST BETWEEN THE NASPACES A NASPACE  WITH THE ID GET FROM STORED NAMESPACE)', this.selectedNamespaceName)
        this.selectedNamespace = namespaces.find((el) => {
          return el.default === true
        });
        this.router.navigate(['project/' + this.project._id + '/knowledge-bases/' + this.selectedNamespace.id], kbNavExtras);
        this.getChatbotUsingNamespace(this.selectedNamespace.id)
        if (this.selectedNamespaceName) {
          this.selectedNamespaceName = this.selectedNamespace.name
        }
      }
    }
    if (this.selectedNamespace) {
      this.kbsContentTotalCount = Number(this.selectedNamespace.count) || 0;
    }
    this.paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + "&namespace=" + this.selectedNamespace.id;
    this.getListOfKb(this.paramsDefault, 'selectLastUsedNamespaceAndGetKbList');
    this.applyMs365Return();

    if (deepTab === 'questions' && this.selectedNamespace) {
      this.selectedTab = 'unanswered';
      if (deepQuestionsSub === 'unanswered') {
        this.questionsSubTab = 'unanswered';
        this.loadUnansweredQuestions(0, false);
      } else {
        this.questionsSubTab = 'answered';
        this.loadAnsweredQuestions(0, false);
      }
    }
    this.getAnwseredUnansweredQuestionsForCharts();
  }

  onOpenQuestionConversation(event: { requestId: string; listMode: 'answered' | 'unanswered' }): void {
    if (!event?.requestId || !this.id_project) {
      return;
    }
    const calledby = event.listMode === 'answered' ? '4' : '5';
    const ns = this.selectedNamespace?.id;
    const path = 'project/' + this.id_project + '/wsrequest/' + event.requestId + '/' + calledby + '/messages';
    if (ns) {
      this.router.navigate([path], { queryParams: { kbns: ns } });
    } else {
      this.router.navigate([path]);
    }
  }

  createNewNamespace(namespaceName: string, hybrid: boolean) {
    this.kbService.createNamespace(namespaceName, hybrid).subscribe((namespace: any) => {
      if (namespace) {

        this.logger.log('[KNOWLEDGE-BASES-COMP] - CREATE NEW NAMESPACE', namespace);
        this.selectedNamespace = namespace;
        this.getChatbotUsingNamespace(this.selectedNamespace.id)

        this.selectedNamespaceName = namespace['name']
        // this.router.navigate(['project/' + this.project._id + '/knowledge-bases/' + this.selectedNamespace.id]);

        if (this.selectedTab === 'unanswered') {
          this.switchTab('contents');
        }
        this.router.navigate(
          ['project/' + this.project._id + '/knowledge-bases/' + this.selectedNamespace.id],
          { queryParams: { tab: null, questionsSub: null }, queryParamsHandling: 'merge', replaceUrl: true }
        );

        // this.logger.log('[KNOWLEDGE-BASES-COMP] CREATE NEW NAMESPACE  selectedNamespaceName', this.selectedNamespaceName)
        // this.selectedNamespaceID = namespace['id'];
        // this.logger.log('[KNOWLEDGE-BASES-COMP] CREATE NEW NAMESPACE  selectedNamespaceID', this.selectedNamespaceID)

        // this.selectedNamespaceIsDefault = namespace['default']; 
        // this.logger.log('[KNOWLEDGE-BASES-COMP] CREATE NEW NAMESPACE  selectedNamespaceIsDefault', this.selectedNamespaceIsDefault)

        this.localDbService.setInStorage(`last_kbnamespace-${this.id_project}`, JSON.stringify(namespace))
        this.namespaces.push(namespace)
        this.logger.log('[KNOWLEDGE-BASES-COMP] CREATE NEW NAMESPACE  namespaces', this.namespaces)

        let paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + "&namespace=" + this.selectedNamespace.id;
        this.getListOfKb(paramsDefault, 'createNewNamespace');
      }
    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP] - CREATE NEW NAMESPACE ERROR', error);
      // Credits refusal (403 13010-13013): the interceptor already shows the alert
      if (isCreditsRefusal(error)) { return; }
      this.logger.log("[KNOWLEDGE-BASES-COMP] error.error.error", error.error.error)
      this.logger.log("[KNOWLEDGE-BASES-COMP] error.error.plan_limit", error.error.plan_limit)
      this.logger.log("[KNOWLEDGE-BASES-COMP] prjct_profile_name ", this.prjct_profile_name)
      this.logger.log("[KNOWLEDGE-BASES-COMP] projectProfileData ", this.projectProfileData)
      this.logger.log("[KNOWLEDGE-BASES-COMP] projectProfileData type ", this.projectProfileData.profile_type)

      if (error.error.error === "Maximum number of resources reached for the current plan") {
        this.presentDialogNsLimitReached(this.prjct_profile_name, error.error.plan_limit, this.projectProfileData.profile_type)
      }



    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - CREATE NEW NAMESPACE * COMPLETE *');

      // Build safe message without using translate with parameters (to avoid XSS)
      // const safeNamespaceName = this.sanitizeForNotification(this.selectedNamespace.name);
      // const message = `The Knowledge Base ${safeNamespaceName} has been successfully created`;
      this.notify.showWidgetStyleUpdateNotification(this.translate.instant('TheKBHasBeenSuccessfullyCreated') , 2, 'done');
    });
  }


  presentDialogNsLimitReached(planName, planLimit, planType) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] openDialog presentDialogNsLimitReached planName', planName, ' planLimit ', planLimit, ' planType ', planType)
    const dialogRef = this.dialog.open(ModalNsLimitReachedComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '400px',
      data: {
        planName: planName,
        planLimit: planLimit,
        planType: planType,
        id_project: this.id_project
      },
    });

    dialogRef.afterClosed().subscribe(res => {
      this.logger.log(`[KNOWLEDGE-BASES-COMP] DIALOG NS LIMIT REACHED (AFTER CLOSED):`, res);

    });
  }



  onChangeNamespaceName(event) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] ON CHANGE NAMESPACE NAME  event ', event)
    this.newNamespaceName = event
  }

  updateNamespace(body, calledBy, previedata?: any) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] - UPDATE NAME SPACE calledBy ', calledBy);
    this.logger.log('[KNOWLEDGE-BASES-COMP] - UPDATE NAME SPACE body ', body);
    this.logger.log('[KNOWLEDGE-BASES-COMP] - UPDATE NAME SPACE previedata ', previedata);

    this.kbService.updateNamespace(body, this.selectedNamespace.id).subscribe((namespace: any) => {
      if (namespace) {

        this.logger.log('[KNOWLEDGE-BASES-COMP] - UPDATE NAME SPACE RES', namespace);
        this.selectedNamespace = namespace
        let updatedNameSpaceName = namespace.name
        this.localDbService.setInStorage(`last_kbnamespace-${this.id_project}`, JSON.stringify(namespace))


        // let storedNamespace = this.localDbService.getFromStorage(`last_kbnamespace-${this.id_project}`)
        // if (storedNamespace) {
        //   let storedNamespaceObjct = JSON.parse(storedNamespace)
        //   this.logger.log('[KNOWLEDGE-BASES-COMP] - UPDATE NAME SPACE NAME storedNamespaceObjct', storedNamespaceObjct);
        //   storedNamespaceObjct.name = updatedNameSpaceName
        //   this.localDbService.setInStorage(`last_kbnamespace-${this.id_project}`, JSON.stringify(namespace))

        // }

        this.logger.log('[KNOWLEDGE-BASES-COMP] - UPDATE NAME SPACE > NAMESPACES ', this.namespaces)
        this.logger.log('[KNOWLEDGE-BASES-COMP] - UPDATE NAME SPACE NAMESPACES EL to update  ', this.namespaces[this.newNamespaceNameIndex])
        // let namespaceItemToUpdate  = this.namespaces[this.newNamespaceNameIndex]

        if (calledBy !== 'modal-update-settings' && calledBy !== 'modal-update-settings-and-open-preview') {
          this.namespaces[this.newNamespaceNameIndex]['name'] = updatedNameSpaceName
        }

        // this.logger.log('[KNOWLEDGE-BASES-COMP] CREATE NEW NAMESPACE  selectedNamespaceName', this.selectedNamespaceName)
        // this.selectedNamespaceID = namespace['namespace_id'];
        // this.logger.log('[KNOWLEDGE-BASES-COMP] CREATE NEW NAMESPACE  selectedNamespaceID', this.selectedNamespaceID)

        // this.localDbService.setInStorage('last_kbnamespace', JSON.stringify(namespace))
        // this.namespaces.push(namespace)
        // this.logger.log('[KNOWLEDGE-BASES-COMP] CREATE NEW NAMESPACE  namespaces', this.namespaces)
      }
    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP] - UPDATE NAME SPACE NAME ERROR', error);

    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - UPDATE NAME SPACE NAME * COMPLETE *');
      this.notify.showWidgetStyleUpdateNotification(this.msgNamespaceHasBeenSuccessfullyUpdated, 2, 'done');
      if (calledBy === 'modal-update-settings-and-open-preview') {
        this.onOpenBaseModalPreview(previedata)
      }

    });
  }


  onBlurUpdateNamespaceName(event) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] ON BLUR UPDATE NAMESPACE NAME event ', event)
    this.logger.log('[KNOWLEDGE-BASES-COMP] ON BLUR UPDATE NAMESPACE newNamespaceName ', this.newNamespaceName)
    if (this.newNamespaceName !== undefined && this.namespaceValueOnFocus !== this.newNamespaceName) {
      let body = { name: this.newNamespaceName }
      this.updateNamespace(body, 'onBlur')
    }
    this.namespaceIsEditable = false;
  }

  onFocusNamespaceName(value) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] onFocusNamespaceName ', value)
    this.namespaceValueOnFocus = value
  }

  onPressEnterUpdateNamespaceName(event) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] ON PRESS ENTER UPDATE NAMESPACE NAME event ', event)
    if (event.code === 'Enter' || event.which === 13) {
      if (this.newNamespaceName !== undefined) {
        let body = { name: this.newNamespaceName }
        this.updateNamespace(body, 'onEnterPresses')
      }
      this.namespaceIsEditable = false;
    }
  }

  hasClickedNamespaceName() {
    this.namespaceIsEditable = true
    this.logger.log('[KNOWLEDGE-BASES-COMP] hasClickedNamespaceName namespaceIsEditable', this.namespaceIsEditable)
    setTimeout(() => {
      let namespaceNameInputEl = document.getElementById("namespace-name-input");
      this.logger.log('[KNOWLEDGE-BASES-COMP] hasClickedNamespaceName namespaceNameInputEl', namespaceNameInputEl)

      namespaceNameInputEl.focus()
      this.namespaceValueOnFocus = (<HTMLInputElement>namespaceNameInputEl).value
      this.newNamespaceNameIndex = this.namespaces.findIndex((e) => e.name === this.namespaceValueOnFocus);
      this.logger.log('[KNOWLEDGE-BASES-COMP] hasClickedNamespaceName >>> index <<< in namespaces of namespace name cliked ', this.newNamespaceNameIndex)

      this.logger.log('[KNOWLEDGE-BASES-COMP] hasClickedNamespaceName namespaceNameInputEl value', this.namespaceValueOnFocus)
    }, 100);

  }

  onMouseOver() {
    // this.namespaceIsEditable = true
    this.logger.log('[KNOWLEDGE-BASES-COMP] onMouseOver namespace name namespaceIsEditable', this.namespaceIsEditable)

    let namespaceNameOutputEl = document.getElementById("namespace-name-output");

    if (namespaceNameOutputEl) {
      namespaceNameOutputEl.style.border = '1px solid #d3dbe5'
      this.namespaceNameOutputElWidth = document.getElementById("namespace-name-output").offsetWidth + 'px';
    }
    this.logger.log('[KNOWLEDGE-BASES-COMP] onMouseOver namespace name namespaceNameOutputElWidth', this.namespaceNameOutputElWidth)
  }

  onMouseOut() {
    let namespaceNameOutputEl = document.getElementById("namespace-name-output");
    if (namespaceNameOutputEl) {
      this.logger.log('[KNOWLEDGE-BASES-COMP] onMouseOut namespaceNameOutputEl', namespaceNameOutputEl)
      namespaceNameOutputEl.style.border = '1px solid transparent'
    }
    // this.namespaceIsEditable = false
    // this.logger.log('[KNOWLEDGE-BASES-COMP] onMouseOut namespace name namespaceIsEditable', this.namespaceIsEditable)
    // if (this.namespaceValueOnFocus && this.selectedNamespaceName !== this.namespaceValueOnFocus) {
    //   this.logger.log('[KNOWLEDGE-BASES-COMP] onMouseOut  selectedNamespaceName ', this.selectedNamespaceName, ' namespaceValueOnFocus ', this.namespaceValueOnFocus, ' RUN UPDATE')
    // } else {
    //   this.logger.log('[KNOWLEDGE-BASES-COMP] onMouseOut  selectedNamespaceName ', this.selectedNamespaceName, ' namespaceValueOnFocus ', this.namespaceValueOnFocus, ' NOTHING CHANGE')
    // }

  }

  onSelectNamespace(namespace) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] onSelectNamespace namespace', namespace)

    if (namespace) {
      this.router.navigate(['project/' + this.project._id + '/knowledge-bases/' + namespace.id], this.buildEmbedNavExtras());
      // this.getDeptsByProjectId()
      this.hasChangedNameSpace = true;
      this.selectedNamespace = namespace
      this.selectedNamespaceName = namespace['name']
      this.logger.log('[KNOWLEDGE-BASES-COMP] onSelectNamespace selectedNamespace', this.selectedNamespace)
      this.logger.log('[KNOWLEDGE-BASES-COMP] onSelectNamespace hasChangedNameSpace', this.hasChangedNameSpace)
      // this.selectedNamespaceName = namespace['name']
      this.logger.log('[KNOWLEDGE-BASES-COMP] onSelectNamespace selectedNamespace NAME', this.selectedNamespaceName)
      this.getChatbotUsingNamespace(this.selectedNamespace.id)

      // this.selectedNamespaceID = namespace['id']
      // this.logger.log('[KNOWLEDGE-BASES-COMP] onSelectNamespace selectedNamespaceID', this.selectedNamespaceID)

      // this.selectedNamespaceIsDefault = namespace['default']
      // this.logger.log('[KNOWLEDGE-BASES-COMP] onSelectNamespace selectedNamespaceIsDefault', this.selectedNamespaceIsDefault)

      this.localDbService.setInStorage(`last_kbnamespace-${this.id_project}`, JSON.stringify(namespace))
      this.kbsContentTotalCount = Number(namespace?.count) || 0;
      let paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + "&namespace=" + this.selectedNamespace.id;
      this.getListOfKb(paramsDefault, 'onSelectNamespace');
      if (this.selectedTab === 'unanswered') {
        if (this.questionsSubTab === 'answered') {
          this.loadAnsweredQuestions(0, false);
        } else {
          this.loadUnansweredQuestions(0, false);
        }
      }

      this.getAnwseredUnansweredQuestionsForCharts();
    }
  }

  getChatbotUsingNamespace(selectedNamespaceid: string) {
    if (this.appConfigService.getConfig().uploadEngine === 'firebase') {

      this.UPLOAD_ENGINE_IS_FIREBASE = true;
      const firebase_conf = this.appConfigService.getConfig().firebase;
      this.storageBucket = firebase_conf['storageBucket'];
    } else {
      this.UPLOAD_ENGINE_IS_FIREBASE = false;
      this.baseUrl = this.appConfigService.getConfig().baseImageUrl;
    }

    this.chatbotsUsingNamespace = []
    this.kbService.getChatbotsUsingNamespace(selectedNamespaceid).pipe(
      switchMap((chatbots: any) => {
        this.logger.log('[KNOWLEDGE-BASES-COMP] - GET CHATBOTS USING NAMESPACE chatbots (API stubs)', chatbots);
        if (!Array.isArray(chatbots) || !chatbots.length) {
          this.chatbotsUsingNamespace = undefined;
          return of(null);
        }

        chatbots.forEach(bot => {
          this.logger.log('[KNOWLEDGE-BASES-COMP] - GET FAQKB forEach bot: ', bot)

          let imgUrl = ''
          if (this.UPLOAD_ENGINE_IS_FIREBASE === true) {
            imgUrl = "https://firebasestorage.googleapis.com/v0/b/" + this.storageBucket + "/o/profiles%2F" + bot['_id'] + "%2Fphoto.jpg?alt=media"
          } else {
            imgUrl = this.baseUrl + "files?path=uploads%2Fusers%2F" + bot['_id'] + "%2Fimages%2Fthumbnails_200_200-photo.jpg"
          }
          this.checkImageExists(imgUrl, (existsImage) => {
            if (existsImage == true) {
              this.logger.log('[KNOWLEDGE-BASES-COMP] - IMAGE EXIST X bot', bot);
              bot.hasImage = true;
            }
            else {
              this.logger.log('[KNOWLEDGE-BASES-COMP] - IMAGE NOT EXIST X bot', bot);
              bot.hasImage = false;
            }
          });
        });

        // Wait for project faqKb list so enrich always runs with ds_version available
        return this.ensureProjectFaqKbList().pipe(
          map(() => {
            this.applyChatbotsUsingNamespace(chatbots);
            this.logger.log(
              '[KNOWLEDGE-BASES-COMP] - GET CHATBOTS USING NAMESPACE enriched',
              this.chatbotsUsingNamespace
            );
            return this.chatbotsUsingNamespace;
          })
        );
      }),
      takeUntil(this.unsubscribe$)
    ).subscribe({
      error: (error) => {
        this.logger.error('[KNOWLEDGE-BASES-COMP] - GET CHATBOTS USING NAMESPACE ', error);
      },
      complete: () => {
        this.logger.log('[KNOWLEDGE-BASES-COMP] - GET CHATBOTS USING NAMESPACE * COMPLETE *');
      }
    });
  }

  /** Load/cache full project bots (with ds_version) used to enrich namespace stubs. */
  private ensureProjectFaqKbList(): Observable<any[]> {
    if (Array.isArray(this.projectFaqKbList) && this.projectFaqKbList.length > 0) {
      return of(this.projectFaqKbList);
    }
    return this.faqKbService.getFaqKbByProjectId().pipe(
      map((faqKb: any) => {
        this.projectFaqKbList = Array.isArray(faqKb) ? faqKb : [];
        this.myChatbotOtherCount = this.projectFaqKbList.length;
        return this.projectFaqKbList;
      }),
      catchError((err) => {
        this.logger.error('[KNOWLEDGE-BASES-COMP] ensureProjectFaqKbList error', err);
        this.projectFaqKbList = this.projectFaqKbList || [];
        return of(this.projectFaqKbList);
      })
    );
  }

  /**
   * Namespace chatbot endpoint returns stubs (_id, name). Merge ds_version / createdAt
   * from the project faqKb list so CDS open can pick v2 vs v3 without an extra fetch.
   */
  private enrichNamespaceChatbotsWithProjectFaqKb(chatbots: any[]): any[] {
    if (!Array.isArray(chatbots) || !chatbots.length) {
      return chatbots || [];
    }
    const byId = new Map(
      (this.projectFaqKbList || [])
        .filter((b) => b && b._id)
        .map((b) => [String(b._id), b])
    );
    if (!byId.size) {
      this.logger.log('[KNOWLEDGE-BASES-COMP] enrich skipped: projectFaqKbList empty');
      return chatbots;
    }
    return chatbots.map((bot) => {
      const full = byId.get(String(bot?._id));
      if (!full) {
        return bot;
      }
      const enriched = {
        ...bot,
        createdAt: full.createdAt ?? bot.createdAt,
      };
      // Only attach when present (v2 bots have no key — still correctly open CDS v2)
      if (full.ds_version != null && full.ds_version !== '') {
        enriched.ds_version = full.ds_version;
      }
      return enriched;
    });
  }

  private applyChatbotsUsingNamespace(chatbots: any[]): void {
    this.chatbotsUsingNamespace = this.enrichNamespaceChatbotsWithProjectFaqKb(chatbots);
  }

  private reenrichChatbotsUsingNamespaceFromProjectList(): void {
    if (!Array.isArray(this.chatbotsUsingNamespace) || !this.chatbotsUsingNamespace.length) {
      return;
    }
    this.chatbotsUsingNamespace = this.enrichNamespaceChatbotsWithProjectFaqKb(
      this.chatbotsUsingNamespace
    );
  }

  /** Prefer the project list (has ds_version); fall back to getFaqKbById. */
  private resolveChatbotForCds(chatbot: any, onReady: (bot: any) => void): void {
    if (!chatbot?._id) {
      return;
    }
    const fromProject = (this.projectFaqKbList || []).find((b) => String(b?._id) === String(chatbot._id));
    if (fromProject) {
      onReady(v3AgentOrStub({ ...chatbot, ...fromProject }, chatbot._id));
      return;
    }
    const stub = { createdAt: new Date(), _id: chatbot._id } as any;
    this.faqKbService.getFaqKbById(chatbot._id).subscribe((bot: any) => {
      onReady(v3AgentOrStub(bot, stub._id));
    }, () => {
      onReady(stub);
    });
  }

  checkImageExists(imageUrl, callBack) {
    var imageData = new Image();
    imageData.onload = function () {
      callBack(true);
    };
    imageData.onerror = function () {
      callBack(false);
    };
    imageData.src = imageUrl;
  }

  // isArray(what) {
  //   return Object.prototype.toString.call(what) === '[object Array]';
  // }

  createChatbotfromKbOfficialResponderTemplate() {
    this.logger.log('[KNOWLEDGE-BASES-COMP] createChatbotfromKbOfficialResponderTemplate USER_ROLE', this.USER_ROLE) 
    this.logger.log('[KNOWLEDGE-BASES-COMP] createChatbotfromKbOfficialResponderTemplate myChatbotOtherCount', this.myChatbotOtherCount) 
    if (this.USER_ROLE !== 'agent') {
      if (this.isCreditsMetering || this.chatBotLimit) {
        if (this.isCreditsMetering || this.myChatbotOtherCount < this.chatBotLimit) {
          this.logger.log('[KNOWLEDGE-BASES-COMP] USECASE  chatBotCount < chatBotLimit: RUN FORK')
          this.findKbOfficialResponderAndThenExportToJSON()
        } else if (this.myChatbotOtherCount >= this.chatBotLimit) {
          this.logger.log('[KNOWLEDGE-BASES-COMP] USECASE  chatBotCount >= chatBotLimit DISPLAY MODAL')
          this.presentDialogReachedChatbotLimit()
        }
      } else if (!this.chatBotLimit) {
        this.logger.log('[KNOWLEDGE-BASES-COMP] USECASE  NO chatBotLimit: RUN FORK')
        this.findKbOfficialResponderAndThenExportToJSON()
      }



    } if (this.USER_ROLE === 'agent') {
      this.presentModalOnlyOwnerCanManageChatbot()
    }
  }

  findKbOfficialResponderAndThenExportToJSON() {
    this.esportingKBChatBotTemplate = true
    this.faqKbService.getTemplates().subscribe((certifiedTemplates: any) => {

      if (certifiedTemplates) {

        let kbOfficialResponderTemplate = certifiedTemplates.find(c => {
          if (c.certifiedTags) {
            let officialResponder = c.certifiedTags.find(t => t.name === this.kbOfficialResponderTag)
            return officialResponder
          }
        });
        this.logger.log('[KNOWLEDGE-BASES-COMP] kbOfficialResponderTemplate', kbOfficialResponderTemplate)

        if (kbOfficialResponderTemplate) {
          this.exportKbOfficialResponderToJSON(kbOfficialResponderTemplate._id)
        } else {
          this.logger.log('[KNOWLEDGE-BASES-COMP] Not exist kbOfficialResponderTemplate', kbOfficialResponderTemplate)
          this.esportingKBChatBotTemplate = false;
          this.presentDialogNotExistThekbOfficialResponderTemplate()
        }
      }
    })
  }
  // const exportFaqToJsonBtnEl = <HTMLElement>document.querySelector('.export-chatbot-to-json-btn');
  // exportFaqToJsonBtnEl.blur();
  exportKbOfficialResponderToJSON(kbOfficialResponderTemplate_id) {
    this.faqKbService.exportChatbotToJSON(kbOfficialResponderTemplate_id).subscribe((chatbot: any) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - EXPORT CHATBOT TO JSON - CHATBOT', chatbot)
      this.logger.log('[KNOWLEDGE-BASES-COMP] - EXPORT CHATBOT TO JSON - CHATBOT INTENTS', chatbot.intents)
      chatbot.intents.forEach((intent, index) => {
        this.logger.log('[KNOWLEDGE-BASES-COMP] - EXPORT CHATBOT TO JSON - CHATBOT INTENT > actions', intent.actions)
        const askGPT_Action = intent.actions.find(o => o._tdActionType === "askgptv2")

        if (askGPT_Action) {
          askGPT_Action.namespace = this.selectedNamespace.id
          this.logger.log('[KNOWLEDGE-BASES-COMP] - EXPORT CHATBOT TO JSON - CHATBOT INTENT > actions askGPT_Action', askGPT_Action)
          this.esportingKBChatBotTemplate = false
          this.presentDialogChatbotname(chatbot)
        }
      });

    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP] - EXPORT BOT TO JSON - ERROR', error);
      this.esportingKBChatBotTemplate = false
    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - EXPORT BOT TO JSON - COMPLETE');


    });
  }

  presentDialogChatbotname(chatbot) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] openDialog presentDialogChatbotname chatbot ', chatbot)
    const dialogRef = this.dialog.open(ModalChatbotNameComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '600px',
      data: {
        chatbot: chatbot,
      },
    });

    dialogRef.afterClosed().subscribe(editedChatbot => {
      if (editedChatbot) {
        this.logger.log(`[KNOWLEDGE-BASES-COMP] DIALOG CHATBOT NAME editedChatbot:`, editedChatbot);
        this.importChatbotFromJSON(editedChatbot)
      }
    });
  }

  importChatbotFromJSON(editedChatbot) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] - IMPORT CHATBOT FROM JSON editedChatbot ', editedChatbot)
    this.faqService.importChatbotFromJSONFromScratch(editedChatbot).subscribe((faqkb: any) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - IMPORT CHATBOT FROM JSON - ', faqkb)
      if (faqkb) {
        this.getChatbotUsingNamespace(this.selectedNamespace.id)

        this.getDeptsByProjectId(faqkb)
        // goToCDSVersion(this.router, faqkb, this.project._id, this.appConfigService.getConfig().cdsBaseUrl)

      }

    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP] -  IMPORT CHATBOT FROM JSON- ERROR', error);
    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - IMPORT CHATBOT FROM JSON - COMPLETE');

      // this.presentDialogChatbotSuccessfullyCreated()

    });
  }




  getDeptsByProjectId(faqkb?: string) {
    this.departmentService.getDeptsByProjectId().subscribe((departments: any) => {

      this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DEPTS RES ', departments);

      if (departments) {
        const depts_length = departments.length
        this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DEPTS LENGHT ', depts_length);

        if (depts_length === 1) {
          // this.DISPLAY_SELECT_DEPTS_WITHOUT_BOT = false
          this.dept_id = departments[0]['_id']

          this.logger.log('[KNOWLEDGE-BASES-COMP] ---> USECASE DEPTS LENGHT = 1 - DEFAULT DEPT HAS BOT ', departments[0].hasBot);
          this.logger.log('[KNOWLEDGE-BASES-COMP] ---> USECASE DEPTS LENGHT = 1 - DEFAULT DEPT HAS BOT ', departments[0]);
          if (departments[0].hasBot === true) {
            this.presentDialogChatbotSuccessfullyCreated()

            this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DEFAULT DEPT HAS BOT ');
            // this.DISPLAY_BTN_ACTIVATE_BOT_FOR_NEW_CONV = false;
            // this.PRESENTS_MODAL_ATTACH_BOT_TO_DEPT = false

            // this.logger.log('Bot Create --->  DEFAULT DEPT HAS BOT DISPLAY_BTN_ACTIVATE_BOT_FOR_NEW_CONV ', this.DISPLAY_BTN_ACTIVATE_BOT_FOR_NEW_CONV);
            // this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DEFAULT DEPT HAS BOT PRESENTS_MODAL_ATTACH_BOT_TO_DEPT ', this.PRESENTS_MODAL_ATTACH_BOT_TO_DEPT);
          } else {
            this.logger.log('[KNOWLEDGE-BASES-COMP] ---> USECASE DEPTS LENGHT = 1 DEFAULT DEPT NOT HAS BOT ', departments[0]);
            this.logger.log('[KNOWLEDGE-BASES-COMP] ---> USECASE DEPTS LENGHT = 1 DEFAULT DEPT NOT HAS BOT ', departments[0].hasBot);
            this.hookBotToDept(departments[0]._id, faqkb, 'hookToDefaultDept');
            this.presentDialogChatbotSuccessfullyCreated()


            // this.DISPLAY_BTN_ACTIVATE_BOT_FOR_NEW_CONV = true;
            // this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DEFAULT DEPT botType selected ', this.botType);
            // if (this.botType !== 'identity') {
            // this.PRESENTS_MODAL_ATTACH_BOT_TO_DEPT = true;
          }

          // this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DEFAULT DEPT HAS BOT PRESENTS_MODAL_ATTACH_BOT_TO_DEPT ', this.PRESENTS_MODAL_ATTACH_BOT_TO_DEPT);
        } else if (depts_length > 1) {
          this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DEPTS LENGHT  USECASE DEPTS LENGHT > 1', depts_length);

          // this.DISPLAY_SELECT_DEPTS_WITHOUT_BOT = true;
          departments.forEach(dept => {

            if (dept.hasBot === true) {
              this.logger.log('[KNOWLEDGE-BASES-COMP] ---> USECASE DEPTS LENGHT > 1  DEPT HAS BOT ');

              // this.logger.log('[BOT-CREATE] --->  DEPT HAS BOT PRESENTS_MODAL_ATTACH_BOT_TO_DEPT ', this.PRESENTS_MODAL_ATTACH_BOT_TO_DEPT);
            } else {
              this.logger.log('[KNOWLEDGE-BASES-COMP] ---> USECASE DEPTS LENGHT > 1  DEPT NOT HAS BOT ');
              // this.logger.log('[BOT-CREATE] --->  DEPT botType selected ', this.botType);
              // if (this.botType !== 'identity') {
              //   this.PRESENTS_MODAL_ATTACH_BOT_TO_DEPT = true;
              // }
              // this.logger.log('[BOT-CREATE] --->  DEPT HAS BOT PRESENTS_MODAL_ATTACH_BOT_TO_DEPT ', this.PRESENTS_MODAL_ATTACH_BOT_TO_DEPT);

              this.depts_without_bot_array.push({ id: dept._id, name: dept.name })
              this.logger.log('[KNOWLEDGE-BASES-COMP] ---> USECASE DEPTS LENGHT > 1  DEPT NOT HAS BOT  depts_without_bot_array ', this.depts_without_bot_array);

              if (!this.dialogRefHookBoot) {
                // this.openDialogHookBot(this.depts_without_bot_array, faqkb)
                this.presentDialogChatbotSuccessfullyCreatedTheHookBot(this.depts_without_bot_array, faqkb)
              }
            }
          });
        }
      }
    }, error => {

      this.logger.error('[KNOWLEDGE-BASES-COMP] --->  DEPTS RES - ERROR', error);
    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DEPTS RES - COMPLETE')

    });

  }

  presentDialogExportContents() {
    Swal.fire({
      title: this.translate.instant('Warning'),
      text: this.translate.instant('KbPage.OnlyUrlTextFaqWillBeExported'),
      icon: "info",
      showCloseButton: false,
      showCancelButton: true,
      showConfirmButton: true,
      showDenyButton: false,
      confirmButtonText: this.translate.instant('Ok'),
      cancelButtonText: this.translate.instant('Cancel'),
      focusConfirm: false,
      reverseButtons: true,
    })
      .then((result) => {
        if (result.isConfirmed) {
          this.kbService.exportContents(this.selectedNamespace.id).subscribe((res: any) => {

            this.logger.log('[KNOWLEDGE-BASES-COMP] EXPORT  - RES', res);

            if (res) {
              this.downloadObjectAsJson(res, this.selectedNamespace.name + ' contents')
            }
          }, (error) => {
            Swal.fire({
              title: this.translate.instant('Oops') + '!',
              text: this.translate.instant('HoursPage.ErrorOccurred'),
              icon: "error",
              showCloseButton: false,
              showCancelButton: false,
              confirmButtonText: this.translate.instant('Ok'),
              // confirmButtonColor: "var(--primary-btn-background)",
            });
            this.logger.error('[KNOWLEDGE-BASES-COMP] EXPORT  ERROR ', error);
          }, () => {
            this.logger.log('[KNOWLEDGE-BASES-COMP] EXPORT * COMPLETE *');



            Swal.fire({
              title: this.translate.instant('Done') + "!",
              text: this.translate.instant('KbPage.TheContentsHaveBeenSuccessfullyExported'),
              icon: "success",
              showCloseButton: false,
              showCancelButton: false,
              // confirmButtonColor: "var(--primary-btn-background)",
              confirmButtonText: this.translate.instant('Ok'),
            }).then((okpressed) => {

            });
          });
        } else {
          this.logger.log('[KNOWLEDGE-BASES-COMP] EXPORT (else)')
        }
      });
  }

  downloadObjectAsJson(exportObj, exportName) {
    var dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportObj));
    var downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", exportName + ".json");
    document.body.appendChild(downloadAnchorNode); // required for firefox
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  }

  presentDialogImportContents() {
  Swal.fire({
    title: this.translate.instant('Warning'),
    html: `
      <p>${this.translate.instant('KbPage.ImportWillDeleteAllContents')}</p>
      <input type="file" id="hiddenFileInput" accept=".json" style="display: none;" />
    `,
    icon: "info",
    showCancelButton: true,
    showConfirmButton: true,
    confirmButtonText: this.translate.instant('FaqPage.ChooseFile'),
    cancelButtonText: this.translate.instant('Cancel'),
    reverseButtons: true,
    didOpen: () => {
      const confirmBtn = Swal.getConfirmButton();
      const fileInput = document.getElementById('hiddenFileInput') as HTMLInputElement;

      // Replace file input to remove old event listeners
      const newFileInput = fileInput.cloneNode(true) as HTMLInputElement;
      fileInput.parentNode?.replaceChild(newFileInput, fileInput);

      confirmBtn.addEventListener('click', () => {
        newFileInput.click();
      });

      newFileInput.addEventListener('change', () => {
        const file = newFileInput.files?.[0];
        if (!file) return;

        if (file.type !== "application/json" && !file.name.endsWith('.json')) {
          Swal.fire({
            icon: 'error',
            title: this.translate.instant('InvalidJSON'),
            text: this.translate.instant('SorryFileTypeNotSupported')
          });
          return;
        }

        const reader = new FileReader();
        reader.onload = () => {
          const jsonText = reader.result as string;

          if (containsXSS(jsonText)) {
            Swal.fire({
              icon: 'error',
              title: this.translate.instant('InvalidJSON'),
              text: this.translate.instant('UploadedFileMayContainsDangerousCode'),
            });
            return;
          }

          try {
            JSON.parse(jsonText);
          } catch (error) {
            Swal.fire({
              icon: 'error',
              title: this.translate.instant('InvalidJSON'),
              text: this.translate.instant('TheSelectedFileDoesNotContainValidJSON'),
            });
            return;
          }

          const formData = new FormData();
          formData.append('uploadFile', file, file.name);

          // Show loading modal while importing
          Swal.fire({
            title: this.translate.instant('KbPage.Importing'),
            text: this.translate.instant('KbPage.ImportingDataPleaseWait'),
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => {
              Swal.showLoading();
            }
          });

          this.kbService.importContents(formData, this.selectedNamespace.id).subscribe({
            next: (res) => {
              this.logger.log('[KB IMPORT] Response:', res);
            },
            error: (error) => {
              // Credits refusal (403 13010-13013): the interceptor shows its alert in place of the loading one.
              // Close the loading modal only if it is still in view (the refusal alert was skipped as a duplicate).
              if (isCreditsRefusal(error)) {
                if (Swal.isLoading()) { Swal.close(); }
                this.logger.error('[KB IMPORT ERROR]', error);
                return;
              }
              let errorMessage = ""
              if (error && error.error && error.error.error === 'Cannot exceed the number of resources in the current plan') {
                // this.logger.log('[KB IMPORT] error.error.error :', error.error.error);
                // this.logger.log('[KB IMPORT] error.error.plan_limit :', error.error.plan_limit);
                const planLimit = error.error.plan_limit;
                errorMessage = this.translate.instant('KbPage.CannotExceedTheNumberOfResourcesInTheCurrentPlan', { plan_limit: planLimit })
              } else {
                errorMessage = this.translate.instant('HoursPage.ErrorOccurred')
              }
              Swal.close();
              Swal.fire({
                title: this.translate.instant('Oops') + '!',
                text: errorMessage, // this.translate.instant('HoursPage.ErrorOccurred'),
                icon: "error",
                confirmButtonText: this.translate.instant('Ok')
              });
              this.logger.error('[KB IMPORT ERROR]', error);
            },
            complete: () => {
              Swal.close();
              this.logger.log('[KB IMPORT] * COMPLETE *');
              this.afterKbContentsImportSuccess();

              const paramsDefault = `?limit=${KB_DEFAULT_PARAMS.LIMIT}&page=${KB_DEFAULT_PARAMS.NUMBER_PAGE}&sortField=${KB_DEFAULT_PARAMS.SORT_FIELD}&direction=${KB_DEFAULT_PARAMS.DIRECTION}&namespace=${this.selectedNamespace.id}`;
              this.getListOfKb(paramsDefault, 'onImportJSON');

              Swal.fire({
                title: this.translate.instant('Done') + "!",
                text: this.translate.instant('KbPage.TheContentsHaveBeenSuccessfullyImported'),
                icon: "success",
                confirmButtonText: this.translate.instant('Ok')
              });
            }
          });
        };

        reader.readAsText(file);
      });
    }
  });
}


_presentDialogImportContents() {
  Swal.fire({
    title: this.translate.instant('Warning'),
    html: `
      <p>${this.translate.instant('KbPage.ImportWillDeleteAllContents')}</p>
      <input type="file" id="hiddenFileInput" accept=".json" style="display: none;" />
    `,
    icon: "info",
    showCancelButton: true,
    showConfirmButton: true,
    confirmButtonText: this.translate.instant('FaqPage.ChooseFile'),
    cancelButtonText: this.translate.instant('Cancel'),
    reverseButtons: true,
    didOpen: () => {
      
      const confirmBtn = Swal.getConfirmButton();
      const fileInput = document.getElementById('hiddenFileInput') as HTMLInputElement;

      // Clear previous event listeners to prevent duplicate handlers
      const newFileInput = fileInput.cloneNode(true) as HTMLInputElement;
      fileInput.parentNode?.replaceChild(newFileInput, fileInput);

      confirmBtn.addEventListener('click', () => {
        newFileInput.click();
      });

      newFileInput.addEventListener('change', () => {
        const file = newFileInput.files?.[0];
        if (!file) return;

        if (file.type !== "application/json" && !file.name.endsWith('.json')) {
          Swal.fire({
            icon: 'error',
            title: this.translate.instant('InvalidJSON'),
            text: this.translate.instant('SorryFileTypeNotSupported')
          });
          return;
        }

        const reader = new FileReader();
        reader.onload = () => {
          const jsonText = reader.result as string;

          if (containsXSS(jsonText)) {
            Swal.fire({
              icon: 'error',
              title: this.translate.instant('InvalidJSON'),
              text: this.translate.instant('UploadedFileMayContainsDangerousCode'),
            });
            return;
          }

          try {
            const jsonData = JSON.parse(jsonText);
            this.logger.log('Parsed JSON:', jsonData);
          } catch (error) {
            Swal.fire({
              icon: 'error',
              title: this.translate.instant('InvalidJSON'),
              text: this.translate.instant('TheSelectedFileDoesNotContainValidJSON'),
            });
            return;
          }

          const formData = new FormData();
          formData.append('uploadFile', file, file.name);

          this.kbService.importContents(formData, this.selectedNamespace.id).subscribe({
            next: (res) => {
              this.logger.log('[KB IMPORT] Response:', res);
            },
            error: (error) => {
              this.logger.error('[KB IMPORT ERROR]', error);
              // Credits refusal (403 13010-13013): the interceptor already shows the alert
              if (isCreditsRefusal(error)) { return; }
              Swal.fire({
                title: this.translate.instant('Oops') + '!',
                text: this.translate.instant('HoursPage.ErrorOccurred'),
                icon: "error",
                confirmButtonText: this.translate.instant('Ok')
              });
            },
            complete: () => {
              this.logger.log('[KB IMPORT] * COMPLETE *');
              this.afterKbContentsImportSuccess();
              const paramsDefault = `?limit=${KB_DEFAULT_PARAMS.LIMIT}&page=${KB_DEFAULT_PARAMS.NUMBER_PAGE}&sortField=${KB_DEFAULT_PARAMS.SORT_FIELD}&direction=${KB_DEFAULT_PARAMS.DIRECTION}&namespace=${this.selectedNamespace.id}`;
              this.getListOfKb(paramsDefault, 'onImportJSON');

              Swal.fire({
                title: this.translate.instant('Done') + "!",
                text: this.translate.instant('KbPage.TheContentsHaveBeenSuccessfullyImported'),
                icon: "success",
                confirmButtonText: this.translate.instant('Ok')
              });
            }
          });
        };

        reader.readAsText(file);
      });
    }
  });
}



  __presentDialogImportContents() {
    Swal.fire({
      title: this.translate.instant('Warning'),
      // text: this.translate.instant('KbPage.ImportWillDeleteAllContents'),
      html: `
      <p> ${this.translate.instant('KbPage.ImportWillDeleteAllContents')}  <p> 
      <input type="file" id="hiddenFileInput" accept=".json" style="display: none;" />`,
      icon: "info",
      showCloseButton: false,
      showCancelButton: true,
      showConfirmButton: true,
      showDenyButton: false,
      confirmButtonText: this.translate.instant('FaqPage.ChooseFile'),
      cancelButtonText: this.translate.instant('Cancel'),
      focusConfirm: false,
      reverseButtons: true,
      // input: 'file',
      // inputAttributes: {
      //   accept: '.json', // allowed file types
      //   'aria-label': 'Upload your file'
      // },
      didOpen: () => {
        const confirmBtn = Swal.getConfirmButton();
        const fileInput = document.getElementById('hiddenFileInput') as HTMLInputElement;

        confirmBtn.addEventListener('click', () => {
          fileInput.click();
        });

        fileInput.addEventListener('change', () => {
          const file = fileInput.files?.[0];
          this.logger.log('[KNOWLEDGE-BASES-COMP] IMPORT  - RES', file);

          const reader = new FileReader();

          reader.onload = () => {
            const jsonString = JSON.stringify(reader.result as string)
            this.logger.log('jsonString :', jsonString);
            try {
              const jsonData = JSON.parse(reader.result as string);
              this.logger.log('Parsed JSON:', jsonData);
              // Handle JSON data here
              // Swal.fire({
              //   icon: 'success',
              //   title: 'Import successful',
              //   text: `Imported: ${file.name}`
              // });
            } catch (error) {
              Swal.fire({
                icon: 'error',
                title: this.translate.instant('InvalidJSON'),
                text: this.translate.instant('TheSelectedFileDoesNotContainValidJSON'),
              });
              return;
            }

            if (containsXSS(jsonString)) {
              Swal.fire({
                icon: 'error',
                title: this.translate.instant('InvalidJSON'),
                text: this.translate.instant('UploadedFileMayContainsDangerousCode'),
              });
              return;
            }
          };
          reader.readAsText(file);


          if (!file) return;

          if (file.type !== "application/json" && !file.name.endsWith('.json')) {
            Swal.fire({
              icon: 'error',
              title: this.translate.instant('InvalidJSON'),
              text: this.translate.instant('SorryFileTypeNotSupported')
            });
            return;
          }

          const formData = new FormData();
          formData.append('uploadFile', file, file.name); // Backend should accept 'file' field

          this.kbService.importContents(formData, this.selectedNamespace.id).subscribe((res: any) => {
            this.logger.log('[KNOWLEDGE-BASES-COMP] IMPORT  - RES', res);
          }, (error) => {
            this.logger.error('[KNOWLEDGE-BASES-COMP] IMPORT  ERROR ', error);
            // Credits refusal (403 13010-13013): the interceptor already shows the alert
            if (isCreditsRefusal(error)) { return; }
            Swal.fire({
              title: this.translate.instant('Oops') + '!',
              text: this.translate.instant('HoursPage.ErrorOccurred'),
              icon: "error",
              showCloseButton: false,
              showCancelButton: false,
              confirmButtonText: this.translate.instant('Ok'),
              // confirmButtonColor: "var(--primary-btn-background)",
            });
          }, () => {
            this.logger.log('[KNOWLEDGE-BASES-COMP]  * COMPLETE *');
            this.afterKbContentsImportSuccess();
            let paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + "&namespace=" + this.selectedNamespace.id;
            this.getListOfKb(paramsDefault, 'onImportJSON');
            Swal.fire({
              title: this.translate.instant('Done') + "!",
              text: this.translate.instant('KbPage.TheContentsHaveBeenSuccessfullyImported'),
              icon: "success",
              showCloseButton: false,
              showCancelButton: false,
              // confirmButtonColor: "var(--primary-btn-background)",
              confirmButtonText: this.translate.instant('Ok'),


            }).then((okpressed) => {

            });
          });
        });
      }

    })

  }


  presentDialogChatbotSuccessfullyCreated() {
    this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DIALOG CHATBOT CREATED depts_without_bot_array 1', this.depts_without_bot_array);

    Swal.fire({
      // title: this.translate.instant('Success'),
      // text: this.translate.instant('ChatbotSuccessfullyCreated'),
      title: this.translate.instant('AIAgentSuccessfullyCreated'),
      text: this.translate.instant('NowItIsTimeToAddContent') + ' !',
      icon: "success",
      showCloseButton: false,
      showCancelButton: false,
      confirmButtonText: this.translate.instant('Ok'),
      // confirmButtonColor: "var(--blue-light)",
      focusConfirm: true,
      // reverseButtons: true,
      // buttons: [null, this.cancel],
      // dangerMode: false
    })
    // }

  }

  presentDialogNotExistThekbOfficialResponderTemplate() {
    Swal.fire({
      // title: this.translate.instant('Success'),
      // text: this.translate.instant('ChatbotSuccessfullyCreated'),
      title: this.translate.instant('ItIsNotPossibleToCreateTheChatbot'), //"It is not possible to create the chatbot",
      text: this.translate.instant('YourProjectIsMissingTheTemplateNeededToCreateTheChatbot') + ' !',
      icon: "error",
      showCloseButton: false,
      showCancelButton: false,
      confirmButtonText: this.translate.instant('Ok'),
      // confirmButtonColor: "var(--blue-light)",
      focusConfirm: true,
      // reverseButtons: true,
      // buttons: [null, this.cancel],
      // dangerMode: false
    })
    // }

  }


  presentDialogChatbotSuccessfullyCreatedTheHookBot(depts_without_bot_array, faqkb) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DIALOG CHATBOT CREATED depts_without_bot_array 1', this.depts_without_bot_array);

    Swal.fire({
      // title: this.translate.instant('Success'),
      // text: this.translate.instant('ChatbotSuccessfullyCreated'),
      title: this.translate.instant('AI Agent Successfully Created'),
      text: this.translate.instant('NowItIsTimeToAddContent') + ' !',
      icon: "success",
      showCloseButton: false,
      showCancelButton: false,
      confirmButtonText: this.translate.instant('BotsPage.Continue') + ' ' + '<i class="fa fa-arrow-right">',
      // cancelButtonText: this.cancel,
      // confirmButtonColor: "var(--blue-light)",
      reverseButtons: true,
      // dangerMode: false
    }).then((result: any) => {

      if (result.isConfirmed) {

        this.logger.log('[KNOWLEDGE-BASES-COMP] --->  DIALOG CHATBOT CREATED result ', result);

        this.openDialogHookBot(depts_without_bot_array, faqkb)
      }
    })
  }



  openDialogHookBot(deptsWithoutBotArray, faqkb) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] -------> OPEN DIALOG HOOK BOT !!!!')
    this.dialogRefHookBoot = this.dialog.open(ModalHookBotComponent, {
      width: '700px',
      data: {
        deptsWithoutBotArray: deptsWithoutBotArray,
        chatbot: faqkb
      },
    })
    this.dialogRefHookBoot.afterClosed().subscribe(result => {
      this.dialogRefHookBoot = null;
      this.logger.log(`[KNOWLEDGE-BASES-COMP] DIALOG HOOK BOT after closed result:`, result);
      // this.logger.log(`[KNOWLEDGE-BASES-COMP] DIALOG HOOK BOT after closed getState:`,  dialogRef.getState());
      // dialogRef.getState()
      if (result && result.deptId && result.botId) {
        this.hookBotToDept(result.deptId, result.botId)
      }
    });
  }


  hookBotToDept(deptId, botId, hookToDefaultDept?: string) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] Bot Create - UPDATE EXISTING DEPT WITH SELECED BOT > hookToDefaultDept ', hookToDefaultDept);
    this.logger.log('[KNOWLEDGE-BASES-COMP] Bot Create - UPDATE EXISTING DEPT WITH SELECED BOT > deptId ', deptId, 'botId', botId);
    this.departmentService.updateExistingDeptWithSelectedBot(deptId, botId).subscribe((res) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] Bot Create - UPDATE EXISTING DEPT WITH SELECED BOT - RES ', res);

    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP] Bot Create - UPDATE EXISTING DEPT WITH SELECED BOT - ERROR ', error);

      // this.HAS_COMPLETED_HOOK_BOOT_TO_DEPT = true
      // this.HAS_COMPLETED_HOOK_BOOT_TO_DEPT_ERROR = true;

      // this.logger.error('[KNOWLEDGE-BASES-COMP] Bot Create - UPDATE EXISTING DEPT WITH SELECED BOT - ERROR - HAS_COMPLETED_HOOK_BOOT_TO_DEPT', this.HAS_COMPLETED_HOOK_BOOT_TO_DEPT);
    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] Bot Create - UPDATE EXISTING DEPT WITH SELECED BOT - COMPLETE ');
      if (hookToDefaultDept === undefined) {
        this.notify.showWidgetStyleUpdateNotification(this.translate.instant('BotSuccessfullyActivated'), 2, 'done');
      }
      // this.HAS_COMPLETED_HOOK_BOOT_TO_DEPT = true
      // this.HAS_COMPLETED_HOOK_BOOT_TO_DEPT_SUCCESS = true;
      // this.logger.log('[BOT-CREATE] Bot Create - UPDATE EXISTING DEPT WITH SELECED BOT - COMPLETE - HAS_COMPLETED_HOOK_BOOT_TO_DEPT', this.HAS_COMPLETED_HOOK_BOOT_TO_DEPT);
    });
  }


  isV3Chatbot(chatbot: any): boolean {
    return isV3Chatbot(chatbot);
  }

  goToBotDetails() {
    // this.router.navigate(['project/' + this.projectId + '/cds/', this.botid, 'intent', '0'])
    // Only the agent id is at hand here: the server's copy carries the version label
    // (ds_version), and the editor follows it. If the lookup fails, open with the stub.
    const stub = { createdAt: new Date(), _id: this.botid } as any;
    this.faqKbService.getFaqKbById(this.botid).subscribe((bot: any) => {
      openChatbotEditor(this.router, v3AgentOrStub(bot, stub._id), this.project._id, this.appConfigService.getConfig());
    }, () => {
      openChatbotEditor(this.router, stub, this.project._id, this.appConfigService.getConfig());
    });
  }

  presentDialogReachedChatbotLimit() {
    this.logger.log('[KNOWLEDGE-BASES-COMP] openDialog presentDialogReachedChatbotLimit prjct_profile_name ', this.prjct_profile_name)
    const dialogRef = this.dialog.open(ChatbotModalComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      data: {
        projectProfile: this.prjct_profile_name,
        subscriptionIsActive: this.subscription_is_active,
        prjctProfileType: this.prjct_profile_type,
        trialExpired: this.trial_expired,
        chatBotLimit: this.chatBotLimit
      },
    });

    dialogRef.afterClosed().subscribe(result => {
      this.logger.log(`[KNOWLEDGE-BASES-COMP] Dialog result: ${result}`);
    });
  }

  presentModalOnlyOwnerCanManageChatbot() {
    this.notify.presentModalAgentCannotManageChatbot(this.translate.instant('AgentsCannotManageChatbots'), this.learnMoreAboutDefaultRoles)
  }

  presentDialogGoToCDS(chatbot) {
    if(!this.PERMISSION_TO_EDIT_FLOWS) {
      this.notify.presentDialogNoPermissionToPermomfAction()
      return;
    }

    this.logger.log('[KNOWLEDGE-BASES-COMP] -------> OPEN DIALOG GO TO CDS !!!!')
    const dialogRef = this.dialog.open(ModalConfirmGotoCdsComponent, {
      width: '700px',
      data: {
        chatbot: chatbot
      },
    })
    dialogRef.afterClosed().subscribe(result => {

      this.logger.log(`[KNOWLEDGE-BASES-COMP] DIALOG GO TO CDS after closed result:`, result);

      //   if (result && result.chatbot) {

      //     let faqkb = {
      //       createdAt: new Date(),
      //       _id: chatbot._id
      //     }
      //     goToCDSVersion(this.router, faqkb, this.project._id, this.appConfigService.getConfig().cdsBaseUrl)

      //   }

      if (result && result.chatbot && result.redirectTo === "block") {
        const config = this.appConfigService.getConfig();
        this.resolveChatbotForCds(result.chatbot, (bot) => {
          openChatbotEditor(this.router, bot, this.project._id, config);
        });
      } else if (result && result.chatbot && result.redirectTo === "settings") {
        const config = this.appConfigService.getConfig();
        this.resolveChatbotForCds(result.chatbot, (bot) => {
          goToCDSSettings(this.router, bot, this.project._id, config.cdsBaseUrl, config.cdsV3BaseUrl);
        });
      }


    });

    // ModalConfirmGotoCdsComponent
    // this.logger.error('[KNOWLEDGE-BASES-COMP] - GO TO CHATBOT DETAILS > chatbot', chatbot);
    // let faqkb = {
    //   createdAt: new Date(),
    //   _id: chatbot._id
    // }
    // goToCDSVersion(this.router, faqkb, this.project._id, this.appConfigService.getConfig().cdsBaseUrl)
  }


  // ------------------------------------------------------------------------
  // @ Modals Windows
  // ------------------------------------------------------------------------
  presentModalAddNewNamespace() {
    this.logger.log('[KNOWLEDGE-BASES-COMP] - presentModalAddNewNamespace ');

    const dialogRef = this.dialog.open(ModalAddNamespaceComponent, {
      width: '600px',
      data: {
        hybridIsVisible: this.hybridIsVisible,
        pay: this.payIsVisible,
        hybridActive: this.isActiveHybrid,
        projectId: this.id_project,
        projectName: this.project_name,
      },
    })
    dialogRef.afterClosed().subscribe(result => {
      this.logger.log(`[KNOWLEDGE-BASES-COMP] Dialog result:`, result);

      if (result && result.namespaceName) {

        const namespaceName = result.namespaceName;
        const hybrid = result.hybrid || false;

        this.createNewNamespace(namespaceName, hybrid)
      }
    });
  }

  onOpenBaseModalPreview(previedata?: any) {
    // this.baseModalPreview = true;
    const dialogRef = this.dialog.open(ModalPreviewKnowledgeBaseComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      disableClose: true,
      width: '400px',
      id: 'kb-test',
      autoFocus: false,
      position: { top: '60px' },
      data: {
        selectedNamespace: this.selectedNamespace,
        askBody: previedata
      },
    });
    dialogRef.backdropClick().subscribe((event) => {
      this.logger.log('Modal preview Backdrop clicked', event);
      this.hasClickedPreviewModalBackdrop = true
      const customevent = new CustomEvent("on-backdrop-clicked", { detail: this.hasClickedPreviewModalBackdrop });
      document.dispatchEvent(customevent);
    });
    dialogRef.afterClosed().subscribe(result => {
      this.logger.log('[ModalPreview] Dialog AFTER CLOSED result : ', result);
      if (result === undefined) {
        this.kbService.modalPreviewKbHasBeenClosed()
      }

      if (result) {
        if (result.action === 'open-settings-modal' && result.data) {
          this.onOpenBaseModalPreviewSettings(result.data)
        } else if (result.action === 'open-settings-modal' && !result.data) {
          this.onOpenBaseModalPreviewSettings()
        }
      }

    });
  }

  onOpenBaseModalPreviewSettings(previedata?: any) {
    // this.baseModalPreviewSettings = true;
    //#191d2285;
    const dialogRef = this.dialog.open(ModalPreviewSettingsComponent, {
      // backdropClass: 'cdk-overlay-transparent-backdrop',
      backdropClass: 'overlay-backdrop',
      hasBackdrop: true,
      disableClose: true,
      width: '360px',
      autoFocus: false,
      position: { top: '60px' },
      data: {
        selectedNamespace: this.selectedNamespace,
        pineconeReranking: this.pineconeReranking
      },
    });
    dialogRef.backdropClick().subscribe((event) => {
      this.logger.log('AI model Backdrop clicked', event);
      this.hasClickedAiSettingsModalBackdrop = true
      const customevent = new CustomEvent("on-backdrop-clicked", { detail: this.hasClickedAiSettingsModalBackdrop });
      document.dispatchEvent(customevent);
    });
    dialogRef.afterClosed().subscribe(result => {
      this.logger.log('[ModalPreviewSettings] Dialog after closed result: ', result);
      if (result && result.action) {
        this.logger.log('[ModalPreviewSettings] Dialog after closed action 1', result.action)
        this.logger.log('[ModalPreviewSettings] Dialog after closed action 2', result.action)
        this.logger.log('[ModalPreviewSettings] Dialog after closed selectedNamespace ', result.selectedNamespace)

        if (result.action === "update") {
          let body = { preview_settings: result.selectedNamespace.preview_settings }
          this.logger.log('[ModalPreviewSettings] update body ', body)
          this.updateNamespace(body, 'modal-update-settings')
        }

        if (result.action === "update-and-open-preview") {
          this.logger.log('[ModalPreviewSettings] Dialog after closed HRE YES ', result.selectedNamespace)
          let body = { preview_settings: result.selectedNamespace.preview_settings }
          this.logger.log('[ModalPreviewSettings] update-and-open-preview body ', body)
          if (previedata) {
            this.updateNamespace(body, 'modal-update-settings-and-open-preview', previedata)
          } else {
            this.updateNamespace(body, 'modal-update-settings-and-open-preview')
          }
        }



      } else {
        this.logger.log('[ModalPreviewSettings] Dialog after closed result ', result)
      }
    });
  }

  get isDeleteNamespaceDisabled(): boolean {
    if (!this.PERMISSION_TO_DELETE) {
      return true;
    }
    return this.selectedNamespace?.default === true
      && (Number(this.kbsContentTotalCount) || 0) === 0;
  }

  onOpenDeleteNamespaceModal() {
    if(!this.PERMISSION_TO_DELETE) {
      this.notify.presentDialogNoPermissionToPermomfAction();
      return;
    }
    this.logger.log("onOpenDeleteNamespaceModal called....")
    if (this.selectedNamespace.default && (Number(this.kbsContentTotalCount) || 0) === 0) {
      this.presentModalDefautNamespaceCannotBeDeleted()
    } else {
      // this.showDeleteNamespaceModal = true;
      this.presentDeleteNamespaceModal()
    }
  }

  presentDeleteNamespaceModal() {
    const dialogRef = this.dialog.open(ModalDeleteNamespaceComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '600px',
      data: {
        namespaces: this.namespaces,
        selectedNamespace: this.selectedNamespace,
        kbsList: this.kbsList,
      },
    });
    dialogRef.afterClosed().subscribe(result => {
      this.logger.log('[ModalDeleteNamespace] Dialog result: ', result);
      if (result) {

        this.onDeleteNamespace(result.deleteAlsoNamespace, result.nameSpaceIdex)
      }
    });
  }

  onOpenBaseModalDetail(kb, type) {
    // this.kbid_selected = kb;
    this.logger.log('onOpenBaseModalDetail:: ', kb);
    // this.baseModalDetail = true;

    const dialogRef = this.dialog.open(ModalDetailKnowledgeBaseComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '500px',
      autoFocus: false,
      position: { top: '60px' },
      data: {
        kb: kb,
        refreshRateIsEnabled: this.refreshRateIsEnabled,
        isAvailableRefreshRateFeature: this.isAvailableRefreshRateFeature,
        payIsVisible: this.payIsVisible
      },
    });
    dialogRef.afterClosed().subscribe(res => {

     this.logger.log('[Modal KB DETAILS] Dialog afterClosed res : ', res);
    
     if (res) {
      if(res.method === 'update') {
        //  let kb = res.kb.kb
        this.logger.log('[Modal KB DETAILS] Dialog afterClosed method : ', res.method);
        this.logger.log('[Modal KB DETAILS] Dialog afterClosed kb:  ' , res.kb);
        this.updateKbContent(res.kb)
      } else if (res.method === 'ms365-refresh-saved') {
        // the folder rate was saved by the modal through PATCH /kb/sources/folders/:id
        this.scheduleMs365Reloads();
      } else if (res.method === 'delete') {
        
        this.logger.log('[Modal KB DETAILS] Dialog afterClosed method : ', res.method, );
        this.logger.log('[Modal KB DETAILS] Dialog afterClosed kb:  ' , res.kb);
        this.onOpenBaseModalDelete(res.kb)
      }
     }
      // if (kb) {
      //   this.onUpdateKb(kb)
      // }
      // if (typeof kb !== 'object') {
      //   this.onUpdateKb(kb)
      // } else {
         
      //   this.onOpenBaseModalDelete(kb.kb)
      // }
    });
  }

  updateKbContent(kb) {
    this.logger.log('[Modal KB DETAILS] updateKbContent kb:', kb);
    this.kbService.updateKbContent(kb).subscribe((response: any) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] updateKbContent response', response);
      this.notify.showWidgetStyleUpdateNotification(this.msgSuccesUpdateKb, 2, 'done');
      const paramsDefault = '?limit=' + KB_DEFAULT_PARAMS.LIMIT + '&page=' + KB_DEFAULT_PARAMS.NUMBER_PAGE + '&sortField=' + KB_DEFAULT_PARAMS.SORT_FIELD + '&direction=' + KB_DEFAULT_PARAMS.DIRECTION + '&namespace=' + this.selectedNamespace.id;
      this.getListOfKb(paramsDefault, 'after-update');
    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP] updateKbContent error', error);
    });
  }

  onOpenBaseModalDelete(kb) {
    this.kbid_selected = kb;
    this.kbid_selected.deleting = true;
    this.baseModalDelete = true;

    if (isMs365Folder(kb)) {
      this.presentDialogComfimDeleteSitemap(kb, sourceMessageKey(sourceProviderOf(kb), 'DeleteFolder'))
    } else if (isMs365File(kb)) {
      this.presentDialogComfimDeleteSitemap(kb, 'KbPage.Ms365DeleteChild')
    } else if (kb.type !== 'sitemap') {
      const dialogRef = this.dialog.open(ModalDeleteKnowledgeBaseComponent, {
        backdropClass: 'cdk-overlay-transparent-backdrop',
        hasBackdrop: true,
        width: '600px',
        data: {
          kb: kb
        },
      });
      dialogRef.afterClosed().subscribe(kb => {
        this.logger.log('[Modal DELETE KB] kb: ', kb);
        if (kb) {
          this.onDeleteKnowledgeBase(kb)
        }
      });
    } else if (kb.type === 'sitemap') {
      this.presentDialogComfimDeleteSitemap(kb)
    }
  }

  /** Cascade confirm for a sitemap; also used (with its own text) for Microsoft 365 folders and files. */
  presentDialogComfimDeleteSitemap(kb, htmlKey: string = 'KbPage.DeletingTheSitemapDeleteTheContentsStrong') {
     kb.deleting = false;
     Swal.fire({
      title: this.translate.instant('Warning'),
      html: this.translate.instant(htmlKey),
      icon: "warning",
      showCloseButton: false,
      showCancelButton: true,
      showConfirmButton: false,
      showDenyButton: true,
      denyButtonText: this.translate.instant('Delete'),
      cancelButtonText: this.translate.instant('Cancel'),
      focusConfirm: false,
      reverseButtons: true,
      // buttons: ["Cancel", "Delete"],
      // dangerMode: true,
    }).then((result) => {
        // this.logger.log('XXXX ' , result) 
        if (result.isDenied) { 
          this.onDeleteKnowledgeBase(kb)
        } else {
          kb.deleting = false;
        }
      })
  }



  onOpenAddContent() {
    const dialogRef = this.dialog.open(ModalAddContentComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '900px',
      data: { ms365Available: this.ms365Available, gdriveAvailable: this.gdriveAvailable },
    });

    dialogRef.afterClosed().subscribe(type => {
      this.logger.log('[KNOWLEDGE BASES COMP] type: ', type);
      if (type) {
        this.openAddKnowledgeBaseModal(type)
      }
    });
  }


  openAddKnowledgeBaseModal(typeOrKb?: any) {
    this.logger.log('[KNOWLEDGE BASES COMP] openAddKnowledgeBaseModal typeOrKb', typeOrKb);
    // Se è un oggetto KB (ad esempio da unanswered questions), apri direttamente la modale FAQ con i dati precompilati
    if (typeOrKb && typeof typeOrKb === 'object' && typeOrKb.type === 'faq') {
      const dialogRef = this.dialog.open(ModalFaqsComponent, {
        backdropClass: 'cdk-overlay-transparent-backdrop',
        hasBackdrop: true,
        width: '600px',
        autoFocus: false,
        position: { top: '60px' },
        data: {
          selectedNamespace: this.selectedNamespace,
          prefillKb: typeOrKb
        },
      });
      this.logger.log('[KNOWLEDGE BASES COMP] presentModalAddFaqs with prefillKb')
      dialogRef.afterClosed().subscribe(result => {
        this.logger.log('[Modal Add FAQs] Dialog result (afterClosed): ', result);
        if (result && result.isSingle === "true") {
          if (result.body) {
            this.onAddKb(result.body)
          }
        } else if (result && result.isSingle === "false") {
          let paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + '&namespace=' + this.selectedNamespace.id;
          // FIXED(load-more-after-multi-add): switched from 'add-multi-faq' to
      // 'after-add' so getListOfKb performs a clean clear+replace of `kbsList`
      // instead of the legacy `unshift` merge. Keeps the local list as a
      // contiguous slice of the server pagination so subsequent "Load more"
      // clicks can never return items already cached locally.
      this.getListOfKb(paramsDefault, 'after-add')
        }
      });
      return;
    }
    // Altrimenti, logica classica
    this.typeKnowledgeBaseModal = typeOrKb;
    this.addKnowledgeBaseModal = 'block';

    if (typeOrKb === 'text-file') {
      this.presentModalAddContent()
    }
    if (typeOrKb === 'urls') {
      this.presentModalAddURLs()
    }

    if (typeOrKb === 'site-map') {
      this.presentModalImportSitemap()
    }
    if (typeOrKb === 'file-upload') {
      this.presentModalUploadFile()
    }
    if (typeOrKb === 'ms365') {
      this.presentModalImportMs365()
    }
    if (typeOrKb === 'gdrive') {
      this.presentModalImportMs365(undefined, 'googledrive')
    }
    if (typeOrKb === 'faq') {
      this.presentModalAddFaqs()
    }
  }

  presentModalAddContent() {
    const dialogRef = this.dialog.open(ModalTextFileComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '600px',
      autoFocus: false,
      position: { top: '60px' },
    });
    dialogRef.afterClosed().subscribe(body => {
      this.logger.log('[Modal Add content] Dialog body: ', body);
      if (body) {
        this.onAddKb(body)
      }
    });

  }

  presentModalAddFaqs() {
    const dialogRef = this.dialog.open(ModalFaqsComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '600px',
      autoFocus: false,
      position: { top: '60px' },
      data: {
        selectedNamespace: this.selectedNamespace,
      },
    });
    this.logger.log('[KNOWLEDGE BASES COMP] presentModalAddFaqs ')

    dialogRef.afterClosed().subscribe(result => {
      this.logger.log('[Modal Add FAQs] Dialog result (afterClosed): ', result);
      if (result && result.isSingle === "true") {
        if (result.body) {
          this.onAddKb(result.body)
        }
      } else if (result && result.isSingle === "false") {
        let paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + '&namespace=' + this.selectedNamespace.id;
        // FIXED(load-more-after-multi-add): switched from 'add-multi-faq' to
      // 'after-add' so getListOfKb performs a clean clear+replace of `kbsList`
      // instead of the legacy `unshift` merge. Keeps the local list as a
      // contiguous slice of the server pagination so subsequent "Load more"
      // clicks can never return items already cached locally.
      this.getListOfKb(paramsDefault, 'after-add')
      }
    });
  }

  presentModalAddURLs() {
    const dialogRef = this.dialog.open(ModalUrlsKnowledgeBaseComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '640px',
      maxWidth: '95vw',
      autoFocus: false,
      position: { top: '60px' },
      data: {
        isAvailableRefreshRateFeature: this.isAvailableRefreshRateFeature,
        refreshRateIsEnabled: this.refreshRateIsEnabled,
        t_params: this.t_params,
        id_project: this.id_project,
        project_name: this.project_name,
        payIsVisible: this.payIsVisible
      },
    });
    dialogRef.afterClosed().subscribe(body => {
      this.logger.log('[Modal Add URLS AFTER CLOSED] Dialog body: ', body);
      if (body) {
        if (!body.hasOwnProperty('upgrade_plan')) {
          this.onAddMultiKb(body)
        } else {
          this.logger.log('Property "upgrade_plan" exist');
          this.goToPricing()
        }
      } else {
        this.logger.log(body);
      }
    });

  }

  presentModalImportSitemap() {
    const dialogRef = this.dialog.open(ModalSiteMapComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '500px',
      autoFocus: false,
      position: { top: '60px' },
      data: {
        isAvailableRefreshRateFeature: this.isAvailableRefreshRateFeature,
        refreshRateIsEnabled: this.refreshRateIsEnabled,
        t_params: this.t_params,
        id_project: this.id_project,
        project_name: this.project_name,
        payIsVisible: this.payIsVisible,
        selectedNamespace: this.selectedNamespace
      },
    });
    dialogRef.afterClosed().subscribe(body => {
      this.logger.log('[Modal IMPORT SITEMAP AFTER CLOSED]  body: ', body);
      // if (body) {
      //   this.onAddMultiKb(body)
      // }
      if (body) {
        if (!body.hasOwnProperty('upgrade_plan')) {
          // this.onAddMultiKb(body)
          this.importSitemap(body)
        } else {
          this.logger.log('Property "upgrade_plan" exist');
          this.goToPricing()
        }
      } else {
        this.logger.log(body);
      }

    });
  }

  /** Admin-only call: a failure (e.g. 403) simply hides the Microsoft 365 card. */
  loadKbSourceProviders() {
    // the request URL contains the project id: wait until it is known (and ask once per project)
    if (!this.id_project || this.providersLoadedFor === this.id_project) { return; }
    this.providersLoadedFor = this.id_project;
    this.kbSources.getProviders().subscribe({
      next: (res) => {
        this.ms365Available = !!(res && res.providers && res.providers.some(p => p.id === 'microsoft365' && p.available));
        this.gdriveAvailable = !!(res && res.providers && res.providers.some(p => p.id === 'googledrive' && p.available));
        this.kbMaxFileSize = res && res.kb_max_file_size;
      },
      error: () => { this.ms365Available = false; this.gdriveAvailable = false; }
    });
  }

  /**
   * Back from a full-page Microsoft 365 sign-in (?kbsrc=connected|error&provider=&reason=&connection_id=, or the legacy ?ms365=...):
   * remember the outcome, strip the params from the URL; it is applied once the namespace is known.
   */
  readMs365Return() {
    const qpm = this.route.snapshot.queryParamMap;
    const status = qpm.get('kbsrc') ?? qpm.get('ms365');
    if (!status) { return; }
    this.ms365Return = { status, reason: qpm.get('reason') || '', connectionId: qpm.get('connection_id') || '',
      provider: asProvider(qpm.get('provider')) || 'microsoft365' };
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { kbsrc: null, kbsrc_popup: null, provider: null, ms365: null, reason: null, connection_id: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  applyMs365Return() {
    const ret = this.ms365Return;
    if (!ret) { return; }
    this.ms365Return = null;
    if (ret.status === 'connected') {
      const connectedKey = ret.provider === 'googledrive' ? 'KbPage.GdriveConnected' : 'KbPage.Ms365Connected';
      this.notify.showWidgetStyleUpdateNotification(this.translate.instant(connectedKey), 2, 'done');
      this.loadMs365Accounts(true);
      if (this.ms365Connections) { this.ms365Connections.load(); }
      this.presentModalImportMs365(ret.connectionId || undefined, ret.provider);
    } else if (ret.status === 'error') {
      let key = sourceMessageKey(ret.provider, 'ErrConnect'); // state_invalid, exchange_failed, anything else
      if (ret.reason === 'access_denied') { key = sourceMessageKey(ret.provider, 'ErrAccessDenied'); }
      if (ret.reason === 'scope_missing') { key = 'KbPage.GdriveErrScope'; }
      // account_mismatch: the expected upn is unknown here, so the generic message is used
      this.notify.showWidgetStyleUpdateNotification(this.translate.instant(key), 4, 'report_problem');
    }
  }

  presentModalImportMs365(initialConnectionId?: string, provider: KbSourceProviderId = 'microsoft365') {
    const dialogRef = this.dialog.open(ModalMs365ImportComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '640px',
      autoFocus: false,
      position: { top: '60px' },
      data: {
        namespace: this.selectedNamespace.id,
        isAvailableRefreshRateFeature: this.isAvailableRefreshRateFeature,
        refreshRateIsEnabled: this.refreshRateIsEnabled,
        payIsVisible: this.payIsVisible,
        kbMaxFileSize: this.kbMaxFileSize,
        t_params: this.t_params,
        id_project: this.id_project,
        project_name: this.project_name,
        initialConnectionId,
        provider,
        onPlanLimit: (planLimit: number) => this.onMs365PlanLimit(planLimit),
      },
    });
    dialogRef.afterClosed().subscribe(result => {
      // any close: a new account or folder counts may have appeared
      if (this.ms365Connections) { this.ms365Connections.load(); }
      if (result && result.upgrade_plan) {
        this.goToPricing();
      } else if (result && result.contents) {
        this.scheduleMs365Reloads();
      }
    });
  }

  /** Same plan-limit dialog as onAddKb. */
  onMs365PlanLimit(planLimit: number) {
    this.getTranslatedStringKbLimitReached(planLimit);
    this.presentKbLimitSwal(this.msgErrorAddUpdateKbLimit);
  }

  /** Imported folders fill in asynchronously: reload the list now and at 3 s, 10 s, 30 s. */
  scheduleMs365Reloads() {
    this.clearMs365ReloadTimers();
    this.ms365AccountsLoaded = false; // next list load refreshes the accounts
    const reload = () => {
      const paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + '&namespace=' + this.selectedNamespace.id;
      this.getListOfKb(paramsDefault, 'after-add');
    };
    reload();
    this.ms365ReloadTimers = [3000, 10000, 30000].map(ms => setTimeout(reload, ms));
  }

  /**
   * Accounts shown in the folder rows: loaded once when the list has a Microsoft 365 folder
   * (and again on demand). A failure (403 for non-admins) just leaves the account out, no toast.
   */
  loadMs365Accounts(force = false) {
    if (!(this.kbsList || []).some(kb => isMs365Folder(kb))) {
      return;
    }
    if (this.ms365AccountsLoaded && !force) {
      return;
    }
    this.ms365AccountsLoaded = true;
    this.kbSources.getConnections().subscribe({
      next: (connections) => {
        this.ms365Accounts = buildMs365AccountMap(connections);
        this.refreshKbsList = !this.refreshKbsList;
      },
      error: () => { /* not an admin: no account shown */ }
    });
  }

  /** The header button: either provider is on and an account exists. */
  get showAccountsButton(): boolean {
    return (this.ms365Available || this.gdriveAvailable) && this.ms365ConnectionsCount > 0;
  }

  /** The banner component (re)loaded the accounts: drives the header button. */
  onMs365ConnectionsLoaded(list: KbSourceConnection[]) {
    this.ms365ConnectionsCount = (list || []).length;
    this.ms365NeedsReconnect = (list || []).some(c => c.status === 'needs_reconnect');
  }

  presentModalMs365Accounts() {
    const dialogRef = this.dialog.open(ModalMs365AccountsComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '640px',
      autoFocus: false,
      position: { top: '60px' },
    });
    dialogRef.afterClosed().subscribe((res: { changed: boolean; cascade: boolean } | undefined) => {
      if (this.ms365Connections) { this.ms365Connections.load(); }
      if (res && res.changed) { this.onMs365ConnectionsChanged({ cascade: res.cascade }); }
    });
  }

  /** An account was reconnected or disconnected: refresh the folder rows' accounts, and the list after a cascade. */
  onMs365ConnectionsChanged(ev: { cascade: boolean }) {
    this.loadMs365Accounts(true);
    if (ev && ev.cascade) {
      this.scheduleMs365Reloads();
    }
  }

  /** The user signed in again: refresh the accounts and sync the folder (a running sync is fine, silently). */
  onMs365Reconnected(kb) {
    this.loadMs365Accounts(true);
    this.onMs365SyncNow(kb, true);
  }

  /**
   * Sync now on a Microsoft 365 folder: 202 -> toast and the 0/3/10/30 s reloads;
   * 409 sync_running -> "already syncing"; anything else -> error toast.
   */
  onMs365SyncNow(kb, silentIfRunning = false) {
    this.kbSources.syncFolder(kb._id).subscribe({
      next: () => {
        this.notify.showWidgetStyleUpdateNotification(this.translate.instant('KbPage.Ms365SyncStarted'), 2, 'done');
        this.scheduleMs365Reloads();
      },
      error: (err) => {
        this.logger.error('[KNOWLEDGE-BASES-COMP] syncFolder error', err);
        if (err?.status === 409 && ms365ErrorCode(err) === 'sync_running') {
          if (silentIfRunning) {
            return;
          }
          this.notify.showWidgetStyleUpdateNotification(this.translate.instant('KbPage.Ms365AlreadySyncing'), 3, 'sync');
        } else {
          this.notify.showWidgetStyleUpdateNotification(this.translate.instant('KbPage.Ms365SyncFailed'), 4, 'report_problem');
        }
      }
    });
  }

  private clearMs365ReloadTimers() {
    this.ms365ReloadTimers.forEach(t => clearTimeout(t));
    this.ms365ReloadTimers = [];
  }

  presentModalUploadFile() {
    this.logger.log('[KNOWLEDGE BASES COMP] PRESENT MODAL UPLOAD FILE ')
    const dialogRef = this.dialog.open(ModalUploadFileComponent, {
      autoFocus: false,
      position: { top: '60px' },
      width: '400px'
      // data: {
      //   calledBy: 'step1'
      // },
    })
    dialogRef.afterClosed().subscribe(body => {
      this.logger.log(`[KNOWLEDGE-BASES-COMP]  AFTER CLOSED MODAL UPLOAD FILE body:`, body);

      if (body) {
        this.onAddKb(body)
      }
    });

  }

  goToPricing() {
    if (this.payIsVisible) {
      if (this.USER_ROLE === 'owner') {
        if (this.prjct_profile_type === 'payment' && this.subscription_is_active === false) {
          if (this.profile_name === PLAN_NAME.C) {
            this.logger.log('[KNOWLEDGE-BASES-COMP] goToPricing HERE 1 ')
            this.notify.displayEnterprisePlanHasExpiredModal(true, PLAN_NAME.C + ' plan', this.subscription_end_date);

          } else if (this.profile_name === PLAN_NAME.F) {
            this.notify.displayEnterprisePlanHasExpiredModal(true, PLAN_NAME.F + ' plan', this.subscription_end_date);
            this.logger.log('[KNOWLEDGE-BASES-COMP] goToPricing HERE 2 ')
          } else if (this.profile_name !== PLAN_NAME.C && this.profile_name !== PLAN_NAME.F) {
            // this.notify._displayContactUsModal(true, 'upgrade_plan');
            this.notify.displaySubscripionHasExpiredModal(true, this.profile_name, this.subscription_end_date);
            this.logger.log('[KNOWLEDGE-BASES-COMP] goToPricing HERE 3 ')
          }
        } else if (this.prjct_profile_type === 'free') {
          this.router.navigate(['project/' + this.id_project + '/pricing']);
        } else if (
          this.profile_name === PLAN_NAME.A ||
          this.profile_name === PLAN_NAME.B ||
          this.profile_name === PLAN_NAME.D ||
          this.profile_name === PLAN_NAME.E ||
          this.profile_name === PLAN_NAME.EE

        ) {
          this.logger.log('[KNOWLEDGE-BASES-COMP] goToPricing HERE 4 ')
          // this.presentModalFeautureAvailableOnlyWithPlanC()
          this.notify._displayContactUsModal(true, 'upgrade_plan');
        }
      } else {
        this.presentModalOnlyOwnerCanManageTheAccountPlan();
        this.logger.log('[KNOWLEDGE-BASES-COMP] goToPricing HERE 5 ')
      }
    } else {
      this.notify._displayContactUsModal(true, 'upgrade_plan');
      this.logger.log('[KNOWLEDGE-BASES-COMP] goToPricing HERE 6 ')
    }
  }

  getProjectUserRole() {
    this.usersService.project_user_role_bs
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((user_role) => {
        this.logger.log('[PRJCT-EDIT-ADD] - USER ROLE ', user_role);
        if (user_role) {
          this.USER_ROLE = user_role

        }
      });
  }


 

  // No more used
  // listenToKbVersion() {
  //   this.kbService.newKb
  //     .pipe(
  //       takeUntil(this.unsubscribe$)
  //     )
  //     .subscribe((newKb) => {
  //       this.logger.log('[KNOWLEDGE-BASES-COMP] - are new KB ', newKb)
  //       this.ARE_NEW_KB = newKb;
  //     })
  // }

  getTemplates() {
    this.faqKbService.getTemplates().subscribe((res: any) => {

      if (res) {
        const templates = res
        //  this.logger.log('[BOTS-LIST] - GET ALL TEMPLATES', templates);
        this.allTemplatesCount = templates.length;
        this.logger.log('[KNOWLEDGE-BASES-COMP] - GET ALL TEMPLATES COUNT', this.allTemplatesCount);

        // ---------------------------------------------------------------------
        // Customer Satisfaction templates
        // ---------------------------------------------------------------------
        const customerSatisfactionTemplates = templates.filter((obj) => {
          return obj.mainCategory === "Customer Satisfaction"
        });
        this.logger.log('KNOWLEDGE-BASES-COMP] - Customer Satisfaction TEMPLATES', customerSatisfactionTemplates);
        if (customerSatisfactionTemplates) {
          this.customerSatisfactionTemplatesCount = customerSatisfactionTemplates.length;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Customer Satisfaction COUNT', this.customerSatisfactionTemplatesCount);
        }

        // ---------------------------------------------------------------------
        // Customer Increase Sales
        // ---------------------------------------------------------------------
        const increaseSalesTemplates = templates.filter((obj) => {
          return obj.mainCategory === "Increase Sales"
        });
        //  this.logger.log('[BOTS-LIST] - Increase Sales TEMPLATES', increaseSalesTemplates);
        if (increaseSalesTemplates) {
          this.increaseSalesTemplatesCount = increaseSalesTemplates.length;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Increase Sales COUNT', this.increaseSalesTemplatesCount);
        }
      }

    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP] GET TEMPLATES ERROR ', error);

    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] GET TEMPLATES COMPLETE');

    });
  }

  getCommunityTemplates() {

    this.faqKbService.getCommunityTemplates().subscribe((res: any) => {
      if (res) {
        const communityTemplates = res
        this.logger.log('[KNOWLEDGE-BASES-COMP] - GET COMMUNITY TEMPLATES', communityTemplates);
        this.allCommunityTemplatesCount = communityTemplates.length;
        this.logger.log('[KNOWLEDGE-BASES-COMP] - GET COMMUNITY TEMPLATES COUNT', this.allCommunityTemplatesCount);
      }
    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP]  GET COMMUNITY TEMPLATES ERROR ', error);

    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP]  GET COMMUNITY TEMPLATES COMPLETE');

    });
  }

  getFaqKbByProjectId() {
    this.faqKbService.getFaqKbByProjectId().subscribe((faqKb: any) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - GET BOTS BY PROJECT ID', faqKb);
      if (faqKb) {
        this.projectFaqKbList = Array.isArray(faqKb) ? faqKb : [];
        this.myChatbotOtherCount = faqKb.length
        // If served-by row already loaded, attach ds_version now
        this.reenrichChatbotsUsingNamespaceFromProjectList();

        // ---------------------------------------------------------------------
        // Bot forked from Customer Satisfaction templates
        // ---------------------------------------------------------------------
        let customerSatisfactionBots = faqKb.filter((obj) => {
          return obj.mainCategory === "Customer Satisfaction"
        });
        this.logger.log('[KNOWLEDGE-BASES-COMP] - Customer Satisfaction BOTS', customerSatisfactionBots);
        if (customerSatisfactionBots) {
          this.customerSatisfactionBotsCount = customerSatisfactionBots.length;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Customer Satisfaction COUNT', this.customerSatisfactionTemplatesCount);
        }


        // ---------------------------------------------------------------------
        // Bot forked from Customer Increase Sales
        // ---------------------------------------------------------------------
        let increaseSalesBots = faqKb.filter((obj) => {
          return obj.mainCategory === "Increase Sales"
        });
        this.logger.log('[KNOWLEDGE-BASES-COMP] - Increase Sales BOTS ', increaseSalesBots);
        if (increaseSalesBots) {
          this.increaseSalesBotsCount = increaseSalesBots.length;
          this.logger.log('[KNOWLEDGE-BASES-COMP] - Increase Sales BOTS COUNT', this.increaseSalesTemplatesCount);
        }
      } else {
        this.projectFaqKbList = [];
      }
    }, (error) => {
      this.logger.error('[KNOWLEDGE-BASES-COMP] GET BOTS ERROR ', error);

    }, () => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] GET BOTS COMPLETE');
      // FOR ANY FAQ-KB ID GET THE FAQ ASSOCIATED
    });

  }

  getOSCODE() {
    this.pineconeReranking = this.appConfigService.getConfig().pineconeReranking;
    let public_Key = this.appConfigService.getConfig().t2y12PruGU9wUtEGzBJfolMIgK;

    let keys = public_Key.split("-");

    keys.forEach(key => {
      if (key.includes("PAY")) {
        let pay = key.split(":");
        // this.logger.log('PUBLIC-KEY (Navbar) - pay key&value', pay);
        if (pay[1] === "F") {
          this.payIsVisible = false;
          // this.logger.log("payIsVisible: ", this.payIsVisible)
        } else {
          this.payIsVisible = true;
          // this.logger.log("payIsVisible: ", this.payIsVisible)
        }
      }

      if (key.includes("HYB")) {
        let hybrid = key.split(":");
        // this.logger.log('PUBLIC-KEY (Navbar) - hybrid key&value', hybrid);
        if (hybrid[1] === "F") {
          this.hybridIsVisible = false;
          // this.logger.log("hybridIsVisible: ", this.hybridIsVisible)
        } else {
          this.hybridIsVisible = true;
          // this.logger.log("hybridIsVisible: ", this.hybridIsVisible)
        }
      }
    })

    if (!public_Key.includes("PAY")) {
      this.payIsVisible = false;
      this.logger.log('[KNOWLEDGE-BASES-COMP] - pay isVisible', this.payIsVisible);
    }

    if (!public_Key.includes("HYB")) {
      this.hybridIsVisible = false;
      this.logger.log('[KNOWLEDGE-BASES-COMP] - hybrid isVisible', this.hybridIsVisible);
    }
  }



  getTranslations() {
    this.translate.get('KbPage')
      .subscribe((KbPage: any) => {
        this.msgSuccesUpdateKb = KbPage['msgSuccesUpdateKb'];
        this.msgSuccesAddKb = KbPage['msgSuccesAddKb'];
        this.msgSuccesDeleteKb = KbPage['msgSuccesDeleteKb'];
        this.msgErrorDeleteKb = KbPage['msgErrorDeleteKb'];
        this.msgErrorIndexingKb = KbPage['msgErrorIndexingKb'];
        this.msgSuccesIndexingKb = KbPage['msgSuccesIndexingKb'];
        this.msgErrorAddUpdateKb = KbPage['msgErrorAddUpdateKb'];
        this.msgNamespaceHasBeenSuccessfullyUpdated = KbPage['TheNamespaceHasBeenSuccessfullyUpdated'];
      });

    this.translate.get('Warning')
      .subscribe((text: string) => {
        // this.deleteContact_msg = text;
        // this.logger.log('+ + + BotsPage translation: ', text)
        this.warningTitle = text;
      });

    this.translate.get('OnlyUsersWithTheOwnerRoleCanManageTheAccountPlan')
      .subscribe((translation: any) => {

        this.onlyOwnerCanManageTheAccountPlanMsg = translation;
      });

    this.translate.get('LearnMoreAboutDefaultRoles')
      .subscribe((translation: any) => {
        this.learnMoreAboutDefaultRoles = translation;
      });


    this.translate.get('AnErrorOccurredWhileUpdating')
      .subscribe((translation: any) => {
        this.anErrorOccurredWhileUpdating = translation;
      });

    this.translate.get('Pricing.ContactUsViaEmailToUpgradeYourPricingPlan')
      .subscribe((translation: any) => {
        this.contactUsToUpgrade = translation;
      });

    this.translate.get('ContactUs')
      .subscribe((translation: any) => {
        this.contactUs = translation;
      });

    this.translate.get('Upgrade')
      .subscribe((translation: any) => {
        this.upgrade = translation;
      });

    this.translate.get('Cancel')
      .subscribe((translation: any) => {
        this.cancel = translation;
      });

  }

  getTranslatedStringKbLimitReached(max_num) {
    this.translate.get('KbPage.msgErrorAddUpdateKbLimit', { max_number: max_num })
      .subscribe((text: string) => { this.msgErrorAddUpdateKbLimit = text; });
  }



  getRouteParams() {
    this.route.params.subscribe((params) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - GET ROUTE PARAMS ', params);
      if (params.calledby && params.calledby === 'h') {
        this.callingPage = 'Home'
        this.logger.log('[KNOWLEDGE-BASES-COMP] - GET ROUTE PARAMS callingPage ', this.callingPage);
      } else if (!params.calledby) {
        this.callingPage = 'Knowledge Bases'
        this.logger.log('[KNOWLEDGE-BASES-COMP] - GET ROUTE PARAMS callingPage ', this.callingPage);
      }
    })
  }

  trackPage() {
    if (!isDevMode()) {
      if (window['analytics']) {
        try {
          window['analytics'].page("Knowledge Bases Page", {
          });
        } catch (err) {
          // this.logger.error('Knowledge page error', err);
        }
      }
    }
  }

  getLoggedUser() {
    this.auth.user_bs.subscribe((user) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] - LOGGED USER ', user)
      if (user) {
        this.CURRENT_USER = user
        this.CURRENT_USER_ID = user._id
      }
    });
  }






  // startPooling() {
  //   this.interval_id = setInterval(() => {
  //     this.checkAllStatuses();
  //   }, 30000);
  // }

  // ----------------------
  // UTILS FUNCTION - Start
  getBrowserVersion() {
    this.auth.isChromeVerGreaterThan100.subscribe((isChromeVerGreaterThan100: boolean) => {
      this.isChromeVerGreaterThan100 = isChromeVerGreaterThan100;
    })
  }

  listenSidebarIsOpened() {
    this.auth.settingSidebarIsOpned.subscribe((isopened) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] SETTINGS-SIDEBAR isopened (FROM SUBSCRIPTION) ', isopened)
      this.IS_OPEN_SETTINGS_SIDEBAR = isopened
    });
  }
  // UTILS FUNCTION - End
  // --------------------


  // ---------------- SERVICE FUNCTIONS --------------- // 


  onLoadPage(searchParams?: any, calledby?: string) {
    this.logger.log('[KNOWLEDGE-BASES-COMP] onLoadPage searchParams:', searchParams);
    let params = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + '&namespace=' + this.selectedNamespace.id
    this.logger.log('[KNOWLEDGE-BASES-COMP] onLoadPage init params:', params);
    let limitPage = Math.floor(this.kbsListCount / KB_DEFAULT_PARAMS.LIMIT);
    
    // Use page from searchParams if provided, otherwise increment numberPage
    if (searchParams && searchParams.page !== undefined) {
      this.numberPage = searchParams.page;
    } else {
      this.numberPage++;
    }
    
    this.logger.log('[KNOWLEDGE-BASES-COMP] onLoadNextPage searchParams > search:', searchParams?.search);
    if (this.numberPage > limitPage) {
      this.numberPage = limitPage;
    }
    params += "&page=" + this.numberPage;
    this.logger.log('[KNOWLEDGE-BASES-COMP] onLoadPage numberPage:', params, 'searchParams  ', searchParams);
   
    this.logger.log('onLoadNextPage searchParams > search (2):', searchParams?.search);
    if (searchParams?.status) {
      params += "&status=" + searchParams.status;
      this.logger.log('[KNOWLEDGE-BASES-COMP] onLoadPage status:', params);
    }
    if (searchParams?.type) {
      params += "&type=" + searchParams.type;
    }
    if (searchParams?.search) {
      params += "&search=" + searchParams.search;
    }
    if (searchParams?.sortField) {
      params += "&sortField=" + searchParams.sortField;
    } else {
      params += "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD;
    }
    if (searchParams?.direction) {
      params += "&direction=" + searchParams.direction;
    } else {
      params += "&direction=" + KB_DEFAULT_PARAMS.DIRECTION;
    }
    // Show table spinner only for initial load or refresh (page 0 or empty list), not for load more
    const isLoadMore = searchParams && searchParams.page !== undefined && searchParams.page > 0 && this.kbsList.length > 0;
    if (!isLoadMore) {
      this.showKBTableSpinner = true;
    }
    this.getListOfKb(params, calledby || 'onLoadPage');
  }

  onLoadByFilter(searchParams, calledby?: string) {
    // Avoid stale delete flag: empty list during filter reload must not flip KB table to "no content" empty state
    this.hasRemovedKb = false;
    // Store last used search params so we can re-apply them after an update
    this.lastKbSearchParams = { ...searchParams };
    // Update current sort params to sync with table component
    // Always ensure sortField and direction are set
    // Always create a new object to force change detection
    let sortField, direction;
    if (searchParams.sortField && searchParams.direction !== undefined) {
      sortField = searchParams.sortField;
      direction = searchParams.direction;
    } else {
      // If not provided in searchParams, use last known or defaults
      sortField = searchParams.sortField || this.lastKbSearchParams?.sortField || KB_DEFAULT_PARAMS.SORT_FIELD;
      direction = searchParams.direction !== undefined ? searchParams.direction : 
                 (this.lastKbSearchParams?.direction !== undefined ? this.lastKbSearchParams.direction : KB_DEFAULT_PARAMS.DIRECTION);
      // Also update searchParams to ensure they are passed to onLoadPage
      searchParams.sortField = sortField;
      searchParams.direction = direction;
    }
    // Always create a new object to force Angular change detection
    this.currentSortParams = {
      sortField: sortField,
      direction: direction,
      timestamp: Date.now() // Add timestamp to force change detection
    };
    // this.logger.log('onLoadByFilter:',searchParams);
    // searchParams.page = 0;
    this.numberPage = -1;
    this.kbsList = [];
    // Show table spinner for table operations
    this.showKBTableSpinner = true;
    this.onLoadPage(searchParams, calledby);
  }


  getListOfKb(params?: any, calledby?: any) {
    this.logger.log("[KNOWLEDGE BASES COMP] GET LIST OF KB calledby", calledby);
    this.logger.log("[KNOWLEDGE BASES COMP] GET LIST OF KB params", params);

    if (calledby === 'onSelectNamespace' || calledby === 'createNewNamespace' || calledby === 'deleteNamespace' || calledby === 'onImportJSON' || calledby === 'after-update' || calledby === 'after-add' ) {
      this.kbsList = [];
    }
    this.logger.log("[KNOWLEDGE BASES COMP] getListOfKb params", params);

    const typeFilters = expandKbListTypeFilter(parseKbListQueryParam(params, 'type'));
    if (typeFilters.length > 1) {
      const requests = typeFilters.map((type) =>
        this.kbService.getListOfKb(kbListParamsWithType(params, type))
      );
      forkJoin(requests).subscribe((responses: any[]) => {
        const sortField = parseKbListQueryParam(params, 'sortField') || KB_DEFAULT_PARAMS.SORT_FIELD;
        const direction = Number(parseKbListQueryParam(params, 'direction') ?? KB_DEFAULT_PARAMS.DIRECTION);
        const mergedKbs = this.mergeKbListResponses(responses, sortField, direction);
        const mergedCount = responses.reduce((sum, resp) => sum + (Number(resp?.count) || 0), 0);
        this.applyKbListResponse({ count: mergedCount, kbs: mergedKbs }, params, calledby);
      }, (error) => {
        this.handleKbListError(error);
      }, () => {
        this.completeKbListLoad();
      });
      return;
    }

    this.kbService.getListOfKb(params).subscribe((resp: any) => {
      this.applyKbListResponse(resp, params, calledby);
    }, (error) => {
      this.handleKbListError(error);
    }, () => {
      this.completeKbListLoad();
    });
  }

  private mergeKbListResponses(responses: any[], sortField: string, direction: number): any[] {
    const seenIds = new Set<string>();
    const merged: any[] = [];
    responses.forEach((resp) => {
      (resp?.kbs || []).forEach((kb: any) => {
        const id = kb?._id;
        if (id && !seenIds.has(id)) {
          seenIds.add(id);
          merged.push(kb);
        }
      });
    });
    return merged.sort((a, b) => this.compareKbListItems(a, b, sortField, direction));
  }

  private compareKbListItems(a: any, b: any, sortField: string, direction: number): number {
    const av = a?.[sortField];
    const bv = b?.[sortField];
    if (av == null && bv == null) {
      return 0;
    }
    if (av == null) {
      return 1;
    }
    if (bv == null) {
      return -1;
    }
    if (av < bv) {
      return direction > 0 ? -1 : 1;
    }
    if (av > bv) {
      return direction > 0 ? 1 : -1;
    }
    return 0;
  }

  private applyKbListResponse(resp: any, params: string, calledby?: string): void {
      this.logger.log("[KNOWLEDGE BASES COMP] get kbList resp: ", resp);
      //this.kbs = resp;
      this.kbsListCount = resp.count;
      this.logger.log('[KNOWLEDGE BASES COMP] kbsListCount ', this.kbsListCount)
      if (this.isKbListQueryWithoutListFilters(params)) {
        const total = typeof resp.count === 'number' ? resp.count : Number(resp.count) || 0;
        this.kbsContentTotalCount = total;
        this.syncNamespaceContentCount(total);
      }
      // this.loadKbStatsCounts();
      this.logger.log('[KNOWLEDGE BASES COMP] resp.kbs ', resp.kbs)
      
      // If called after update or add, replace the entire list to maintain server order
      if (calledby === 'after-update' || calledby === 'after-add') {
        this.kbsList = [...resp.kbs];
      } else {
        resp.kbs.forEach((kb: any, i: number) => {
          // this.kbsList.push(kb);
          const index = this.kbsList.findIndex(objA => objA._id === kb._id);
          if (index !== -1) {
            this.kbsList[index] = kb;
          } else {
            this.kbsList.push(kb);
          }
          this.logger.log('[KNOWLEDGE BASES COMP] loop i ', i)
          this.logger.log('[KNOWLEDGE BASES COMP] loop kbsListCount ', this.kbsListCount)
          if (i === this.kbsListCount - 1) {
            this.getKbCompleted = true;
            this.logger.log('[KNOWLEDGE BASES COMP] loop completed ', this.getKbCompleted)
          }
        });
      }
      
      if (calledby === 'after-update' || calledby === 'after-add') {
        this.getKbCompleted = true;
      }

      this.refreshKbsList = !this.refreshKbsList;
      this.loadMs365Accounts();
  }

  private handleKbListError(error: any): void {
      this.logger.error("[KNOWLEDGE BASES COMP] ERROR GET KB LIST: ", error);
      this.showSpinner = false
      this.showKBTableSpinner = false;
      this.getKbCompleted = false
  }

  private completeKbListLoad(): void {
      this.logger.log("[KNOWLEDGE BASES COMP] GET KB LIST *COMPLETE*");
      this.showSpinner = false;
      this.showKBTableSpinner = false;

      // this.presentKBTour()
  }



  onSendSitemap(body) {
    // this.onCloseBaseModal();
    let error = this.msgErrorAddUpdateKb;
    this.kbService.addSitemap(body).subscribe((resp: any) => {
      this.logger.log("[KNOWLEDGE-BASES-COMP] onSendSitemap:", resp);
      if (resp.errors && resp.errors[0]) {
        Swal.fire({
          title: this.warningTitle,
          text: error,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: false,
          // confirmButtonColor: "var(--primary-btn-background)",
          confirmButtonText: this.translate.instant('Ok'),

        })
      } else {
        this.listSitesOfSitemap = resp.sites;

        const event = new CustomEvent("on-send-sitemap-site-list", { detail: this.listSitesOfSitemap });
        document.dispatchEvent(event);
      }

    }, (err) => {
      this.logger.error("[KNOWLEDGE-BASES-COMP] ERROR send sitemap: ", err);

      //this.onOpenErrorModal(error);

      Swal.fire({
        title: this.warningTitle,
        text: error,
        icon: "warning",
        showCloseButton: false,
        showCancelButton: false,
        // confirmButtonColor: "var(--primary-btn-background)",
        confirmButtonText: this.translate.instant('Ok'),

      })

    }, () => {
      this.logger.log("[KNOWLEDGE-BASES-COMP] send sitemap * COMPLETED *");
    })
  }

  /**
   * onAddKb
   */
  onAddKb(body, doneCb?: (success: boolean) => void) {
    this.logger.log('onAddKb this.kbLimit ', this.kbLimit)
    body.namespace = this.selectedNamespace.id
    this.logger.log("onAddKb body:", body);
    // this.onCloseBaseModal();
    let error = this.msgErrorAddUpdateKb;
    this.kbService.addKb(body).subscribe((resp: any) => {
      this.logger.log("onAddKb:", resp);
      let kb = resp.value;
      if (resp.lastErrorObject && resp.lastErrorObject.updatedExisting === true) {
        //this.logger.log("updatedExisting true:");
        const index = this.kbsList.findIndex(item => item._id === kb._id);
        if (index !== -1) {
          this.kbsList[index] = kb;
          this.notify.showWidgetStyleUpdateNotification(this.msgSuccesUpdateKb, 3, 'warning');
        }
      } else {
        //this.kbsList.push(kb);
        this.notify.showWidgetStyleUpdateNotification(this.msgSuccesAddKb, 2, 'done');
        // this.kbsListCount++;
        // Don't modify kbsList here - it will be reloaded from server
        // this.kbsList.unshift(kb);
        // this.kbsListCount = this.kbsListCount + 1;
        // this.refreshKbsList = !this.refreshKbsList;
        
        // After adding a new content, reload the list with descending order by updatedAt
        // to show the newly added content at the top, regardless of current sorting
        setTimeout(() => {
          const refreshParams = {
            sortField: 'updatedAt',
            direction: -1, // descending order (most recent first)
            page: 0,
            status: this.lastKbSearchParams?.status || '',
            search: this.lastKbSearchParams?.search || '',
            type: this.lastKbSearchParams?.type || ''
          };
          this.onLoadByFilter(refreshParams, 'after-add');
        }, 300);
      }
      this.updateStatusOfKb(kb._id, -1);
      // this.updateStatusOfKb(kb._id, 0);
      // this.onLoadByFilter(searchParams);
      // that.onRunIndexing(kb);
      // setTimeout(() => {
      //   this.checkStatusWithRetry(kb);
      // }, 2000);
      //that.onCloseBaseModal();
      if (doneCb) doneCb(true);
    }, (err) => {
      this.logger.error("[KNOWLEDGE-BASES-COMP] ERROR add new kb: ", err);
      // Credits refusal (403 13010-13013): the interceptor already shows the alert. `POST /kb` answers without
      // `plan_limit`, so without this check the error would fall in the legacy upgrade / contact-us dialogs below
      if (isCreditsRefusal(err)) {
        if (doneCb) doneCb(false);
        return;
      }
      // this.onOpenErrorModal(error);
      if (err.error && err.error.plan_limit) {
        // this.logger.log('here 1 ')
        this.getTranslatedStringKbLimitReached(err.error.plan_limit);
        error = this.msgErrorAddUpdateKbLimit
      }

      this.presentKbLimitSwal(error);
      if (doneCb) doneCb(false);
    }, () => {
      this.logger.log("[KNOWLEDGE-BASES-COMP] add new kb *COMPLETED*");
      this.getAllNamespaces();
      this.trackUserActioOnKB('Added Knowledge Base')
    })
  }



  /** Plan-limit / generic add error dialog (upgrade / contact us), shared by onAddKb and the Microsoft 365 import. */
  presentKbLimitSwal(error: string) {
      if (this.payIsVisible === true) {
        Swal.fire({
          title: this.warningTitle,
          text: error,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: true,
          confirmButtonText: this.upgrade,
          cancelButtonText: this.cancel,
          // confirmButtonColor: "var(--blue-light)",
          reverseButtons: true,
        }).then((result: any) => {

          if (result.isConfirmed) {
            if (this.USER_ROLE === 'owner') {
              if (this.prjct_profile_type === 'free') {
                this.router.navigate(['project/' + this.id_project + '/pricing']);
              } else {
                this.notify._displayContactUsModal(true, 'upgrade_plan');
              }
            } else {
              this.presentModalOnlyOwnerCanManageTheAccountPlan();
            }

          }
        })
      } else if (this.payIsVisible === false && this.kbLimit != Number(0)) {
        this.logger.log('here 1 this.kbLimit ', this.kbLimit, 'error ', error)
        Swal.fire({
          title: this.warningTitle,
          text: error,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: true,
          confirmButtonText: this.contactUs,
          cancelButtonText: this.cancel,
          // confirmButtonColor: "var(--blue-light)",
          focusConfirm: false,
          reverseButtons: true,
        }).then((result) => {
          if (result) {
            window.open(`mailto:${this.salesEmail}?subject=Upgrade plan`);
          }
        })
      } else if (this.payIsVisible === false && this.kbLimit == Number(0)) {
        this.logger.log('here 2 this.kbLimit ', this.kbLimit, 'error ', error)
        Swal.fire({
          title: this.warningTitle,
          text: error + '. ' + this.contactUsToUpgrade,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: true,
          confirmButtonText: this.contactUs,
          cancelButtonText: this.cancel,
          // confirmButtonColor: "var(--blue-light)",
          focusConfirm: false,
          reverseButtons: true,
        }).then((result) => {
          if (result) {
            window.open(`mailto:${this.salesEmail}?subject=Upgrade plan`);
          }
        })
      }
  }

  presentModalOnlyOwnerCanManageTheAccountPlan() {
    this.notify.presentModalOnlyOwnerCanManageTheAccountPlan(this.onlyOwnerCanManageTheAccountPlanMsg, this.learnMoreAboutDefaultRoles)
  }

  importSitemap(body) {
   this.logger.log('[KNOWLEDGE-BASES-COMP] importSitemap body', body)

    let error = this.msgErrorAddUpdateKb;
    this.logger.log('[KNOWLEDGE-BASES-COMP] importSitemap error', error)

    this.kbService.importSitemap(body, this.selectedNamespace['id']).subscribe((kbs: any) => {

     this.logger.log("[KNOWLEDGE-BASES-COMP] importSitemap RESP: ", kbs);

      this.notify.showWidgetStyleUpdateNotification(this.msgSuccesAddKb, 2, 'done');

      let paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + '&namespace=' + this.selectedNamespace.id;
      // FIXED(load-more-after-multi-add): switched from 'onAddMultiKb' to
      // 'after-add' so getListOfKb performs a clean clear+replace of `kbsList`
      // instead of the legacy `unshift` merge. Keeps the local list as a
      // contiguous slice of the server pagination so subsequent "Load more"
      // clicks can never return items already cached locally.
      this.getListOfKb(paramsDefault, 'after-add');

      this.kbsListCount = this.kbsListCount + kbs.length;
      this.kbsContentTotalCount = (Number(this.kbsContentTotalCount) || 0) + kbs.length;
      this.syncNamespaceContentCount(this.kbsContentTotalCount);
      this.refreshKbsList = !this.refreshKbsList;

    }, (err) => { 
      this.logger.error("[KNOWLEDGE-BASES-COMP] importSitemap ERROR: ", err);
      // Credits refusal (403 13010-13013): the interceptor already shows the alert
      if (isCreditsRefusal(err)) { return; }
      if (err.error && err.error.plan_limit) {
        this.getTranslatedStringKbLimitReached(err.error.plan_limit);
        error = this.msgErrorAddUpdateKbLimit
      }

        if (this.payIsVisible === true) {
        Swal.fire({
          title: this.warningTitle,
          text: error,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: true,
          confirmButtonText: this.upgrade,
          cancelButtonText: this.cancel,
          // confirmButtonColor: "var(--blue-light)",
          focusConfirm: false,
        }).then((result: any) => {

          if (result.isConfirmed) {
            if (this.USER_ROLE === 'owner') {
              if (this.prjct_profile_type === 'free') {
                this.router.navigate(['project/' + this.id_project + '/pricing']);
              } else {
                this.notify._displayContactUsModal(true, 'upgrade_plan');
              }
            } else {
              this.presentModalOnlyOwnerCanManageTheAccountPlan();
            }
          }
        })
      } else if (this.payIsVisible === false && this.kbLimit != Number(0)) {
        Swal.fire({
          title: this.warningTitle,
          text: error,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: false,
          confirmButtonText: this.cancel,
          // confirmButtonColor: "var(--blue-light)",
          focusConfirm: false
        })
      } else if (this.payIsVisible === false && this.kbLimit == Number(0)) {
        // this.logger.log('here 1')
        Swal.fire({
          title: this.warningTitle,
          text: error + '. ' + this.contactUsToUpgrade,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: true,
          confirmButtonText: this.contactUs,
          // confirmButtonColor: "var(--blue-light)",
          canecelButtonText: this.cancel,
          focusConfirm: false,
        }).then((result) => {
          if (result.isConfirmed) {
            window.open(`mailto:${this.salesEmail}?subject=Upgrade plan`);
          }
        })
      }

    }, () => {

      this.logger.log("[KNOWLEDGE-BASES-COMP] importSitemap *COMPLETE*");
      this.getAllNamespaces()
    })
  }


  /**
   * Add website result: linked files from "Find pages on a site" first (POST /kb each, own type), then the
   * URL list (/kb/multi). One after the other, so quota checks and the list reload don't race.
   */
  onAddMultiKb(body) {
    this.logger.log('onAddMultiKb body', body)
    const files: PickedFile[] = Array.isArray(body && body.files) ? body.files : [];
    if (body) delete body.files;
    const hasList = !!body && Array.isArray(body.list) && body.list.length > 0;
    if (!files.length) {
      if (hasList) this.addUrlList(body, 0);
      return;
    }
    importPickedFiles(this.kbService, files, {
      namespace: this.selectedNamespace.id,
      tags: (body && body.tags) || [],
      situated_context: body && body.situated_context === true,
    }).subscribe((r) => {
      if (r.planLimitError) {
        // quota reached: the URL list would be refused too
        this.showAddKbError(r.planLimitError);
        this.afterAdd(r.created);
        return;
      }
      if (r.failed) {
        this.notify.showWidgetStyleUpdateNotification(this.translate.instant('KbPage.FindPagesFilesFailed', { n: r.failed }), 3, 'warning');
      }
      if (hasList) {
        this.addUrlList(body, r.created);
      } else {
        if (r.saved) this.notify.showWidgetStyleUpdateNotification(this.msgSuccesAddKb, 2, 'done');
        this.afterAdd(r.created);
      }
    });
  }

  /** List reload and counters after `created` new contents. */
  private afterAdd(created: number): void {
    if (created) {
      const paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + '&namespace=' + this.selectedNamespace.id;
      this.getListOfKb(paramsDefault, 'after-add');
      this.kbsListCount = this.kbsListCount + created;
      this.kbsContentTotalCount = (Number(this.kbsContentTotalCount) || 0) + created;
      this.syncNamespaceContentCount(this.kbsContentTotalCount);
      this.refreshKbsList = !this.refreshKbsList;
    }
    this.getAllNamespaces();
  }

  /** The URL list of Add website (/kb/multi); `extraCreated` = files already saved in this import. */
  private addUrlList(body, extraCreated: number) {
    // this.onCloseBaseModal();
    // this.logger.log("onAddMultiKb");
    let error = this.msgErrorAddUpdateKb;
    this.kbService.addMultiKb(body, this.selectedNamespace.id).subscribe((kbs: any) => {
      this.logger.log("onAddMultiKb:", kbs);
      this.notify.showWidgetStyleUpdateNotification(this.msgSuccesAddKb, 2, 'done');

      let paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + '&namespace=' + this.selectedNamespace.id;
      // FIXED(load-more-after-multi-add): switched from 'onAddMultiKb' to
      // 'after-add' so getListOfKb performs a clean clear+replace of `kbsList`
      // instead of the legacy `unshift` merge. Keeps the local list as a
      // contiguous slice of the server pagination so subsequent "Load more"
      // clicks can never return items already cached locally.
      this.getListOfKb(paramsDefault, 'after-add');

      this.kbsListCount = this.kbsListCount + kbs.length + extraCreated;
      this.kbsContentTotalCount = (Number(this.kbsContentTotalCount) || 0) + kbs.length + extraCreated;
      this.syncNamespaceContentCount(this.kbsContentTotalCount);
      this.refreshKbsList = !this.refreshKbsList;
    }, (err) => {
      this.logger.error("[KNOWLEDGE-BASES-COMP] ERROR add new kb: ", err);
      this.showAddKbError(err);
      if (extraCreated) this.afterAdd(extraCreated);
    }, () => {
      this.logger.log("[KNOWLEDGE-BASES-COMP] add new kb *COMPLETED*");
      this.trackUserActioOnKB('Added Knowledge Base')
      this.getAllNamespaces()
    })
  }

  /** Plan limit and generic add errors: the upgrade / contact-us dialogs of the Add flows. */
  private showAddKbError(err) {
      let error = this.msgErrorAddUpdateKb;

      // Credits refusal (403 13010-13013): the interceptor already shows the alert
      if (isCreditsRefusal(err)) { return; }

      //this.onOpenErrorModal(error);
      if (err.error && err.error.plan_limit) {
        this.getTranslatedStringKbLimitReached(err.error.plan_limit);
        error = this.msgErrorAddUpdateKbLimit
      }

      if (this.payIsVisible === true) {
        Swal.fire({
          title: this.warningTitle,
          text: error,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: true,
          confirmButtonText: this.upgrade,
          cancelButtonText: this.cancel,
          // confirmButtonColor: "var(--blue-light)",
          focusConfirm: false,
        }).then((result: any) => {

          if (result.isConfirmed) {
            if (this.USER_ROLE === 'owner') {
              if (this.prjct_profile_type === 'free') {
                this.router.navigate(['project/' + this.id_project + '/pricing']);
              } else {
                this.notify._displayContactUsModal(true, 'upgrade_plan');
              }
            } else {
              this.presentModalOnlyOwnerCanManageTheAccountPlan();
            }
          }
        })
      } else if (this.payIsVisible === false && this.kbLimit != Number(0)) {
        Swal.fire({
          title: this.warningTitle,
          text: error,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: false,
          confirmButtonText: this.cancel,
          // confirmButtonColor: "var(--blue-light)",
          focusConfirm: false
        })
      } else if (this.payIsVisible === false && this.kbLimit == Number(0)) {
        // this.logger.log('here 1')
        Swal.fire({
          title: this.warningTitle,
          text: error + '. ' + this.contactUsToUpgrade,
          icon: "warning",
          showCloseButton: false,
          showCancelButton: true,
          confirmButtonText: this.contactUs,
          // confirmButtonColor: "var(--blue-light)",
          canecelButtonText: this.cancel,
          focusConfirm: false,
        }).then((result) => {
          if (result.isConfirmed) {
            window.open(`mailto:${this.salesEmail}?subject=Upgrade plan`);
          }
        })
      }
  }


  /**
   * onDeleteKb
   */
  onDeleteKb(kb) {
    let data = {
      "id": kb._id,
      "namespace": kb.namespace
    }
    // this.logger.log("[KNOWLEDGE-BASES-COMP] kb to delete id: ", data);
    // this.onCloseBaseModal();
    let error = this.msgErrorDeleteKb; //"Non è stato possibile eliminare il kb";
    this.kbService.deleteKb(data).subscribe((response: any) => {
      this.logger.log('[KNOWLEDGE-BASES-COMP] onDeleteKb response :: ', response);
      kb.deleting = false;
      if (!response || (response.success && response.success === false)) {
        // this.updateStatusOfKb(kb._id, 0);

        // this.onOpenErrorModal(error);
        Swal.fire({
          title: this.warningTitle,
          text: error,
          showCloseButton: false,
          showCancelButton: true,
          showConfirmButton: false,
          cancelButtonText: this.cancel,
          focusConfirm: false,
          // confirmButtonText: this.translate.instant('ContactUs'),
          // confirmButtonColor: "var(--blue-light)",
          // buttons: [null, this.cancel],
          // dangerMode: false
        })



      } else {
        this.notify.showWidgetStyleUpdateNotification(this.msgSuccesDeleteKb, 2, 'done');
        // let error = response.error?response.error:"Errore generico";
        // this.onOpenErrorModal(error);
        this.removeKb(kb._id);
        this.kbsListCount = this.kbsListCount - 1;
        this.kbsContentTotalCount = Math.max(0, (Number(this.kbsContentTotalCount) || 0) - 1);
        this.syncNamespaceContentCount(this.kbsContentTotalCount);
        this.hasRemovedKb = true;
        if ((kb.type === 'sitemap' || isMs365Folder(kb)) && this.kbTableComponent) {
          // a folder takes its imported files with it: reload the list like a sitemap
          this.kbTableComponent.resetFiltersAfterSitemapDelete();
        } else {
          this.refreshKbsList = !this.refreshKbsList;
        }
        // let searchParams = {
        //   "sortField": KB_DEFAULT_PARAMS.SORT_FIELD,
        //   "direction": KB_DEFAULT_PARAMS.DIRECTION,
        //   "status": '',
        //   "search": '',
        // }
        // this.onLoadByFilter(searchParams);
      }
    }, (err) => {
      this.logger.error("[KNOWLEDGE-BASES-COMP] ERROR delete kb: ", err);
      kb.deleting = false;
      //this.kbid_selected.deleting = false;

      // Microsoft 365: remove_failed / sync_running -> error toast, the list stays as it is
      const ms365Key = ms365DeleteErrorKey(err);
      if (ms365Key) {
        const removed = Number(err?.error?.removed) || 0;
        if (ms365ErrorCode(err) === 'remove_failed' && removed > 0) {
          // a folder delete that removed some files before failing: the list is stale -> say so and reload
          this.notify.showWidgetStyleUpdateNotification(
            this.translate.instant('KbPage.Ms365DeleteRemovePartial', { failed: err.error.failed, removed }), 4, 'report_problem');
          this.scheduleMs365Reloads();
        } else {
          this.notify.showWidgetStyleUpdateNotification(this.translate.instant(ms365Key), 4, 'report_problem');
        }
        return;
      }

      // this.onOpenErrorModal(error);
      Swal.fire({
        title: this.warningTitle,
        text: error,
        showCloseButton: false,
        showCancelButton: true,
        showConfirmButton: false,
        cancelButtonText: this.cancel,
        focusConfirm: false,
      })

    }, () => {
      this.logger.log("[KNOWLEDGE-BASES-COMP] delete kb *COMPLETE*");
      this.getAllNamespaces();
      this.trackUserActioOnKB('Deleted Knowledge Base')
    })
  }

  onDeleteNamespace(removeAlsoNamespace, namespaceIndex) {
    this.logger.log("[KNOWLEDGE-BASES-COMP] onDeleteNamespace removeAlsoNamespace " + removeAlsoNamespace);
    this.logger.log("[KNOWLEDGE-BASES-COMP] onDeleteNamespace namespaceIndex " + namespaceIndex);
    this.logger.log("[KNOWLEDGE-BASES-COMP] onDeleteNamespace ID " + this.selectedNamespace.id);
    // let id_namespace = this.id_project;
    // this.logger.log("delete namespace " + id_namespace);
    this.showSpinner = true;
    // this.closeDeleteNamespaceModal();

    this.kbService.deleteNamespace(this.selectedNamespace.id, removeAlsoNamespace)
      .subscribe((response: any) => {
        this.logger.log("[KNOWLEDGE-BASES-COMP] onDeleteNamespace response: ", response)
        this.showSpinner = false;

        // this.onLoadByFilter(this.paramsDefault);

      }, (error) => {
        this.logger.error("[KNOWLEDGE-BASES-COMP] onDeleteNamespace ERROR ", error);
        this.showSpinner = false;
      }, () => {
        this.logger.log("[KNOWLEDGE-BASES-COMP] onDeleteNamespace COMPLETE ");
        this.showSpinner = false;
        if (removeAlsoNamespace) {
          this.localDbService.removeFromStorage(`last_kbnamespace-${this.id_project}`)


          this.namespaces.splice(namespaceIndex, 1);
          this.logger.log('[KNOWLEDGE-BASES-COMP] onDeleteNamespace namespaces after splice', this.namespaces)


          this.selectedNamespace = this.namespaces.find((el) => {
            return el.default === true
          });
          // this.hasRemovednNamespace
          this.router.navigate(['project/' + this.project._id + '/knowledge-bases/' + this.selectedNamespace.id], this.buildEmbedNavExtras());

          let paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + "&namespace=" + this.selectedNamespace.id;

          this.getListOfKb(paramsDefault, 'deleteNamespace');

          this.logger.log('[KNOWLEDGE-BASES-COMP] onDeleteNamespace this.selectedNamespace', this.selectedNamespace)
        } else {
          let paramsDefault = "?limit=" + KB_DEFAULT_PARAMS.LIMIT + "&page=" + KB_DEFAULT_PARAMS.NUMBER_PAGE + "&sortField=" + KB_DEFAULT_PARAMS.SORT_FIELD + "&direction=" + KB_DEFAULT_PARAMS.DIRECTION + "&namespace=" + this.selectedNamespace.id;

          this.getListOfKb(paramsDefault, 'deleteNamespace');
          this.getAllNamespaces()
        }
      })

  }


  // type: this.file_extension,
  // source: downloadURL,
  // content: "",
  // name: this.uploadedFileName,

  /** */
  onUpdateKb(kb) {
    this.logger.log('onUpdateKb: ', kb);
    // this.onCloseBaseModal();
    let error = this.anErrorOccurredWhileUpdating
    let dataDelete = {
      "id": kb._id,
      "namespace": kb.namespace
    }
    let dataAdd = {
      'name': kb.name,
      'source': kb.source,
      'content': '',
      'type': 'url',
      "namespace": kb.namespace
    };
    if (kb.type === 'text') {
      dataAdd.source = kb.name;
      dataAdd.content = kb.content,
        dataAdd.type = 'text'
    }
    if (kb.type === 'faq') {
      dataAdd.source = kb.name;
      dataAdd.content = kb.content,
        dataAdd.type = 'faq'
    }
    if (kb.type === 'txt' || kb.type === 'docx' || kb.type === 'pdf') {
      dataAdd.type = kb.type
    }
    //  this.logger.log('dataAdd: ', dataAdd);
    kb.deleting = true;
    this.kbService.deleteKb(dataDelete).subscribe((response: any) => {
      kb.deleting = false;
      if (!response || (response.success && response.success === false)) {

        // this.onOpenErrorModal(error);
        Swal.fire({
          title: this.warningTitle,
          text: error,
          showCloseButton: false,
          showCancelButton: true,
          showConfirmButton: false,
          cancelButtonText: this.cancel,
          focusConfirm: false,
        })



      } else {
        this.kbService.addKb(dataAdd).subscribe((resp: any) => {
          let kbNew = resp.value;
          //  this.logger.log(' onUpdateKb ') 
          if (resp.lastErrorObject && resp.lastErrorObject.updatedExisting === true) {
            const index = this.kbsList.findIndex(item => item._id === kbNew._id);
            if (index !== -1) {
              this.kbsList[index] = kbNew;

              this.notify.showWidgetStyleUpdateNotification(this.msgSuccesUpdateKb, 3, 'warning');
            }
          } else {
    
            this.notify.showWidgetStyleUpdateNotification(this.msgSuccesUpdateKb, 2, 'done');
          }

          const index = this.kbsList.findIndex(item => item.id === kb._id);
          if (index > -1) {
            this.kbsList[index] = kbNew;
          }

          // After an update/create, reload the list with descending order by updatedAt
          // to show the updated content at the top
          setTimeout(() => {
            const refreshParams = {
              sortField: 'updatedAt',
              direction: -1, // descending order (most recent first)
              page: 0,
              status: this.lastKbSearchParams?.status || '',
              search: this.lastKbSearchParams?.search || '',
              type: this.lastKbSearchParams?.type || ''
            };
            this.onLoadByFilter(refreshParams, 'after-update');
          }, 300);

          this.refreshKbsList = !this.refreshKbsList;
          // setTimeout(() => {
          //   this.checkStatusWithRetry(kbNew);
          // }, 2000);
        }, (err) => {
          this.logger.error("[KNOWLEDGE BASES COMP] ERROR add new kb: ", err);

          // Credits refusal (403 13010-13013): the interceptor already shows the alert
          if (isCreditsRefusal(err)) { return; }

          //this.onOpenErrorModal(error);
          Swal.fire({
            title: this.warningTitle,
            text: error,
            showCloseButton: false,
            showCancelButton: true,
            showConfirmButton: false,
            cancelButtonText: this.cancel,
            focusConfirm: false,
          })



        }, () => {
          this.logger.log("[KNOWLEDGE BASES COMP] add new kb *COMPLETED*");
        })
      }
    }, (err) => {
      this.logger.error("[KNOWLEDGE BASES COMP] ERROR delete kb: ", err);
      kb.deleting = false;

      // this.onOpenErrorModal(error);
      Swal.fire({
        title: this.warningTitle,
        text: error,
        showCloseButton: false,
        showCancelButton: true,
        showConfirmButton: false,
        cancelButtonText: this.cancel,
        focusConfirm: false,
      })

    }, () => {
      this.logger.log("[KNOWLEDGE BASES COMP] delete kb *COMPLETE*");
      kb.deleting = false;
    })
  }
  // ---------------- END SERVICE FUNCTIONS --------------- // 


  // ---------------- OPEN AI FUNCTIONS --------------- //

  checkStatusWithRetry(kb) {
    this.logger.log('[KNOWLEDGE BASES COMP] checkStatusWithRetry selectedNamespace id', this.selectedNamespace.id)

    let data = {
      "namespace_list": [],
      // "namespace": this.id_project,
      "namespace": this.selectedNamespace.id,
      "id": kb._id
    }
    var status_msg = "Indexing completed successfully!";
    var status_code = 2;
    var status_label = "done"
    this.openaiService.checkScrapingStatus(data).subscribe((response: any) => {

      // this.logger.log('Risposta ricevuta:', response);
      // if(response.status_code && response.status_code == -1){
      //   // this.logger.log('risorsa non indicizzata');
      //   // this.onRunIndexing(kb);
      //   this.checkStatusWithRetry(kb);
      // }  


      let resource_status: Number;
      if (response.status) {
        resource_status = response.status;
      } else {
        resource_status = response.status_code
      }

      if (response.status == -1) {
        status_msg = "Indexing not yet started";
        status_code = 3;
        status_label = "warning";
      } else if (response.status == 100 || response.status == 200) {
        status_msg = "Indexing in progress";
        status_code = 3;
        status_label = "warning";
      } else if (response.status = 300) {
        // default message already seat
      } else if (response.status == 400) {
        status_code = 4;
        status_label = "dangerous";
        status_msg = "The resource could not be indexed";
      } else {
        this.logger.log("Unrecognized status")
      }

      /**
       *    OLD STATUSES - START 
       */
      if (response.status_code == -1 || response.status_code == 0 || response.status_code == 2) {
        // this.logger.log('riprova tra 10 secondi...');
        // this.updateStatusOfKb(kb._id, response.status_code);
        // timer(20000).subscribe(() => {
        //   this.checkStatusWithRetry(kb);
        // });

        status_msg = "Indexing in progress: " + response.status_code;
        status_code = 3;
        status_label = "warning";
      } else if (response.status_code == 4) { // status == 3 || status == 4
        // this.logger.log('Risposta corretta:', response.status_code);
        status_code = 4;
        status_label = "dangerous";
        status_msg = "The resource could not be indexed " + response.status_code;
      } else {
        //status_msg = "Indicizzazione in corso stato: "+response.status_code;
      }
      /**   
       *    OLD STATUSES - END 
       */

      this.updateStatusOfKb(kb._id, resource_status);
      this.notify.showWidgetStyleUpdateNotification(status_msg, status_code, status_label);
    },
      error => {
        this.logger.error('Error: ', error);
        //-->this.updateStatusOfKb(kb._id, -2);
        status_code = 4;
        status_label = "dangerous";
        status_msg = "Error: " + error.message;
        this.notify.showWidgetStyleUpdateNotification(status_msg, status_code, status_label);
      });
  }

  /**
   * updateStatusOfKb
   */
  private updateStatusOfKb(kb_id, status_code) {
    let kb = this.kbsList.find(item => item._id === kb_id);
    if (kb) kb.status = status_code;
    // this.logger.log('AGGIORNO updateStatusOfKb:', kb_id, status_code, kb);
  }

  private removeKb(kb_id) {
    //this.kbs = this.kbs.filter(item => item._id !== kb_id);
    this.kbsList = this.kbsList.filter(item => item._id !== kb_id);
    // this.logger.log('AGGIORNO kbsList:', this.kbsList);
    this.refreshKbsList = !this.refreshKbsList;
    // this.logger.log('AGGIORNO kbsList:', this.kbsList);
  }


  /**
   * onCheckStatus
   */
  onCheckStatus(kb) {
    this.checkStatusWithRetry(kb);
  }

  /**
   * runIndexing
   */
  onRunIndexing(kb) {
    let data = {
      "id": kb._id,
      "source": kb.source,
      "type": kb.type,
      "content": kb.content ? kb.content : '',
      "namespace": this.selectedNamespace.id
    }

    this.updateStatusOfKb(kb._id, 100);

    this.openaiService.startScraping(data).subscribe((response: any) => {
      this.logger.log("start scraping response: ", response);
      if (response.error) {
        this.notify.showWidgetStyleUpdateNotification(this.msgErrorIndexingKb, 4, 'report_problem');
      } else {
        this.notify.showWidgetStyleUpdateNotification(this.msgSuccesIndexingKb, 2, 'done');
        // this.checkStatusWithRetry(kb);
      }
    }, (error) => {
      this.logger.error("error start scraping response: ", error);
    }, () => {
      this.logger.log("start scraping *COMPLETE*");
    })
  }


  onReloadKbs(params) {
    params.namespace = this.selectedNamespace.id
    this.getListOfKb(params, 'onReloadKbs');
  }
  // ---------------- END OPEN AI FUNCTIONS --------------- //

  createConditionGroupUrl(): FormGroup {
    const namePattern = /^[^&<>]{3,}$/;
    return this.formBuilder.group({
      url: ['', [Validators.required, Validators.pattern('(https?://)?([\\da-z.-]+)\\.([a-z.]{2,6})[/\\w .-]*/?')]],
      name: ['', [Validators.required, Validators.pattern(namePattern)]]
    })
  }

  createConditionGroupContent(): FormGroup {
    const contentPattern = /^[^&<>]{3,}$/;
    const namePattern = /^[^&<>]{3,}$/;
    return this.formBuilder.group({
      content: ['', [Validators.required, Validators.pattern(contentPattern)]],
      name: ['', [Validators.required, Validators.pattern(namePattern)]]
    })
  }

  onChangeInput(event, type): void {
    if (type === 'url') {
      if (this.kbFormUrl.valid) {
        this.buttonDisabled = false;
      } else {
        this.buttonDisabled = true;
      }
    } else if (type === 'text') {
      if (this.kbFormContent.valid) {
        this.buttonDisabled = false;
      } else {
        this.buttonDisabled = true;
      }
    }
  }

  trackUserActioOnKB(event: any) {
    if (!isDevMode()) {
      if (window['analytics']) {
        let userFullname = ''
        if (this.CURRENT_USER.firstname && this.CURRENT_USER.lastname) {
          userFullname = this.CURRENT_USER.firstname + ' ' + this.CURRENT_USER.lastname
        } else if (this.CURRENT_USER.firstname && !this.CURRENT_USER.lastname) {
          userFullname = this.CURRENT_USER.firstname
        }
        try {
          window['analytics'].identify(this.CURRENT_USER._id, {
            name: userFullname,
            email: this.CURRENT_USER.email,
            plan: this.profile_name

          });
        } catch (err) {
          // this.logger.error('identify Invite Sent Profile error', err);
        }
        try {
          window['analytics'].track(event, {
            "type": "organic",
            "username": userFullname,
            "email": this.CURRENT_USER.email,
            'userId': this.CURRENT_USER._id,
            'page': this.callingPage

          }, {
            "context": {
              "groupId": this.id_project
            }
          });
        } catch (err) {
          // this.logger.error('track Invite Sent event error', err);
        }
        try {
          window['analytics'].group(this.id_project, {
            name: this.project_name,
            plan: this.profile_name + ' plan',
          });
        } catch (err) {
          // this.logger.error('group Invite Sent error', err);
        }
      }
    }
  }

  /**
   * 
   */
  checkAllStatuses() {
    this.logger.log('[KNOWLEDGE BASES COMP] checkAllStatuses: ', this.kbsList);
    this.kbsList.forEach(kb => {
      //if(kb.status == -1){
      //   this.onRunIndexing(kb);
      //} else 
      this.updateStatusOfKb(kb._id, 3);
      // if(kb.status == -1 || kb.status == 0 || kb.status == 2) {
      //   this.checkStatusWithRetry(kb);
      // }
    });
  }



  showHideSecret(target) {
    this.gptkeyVisible = !this.gptkeyVisible;
    // let el = <HTMLInputElement>document.getElementById(target);
    // if (el.type === "password") {
    //   this.gptkeyVisible = true;
    //   el.type = "text";
    // } else {
    //   this.gptkeyVisible = false;
    //   el.type = "password"
    // }
  }







  openSecretsModal() {
    this.missingGptkeyModal = 'none';
    setTimeout(() => {
      this.secretsModal = 'block';
      // if (this.kbSettings.gptkey) {
      //   let el = <HTMLInputElement>document.getElementById('gptkey-key');
      //   el.type = "password"
      //   this.gptkeyVisible = false;
      // } else {
      //   this.gptkeyVisible = true;
      // }
    }, 600);
  }

  openMissingGptkeyModal() {
    this.missingGptkeyModal = 'block';
  }

  closeAddKnowledgeBaseModal() {
    this.addKnowledgeBaseModal = 'none';
    // this.newKb = { name: '', url: '' }
  }

  closeSecretsModal() {
    this.secretsModal = 'none';
  }

  closeMissingGptkeyModal() {
    this.missingGptkeyModal = 'none';
  }

  closeDeleteKnowledgeBaseModal() {
    this.deleteKnowledgeBaseModal = 'none';
    this.baseModalDelete = false;
  }

  // closeDeleteNamespaceModal() {
  //   this.showDeleteNamespaceModal = false;
  // }

  contactSalesForChatGptKey() {
    this.closeSecretsModal()
    window.open(`mailto:support@tiledesk.com?subject=I don't have a GPT-Key`);
  }


  // ************** DELETE **************** //
  onDeleteKnowledgeBase(kb) {
    this.onDeleteKb(kb);
    // this.baseModalDelete = false;
  }



  presentModalDefautNamespaceCannotBeDeleted() {
    Swal.fire({
      title: this.translate.instant("Warning"),
      text: this.translate.instant('KbPage.TheDefaultNamespaceCannotBeDeleted'),
      icon: "warning",
      showCloseButton: false,
      showCancelButton: false,
      confirmButtonText: 'Ok',
      // confirmButtonColor: "var(--blue-light)",
      focusConfirm: false,
      // reverseButtons: true,
    })
  }


  // ************** PREVIEW **************** //









  onOpenErrorModal(response) {
    this.errorMessage = response;
    this.baseModalError = true;
  }


  // ************** CLOSE ALL MODAL **************** //
  onCloseBaseModal() {
    this.listSitesOfSitemap = [];
    this.baseModalDelete = false;
    this.baseModalPreview = false;
    this.baseModalPreviewSettings = false;
    this.baseModalError = false;
    this.baseModalDetail = false;
    this.typeKnowledgeBaseModal = '';
  }

  goToKbDoc() {
    const url = URL_kb;
    window.open(url, '_blank');
  }

  onQuestionsTabRefresh() {
    if (this.questionsSubTab === 'answered') {
      this.refreshAnsweredQuestions();
    } else {
      this.refreshUnansweredQuestions();
    }
  }

  onToggleQuestionsDateSort(): void {
    if (this.questionsSubTab === 'answered') {
      this.answeredQuestionsDirection = this.answeredQuestionsDirection === -1 ? 1 : -1;
      this.refreshAnsweredQuestions();
    } else {
      this.unansweredQuestionsDirection = this.unansweredQuestionsDirection === -1 ? 1 : -1;
      this.refreshUnansweredQuestions();
    }
  }

  onAnsweredQuestionsSearchChange(): void {
    this.scheduleQuestionsSearchReload();
  }

  onUnansweredQuestionsSearchChange(): void {
    this.scheduleQuestionsSearchReload();
  }

  private scheduleQuestionsSearchReload(): void {
    // Durante il debounce la query/ngModel è già aggiornata ma la lista no: senza spinner
    // comparirebbe per un attimo il placeholder “nessuna domanda” (lista vuota + ricerca vuota).
    this.showUQTableSpinner = true;
    if (this.questionsSearchDebounceTimer != null) {
      clearTimeout(this.questionsSearchDebounceTimer);
    }
    this.questionsSearchDebounceTimer = setTimeout(() => {
      this.questionsSearchDebounceTimer = null;
      if (this.questionsSubTab === 'answered') {
        this.refreshAnsweredQuestions();
      } else {
        this.refreshUnansweredQuestions();
      }
    }, 400);
  }

  onQuestionsTabLoadMore() {
    if (this.questionsSubTab === 'answered') {
      this.loadMoreAnsweredQuestions();
    } else {
      this.loadMoreUnansweredQuestions();
    }
  }

  onAddFaqFromUnanswered(event: {q: any, done: (success: boolean) => void}) {
    if (this.questionsSubTab === 'answered') {
      event.done(false);
      return;
    }
    // Apre la modale FAQ con la domanda precompilata
    const question = event.q?.question;
    this.logger.log('[KNOWLEDGE BASES COMP] AddFaqsevent', event);
    const dialogRef = this.dialog.open(ModalFaqsComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '600px',
      autoFocus: false,
      position: { top: '60px' },
      data: {
        selectedNamespace: this.selectedNamespace,
        prefillKb: {
          name: question,
          content: '',
          type: 'faq',
          source: question,
          id_project: this.id_project,
          namespace: this.selectedNamespace?.name,
          _id: ''
        }
      },
    });
    this.logger.log('[KNOWLEDGE BASES COMP] presentModalAddFaqs from unanswered')
    dialogRef.afterClosed().subscribe(result => {
      this.logger.log('[Modal Add FAQs] Dialog result (afterClosed): ', result);
      // Se la modale è stata chiusa con successo (FAQ salvata)
      if (result && result.isSingle === "true" && result.body) {
        // Qui puoi anche attendere la risposta del servizio se serve
        if (this.questionsSubTab === 'unanswered') {
          this.unansweredQuestions = this.unansweredQuestions.filter(item => item['_id'] !== event.q['_id']);
          if (this.unansweredQuestionsCount > 0) {
            this.unansweredQuestionsCount--;
          }
        }
        this.onAddKb(result.body, event.done);
      } else {
        // Annullato o errore
        event.done(false);
      }
    });
  }

  loadAnsweredQuestions(page: number = 0, append: boolean = false) {
    if (!this.id_project || !this.selectedNamespace?.id) {
      this.showUQTableSpinner = false;
      this.isLoadingAnswered = false;
      this.isLoadingMoreAnswered = false;
      return;
    }

    if (page === 0 && !append) {
      this.isLoadingAnswered = true;
      this.showUQTableSpinner = true;
      this.answeredQuestionsPage = 0;
    } else {
      this.isLoadingMoreAnswered = true;
    }

    this.unansweredQuestionsService
      .getAnsweredQuestions(
        this.id_project,
        this.selectedNamespace.id,
        KB_DEFAULT_PARAMS.LIMIT,
        page,
        'createdAt',
        this.answeredQuestionsDirection,
        this.answeredQuestionsSearch
      )
      .subscribe(
        (res) => {
          const rawQuestions = res['questions'] || [];
          const questions = rawQuestions.map((item: any) => this.normalizeAnsweredQuestionItem(item));

          if (append) {
            this.answeredQuestions = [...this.answeredQuestions, ...questions];
          } else {
            this.answeredQuestions = questions;
          }

          if (res['total'] !== undefined) {
            this.answeredQuestionsCount = res['total'];
          } else if (res['count'] !== undefined) {
            this.answeredQuestionsCount = res['count'];
          } else {
            this.answeredQuestionsCount = this.answeredQuestions.length;
          }

          const loadedCount = this.answeredQuestions.length;
          this.hasMoreAnsweredQuestions = loadedCount < this.answeredQuestionsCount;

          this.isLoadingAnswered = false;
          this.showUQTableSpinner = false;
          this.isLoadingMoreAnswered = false;
          this.answeredQuestionsPage = page;


          this.logger.log('[KnowledgeBasesComponent] Loaded answered questions:', {
            page,
            loaded: questions.length,
            total: this.answeredQuestions.length,
            count: this.answeredQuestionsCount,
            hasMore: this.hasMoreAnsweredQuestions,
          });
        },
        (err) => {
          this.isLoadingAnswered = false;
          this.showUQTableSpinner = false;
          this.isLoadingMoreAnswered = false;
          if (!append) {
            this.answeredQuestions = [];
          }
          this.logger.error('[KnowledgeBasesComponent] Error loading answered questions', err);
        }
      );
  }

  loadMoreAnsweredQuestions() {
    const nextPage = this.answeredQuestionsPage + 1;
    this.loadAnsweredQuestions(nextPage, true);
  }

  refreshAnsweredQuestions() {
    this.answeredQuestionsPage = 0;
    this.loadAnsweredQuestions(0, false);
  }

  loadUnansweredQuestions(page: number = 0, append: boolean = false) {
    if (!this.id_project || !this.selectedNamespace?.id) {
      this.showUQTableSpinner = false;
      this.isLoadingUnanswered = false;
      this.isLoadingMoreUnanswered = false;
      return;
    }

    if (page === 0 && !append) {
      this.isLoadingUnanswered = true;
      this.showUQTableSpinner = true;
      this.unansweredQuestionsPage = 0;
    } else {
      this.isLoadingMoreUnanswered = true;
    }
    
    this.unansweredQuestionsService.getUnansweredQuestions(
      this.id_project,
      this.selectedNamespace.id,
      KB_DEFAULT_PARAMS.LIMIT,
      page,
      'createdAt',
      this.unansweredQuestionsDirection,
      this.unansweredQuestionsSearch
    )
      .subscribe(
        (res) => {
          const questions = res['questions'] || [];
          
          if (append) {
            // Append new questions to existing list
            this.unansweredQuestions = [...this.unansweredQuestions, ...questions];
          } else {
            // Replace list with new questions
            this.unansweredQuestions = questions;
          }
          
          // Update count if available in response
          if (res['total'] !== undefined) {
            this.unansweredQuestionsCount = res['total'];
          } else if (res['count'] !== undefined) {
            this.unansweredQuestionsCount = res['count'];
          } else {
            // Fallback: use length if no count provided
            this.unansweredQuestionsCount = this.unansweredQuestions.length;
          }
          
          // Calculate if there are more questions to load
          const loadedCount = this.unansweredQuestions.length;
          this.hasMoreUnansweredQuestions = loadedCount < this.unansweredQuestionsCount;
          
          this.isLoadingUnanswered = false;
          this.showUQTableSpinner = false;
          this.isLoadingMoreUnanswered = false;
          this.unansweredQuestionsPage = page;

          
          this.logger.log('[KnowledgeBasesComponent] Loaded unanswered questions:', {
            page,
            loaded: questions.length,
            total: this.unansweredQuestions.length,
            count: this.unansweredQuestionsCount,
            hasMore: this.hasMoreUnansweredQuestions
          });
        },
        (err) => {
          this.isLoadingUnanswered = false;
          this.showUQTableSpinner = false;
          this.isLoadingMoreUnanswered = false;
          if (!append) {
            this.unansweredQuestions = [];
          }
          this.logger.error('[KnowledgeBasesComponent] Error loading unanswered questions', err);
        }
      );
  }

  loadMoreUnansweredQuestions() {
    const nextPage = this.unansweredQuestionsPage + 1;
    this.loadUnansweredQuestions(nextPage, true);
  }

  refreshUnansweredQuestions() {
    this.unansweredQuestionsPage = 0;
    this.loadUnansweredQuestions(0, false);
  }

  private sanitizeForNotification(value: string): string {
    if (!value) return '';
    // Escape HTML special characters for safe display in notifications
    return value
      .replace(/&/g, '&amp;')  // Must be first
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }


  /**
   * Last 3 weeks (21 calendar days) including today, in the project timezone
   * (Hours tzname, else browser). Half-open [from, to) with local midnights.
   */
  private getChartsLast3WeeksRange(): { startDate: string; endDate: string; timeZone: string } {
    const timeZone = this.kbService.getProjectTimezone();
    const { from, to } = this.kbService.getLastNDaysChartRange(21);
    return {
      startDate: from,
      endDate: to,
      timeZone,
    };
  }

  getAnwseredUnansweredQuestionsForCharts() {
    if (!this.isKbStatsChartsEnabled) {
      return;
    }

    const namespaceId = this.selectedNamespace?.id;
    if (!namespaceId) {
      this.kbStatsAnsweredCount = 0;
      this.kbStatsUnansweredCount = 0;
      this.kbChartPoints = [];
      this.logger.warn('[KnowledgeBasesComponent] getAnwseredUnansweredQuestionsForCharts skipped: no selectedNamespace');
      return;
    }

    const requestId = ++this.kbChartsRequestId;
    this.kbChartsLoading = true;
    this.disposeKbCharts();
    const { startDate, endDate, timeZone } = this.getChartsLast3WeeksRange();

    this.kbService.getAnwseredUnansweredQuestionsForCharts(startDate, endDate, namespaceId)
      .subscribe({
        next: (res) => {
          if (requestId !== this.kbChartsRequestId) { return; }
          const dayKeys = buildLastNLocalDayKeys(21, timeZone);
          this.kbChartPoints = alignPointsToDayKeys(dayKeys, parseKbOverTimeResponse(res, timeZone));
          this.applyKbChartStatsFromPoints(this.kbChartPoints);
          this.kbChartsLoading = false;
          this.cdr.detectChanges();
          this.scheduleKbChartsRender();
          this.logger.log('[KnowledgeBasesComponent] Loaded questions stats for charts', res);
        },
        error: (err) => {
          if (requestId !== this.kbChartsRequestId) { return; }
          this.kbChartPoints = [];
          this.kbStatsAnsweredCount = 0;
          this.kbStatsUnansweredCount = 0;
          this.kbChartsLoading = false;
          this.disposeKbCharts();
          this.cdr.markForCheck();
          this.logger.error('[KnowledgeBasesComponent] Error loading questions stats for charts', err);
        },
      });
  }

  @HostListener('window:resize')
  onKbChartsResize(): void {
    this.answeredChart?.resize();
    this.unansweredChart?.resize();
    this.answerRateChart?.resize();
  }

  private disposeKbCharts(): void {
    this.answeredChart?.dispose();
    this.unansweredChart?.dispose();
    this.answerRateChart?.dispose();
    this.answeredChart = undefined;
    this.unansweredChart = undefined;
    this.answerRateChart = undefined;
    this.disposeChartOnElement(this.kbAnsweredChartRef?.nativeElement);
    this.disposeChartOnElement(this.kbUnansweredChartRef?.nativeElement);
    this.disposeChartOnElement(this.kbAnswerRateChartRef?.nativeElement);
  }

  private disposeChartOnElement(el?: HTMLDivElement | null): void {
    if (!el) { return; }
    const existing = echarts.getInstanceByDom(el);
    existing?.dispose();
  }

  /** Wait until chart containers are in the DOM with non-zero size (avoids blank charts). */
  private scheduleKbChartsRender(attempt = 0): void {
    const maxAttempts = 15;
    if (this.kbChartsLoading || !this.kbChartPoints.length) { return; }

    const answeredEl = this.kbAnsweredChartRef?.nativeElement;
    const unansweredEl = this.kbUnansweredChartRef?.nativeElement;
    const rateEl = this.kbAnswerRateChartRef?.nativeElement;
    const elements = [answeredEl, unansweredEl, rateEl];

    if (elements.some((el) => !el)) {
      if (attempt < maxAttempts) {
        requestAnimationFrame(() => this.scheduleKbChartsRender(attempt + 1));
      }
      return;
    }

    const layoutReady = elements.every(
      (el) => (el?.clientWidth ?? 0) > 0 && (el?.clientHeight ?? 0) > 0,
    );
    if (!layoutReady && attempt < maxAttempts) {
      requestAnimationFrame(() => this.scheduleKbChartsRender(attempt + 1));
      return;
    }

    this.renderKbCharts();
  }

  onKbChartTitleClick(chartId: AnalyticsKbChartId): void {
    if (!this.PERMISSION_TO_VIEW_ANALYTICS) {
      this.notify.presentDialogNoPermissionToViewThisSection();
      return;
    }

    const kbId = this.selectedNamespace?.id;
    if (!this.id_project || !kbId) {
      return;
    }
    const { startDate, endDate } = this.getChartsLast3WeeksRange();
    this.analyticsEmbedService.queueKbChartClick({
      chartId,
      kbId,
      projectId: this.id_project,
      from: startDate,
      to: endDate,
    });
    this.router.navigate(['project', this.id_project, 'analytics']);
  }

  private renderKbCharts(): void {
    const answeredEl = this.kbAnsweredChartRef?.nativeElement;
    const unansweredEl = this.kbUnansweredChartRef?.nativeElement;
    const rateEl = this.kbAnswerRateChartRef?.nativeElement;
    if (!answeredEl || !unansweredEl || !rateEl || !this.kbChartPoints.length) { return; }

    const answeredLabel = this.translate.instant('KbPage.KbStatsAnswered');
    const unansweredLabel = this.translate.instant('KbPage.KbStatsUnanswered');
    const rateLabel = this.translate.instant('KbPage.KbStatsAnswerRate');
    const sharedCountMax = computeKbBarChartsSharedCountMax(this.kbChartPoints);

    this.disposeChartOnElement(answeredEl);
    this.disposeChartOnElement(unansweredEl);
    this.disposeChartOnElement(rateEl);

    this.answeredChart = echarts.init(answeredEl);
     this.answeredChart.setOption(
      buildAnsweredBarChartOption(this.kbChartPoints, answeredLabel, sharedCountMax),
      { notMerge: true },
    );

    this.unansweredChart = echarts.init(unansweredEl);
    this.unansweredChart.setOption(
      buildUnansweredBarChartOption(this.kbChartPoints, unansweredLabel, sharedCountMax),
      { notMerge: true },
    );

    this.answerRateChart = echarts.init(rateEl);
    this.answerRateChart.setOption(
      buildAnswerRateChartOption(this.kbChartPoints, rateLabel),
      { notMerge: true },
    );

    requestAnimationFrame(() => {
      this.answeredChart?.resize();
      this.unansweredChart?.resize();
      this.answerRateChart?.resize();
    });
  }

}
