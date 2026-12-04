// tslint:disable:max-line-length
import { Component, OnInit, ElementRef, AfterContentChecked, AfterViewInit, AfterViewChecked, OnDestroy, Inject } from '@angular/core';
// import { ROUTES } from '../sidebar/sidebar.component';
import { DOCUMENT, Location, LocationStrategy, PathLocationStrategy } from '@angular/common';
import { ConnectedPosition } from '@angular/cdk/overlay';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AuthService } from '../../core/auth.service';
import { TranslateService } from '@ngx-translate/core';
import { AuthGuard } from '../../core/auth.guard';
import { Router, NavigationEnd, Event as NavigationEvent } from '@angular/router';

import { Project } from '../../models/project-model';
import { UsersService } from '../../services/users.service';

import { isDevMode } from '@angular/core';
import { UploadImageService } from '../../services/upload-image.service';
import { UploadImageNativeService } from '../../services/upload-image-native.service';
import { NotifyService } from '../../core/notify.service';
import { DashboardToastrService } from '../../core/dashboard-toastr.service';
// import * as moment from 'moment';
import moment from "moment";
import { ProjectPlanService } from '../../services/project-plan.service';
import { ProjectService } from '../../services/project.service';

import { WsRequestsService } from '../../services/websocket/ws-requests.service';
import { AppConfigService } from '../../services/app-config.service';


// import { publicKey } from '../../utils/util';
// import { public_Key } from '../../utils/util';
// import { environment } from '../../../environments/environment';
import { Subject } from 'rxjs';
import { filter, skip, takeUntil, throttleTime } from 'rxjs/operators'
import { Subscription } from 'rxjs'

// import brand from 'assets/brand/brand.json';
import { BrandService } from './../../services/brand.service';
import { LocalDbService } from '../../services/users-local-db.service';
import { LoggerService } from '../../services/logger/logger.service';
import { AgentTokensUsage, QuotesService } from 'app/services/quotes.service';
import { PricingBaseComponent } from 'app/pricing/pricing-base/pricing-base.component';
import { APP_SUMO_PLAN_NAME, PLAN_NAME, URL_understanding_default_roles } from 'app/utils/util';
import { SleekplanApiService } from 'app/services/sleekplan-api.service';
import { LogoutModalComponent } from 'app/auth/logout-modal/logout-modal.component';
import { MatDialog } from '@angular/material/dialog';
import { SleekplanSsoService } from 'app/services/sleekplan-sso.service';
import { SleekplanService } from 'app/services/sleekplan.service';
import { browserRefresh } from 'app/app.component';
import { PERMISSIONS } from 'app/utils/permissions.constants';
import { RolesService } from 'app/services/roles.service';
import { NavigationService } from 'app/services/navigation.service';
import { isRequestVisibleToAgent } from 'app/utils/request-visibility.util';
import { CreditsService, CreditsSummary } from 'app/services/credits.service';
import { ExecutionsService } from 'app/services/executions.service';
import { canViewExecutions } from 'app/bots/executions/executions.models';
import { isExecutionDetailPath, monitorNavbarTitle } from 'app/bots/executions/monitor-tabs/monitor-title';


const Swal = require('sweetalert2')

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.scss']
})
export class NavbarComponent extends PricingBaseComponent implements OnInit, AfterViewInit, AfterContentChecked, OnDestroy, AfterViewChecked {
  public browserRefresh: boolean;
  PLAN_NAME = PLAN_NAME;
  // PLANS_LIST = PLANS_LIST;
  APP_SUMO_PLAN_NAME = APP_SUMO_PLAN_NAME;
  appSumoProfile: string;
  prjct_profile_name_for_segment: string;
  URL_UNDERSTANDING_DEFAULT_ROLES = URL_understanding_default_roles
  // used to unsuscribe from behaviour subject
  private unsubscribe$: Subject<any> = new Subject<any>();
  /**
   * Ends only with the navbar. goToCreateProject() completes unsubscribe$ while the navbar stays alive
   * (it is not destroyed when the user goes to create a project), so the credits subscription cannot use it:
   * the chip would keep the credits of the previous project.
   */
  private creditsUnsubscribe$: Subject<void> = new Subject<void>();

  // tparams = brand;
  tparams: any;
  // translationParams: any;

  // public_Key = environment.t2y12PruGU9wUtEGzBJfolMIgK; // now get from appconfig
  public_Key: string;

  private listTitles: any[];
  location: Location;
  private toggleButton: any;
  private sidebarVisible: boolean;
  unservedRequestCount: number;
  currentUserRequestCount: number;

  value: number
  valueText: string;
  lastRequest: any;
  audio: any;
  membersObjectInRequestArray: any;
  currentUserFireBaseUID: string;
  user: any;
  LOCAL_STORAGE_CURRENT_USER: any;
  // CURRENT_USER_UID_IS_BETWEEN_MEMBERS = false;
  // SHOW_NOTIFICATION_FOR_REQUEST_RECIPIENT: boolean;
  LOCAL_STORAGE_LAST_REQUEST_RECIPIENT: string;
  USER_IS_SIGNED_IN: boolean;
  routerLink = 'routerLink="/analytics"'

  notify: any;
  private shown_requests = {};
  private shown_my_requests = {};
  /** After refresh live-arm: next list publish only seeds shown_requests (no toast). */
  private pendingLiveArmSeed = false;
  /**
   * After project enter: keep forcing a full unserved publish until the WS list
   * for the new project actually has data (republish often races an empty list).
   */
  private forceNextUnservedPublish = false;
  salesEmail: string;

  project: Project;
  projectUser_id: string;
  route: string;

  DETECTED_CHAT_PAGE = false;
  // DETECTED_PROJECT_PAGE = false;
  // DETECTED_LOGIN_PAGE = false;
  // DETECTED_SIGNUP_PAGE = false;
  HIDE_PENDING_EMAIL_NOTIFICATION = true;

  DETECTED_USER_PROFILE_PAGE = false;

  // CHAT_BASE_URL = environment.chat.CHAT_BASE_URL; // moved
  // CHAT_BASE_URL = environment.CHAT_BASE_URL; // now get from appconfig
  CHAT_BASE_URL: string;

  displayLogoutModal = 'none';

  APP_IS_DEV_MODE: boolean;

  userProfileImageExist: boolean;
  userImageHasBeenUploaded: boolean;
  userProfileImageurl: string;
  timeStamp: any;

  HAS_OPENED_THE_CHAT: boolean;
  IS_AVAILABLE: boolean;
  projectId: string;

  prjct_profile_name: string;
  profile_name: string;
  prjct_profile_type: string;
  prjct_trial_expired: boolean;

  prjc_trial_days_left: number;
  prjc_trial_days_left_percentage: number;
  browserLang!: string;
  subscription_end_date: any;
  subscription_is_active: boolean;
  HOME_ROUTE_IS_ACTIVE: boolean;
  projects: any;
  // isVisible: boolean;

  storageBucket: string;
  baseUrl: string;

  currentUserId: string;
  /** project_user.createdAt for request visibility: project */
  projectUserCreatedAt: string | Date | null = null;
  subscription: Subscription;
  ROLE_IS_AGENT: boolean;
  USER_ROLE: string;
  IS_REQUEST_FOR_PANEL_ROUTE: boolean;
  IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE: boolean;

  NOTIFICATION_SOUND: string;
  storedValuePrefix = 'dshbrd----'
  hasPlayed = false
  MT: boolean
  OPERATING_HOURS_ACTIVE: boolean;
  TESTSITE_BASE_URL: string;
  projectName: string;

  onlyOwnerCanManageTheAccountPlanMsg: string;
  learnMoreAboutDefaultRoles: string;
  flag_url: string;
  dsbrd_lang: string;
  tlangparams: any;

  // QUOTES
  isVisibleQuoteBtn: boolean;
  isVisiblePay: boolean
  requests_count = 0;
  requests_perc = 0;
  requests_limit = 0;

  messages_count = 0;
  messages_perc = 0;
  messages_limit = 0;

  email_count = 0;
  email_perc = 0;
  email_limit = 0;

  tokens_count = 0;
  tokens_perc = 0;
  tokens_limit = 0;

  /** Design Studio AI agent tokens; null when the server does not return agent_tokens (indicator hidden). */
  agentTokensUsage: AgentTokensUsage | null = null;

  voice_count = 0;
  voice_perc = 0;
  voice_limit = 0;
  voice_limit_in_sec = 0;
  voice_count_min_sec: any;

  voiceRunnedOut: boolean = false;
  diplayVXMLVoiceQuota: boolean;

  requestsPieStroke: string;
  requestsPieGreenStroke: boolean;
  requestsPieYellowStroke: boolean;
  requestsPieOrangeStroke: boolean;
  requestsPieRedStroke: boolean;

  project_limits: any;
  isOpenCurrentUsageMenu: boolean = false;

  openedConversations: number = 0;
  closedConversations: number = 0;

  conversationsRunnedOut: boolean = false;
  emailsRunnedOut: boolean = false;
  tokensRunnedOut: boolean = false;

  /** CDK hover help on quota alert icons (aligned with home Current usage). */
  quotaHelpOpen: 'conversations' | 'tokens' | 'agent_tokens' | 'email' | 'voice' | null = null;
  private quotaHelpCloseTimeout: ReturnType<typeof setTimeout> | null = null;
  quotaHelpPositions: ConnectedPosition[] = [
    {
      originX: 'start',
      originY: 'center',
      overlayX: 'end',
      overlayY: 'center',
      offsetX: -12,
    },
  ];

  get isQuotaOwner(): boolean {
    return this.USER_ROLE === 'owner';
  }

  startSlot: string;
  endSlot: string;
  /** Data fine periodo quota da POST /quotes (`slot.endDate`), formattata per il menu usage. */
  quotaResetEndDateLabel: string | null = null;
  /** Credits of the project when it is metered in credits: replaces the quotas in the usage menu */
  credits: CreditsSummary | null = null;

  /** Name of the plan from the project profile (Pro, Custom, ...), shown in the badge of the credits panel */
  creditsPlanName: string | null = null;

  /** Colour group of the plan badge in the credits panel: same colours as the plan badges of the home */
  get creditsPlanTone(): string | null {
    if (this.creditsIsTrial) {
      return 'trial';
    }
    switch (this.creditsPlanName) {
      case PLAN_NAME.A:
      case PLAN_NAME.D:
        return 'green';
      case PLAN_NAME.B:
      case PLAN_NAME.E:
        return 'cyan';
      case PLAN_NAME.C:
      case PLAN_NAME.F:
        return 'purple';
      case PLAN_NAME.EE:
        return 'blue';
      default:
        return null;
    }
  }

  /** Trial (or trial ended): the date of the panel is the end of the trial, not the renewal of the period */
  get creditsIsTrial(): boolean {
    const status = this.credits?.billing?.status;
    return status === 'trial' || status === 'trial_ended';
  }

  /** Percentage (0-100) of the included credits left in the period: shown in the ring of the credits panel */
  get creditsIncludedPercent(): number {
    return Math.round(this.creditsIncludedRatio * 100);
  }

  /** stroke-dasharray of the ring of the credits panel (circle with r = 40) */
  get creditsRingDash(): string {
    const circumference = 2 * Math.PI * 40;
    return (circumference * this.creditsIncludedRatio) + ' ' + circumference;
  }

  private get creditsIncludedRatio(): number {
    const included = this.credits?.balance?.included;
    const total = this.credits?.includedCredits;
    if (!total || !included || included <= 0) {
      return 0;
    }
    return Math.min(1, included / total);
  }

  newChangelogCount: boolean;
  // lastSeen: number = 0; // Replace with actual last seen timestamp (e.g., from user preferences)
  PERMISSION_TO_CHANGE_PROJECT: boolean;
  PERMISSION_TO_SIMULATE_CONVERSATION: boolean;
  PERMISSION_TO_VIEW_QUOTA_USAGE: boolean;
  PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS:boolean;

  currentTitle: string ;
  currentIcon: SafeHtml | null = null;

  // SVG icons constants (raw strings)
  private readonly SVG_KEYBOARD_ARROW_LEFT = '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 0 24 24" width="24px" fill="#555"><path d="M0 0h24v24H0V0z" fill="none"/><path d="M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6 6 6 1.41-1.41z"/></svg>';
  private readonly SVG_FAMILY_HISTORY = '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 0 24 24" width="24px" fill="#555"><path d="M12,21.9c-1,0-1.8-0.3-2.5-1c-0.7-0.7-1-1.5-1-2.5c0-0.8,0.3-1.6,0.8-2.2c0.5-0.6,1.2-1,1.9-1.2v-2.3H5.5V9H3 V2.5h6.4V9H7v2.3h10V8.9c-0.8-0.2-1.4-0.6-1.9-1.2c-0.5-0.6-0.8-1.3-0.8-2.2c0-1,0.3-1.8,1-2.5c0.7-0.7,1.5-1,2.5-1 c1,0,1.8,0.3,2.5,1c0.7,0.7,1,1.5,1,2.5c0,0.8-0.3,1.6-0.8,2.2c-0.5,0.6-1.2,1-1.9,1.2v3.9h-5.7v2.3c0.8,0.2,1.4,0.6,1.9,1.2 c0.5,0.6,0.8,1.3,0.8,2.2c0,1-0.3,1.8-1,2.5C13.8,21.6,13,21.9,12,21.9z M17.8,7.5c0.5,0,1-0.2,1.4-0.6c0.4-0.4,0.6-0.8,0.6-1.4 c0-0.5-0.2-1-0.6-1.4c-0.4-0.4-0.8-0.6-1.4-0.6c-0.5,0-1,0.2-1.4,0.6C16,4.5,15.8,5,15.8,5.5c0,0.5,0.2,1,0.6,1.4S17.2,7.5,17.8,7.5 z M4.5,7.5H8V4H4.5C4.5,4,4.5,7.5,4.5,7.5z M12,20.4c0.5,0,1-0.2,1.4-0.6S14,19,14,18.5s-0.2-1-0.6-1.4c-0.4-0.4-0.8-0.6-1.4-0.6 c-0.5,0-1,0.2-1.4,0.6S10,17.9,10,18.5s0.2,1,0.6,1.4C11,20.2,11.5,20.4,12,20.4z"/></svg>';
  private readonly SVG_SETTINGS = '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 0 24 24" width="24px" fill="#555"><path d="M0 0h24v24H0V0z" fill="none"/><path d="M19.43 12.98c.04-.32.07-.64.07-.98 0-.34-.03-.66-.07-.98l2.11-1.65c.19-.15.24-.42.12-.64l-2-3.46c-.09-.16-.26-.25-.44-.25-.06 0-.12.01-.17.03l-2.49 1c-.52-.4-1.08-.73-1.69-.98l-.38-2.65C14.46 2.18 14.25 2 14 2h-4c-.25 0-.46.18-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1c-.06-.02-.12-.03-.18-.03-.17 0-.34.09-.43.25l-2 3.46c-.13.22-.07.49.12.64l2.11 1.65c-.04.32-.07.65-.07.98 0 .33.03.66.07.98l-2.11 1.65c-.19.15-.24.42-.12.64l2 3.46c.09.16.26.25.44.25.06 0 .12-.01.17-.03l2.49-1c.52.4 1.08.73 1.69.98l.38 2.65c.03.24.24.42.49.42h4c.25 0 .46-.18.49-.42l.38-2.65c.61-.25 1.17-.59 1.69-.98l2.49 1c.06.02.12.03.18.03.17 0 .34-.09.43-.25l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.65zm-1.98-1.71c.04.31.05.52.05.73 0 .21-.02.43-.05.73l-.14 1.13.89.7 1.08.84-.7 1.21-1.27-.51-1.04-.42-.9.68c-.43.32-.84.56-1.25.73l-1.06.43-.16 1.13-.2 1.35h-1.4l-.19-1.35-.16-1.13-1.06-.43c-.43-.18-.83-.41-1.23-.71l-.91-.7-1.06.43-1.27.51-.7-1.21 1.08-.84.89-.7-.14-1.13c-.03-.31-.05-.54-.05-.74s.02-.43.05-.73l.14-1.13-.89-.7-1.08-.84.7-1.21 1.27.51 1.04.42.9-.68c.43-.32.84-.56 1.25-.73l1.06-.43.16-1.13.2-1.35h1.39l.19 1.35.16 1.13 1.06.43c.43.18.83.41 1.23.71l.91.7 1.06-.43 1.27-.51.7 1.21-1.07.85-.89.7.14 1.13zM12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm0 6c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"/></svg>';

  // Sanitized SVG references (initialized in constructor)
  private sanitizedKeyboardArrowLeft: SafeHtml;
  private sanitizedFamilyHistory: SafeHtml;
  private sanitizedSettings: SafeHtml;

  IS_OPEN_SETTINGS_SIDEBAR: boolean;

  // Same gate as the Monitor tab bar (monitor-tabs). The page title stays Conversazioni or Esecuzioni.
  private monitorTabsPermitted = false;

  constructor(
    @Inject(DOCUMENT) private document: Document,
    location: Location,
    private element: ElementRef,
    public auth: AuthService,
    public authguard: AuthGuard,
    private translate: TranslateService,
    private router: Router,
    private usersService: UsersService,
    private uploadImageService: UploadImageService,
    private uploadImageNativeService: UploadImageNativeService,
    public notifyService: NotifyService,
    public prjctPlanService: ProjectPlanService,
    private projectService: ProjectService,
    public wsRequestsService: WsRequestsService,
    public appConfigService: AppConfigService,
    public brandService: BrandService,
    public localDbService: LocalDbService,
    private logger: LoggerService,
    private quotesService: QuotesService,
    private sleekplanApi: SleekplanApiService,
    public dialog: MatDialog,
    private sleekplanSsoService: SleekplanSsoService,
    private sleekplanService: SleekplanService,
    public rolesService: RolesService,
    private navSvc: NavigationService,
    private sanitizer: DomSanitizer,
    private creditsService: CreditsService,
    private executionsService: ExecutionsService
  ) {

    super(prjctPlanService, notifyService);

    // Initialize sanitized SVG icons
    this.sanitizedKeyboardArrowLeft = this.sanitizer.bypassSecurityTrustHtml(this.SVG_KEYBOARD_ARROW_LEFT);
    this.sanitizedFamilyHistory = this.sanitizer.bypassSecurityTrustHtml(this.SVG_FAMILY_HISTORY);
    this.sanitizedSettings = this.sanitizer.bypassSecurityTrustHtml(this.SVG_SETTINGS);

    const brand = brandService.getBrand();
    this.tparams = brand;
    this.location = location;
    this.sidebarVisible = false;
    this.salesEmail = brand['CONTACT_SALES_EMAIL'];
    // this.unservedRequestCount = 0

    this.logger.log('[NAVBAR] IS DEV MODE ', isDevMode());
    this.APP_IS_DEV_MODE = isDevMode()
  }



  ngOnInit() {
    this.getCurrentProject();
    this.getProjectUserRole();
    this.getProfileImageStorage();

    // -------------------------------------------
    //  Replaced with Foregrond notification
    // -------------------------------------------
    // this.updateUnservedRequestCount();
    // this.updateCurrentUserRequestCount();
    // this.notifyLastUnservedAndCurrentUserRequest();
    // this.checkRequestStatusInShown_requests();

    this.notifyLastUnserved();

    this.getLoggedUser();

    /* REPLACED */
    // this.getLastRequest();
    // this.getUnservedRequestLenght();
    // this.getUnservedRequestLenght_bs();


    this.getProjectUserId();

    this.getActiveRoute();
    this.hidePendingEmailNotification();
    this.detectRouteAndInitSleekPlan();

    // this.checkUserImageUploadIsComplete();

    // used when the page is refreshed
    // this.checkUserImageExist();

    this.getFromLocalStorageHasOpenedTheChat();
    this.getFromNotifyServiceHasOpenedChat();

    this.getUserAvailability();
    this.hasChangedAvailabilityStatusInSidebar();
    this.hasChangedAvailabilityStatusInUsersComp();
    // this.subscribeToLogoutPressedinSidebarNavMobile();

    this.getProjectPlan();
    this.getTrialLeft()
    this.getBrowserLanguage();
    this.listenCancelSubscription();
    this.getIfIsCreatedNewProject();

    this.getChatUrl();
    this.getOSCODE();
    this.setNotificationSound();
    this.getTestSiteUrl();
    this.translateStrings();
    this.listenHasDeleteUserProfileImage();
    this.manageVoiceQuotaVisibility()

    this.listenSoundPreference()
    this.listenToLiveAnnouncementOpened()
    // this.listenToQuotasReachedInHome()

    // this.listenToWSRequestsDataCallBack()

    this.listenToHomeRequestQuotes();
    this.listenToCredits();
    this.listenToProjectUser()
    this.getPageTitle()
     this.listenSidebarIsOpened()
  }

  listenSidebarIsOpened() {
    this.auth.settingSidebarIsOpned.subscribe((isopened) => {
    this.logger.log('[NAVBAR] SETTINGS-SIDEBAR isopened (FROM SUBSCRIPTION) ', isopened)
    this.IS_OPEN_SETTINGS_SIDEBAR = isopened
    });
  }


  getPageTitle() {
    this.router.events.subscribe(event => {
      if (event instanceof NavigationEnd) {
        this.updateTitle(event.url);
      }
    });
    // Imposta il titolo iniziale
    this.updateTitle(this.router.url);
  }

  private updateTitle(url: string) {
    const cleanUrl = url.split('?')[0];
    this.logger.log('[NAVBAR] Clean URL:', cleanUrl);

    // Reset currentIcon all'inizio per evitare che rimanga impostato da route precedenti
    this.currentIcon = null;

    // Estrai i query parameters per controllare il dettaglio dell'automazione
    const urlParts = url.split('?');
    const queryParams = urlParts.length > 1 ? urlParts[1] : '';
    const params = new URLSearchParams(queryParams);
    const automationId = params.get('id');

    // Controllo specifico per la route /no-auth (deve essere prima degli altri controlli)
    if (cleanUrl.indexOf('/no-auth') !== -1) {
      // La route è: project/:projectid/:callingpage/no-auth
      // Estrai il callingpage dall'URL
      const noAuthMatch = cleanUrl.match(/\/project\/[^\/]+\/([^\/]+)\/no-auth$/);
      if (noAuthMatch && noAuthMatch[1]) {
        const callingPage = noAuthMatch[1];
        console.log('[NAVBAR] Detected /no-auth route with callingPage:', callingPage);
        
        // Imposta il titolo in base al callingPage
        if (callingPage === 'wsrequests' || callingPage === 'all-conversations') {
          this.currentTitle = 'Requests';
        } else if (callingPage === 'wsrequest-detail' || callingPage === 'wsrequest-detail-history') {
          this.currentTitle = 'RequestMsgsPage.RequestDetails';
        } else if (callingPage === 'history') {
          this.currentTitle = 'History';
        } else if (callingPage === 'contacts' || callingPage === 'contact-details') {
          this.currentTitle = 'Contacts';
        } else if (callingPage === 'flows') {
          this.currentTitle = 'Flows';
        } else if (callingPage === 'kb') {
          this.currentTitle = 'KnowledgeBases';
        } else if (callingPage === 'flow-webhook') {
          this.currentTitle = 'Webhooks';
        } else if (callingPage === 'analytics') {
          this.currentTitle = 'Analytics.AnalyticsTITLE';
        } else if (callingPage === 'datatables') {
          this.currentTitle = 'DataTables.DataTablesBeta';
        } else if (callingPage === 'activities') {
          this.currentTitle = 'Activities';
        } else if (callingPage === 'automations') {
          this.currentTitle = 'WhatsAppBroadcasts';
        } else if (callingPage === 'new-broadcast') {
          this.currentTitle = 'NewBroadcast';
        } else if (callingPage === 'credits') {
          this.currentTitle = 'Credits.Title';
        } else {
          // Fallback: usa il callingPage stesso
          this.currentTitle = callingPage;
        }
        // Non mostrare l'icona keyboard_arrow_left per le pagine /no-auth
        this.currentIcon = null;
        this.logger.log('[NAVBAR] Title set to:', this.currentTitle);
        return; // Esci subito per evitare che altri controlli sovrascrivano il titolo
      }
    }

    // Monitor pages (conversations list with the tab bar, /monitor/ executions and graph)
    const monitorTitle = monitorNavbarTitle(cleanUrl, this.monitorTabsShown());
    if (monitorTitle !== undefined) {
      this.currentTitle = monitorTitle;
      this.currentIcon = isExecutionDetailPath(cleanUrl) ? this.getSanitizedKeyboardArrowLeft() : null;
      this.logger.log('[NAVBAR] Title set to:', this.currentTitle);
      return;
    }

    // Controlla i percorsi specifici in ordine di priorità
    if (/\/project\/[^\/]+\/credits(\/|$)/.test(cleanUrl)) {
      this.currentTitle = 'Credits.Title';
      // back arrow: CreditsComponent listens to NavigationService.onBack()
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/home') !== -1) {
      this.currentTitle = 'Home';
    } 
    else if (cleanUrl.indexOf('/knowledge-bases') !== -1) {
      this.currentTitle = 'KnowledgeBases';
    }
    else if (cleanUrl.indexOf('bots/my-chatbots/all') !== -1) {
      this.currentTitle = 'Flows';
      this.currentIcon = this.getSanitizedFamilyHistory();
    } 
    else if (cleanUrl.indexOf('/bots/templates/') !== -1) {
      this.currentTitle = 'Flows';
      this.currentIcon = this.getSanitizedFamilyHistory();
    } 
    else if (cleanUrl.indexOf('flows/flow-aiagent') !== -1) {
      this.currentTitle = 'Flows';
      this.currentIcon = this.getSanitizedFamilyHistory();
    } 
    else if (cleanUrl.indexOf('flows/flow-automations') !== -1) {
      this.currentTitle = 'Flows';
      this.currentIcon = this.getSanitizedFamilyHistory();
    } 
    else if (cleanUrl.indexOf('flows/flow-webhooks') !== -1) {
      this.currentTitle = 'Flows';
      this.currentIcon = this.getSanitizedFamilyHistory();
    }
    else if (cleanUrl.indexOf('flows/flow-webhooks-logs') !== -1) {
      this.currentTitle = 'Flows';
      this.currentIcon = this.getSanitizedFamilyHistory();
    }
    else if (cleanUrl.indexOf('/wsrequests-demo') !== -1) {
      // Controllo specifico per wsrequests-demo (deve essere prima del controllo generico)
      this.currentTitle = 'Requests';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('wsrequests') !== -1 || cleanUrl.indexOf('/wsrequests/') !== -1) {
      this.currentTitle = 'Requests';
      this.currentIcon = null;
    }
    else if (cleanUrl.indexOf('wsrequest') !== -1 && this.router.url.includes('support-group-')) {
      this.currentTitle = 'RequestMsgsPage.RequestDetails';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('history') !== -1) {
      this.currentTitle = 'History';
      this.currentIcon = null;
    }
    else if (cleanUrl.indexOf('data-tables') !== -1) {
      this.currentTitle = 'DataTables.DataTablesBeta';
      this.currentIcon = null;
    }
    else if (cleanUrl.indexOf('all-conversations') !== -1) {
      this.currentTitle = 'ConversationsNotInRealTime';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/logs/request/') !== -1) {
      this.currentTitle = 'ConversationLogs';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/new-broadcast') !== -1 ) {
      this.currentTitle = 'NewBroadcast';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/automations') !== -1 && automationId && automationId.startsWith('automation-request-')) {
      // Dettaglio dell'automazione (con query parameter id)
      this.currentTitle = 'BroadcastDetails';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/automations-demo') !== -1) {
      this.currentTitle = 'WhatsAppBroadcasts';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/automations') !== -1) {
      this.currentTitle = 'WhatsAppBroadcasts';
      this.currentIcon = null;
    }
    else if (cleanUrl.indexOf('/contacts-demo') !== -1) {
      this.currentTitle = 'Contacts';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/contacts') !== -1) {
      this.currentTitle = 'Contacts';
      this.currentIcon = null;
    }
    else if (cleanUrl.indexOf('/contact') !== -1) {
      this.currentTitle = 'ContactDetails';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/user-profile') !== -1) {
      this.currentTitle = 'UserProfile.Profile';
      this.currentIcon = null // this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/password/change') !== -1) {
      this.currentTitle = 'ChangePsw.ChangePsw';
      this.currentIcon = null // this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.includes('/user/') && cleanUrl.includes('/settings')) {
      this.currentTitle = 'Settings';
      this.currentIcon = null //this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.includes('/user/') && cleanUrl.includes('/notifications')) {
      this.currentTitle = 'Notification';
      this.currentIcon = null // this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/analytics-demo') !== -1) {
      this.currentTitle = 'Analytics.AnalyticsTITLE';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/analytics') !== -1) {
      this.currentTitle = 'Analytics.AnalyticsTITLE';
      this.currentIcon = null;
    }
    else if (cleanUrl.indexOf('/activities-demo') !== -1) {
      this.currentTitle = 'Activities';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/activities') !== -1) {
      this.currentTitle = 'Activities';
      // Opened from an execution audit row: the filter is an EXECUTION_* verb, so the arrow returns there.
      const activitiesFilter = params.get('activities') || '';
      this.currentIcon = activitiesFilter.startsWith('EXECUTION') ? this.getSanitizedKeyboardArrowLeft() : null;
    } else if (cleanUrl.indexOf('/support') !== -1) {
      this.currentTitle = 'Support';
      this.currentIcon = null;  
    }
    // else if (
    //   cleanUrl.indexOf('/bots/') !== -1 &&
    //   cleanUrl.indexOf('/external') !== -1
    // ) {
    //   this.currentTitle = 'Edit';
    //   this.currentIcon = 'keyboard_arrow_left';
    // }
    else if (
      /\/bots\/[a-f0-9]{24}\/external$/.test(cleanUrl)
    ) {
      this.currentTitle = 'Edit';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/bots/create/external') !== -1) {
      this.currentTitle = 'BotsAddEditPage.AddBot';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/app-create') !== -1) {
      this.currentTitle = 'NewApp';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/app-edit') !== -1) {
      this.currentTitle = 'EditApp';
      this.currentIcon = this.getSanitizedKeyboardArrowLeft();
    }
    else if (cleanUrl.indexOf('/conversation-detail') !== -1) {
      this.currentTitle = 'Chat';
      this.currentIcon = null;
    }
    else if (cleanUrl.indexOf('/maintenance') !== -1) {
      this.currentTitle = null;
      this.currentIcon = null;
    }


    else if (this.isSettingsSidebarRoute(cleanUrl)) {
      this.currentTitle = 'Settings';
      this.currentIcon = this.getSanitizedSettings();
    }


    



    
    

    



    

    

    

  

    
  
    
    // } else if (cleanUrl.indexOf('/tasks') !== -1) {
    //   this.currentTitle = 'Tasks';
    // } else if (cleanUrl.indexOf('/team') !== -1) {
    //   this.currentTitle = 'Team';
    // } else if (cleanUrl.indexOf('/home') !== -1) {
    //   this.currentTitle = 'Home';
    // } else if (cleanUrl === '/dashboard' || cleanUrl === '/') {
    //   this.currentTitle = 'Dashboard';
    // } else if (cleanUrl.indexOf('/projects') !== -1) {
    //   this.currentTitle = 'Progetti';
    // } 
    else {
      // Fallback per URL non riconosciuti
      // this.currentTitle = this.getFallbackTitle(cleanUrl);
      this.currentIcon = null;
    }

    this.logger.log('[NAVBAR] Title set to:', this.currentTitle);
  }

  private monitorTabsShown(): boolean {
    return this.monitorTabsPermitted && this.executionsService.isConfigured();
  }

  /** The role/permissions may arrive after the first navigation: re-evaluate the title then. */
  applyMonitorTabsPermission(status: { role: string; matchedPermissions: string[] }) {
    const permitted = !!status && !!status.role && canViewExecutions(status.role, status.matchedPermissions);
    if (permitted === this.monitorTabsPermitted) return;
    this.monitorTabsPermitted = permitted;
    this.updateTitle(this.router.url);
  }

  /**
   * Verifica se una route appartiene alla settings-sidebar
   */
  private isSettingsSidebarRoute(url: string): boolean {
    const settingsRoutes = [
      '/widget-set-up',
      '/translations',
      '/installation',
      '/cannedresponses',
      '/email',
      '/labels',
      '/departments',
      'department/create',
      'department/edit',
      '/trigger',
      '/users',
      'user/edit',
      'user/add',
      '/roles',
      '/create-new-role',
      '/edit-role',
      '/groups',
      '/group/edit',
      '/group/create',
      '/email',
      '/hours',
      '/integrations',
      '/app-store',
      '/knowledge-bases-pre',
      '/project-settings/',
      '/widget/translations',
      '/webhook',
      'notification-email',
      'smtp-settings'
    ];

    // Controlla se la route contiene uno dei pattern delle settings-sidebar
    for (const route of settingsRoutes) {
      if (url.indexOf(route) !== -1) {
        return true;
      }
    }

    return false;
  }

  onBackClick() {
    // emit the "back" event
    this.navSvc.emitBack();
  }

  isBackIcon(): boolean {
    if (!this.currentIcon) return false;
    return this.currentIcon === this.sanitizedKeyboardArrowLeft;
  }

  isSettingsIcon(): boolean {
    if (!this.currentIcon) return false;
    return this.currentIcon === this.sanitizedSettings;
  }

  private getSanitizedKeyboardArrowLeft(): SafeHtml {
    return this.sanitizedKeyboardArrowLeft;
  }

  private getSanitizedFamilyHistory(): SafeHtml {
    return this.sanitizedFamilyHistory;
  }

  private getSanitizedSettings(): SafeHtml {
    return this.sanitizedSettings;
  }

  private getFallbackTitle(url: string): string {
    const segments = url.split('/').filter(segment => segment);
    
    if (segments.length === 0) return 'Dashboard';
    
    // Prendi l'ultimo segmento e formattalo
    const lastSegment = segments[segments.length - 1];
    return this.formatTitle(lastSegment);
  }

  private formatTitle(segment: string): string {
    return segment
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

 



  ngOnDestroy() {
    this.logger.log('[NAVBAR] % »»» WebSocketJs WF +++++ ws-requests--- navbar ≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥≥ ngOnDestroy')
    if (this.quotaHelpCloseTimeout) {
      clearTimeout(this.quotaHelpCloseTimeout);
      this.quotaHelpCloseTimeout = null;
    }
    this.subscription.unsubscribe();
    this.unsubscribe$.next();
    this.unsubscribe$.complete();
    this.creditsUnsubscribe$.next();
    this.creditsUnsubscribe$.complete();
  }

  listenToProjectUser() {
      this.rolesService.listenToProjectUserPermissions(this.unsubscribe$);
      this.rolesService.getUpdateRequestPermission()
        .pipe(takeUntil(this.unsubscribe$))
        .subscribe(status => {
          this.logger.log('[NAVBAR] - Role:', status.role);
          this.logger.log('[NAVBAR] - Permissions:', status.matchedPermissions);

          this.applyMonitorTabsPermission(status);
  
          // PERMISSION_TO_CHANGE_PROJCT
          if (status.role !== 'owner' && status.role !== 'admin' && status.role !== 'agent') {
            if (status.matchedPermissions.includes(PERMISSIONS.CHANGE_PROJECT)) {
  
              this.PERMISSION_TO_CHANGE_PROJECT = true
              this.logger.log('[NAVBAR] - PERMISSION_TO_CHANGE_PROJECT ', this.PERMISSION_TO_CHANGE_PROJECT);
            } else {
              this.PERMISSION_TO_CHANGE_PROJECT = false
              this.logger.log('[NAVBAR] - PERMISSION_TO_CHANGE_PROJECT ', this.PERMISSION_TO_CHANGE_PROJECT);
            }
          } else {
            this.PERMISSION_TO_CHANGE_PROJECT = true
            this.logger.log('[NAVBAR] - Project user has a default role ', status.role, 'PERMISSION_TO_CHANGE_PROJECT ', this.PERMISSION_TO_CHANGE_PROJECT);
          }

          // PERMISSION_TO_SIMULATE_CONVERSATION
          if (status.role !== 'owner' && status.role !== 'admin' && status.role !== 'agent') {
            if (status.matchedPermissions.includes(PERMISSIONS.SIMULATE_CONV)) {
  
              this.PERMISSION_TO_SIMULATE_CONVERSATION = true
              this.logger.log('[NAVBAR] - PERMISSION_TO_SIMULATE_CONVERSATION ', this.PERMISSION_TO_SIMULATE_CONVERSATION);
            } else {
              this.PERMISSION_TO_SIMULATE_CONVERSATION = false
              this.logger.log('[NAVBAR] - PERMISSION_TO_SIMULATE_CONVERSATION ', this.PERMISSION_TO_SIMULATE_CONVERSATION);
            }
          } else {
            this.PERMISSION_TO_SIMULATE_CONVERSATION = true
            this.logger.log('[NAVBAR] - Project user has a default role ', status.role, 'PERMISSION_TO_SIMULATE_CONVERSATION ', this.PERMISSION_TO_SIMULATE_CONVERSATION);
          }

        // -------------------------------
        // PERMISSION_TO_VIEW_QUOTA_USAGE
        // -------------------------------
          if (status.role !== 'owner' && status.role !== 'admin' && status.role !== 'agent') {
            if (status.matchedPermissions.includes(PERMISSIONS.QUOTA_USAGE_READ)) {
  
              this.PERMISSION_TO_VIEW_QUOTA_USAGE = true
              this.logger.log('[NAVBAR] - PERMISSION_TO_VIEW_QUOTA_USAGE ', this.PERMISSION_TO_VIEW_QUOTA_USAGE);
            } else {
              this.PERMISSION_TO_VIEW_QUOTA_USAGE = false
              this.logger.log('[NAVBAR] - PERMISSION_TO_VIEW_QUOTA_USAGE ', this.PERMISSION_TO_VIEW_QUOTA_USAGE);
            }
          } else {
            this.PERMISSION_TO_VIEW_QUOTA_USAGE = true
            this.logger.log('[NAVBAR] - Project user has a default role ', status.role, 'PERMISSION_TO_VIEW_QUOTA_USAGE ', this.PERMISSION_TO_VIEW_QUOTA_USAGE);
          }

          // -------------------------------------------
          // PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS
          // -------------------------------------------
          if (status.role !== 'owner' && status.role !== 'admin' && status.role !== 'agent') {
            if (status.matchedPermissions.includes(PERMISSIONS.REQUEST_UNASSIGNED_NOTIFICATION_READ)) {
  
              this.PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS = true
              this.logger.log('[NAVBAR] - PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS ', this.PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS);
            } else {
              this.PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS = false
              this.logger.log('[NAVBAR] - PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS ', this.PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS);
            }
          } else {
            this.PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS = true
            this.logger.log('[NAVBAR] - Project user has a default role ', status.role, 'PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS ', this.PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS);
          }

        
          // You can also check status.role === 'owner' if needed
        });
  
    }

  listenToHomeRequestQuotes() {
    this.quotesService.requestQuotes$.subscribe(() => {
      this.logger.log('[QUOTA-DEBUG][NAVBAR] Home call getProjectQuotes')
      this.getProjectQuotes();
    });
  }

  listenToCredits() {
    this.creditsService.credits$
      .pipe(takeUntil(this.creditsUnsubscribe$))
      .subscribe((credits) => {
        this.credits = credits && credits.projectId === this.projectId ? credits.summary : null;
      });
  }

  goToCredits() {
    this.router.navigate(['/project', this.projectId, 'credits']);
  }


  listenSoundPreference() {
    this.wsRequestsService.hasChangedSoundPreference$
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((newSoundPreference) => {
        this.logger.log('[NAVBAR] - LISTEN TO SOUND PREFERNCE CHANGED ', newSoundPreference);
        if (newSoundPreference !== null) {
          this.NOTIFICATION_SOUND = newSoundPreference;
        }
      }, error => {
        this.logger.error('[NAVBAR] - LISTEN TO SOUND PREFERNCE CHANGED * ERROR * ', error)
      }, () => {
        this.logger.log('[NAVBAR] - LISTEN TO SOUND PREFERNCE CHANGED *** COMPLETE *** ')
      });
  }


  getCurrentProject() {
    // this.project = this.auth.project_bs.value;
    this.auth.project_bs.subscribe((project) => {

      if (project) {
        this.project = project
        this.logger.log('[NAVBAR] - project from $ubscription ', this.project);
        if (project.name) {

          this.projectId = project._id;
          this.projectName = project.name;
          this.creditsService.watch(project._id);
          // this.OPERATING_HOURS_ACTIVE = this.project.operatingHours
          // this.getProjectQuotes();
          // this.getQuotasCount()
          // this.getQuotes();
          // this.logger.log('[NAVBAR] -> OPERATING_HOURS_ACTIVE ', this.OPERATING_HOURS_ACTIVE);

          // Fetch quotes only if they haven't been fetched yet
          // if (!this.quotesService['hasFetchedData']) {
          //   this.logger.log('[NAVBAR] Fetching quotes in Navbar because Home has not requested it.');
          //   this.getProjectQuotes();
          // }
        }

        this.getProjects()
      }
    });
  }


  manageVoiceQuotaVisibility() {
    this.prjctPlanService.projectPlan$.subscribe((projectProfileData: any) => {
      this.logger.log('[NAVBAR] - manageVoiceQuotaVisibility getProjectPlan project Profile Data', projectProfileData)
      if (projectProfileData) {
        if (projectProfileData['customization']) {

         
          if (projectProfileData['customization'] && ((projectProfileData['customization']['voice'] !== undefined))) {

            this.logger.log('[NAVBAR] (manageVoiceQuotaVisibility) projectProfileData[customization] voice', projectProfileData['customization']['voice'])
           

            if (projectProfileData['customization']['voice'] === true) {
              this.diplayVXMLVoiceQuota = true
            } else if (projectProfileData['customization']['voice'] === false) {
              this.diplayVXMLVoiceQuota = false
            } else if (projectProfileData['customization']['voice'] === undefined) {
              this.diplayVXMLVoiceQuota = false
            }
          } else {
            this.logger.log('[NAVBAR] (manageVoiceQuotaVisibility) projectProfileData[customization][voice] ', projectProfileData['customization']['voice'])
            this.diplayVXMLVoiceQuota = false
          }

        } else {

          this.logger.log('[NAVBAR] (manageVoiceQuotaVisibility) projectProfileData[customization] (else) ', projectProfileData['customization'])
          // this.diplayTwilioVoiceQuota = false
          this.diplayVXMLVoiceQuota = false
        }

      }

    }, error => {
      this.logger.error('[NAVBAR] - getProjectPlan - ERROR', error);
    }, () => {
      this.logger.log('[NAVBAR] - getProjectPlan - COMPLETE')
    });
  }

  onOpenQuoteMenu() {
    this.isOpenCurrentUsageMenu = true
    // this.logger.log('[NAVBAR] - on open quotes menu' )
    // this.logger.log('[NAVBAR] - onOpenQuoteMenu - isOpenCurrentUsageMenu ', this.isOpenCurrentUsageMenu )
    this.getProjectQuotes();
    // this.getQuotasCount()
    // this.getQuotes();
    const currentURL = this.router.url;
    this.logger.log('[NAVBAR] - currentURL 1 ', currentURL);
    if (currentURL.indexOf('/home') !== -1) {
      this.logger.log('[NAVBAR] - currentURL 2 ', currentURL);
      // this.quotesService.hasOpenedNavbarQuotasMenu()
    }
  }


  onQuotasMenuClosed() {
    this.isOpenCurrentUsageMenu = false
    this.quotaHelpOpen = null;
    if (this.quotaHelpCloseTimeout) {
      clearTimeout(this.quotaHelpCloseTimeout);
      this.quotaHelpCloseTimeout = null;
    }
    // this.logger.log('[NAVBAR] - onQuotasMenuClosed - isOpenCurrentUsageMenu ', this.isOpenCurrentUsageMenu )
  }

  openQuotaHelp(resource: 'conversations' | 'tokens' | 'agent_tokens' | 'email' | 'voice'): void {
    if (this.quotaHelpCloseTimeout) {
      clearTimeout(this.quotaHelpCloseTimeout);
      this.quotaHelpCloseTimeout = null;
    }
    this.quotaHelpOpen = resource;
  }

  scheduleCloseQuotaHelp(): void {
    this.quotaHelpCloseTimeout = setTimeout(() => {
      this.quotaHelpOpen = null;
    }, 120);
  }

  cancelCloseQuotaHelp(): void {
    if (this.quotaHelpCloseTimeout) {
      clearTimeout(this.quotaHelpCloseTimeout);
      this.quotaHelpCloseTimeout = null;
    }
  }

  onQuotaContactSalesClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    window.open(
      `mailto:${this.salesEmail}?subject=Resource increase request for project ${this.projectName} (${this.projectId}) &body=Dear Sales team, some of my monthly resource quota reached his limit for this month, I need some help!`
    );
  }

  getProjectQuotes() {
    this.logger.log("[NAVBAR][QUOTA-DEBUG] getProjectQuotes this.projectId -------> : ", this.projectId);
    this.quotaResetEndDateLabel = null;
    const projectId = this.projectId;
    this.quotesService.getProjectQuotes(projectId).then((response) => {
      this.logger.log("[NAVBAR] getProjectQuotes response: ", response);
      this.project_limits = response;
      if (this.project_limits) {
        this.getQuotes(this.project_limits , projectId)
      } else {
        this.quotesService.notifyQuotasFetchFailed(projectId);
      }
    }).catch((err) => {
      this.logger.error("[NAVBAR] getProjectQuotes error: ", err);
      this.quotesService.notifyQuotasFetchFailed(projectId);
    })
  }


  getQuotes(project_limits, projectId) {
    this.quotesService.getAllQuotes(this.projectId).subscribe((resp: any) => {
      this.logger.log("[NAVBAR] getAllQuotes response: ", resp)
      this.logger.log("[NAVBAR] project_limits: ", project_limits)
      this.logger.log("[NAVBAR] resp.quotes: ", resp.quotes)
      if (resp && resp.credits !== undefined) {
        this.creditsService.publish(projectId, resp.credits);
      }
      // this.quotaResetEndDateLabel = this.formatQuotaSlotEndDate(resp?.slot?.endDate);
      if(resp?.slot?.endDate) {
        this.quotaResetEndDateLabel = resp?.slot?.endDate
      }
      if (resp?.quotes) {

        this.logger.log(" [QUOTA-DEBUG][NAVBAR] -----> PASS FECHED DATA TO QUOTA SERVICE projectId ",projectId)

        this.quotesService.updateQuotasData({
          projectLimits: project_limits, // Pass fetched project limits
          allQuotes: resp.quotes, // Pass fetched quotes
          projectId: projectId,
          slot: resp.slot ?? null
        });

      } else {
        this.quotesService.notifyQuotasFetchFailed(projectId || this.projectId);
        return;
      }

      if (project_limits) {

        this.messages_limit = project_limits.messages;
        this.requests_limit = project_limits.requests;
        this.email_limit = project_limits.email;
        this.tokens_limit = project_limits.tokens;
        this.voice_limit_in_sec = this.project_limits.voice_duration
        this.voice_limit = Math.floor(this.project_limits.voice_duration / 60);
      }

      // -----------------------------
      // For test (Navbar Current usage menu)
      // Setting limit=1 alone does nothing if used quote is 0 (0 >= 1 is false → 0%).
      // Uncomment BOTH limits and used quotes below to force runned-out UI / progress %.
      // Voice: compare uses voice_limit_in_sec (seconds), not voice_limit (minutes display).
      // -----------------------------
      // this.requests_limit = 100;
      // this.email_limit = 100;
      // this.tokens_limit = 100;
      // this.voice_limit = 100; // display minutes
      // this.voice_limit_in_sec = 100; // used for runned-out + %

      if (resp.quotes.requests.quote === null) {
        resp.quotes.requests.quote = 0;
      }
      if (resp.quotes.messages.quote === null) {
        resp.quotes.messages.quote = 0;
      }
      if (resp.quotes.email.quote === null) {
        resp.quotes.email.quote = 0;
      }
      if (resp.quotes.tokens.quote === null) {
        resp.quotes.tokens.quote = 0;
      }
      if (resp.quotes.voice_duration && resp.quotes.voice_duration.quote === null) {
        resp.quotes.voice_duration.quote = 0;
      }

      // ------------------------------------------------------------
      // For test (after null coerce) — force used >= limit
      // ------------------------------------------------------------
      // resp.quotes.requests.quote = 100;
      // resp.quotes.email.quote = 90;
      // resp.quotes.tokens.quote = 83;
      // resp.quotes.voice_duration.quote = 90;

      this.logger.log('[NAVBAR] used requests', resp.quotes.requests.quote)
      this.logger.log('[NAVBAR] requests_limit', this.requests_limit)

      this.logger.log('[NAVBAR] used email', resp.quotes.email.quote)
      this.logger.log('[NAVBAR] email_limit', this.email_limit)

      this.logger.log('[NAVBAR] used tokens', resp.quotes.tokens.quote)
      this.logger.log('[NAVBAR] tokens_limit', this.tokens_limit)

      this.logger.log('[NAVBAR] used voice', resp.quotes.voice_duration.quote)
      this.logger.log('[NAVBAR] voice_limit', this.voice_limit)

      if (resp.quotes.requests.quote >= this.requests_limit) {
        this.conversationsRunnedOut = true;
        this.logger.log('[NAVBAR] conversationsRunnedOut', this.conversationsRunnedOut)
      } else {
        this.conversationsRunnedOut = false;
        this.logger.log('[NAVBAR] conversationsRunnedOut', this.conversationsRunnedOut)
      }

      if (resp.quotes.email.quote >= this.email_limit) {
        this.emailsRunnedOut = true;
        this.logger.log('[NAVBAR] emailsRunnedOut', this.emailsRunnedOut)
      } else {
        this.emailsRunnedOut = false;
        this.logger.log('[NAVBAR] emailsRunnedOut', this.emailsRunnedOut)
      }

      if (resp.quotes.tokens.quote >= this.tokens_limit) {
        this.tokensRunnedOut = true;
        this.logger.log('[NAVBAR] tokensRunnedOut', this.tokensRunnedOut)
      } else {
        this.tokensRunnedOut = false;
        this.logger.log('[NAVBAR] tokensRunnedOut', this.tokensRunnedOut)
      }

      this.logger.log('[HOME] voiceRunnedOut diplayVXMLVoiceQuota', this.diplayVXMLVoiceQuota)

      // if (120000 >= this.voice_limit) {
      if (resp.quotes.voice_duration.quote >= this.voice_limit_in_sec) {
        this.voiceRunnedOut = true;
        this.logger.log('[NAVBAR] voiceRunnedOut', this.voiceRunnedOut)
      } else {
        this.voiceRunnedOut = false;
        this.logger.log('[NAVBAR] voiceRunnedOut', this.voiceRunnedOut)
      }


      this.requests_perc = this.quotesService.calcQuotaUsagePercent(resp.quotes.requests.quote, this.requests_limit);
      this.messages_perc = this.quotesService.calcQuotaUsagePercent(resp.quotes.messages.quote, this.messages_limit);
      this.email_perc = this.quotesService.calcQuotaUsagePercent(resp.quotes.email.quote, this.email_limit);
      this.tokens_perc = this.quotesService.calcQuotaUsagePercent(resp.quotes.tokens.quote, this.tokens_limit);
      this.voice_perc = this.quotesService.calcQuotaUsagePercent(resp.quotes.voice_duration.quote, this.voice_limit_in_sec);

      this.logger.log('[NAVBAR] requests_perc', this.requests_perc)
      if (this.requests_perc <= 25) {
        this.logger.log('[NAVBAR] requests_perc', this.requests_perc)
        this.requestsPieGreenStroke = true; // 0% a 25%
        this.requestsPieYellowStroke = false;
        this.requestsPieOrangeStroke = false
        this.requestsPieRedStroke = false
      } else if (this.requests_perc <= 50) {
        this.requestsPieGreenStroke = false;
        this.requestsPieYellowStroke = true; // 26% a 50%
        this.requestsPieOrangeStroke = false
        this.requestsPieRedStroke = false
      } else if (this.requests_perc <= 75) {
        this.requestsPieGreenStroke = false;
        this.requestsPieYellowStroke = false;
        this.requestsPieOrangeStroke = true; // 51% a 75%
        this.requestsPieRedStroke = false
      } else {
        this.requestsPieGreenStroke = false;
        this.requestsPieYellowStroke = false;
        this.requestsPieOrangeStroke = false;
        this.requestsPieRedStroke = true; // 76% a 100%
      }

      this.requests_count = resp.quotes.requests.quote;
      this.messages_count = resp.quotes.messages.quote;
      this.email_count = resp.quotes.email.quote;
      this.tokens_count = resp.quotes.tokens.quote;
      this.agentTokensUsage = this.quotesService.computeAgentTokensUsage(resp.quotes, project_limits);
      this.voice_count = resp.quotes.voice_duration.quote
      this.logger.log("[NAVBAR] getAllQuotes voice_count: ", this.voice_count)
      this.voice_count_min_sec = this.secondsToMinutes_seconds(this.voice_count)
      this.logger.log("[HOME] getAllQuotes  voice_count_min_sec: ", this.voice_count_min_sec)

    }, (error) => {
      this.logger.error("get all quotes error: ", error)
      this.quotaResetEndDateLabel = null;
      this.quotesService.notifyQuotasFetchFailed(projectId || this.projectId);
    }, () => {
      this.logger.log("[QUOTA-DEBUG][NAVBAR][DISPLAY-SKELETON] get all quotes *COMPLETE*");

    })
  }

  /** ISO `slot.endDate` dalla risposta /quotes → etichetta locale (es. "23 Apr 2026"). */
  private formatQuotaSlotEndDate(endDate: string | undefined | null): string | null {
    if (!endDate) return null;
    const m = moment(endDate);
    return m.isValid() ? m.format('D MMM YYYY') : null;
  }

  secondsToMinutes_seconds(seconds) {
    let minutes = Math.floor(seconds / 60);
    let remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  }

  getQuotasCount() {
    this.quotesService.getQuotasCount(this.projectId).subscribe((resp: any) => {
      this.logger.log("[NAVBAR] - GET QUOTAS COUNT - response: ", resp)

      this.openedConversations = resp.open;
      this.closedConversations = resp.closed;
      this.startSlot = resp.slot.startDate;
      this.endSlot = resp.slot.endDate;

      this.logger.log("[NAVBAR] GET QUOTAS COUNT - OPENED CONV ", this.openedConversations);
      this.logger.log("[NAVBAR] GET QUOTAS COUNT - CLOSED CONV ", this.closedConversations);
      this.logger.log("[NAVBAR] GET QUOTAS COUNT - START SLOT ", this.startSlot);
      this.logger.log("[NAVBAR] GET QUOTAS COUNT - END SLOT ", this.endSlot);
    }, (error) => {
      this.logger.error("[NAVBAR] GET QUOTAS COUNT error: ", error)
    }, () => {
      this.logger.log("[NAVBAR] GET QUOTAS COUNT * COMPLETE *");
    })
  }

  // listenToWSRequestsDataCallBack() {
  //   // .pipe(throttleTime(0))
  //   this.logger.log("[NAVBAR] listenToWSRequestsDataCallBack ");
  //   this.wsRequestsService.wsConvData$

  //     .pipe(
  //       takeUntil(this.unsubscribe$)
  //     )
  //     .subscribe((wsConv) => {
  //       // this.logger.log("[WS-REQUESTS-LIST] - ** wsConv ",  wsConv);
  //       this.getQuotes()
  //     })
  // }

  // listenToQuotasReachedInHome() {
  //   this.logger.log("[NAVBAR] listenToQuotasReachedInHome ", )

  //   if (this.projectId)  {
  //     this.logger.log("[NAVBAR] listenToQuotasReachedInHome 2 ", )
  //     this.getQuotes()
  //   }
  // }


  goToHistoryOpenedConvs() {
    this.logger.log("[NAVBAR] goToHistoryOpenedConvs ");
    this.router.navigate(['project/' + this.projectId + '/history'], { queryParams: { qs: `"full_text=&dept_id=&start_date=${this.startSlot}&end_date=${this.endSlot}&participant=&requester_email=&tags=&channel=&rstatus=100,200"` } })
  }


  goToHistoryClosedConvs() {
    this.logger.log("[NAVBAR] goToHistoryClosedConvs ");
    this.router.navigate(['project/' + this.projectId + '/history'], { queryParams: { qs: `"full_text=&dept_id=&start_date=${this.startSlot}&end_date=${this.endSlot}&participant=&requester_email=&tags=&channel=&rstatus=1000"` } })
  }

  goToHistoryAllConvs() {
    this.logger.log("[NAVBAR] goToHistoryAllConvs ");
    this.router.navigate(['project/' + this.projectId + '/history'], { queryParams: { qs: `"full_text=&dept_id=&start_date=${this.startSlot}&end_date=${this.endSlot}&participant=&requester_email=&tags=&channel=&rstatus=1000,100,200"` } })
  }

  getformat(number, intg: Boolean | null) {
    if (number == 0) {
      return 0;
    }
    else {
      // hundreds
      if (number <= 999) {
        return number;
      }
      // thousands
      else if (number >= 1000 && number <= 999999) {
        if (intg) {
          return (number / 1000).toFixed(0) + 'K';
        }
        return (number / 1000).toFixed(1) + 'K';
      }
      // millions
      else if (number >= 1000000 && number <= 999999999) {
        if (intg) {
          return (number / 1000000).toFixed(0) + 'M';
        }
        return (number / 1000000).toFixed(1) + 'M';
      }
      else
        return number;
    }
  }

  getLoggedUser() {
    this.auth.user_bs.subscribe((user) => {
      this.logger.log('[NAVBAR] »»» »»» USER GET IN NAVBAR ', user)
      // tslint:disable-next-line:no-debugger
      // debugger
      this.user = user;

      // GET ALL PROJECTS WHEN IS PUBLISHED THE USER
      if (this.user) {
        this.fetchNewChangelogCount(this.user);
        const stored_preferred_lang = localStorage.getItem(this.user._id + '_lang')

        if (stored_preferred_lang) {
          this.dsbrd_lang = stored_preferred_lang;
          this.getLangTranslation(this.dsbrd_lang)
          this.flag_url = "assets/img/language_flag/" + stored_preferred_lang + ".png"

          this.logger.log('[NAVBAR] flag_url (from stored_preferred_lang) ', this.flag_url)

          this.logger.log('[NAVBAR] stored_preferred_lang ', stored_preferred_lang)
        } else {
          this.browserLang = this.translate.getBrowserLang();
          this.dsbrd_lang = this.browserLang;
          this.getLangTranslation(this.dsbrd_lang)
          this.logger.log('[NAVBAR] - browser_lang ', this.browserLang)
          this.flag_url = "assets/img/language_flag/" + this.browserLang + ".png"

          this.logger.log('[NAVBAR] flag_url (from browser_lang) ', this.flag_url)
        }

        this.currentUserId = this.user._id;

      }
    });
  }

  getLangTranslation(dsbrd_lang_code) {
    this.translate.get(dsbrd_lang_code)
      .subscribe((translation: any) => {
        this.logger.log('[NAVBAR] getLangTranslation', translation)
        this.tlangparams = { language_name: translation }
      });
  }

  translateStrings() {
    this.translateModalOnlyOwnerCanManageProjectAccount()
  }

  translateModalOnlyOwnerCanManageProjectAccount() {
    this.translate.get('OnlyUsersWithTheOwnerRoleCanManageTheAccountPlan')
      .subscribe((translation: any) => {
        this.onlyOwnerCanManageTheAccountPlanMsg = translation;
      });

    this.translate.get('LearnMoreAboutDefaultRoles')
      .subscribe((translation: any) => {
        this.learnMoreAboutDefaultRoles = translation;
      });
  }

  setNotificationSound() {
    // NOTIFICATION_SOUND = 'enabled';
    const storedNotificationSound = localStorage.getItem(this.storedValuePrefix + 'sound');
    this.logger.log('[NAVBAR] NOTIFICATION_SOUND STORED ', storedNotificationSound)

    if (storedNotificationSound !== 'undefined' && storedNotificationSound !== null) {
      this.logger.log('[NAVBAR] NOTIFICATION_SOUND - EXIST STORED SO SET STORED VALUE', storedNotificationSound)
      this.NOTIFICATION_SOUND = storedNotificationSound;
    } else {

      this.NOTIFICATION_SOUND = 'enabled';

      localStorage.setItem(this.storedValuePrefix + 'sound', this.NOTIFICATION_SOUND);
      this.logger.log('[NAVBAR] NOTIFICATION_SOUND - NOT EXIST STORED SO SET DEFAULT ', this.NOTIFICATION_SOUND)
    }

  }


  getChatUrl() {
    this.CHAT_BASE_URL = this.appConfigService.getConfig().CHAT_BASE_URL;
    // this.logger.log('[NAVBAR] AppConfigService getAppConfig (NAVBAR) CHAT_BASE_URL', this.CHAT_BASE_URL);
  }

  getProjectUserRole() {
    // const user___role =  this.usersService.project_user_role_bs.value;
    // this.logger.log('[NAVBAR] % »»» WebSocketJs WF +++++ ws-requests--- navbar - USER ROLE 1 ', user___role);

    this.usersService.project_user_role_bs
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((user_role) => {
        this.logger.log('[NAVBAR] - USER ROLE from $ubscription', user_role);
        if (user_role) {
          this.USER_ROLE = user_role
          if (user_role === 'agent') {
            this.ROLE_IS_AGENT = true;

          } else {
            this.ROLE_IS_AGENT = false;
          }
        }
      });

    this.usersService.projectUser_bs
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((projectUser) => {
        if (projectUser && projectUser.createdAt != null) {
          this.projectUserCreatedAt = projectUser.createdAt;
          return;
        }
        try {
          const raw = localStorage.getItem('current_project_user');
          const stored = raw ? JSON.parse(raw) : null;
          this.projectUserCreatedAt = stored?.createdAt != null ? stored.createdAt : null;
        } catch {
          this.projectUserCreatedAt = null;
        }
      });
  }


  getProfileImageStorage() {
    if (this.appConfigService.getConfig().uploadEngine === 'firebase') {
      const firebase_conf = this.appConfigService.getConfig().firebase;
      this.storageBucket = firebase_conf['storageBucket'];
      this.logger.log('[NAVBAR] IMAGE STORAGE ', this.storageBucket, 'usecase firebase')
    } else {
      this.baseUrl = this.appConfigService.getConfig().SERVER_BASE_URL;
      this.logger.log('[NAVBAR] IMAGE STORAGE ', this.storageBucket, 'usecase native')
    }
  }

  getOSCODE() {
    this.public_Key = this.appConfigService.getConfig().t2y12PruGU9wUtEGzBJfolMIgK;
    this.logger.log('[NAVBAR] AppConfigService getAppConfig public_Key', this.public_Key)
    this.logger.log('[NAVBAR] public_Key', this.public_Key)

    let keys = this.public_Key.split("-");
    // this.logger.log('PUBLIC-KEY (Navbar) - public_Key keys', keys)

    keys.forEach(key => {

      if (key.includes("MTT")) {
        // this.logger.log('PUBLIC-KEY (Navbar) - key', key);
        let mt = key.split(":");
        // this.logger.log('PUBLIC-KEY (Navbar) - mt key&value', mt);
        if (mt[1] === "F") {
          this.MT = false;
          // this.logger.log('PUBLIC-KEY (Navbar) - mt is', this.MT);
        } else {
          this.MT = true;
          // this.logger.log('PUBLIC-KEY (Navbar) - mt is', this.MT);
        }
      }

      if (key.includes("QIN")) {
        // this.logger.log('PUBLIC-KEY (Navbar) - key', key);
        let qt = key.split(":");
        // this.logger.log('PUBLIC-KEY (Navbar) - mt key&value', mt);
        if (qt[1] === "F") {
          this.isVisibleQuoteBtn = false;
          // this.logger.log('PUBLIC-KEY (Navbar) - isVisibleQuoteBtn ', this.isVisibleQuoteBtn);
        } else {
          this.isVisibleQuoteBtn = true;
          // this.logger.log('PUBLIC-KEY (Navbar) - isVisibleQuoteBtn ', this.isVisibleQuoteBtn);
        }
      }

      if (key.includes("PAY")) {
        // this.logger.log('PUBLIC-KEY (Navbar) - key', key);
        let pay = key.split(":");
        // this.logger.log('PUBLIC-KEY (Navbar) - mt key&value', mt);
        if (pay[1] === "F") {
          this.isVisiblePay = false;
          // this.logger.log('PUBLIC-KEY (Navbar) - isVisibleQuoteBtn ', this.isVisibleQuoteBtn);
        } else {
          this.isVisiblePay = true;
          // this.logger.log('PUBLIC-KEY (Navbar) - isVisibleQuoteBtn ', this.isVisibleQuoteBtn);
        }
      }


    });

    if (!this.public_Key.includes("MTT")) {
      this.MT = false;
      // this.logger.log('PUBLIC-KEY (Navbar) - mt is', this.MT);
    }
    if (!this.public_Key.includes("QIN")) {
      this.isVisibleQuoteBtn = false;
      // this.logger.log('PUBLIC-KEY (Navbar) - isVisibleQuoteBtn', this.isVisibleQuoteBtn);
    }
    if (!this.public_Key.includes("PAY")) {
      this.isVisiblePay = false;
      // this.logger.log('PUBLIC-KEY (Navbar) - isVisiblePay', this.isVisiblePay);
    }
  }

  getProjects() {
    // this.logger.log('[NAVBAR] calling getProjects ... ');
    this.projectService.getProjects().subscribe((projects: any) => {
      this.logger.log('[NAVBAR] getProjects PROJECTS ', projects);
      if (projects) {
        // this.projects = projects;
        this.projects = projects.filter((project: any) => {
          // this.logger.log('[NAVBAR] getProjects PROJECTS status ', project.id_project.status);
          return project.id_project.status === 100;
        });
        this.logger.log('[NAVBAR] getProjects this.projects ', this.projects);
      }
    }, error => {
      this.logger.error('[NAVBAR] getProjects - ERROR ', error)
    }, () => {
      this.logger.log('[NAVBAR] getProjects - COMPLETE')
    });
  }


  getBrowserLanguage() {
    this.browserLang = this.translate.getBrowserLang();
    this.logger.log('[NAVBAR] ===== BRS LANG ', this.browserLang)
  }

  getUserAvailability() {
    this.usersService.user_is_available_bs.subscribe((user_available) => {
      this.IS_AVAILABLE = user_available;
      this.logger.log('[NAVBAR]- USER IS AVAILABLE ', this.IS_AVAILABLE);
    });
  }

  hasChangedAvailabilityStatusInSidebar() {
    this.usersService.has_changed_availability_in_sidebar.subscribe((has_changed_availability) => {
      this.logger.log('[NAVBAR] SUBSCRIBES TO HAS CHANGED AVAILABILITY FROM THE SIDEBAR', has_changed_availability)
      //   this.getAllUsersOfCurrentProject();
    })
  }

  hasChangedAvailabilityStatusInUsersComp() {
    this.usersService.has_changed_availability_in_users.subscribe((has_changed_availability) => {
      this.logger.log('[NAVBAR] SUBSCRIBES TO HAS CHANGED AVAILABILITY FROM THE USERS COMP', has_changed_availability)
      if (this.project) {
        // this.getProjectUser()
      }
    })
  }

  ngAfterViewInit() {
    const navbar: HTMLElement = this.element.nativeElement;
    this.toggleButton = navbar.getElementsByClassName('navbar-toggle')[0];
    this.logger.log('[NAVBAR] toggleButton ', this.toggleButton)
    
    // Check if Bootstrap 5 is loaded and let it handle dropdowns automatically
    setTimeout(() => {
      if (typeof (window as any).bootstrap !== 'undefined') {
        const bootstrap = (window as any).bootstrap;
        this.logger.log('[NAVBAR] Bootstrap 5 is loaded:', bootstrap);
        
        // Let Bootstrap 5 handle dropdowns automatically via data-bs-toggle
        // But add event listeners to debug
        const dropdownElements = navbar.querySelectorAll('[data-bs-toggle="dropdown"]');
        this.logger.log('[NAVBAR] Found dropdown elements:', dropdownElements.length);
        
        dropdownElements.forEach((element) => {
          // Listen for click events to debug
          element.addEventListener('click', (e) => {
            this.logger.log('[NAVBAR] Dropdown clicked:', element.id || element.className, e);
          });
          
          // Listen for Bootstrap dropdown events
          element.addEventListener('show.bs.dropdown', () => {
            this.logger.log('[NAVBAR] Dropdown show event:', element.id || element.className);
          });
          
          element.addEventListener('shown.bs.dropdown', () => {
            this.logger.log('[NAVBAR] Dropdown shown event:', element.id || element.className);
            const parent = element.closest('.dropdown');
            this.logger.log('[NAVBAR] Parent classes:', parent?.className);
          });
        });
      } else {
        this.logger.error('[NAVBAR] Bootstrap 5 is NOT loaded!');
      }
    }, 1000);
  }

  // bs_hasClickedChat IS PUBLISHED WHEN THE USER CLICK THE CHAT BTN FROM SIDEBAR OR HOME
  getFromNotifyServiceHasOpenedChat() {
    this.notifyService.bs_hasClickedChat.subscribe((hasClickedChat) => {
      this.logger.log('[NAVBAR] - HAS CLICKED CHAT ? ', hasClickedChat);

      if (hasClickedChat === true) {
        this.HAS_OPENED_THE_CHAT = true
      }
    })
  }

  listenHasDeleteUserProfileImage() {
    if (this.appConfigService.getConfig().uploadEngine === 'firebase') {
      this.uploadImageService.hasDeletedUserPhoto.subscribe((hasDeletedImage) => {
        this.logger.log('[NAVBAR] - hasDeletedImage ? ', hasDeletedImage, '(usecase Firebase)');
        this.userImageHasBeenUploaded = false
        this.userProfileImageExist = false
      });
    } else {
      this.uploadImageNativeService.hasDeletedUserPhoto.subscribe((hasDeletedImage) => {
        this.logger.log('[NAVBAR] - hasDeletedImage ? ', hasDeletedImage, '(usecase Native)');
        this.userImageHasBeenUploaded = false
        this.userProfileImageExist = false
      });
    }
  }

  checkUserImageExist() {
    this.usersService.userProfileImageExist.subscribe((image_exist) => {
      this.logger.log('[NAVBAR] - USER PROFILE EXIST ? ', image_exist);
      this.userProfileImageExist = image_exist;
      if (this.appConfigService.getConfig().uploadEngine === 'firebase') {
        if (this.storageBucket && this.userProfileImageExist === true) {
          this.logger.log('[NAVBAR] - USER PROFILE EXIST - BUILD userProfileImageurl');
          this.setImageProfileUrl(this.storageBucket)
        }
      } else {
        if (this.userProfileImageExist === true) {
          this.setImageProfileUrl_Native(this.baseUrl)
        }
      }
    });
  }

  checkUserImageUploadIsComplete() {
    if (this.appConfigService.getConfig().uploadEngine === 'firebase') {
      this.uploadImageService.userImageWasUploaded.subscribe((image_exist) => {
        this.logger.log('[NAVBAR] - IMAGE UPLOADING IS COMPLETE ? ', image_exist, '(usecase Firebase)');
        this.userImageHasBeenUploaded = image_exist;
        if (this.storageBucket && this.userImageHasBeenUploaded === true) {
          this.logger.log('[NAVBAR] - IMAGE UPLOADING IS COMPLETE - BUILD userProfileImageurl ');
          this.setImageProfileUrl(this.storageBucket)
        }
      });
    } else {

      // NATIVE
      this.uploadImageNativeService.userImageWasUploaded_Native.subscribe((image_exist) => {
        this.logger.log('[NAVBAR] USER PROFILE IMAGE - IMAGE UPLOADING IS COMPLETE ? ', image_exist, '(usecase Native)');

        this.userImageHasBeenUploaded = image_exist;
        this.uploadImageNativeService.userImageDownloadUrl_Native.subscribe((imageUrl) => {
          this.userProfileImageurl = imageUrl
          this.timeStamp = (new Date()).getTime();
        })
      })
    }
  }

  setImageProfileUrl_Native(storage) {
    this.userProfileImageurl = storage + 'files?path=uploads%2Fusers%2F' + this.currentUserId + '%2Fimages%2Fthumbnails_200_200-photo.jpg';
    // this.logger.log('[NAVBAR] PROFILE IMAGE (USER-PROFILE ) - userProfileImageurl ', this.userProfileImageurl);
    this.timeStamp = (new Date()).getTime();
  }

  setImageProfileUrl(storageBucket) {
    this.userProfileImageurl = 'https://firebasestorage.googleapis.com/v0/b/' + storageBucket + '/o/profiles%2F' + this.currentUserId + '%2Fphoto.jpg?alt=media';
    this.timeStamp = (new Date()).getTime();
  }

  getUserProfileImage() {
    if (this.timeStamp) {
      // this.logger.log('[NAVBAR] PROFILE IMAGE (USER-IMG IN NAV-COMP) - getUserProfileImage ', this.userProfileImageurl);
      return this.userProfileImageurl + '&' + this.timeStamp;
    }
    return this.userProfileImageurl
  }

  getActiveRoute() {
    this.router.events
      .subscribe((event: NavigationEvent) => {
        if (event instanceof NavigationEnd) {
          // this.logger.log('[NAVBAR]  NavigationEnd ', event.url);

          /** HIDE THE PLAN NAME IF THE ROUTE ACTIVE IS THE HOME */
          if (event.url.indexOf('/home') !== -1) {
            // console.log('[NAVBAR] NavigationEnd - THE home route IS ACTIVE  ', event.url);
            this.HOME_ROUTE_IS_ACTIVE = true;

            // Get quotas limit and quotas to update the home
            //  this.getProjectQuotes();

          } else {
            // this.logger.log('[NAVBAR] NavigationEnd - THE home route IS NOT ACTIVE  ', event.url);
            this.HOME_ROUTE_IS_ACTIVE = false;
          }

          if (event.url.indexOf('/chat') !== -1) {
            // this.logger.log('[NAVBAR] NavigationEnd - THE chat route IS ACTIVE  ', event.url);
            this.DETECTED_CHAT_PAGE = true;
          } else {
            // this.logger.log('[NAVBAR] NavigationEnd - THE chat route IS NOT ACTIVE  ', event.url);
            this.DETECTED_CHAT_PAGE = false;
          }

          if (event.url.indexOf('/request-for-panel') !== -1) {
            this.IS_REQUEST_FOR_PANEL_ROUTE = true;
            // this.logger.log('[NAVBAR] NavigationEnd - IS_REQUEST_FOR_PANEL_ROUTE  ', this.IS_REQUEST_FOR_PANEL_ROUTE);
          } else {
            this.IS_REQUEST_FOR_PANEL_ROUTE = false;
            // this.logger.log('[NAVBAR] NavigationEnd - IS_REQUEST_FOR_PANEL_ROUTE  ', this.IS_REQUEST_FOR_PANEL_ROUTE);
          }

          if (event.url.indexOf('/unserved-request-for-panel') !== -1) {
            this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE = true;
            this.logger.log('[NAVBAR] NavigationEnd - IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE  ', this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE);
          } else {
            this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE = false;
            this.logger.log('[NAVBAR] NavigationEnd - IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE  ', this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE);
          }
        }
      })
  }

  /**
   * - WHEN IS DETECTED THE PROJECT PAGE OR THE LOGIN PAGE OR THE SIGNUP PAGE  THE "PENDING EMAIL VERIFICATION ALERT " IS NOT DISPLAYED
   */
  hidePendingEmailNotification() {
    //  const hidePendingEmailAlert = this.localDbService.getFromStorage('hpea');


    this.router.events.subscribe((val) => {

      if (this.location.path() !== '') {
        this.route = this.location.path();
        // this.logger.log('»> »> »> NAVBAR ROUTE DETECTED »> ', this.route)
        if (
          (this.route === '/projects') ||
          (this.route === '/login') ||
          (this.route === '/signup') ||
          (this.route === '/create-project') ||
          (this.route === '/configure-widget') ||
          (this.route === '/install-widget') ||
          (this.route === '/forgotpsw') ||
          (this.route.indexOf('/configure-widget') !== -1) ||
          (this.route.indexOf('/install-widget') !== -1) ||
          (this.route.indexOf('/install-tiledesk') !== -1) ||
          (this.route.indexOf('/handle-invitation') !== -1) ||
          (this.route.indexOf('/signup-on-invitation') !== -1) ||
          (this.route.indexOf('/create-new-project') !== -1) ||
          (this.route.indexOf('/success') !== -1) ||
          (this.route.indexOf('/request-for-panel') !== -1) ||
          (this.route.indexOf('/projects-for-panel') !== -1) ||
          (this.route.indexOf('/unserved-request-for-panel') !== -1) ||
          (this.route.indexOf('/desktop-access') !== -1) ||
          (this.route.indexOf('/desktop--access') !== -1) ||
          (this.route.indexOf('/onboarding-templates') !== -1) ||
          (this.route.indexOf('/onboarding') !== -1) ||
          (this.route.indexOf('/unauthorized-to-upgrade') !== -1) ||
          (this.route.indexOf('/pricing/te') !== -1) ||
          (this.route.indexOf('/pricing') !== -1) ||
          (this.route.indexOf('/projects') !== -1)


        ) {
          // this.logger.log('»> »> »> NAVBAR ROUTE DETECTED  »> ', this.route)
          // this.DETECTED_PROJECT_PAGE = true;
          this.HIDE_PENDING_EMAIL_NOTIFICATION = true;
          // this.logger.log('»> »> »> NAVBAR ROUTE DETECTED  »> ', this.route, 'HIDE PENDING_EMAIL_NOTIFICATION ', this.HIDE_PENDING_EMAIL_NOTIFICATION)
        } else {
          this.HIDE_PENDING_EMAIL_NOTIFICATION = false;
          // this.logger.log('»> »> »> NAVBAR ROUTE DETECTED  »> ', this.route, 'HIDE PENDING_EMAIL_NOTIFICATION ', this.HIDE_PENDING_EMAIL_NOTIFICATION)
        }

        // const navigationEndVal = val instanceof NavigationEnd
        // this.logger.log('[NAVBAR] navigationEndVal ' ,navigationEndVal  )

        // if (navigationEndVal) {
        //   const hasSignedup = this.localDbService.getFromStorage('signedup')
        //   this.logger.log('[NAVBAR] hasSignedup ', hasSignedup) 
        //   if (hasSignedup) {
        //     this.HIDE_PENDING_EMAIL_NOTIFICATION = true;

        //     this.logger.log('[NAVBAR] HIDE_PENDING_EMAIL_NOTIFICATION ' ,this.HIDE_PENDING_EMAIL_NOTIFICATION  )
        //   }
        // }




        // if (this.route === '/login') {
        //     this.logger.log('»> »> »> NAVBAR ROUTE DETECTED  »> ', this.route)
        //     // this.DETECTED_LOGIN_PAGE = true;
        //     this.HIDE_PENDING_EMAIL_NOTIFICATION = true;
        // } else {
        //     // this.DETECTED_LOGIN_PAGE = false;
        //     this.HIDE_PENDING_EMAIL_NOTIFICATION = false;
        // }

        // if (this.route === '/signup') {
        //     this.logger.log('»> »> »> NAVBAR ROUTE DETECTED  »> ', this.route)
        //     // this.DETECTED_SIGNUP_PAGE = true;
        //     this.HIDE_PENDING_EMAIL_NOTIFICATION = true;
        // } else {
        //     // this.DETECTED_SIGNUP_PAGE = false;
        //     this.HIDE_PENDING_EMAIL_NOTIFICATION = false;
        // }
      }
    });


  }


  detectRouteAndInitSleekPlan() {

    this.router.events.subscribe((val) => {

      if (this.location.path() !== '') {
        this.route = this.location.path();
        this.logger.log('[NAVBAR] »> »> »> NAVBAR ROUTE DETECTED  »> ', this.route)
        if (this.route !== '/signup' && this.route !== '/onboarding' && this.route !== "/create-new-project") {
          this.logger.log('[NAVBAR] window[$sleek]', window['$sleek'])
          this.browserRefresh = browserRefresh
          this.logger.log('[NAVBAR] browserRefresh', this.browserRefresh)
          if (window['$sleek']) {
            // Sleekplan is already loaded
            return;
          }
          if (this.user && this.isVisiblePay && !this.browserRefresh)
            this.sleekplanSso(this.user)
        }
        this.logger.log('[NAVBAR] this.user', this.user)
        if (
          this.route === '/user-profile' ||
          this.route === '/create-new-project' ||
          this.route.indexOf('/pricing') !== -1 ||
          this.route.indexOf('/password/change') !== -1
        ) {

          this.DETECTED_USER_PROFILE_PAGE = true;
          // this.logger.log('[NAVBAR] »> »> »> NAVBAR ROUTE DETECTED  »> ', this.route, 'DETECTED_USER_PROFILE_PAGE ', this.DETECTED_USER_PROFILE_PAGE)
        } else {
          this.DETECTED_USER_PROFILE_PAGE = false;
          // this.logger.log('[NAVBAR] »> »> »> NAVBAR ROUTE DETECTED  »> ', this.route, 'DETECTED_USER_PROFILE_PAGE ', this.DETECTED_USER_PROFILE_PAGE)
        }

        if (this.route.indexOf('/request-for-panel') !== -1) {
          this.IS_REQUEST_FOR_PANEL_ROUTE = true;
          // this.logger.log('[NAVBAR] route detected - IS_REQUEST_FOR_PANEL_ROUTE  ', this.IS_REQUEST_FOR_PANEL_ROUTE);
        } else {
          this.IS_REQUEST_FOR_PANEL_ROUTE = false;
          // this.logger.log('[NAVBAR] route detected - IS_REQUEST_FOR_PANEL_ROUTE  ', this.IS_REQUEST_FOR_PANEL_ROUTE);
        }

        if (this.route.indexOf('/unserved-request-for-panel') !== -1) {
          this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE = true;
          // this.logger.log('[NAVBAR] route detected - IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE  ', this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE);
        } else {
          this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE = false;
          // this.logger.log('[NAVBAR] route detected - IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE  ', this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE);
        }
      }
    });
  }

  sleekplanSso(user) {
    this.logger.log('[NAVBAR] calling sleekplanSso ')
    this.sleekplanSsoService.getSsoToken(user).subscribe(
      (response) => {
        this.logger.log('[NAVBAR] sleekplanSso response ', response)
        this.logger.log('[NAVBAR] sleekplanSso response token', response['token'])

        // Configure Sleekplan with SSO
        // window['Sleekplan'] = {
        //   id: 'YOUR_SLEEKPLAN_ID',
        //   sso: response.token,
        // };

        // window['$sleek'].setUser({
        //   token: response['token'],
        // });

        // window.document.addEventListener('sleek:init', () => {
        //   window['$sleek'].setUser({ token: response['token'] });
        // }, false);

        // window['$sleek'].sso = { token: response['token'] }

        window['SLEEK_USER'] = { token: response['token'] }

        // Load the Sleekplan widget
        this.sleekplanService.loadSleekplan().then(() => {
          this.logger.log('[NAVBAR] - Sleekplan successfully initialized');
        })
          .catch(err => {
            this.logger.error('[NAVBAR] - Sleekplan initialization failed', err);
          });
      },
      (error) => {
        this.logger.error('[NAVBAR] - Failed to fetch Sleekplan SSO token', error);

      }
    );
  }


  getTrialLeft() {
    this.prjctPlanService.projectPlan$.subscribe((projectProfileData: any) => {
      // this.logger.log('[NAVBAR] - getProjectPlan project Profile Data', projectProfileData)
      if (projectProfileData) {

        this.prjct_trial_expired = projectProfileData.trial_expired;
        this.creditsPlanName = projectProfileData.profile_name || null;
        this.prjc_trial_days_left = projectProfileData.trial_days_left;
        if (this.prjct_trial_expired === false) {
          this.prjc_trial_days_left_percentage = (this.prjc_trial_days_left * 100) / 14;
          // this.logger.log('[NAVBAR] prjc_trial_days_left_percentage ', this.prjc_trial_days_left_percentage)
          // this.prjc_trial_days_left_percentage IT IS 
          // A NEGATIVE NUMBER AND SO TO DETERMINE THE PERCENT IS MADE AN ADDITION
          const perc = 100 + this.prjc_trial_days_left_percentage
          // this.logger.log('[NAVBAR] project perc ', perc)

          this.prjc_trial_days_left_percentage = this.round5(perc);
          // this.logger.log('ProjectPlanService (navbar) trial days left % rounded', this.prjc_trial_days_left_percentage);

        } else if (this.prjct_trial_expired === true) {
          this.prjc_trial_days_left_percentage = 100;
        }
        // if (this.prjct_profile_type === 'payment') {
        //   this.logger.log('[NAVBAR] browserLang ', this.browserLang);
        //   this.getPaidPlanTranslation(projectProfileData.profile_name);
        // }
      }
    }, error => {
      this.logger.error('[NAVBAR] - getProjectPlan - ERROR', error);
    }, () => {
      this.logger.log('[NAVBAR] - getProjectPlan - COMPLETE')
    });
  }

  round5(x) {
    // const percentageRounded = Math.ceil(x / 5) * 5;
    // this.logger.log('[NAVBAR] project trial days left % rounded', percentageRounded);
    // return Math.ceil(x / 5) * 5;
    return x % 5 < 3 ? (x % 5 === 0 ? x : Math.floor(x / 5) * 5) : Math.ceil(x / 5) * 5
  }

  /**
   * *! ############ CANCEL SUBSCRIPTION ############ !*
  * * the callback cancelSubscription() IS RUNNED in NotificationMessageComponent when the user click on
  *   the modal button Cancel Subscription
  * * NotificationMessageComponent, through the notify service, publishes the progress status
  *   of the cancellation of the subscription
  * * the NavbarComponent (this component) is subscribed to cancelSubscriptionCompleted$ and, when hasDone === true,
  *   call prjctPlanService.getProjectByID() that get and publish (with prjctPlanService.projectPlan$) the updated project object
  * * ProjectEditAddComponent is a subscriber of prjctPlanService.projectPlan$ so also his UI is refreshed when the prjctPlanService publish projectPlan$
  */

  listenCancelSubscription() {
    this.notifyService.cancelSubscriptionCompleted$.subscribe((hasDone: boolean) => {

      this.logger.log('[NAVBAR] cancelSubscriptionCompleted hasDone', hasDone);
      if (hasDone === false) { }

      if (hasDone === true) {
        setTimeout(() => {
          this.prjctPlanService.findCurrentProjectAmongAll(this.projectId);
        }, 2000);
      }
    });
  }


  openModalSubsExpired() {
    if (this.isVisiblePay) {
      if (this.USER_ROLE === 'owner') {
        if (this.profile_name !== PLAN_NAME.C && this.profile_name !== PLAN_NAME.F) {
          this.notifyService.displaySubscripionHasExpiredModal(true, this.prjct_profile_name, this.subscription_end_date);
        } else if (this.profile_name === PLAN_NAME.C || this.profile_name === PLAN_NAME.F) {
          this.notifyService.displayEnterprisePlanHasExpiredModal(true, this.prjct_profile_name, this.subscription_end_date);
        }
      } else {
        this.presentModalOnlyOwnerCanManageTheAccountPlan();
      }
    } else {
      this.notify._displayContactUsModal(true, 'upgrade_plan');
    }
  }



  goToPricingPlanFree() {
    // if (this.ROLE_IS_AGENT === false) {
    // if (this.USER_ROLE === 'owner') {

    //   this.router.navigate(['project/' + this.projectId + '/pricing']);
    // } else {

    //   this.presentModalOnlyOwnerCanManageTheAccountPlan()
    // }

    if (this.isVisiblePay) {
      if (this.USER_ROLE === 'owner') {

        if (this.prjct_profile_type === 'payment') {
          // this.notify._displayContactUsModal(true, 'upgrade_plan');
          this.notify._displayContactUsModal(true, 'upgrade_plan');
        }
        else {
          this.router.navigate(['project/' + this.projectId + '/pricing']);

        }
      } else {
        this.presentModalOnlyOwnerCanManageTheAccountPlan();
      }
    } else {
      this.notify._displayContactUsModal(true, 'upgrade_plan');
      // this.presentModalIncreaseMonltlResource()
    }
  }

  goToPricing() {
    this.logger.log('[WSREQUEST-STATIC] - goToPricing projectId ', this.projectId);
    if (this.isVisiblePay) {
      if (this.USER_ROLE === 'owner') {
        // && this.subscription_is_active === false
        if (this.prjct_profile_type === 'payment') {
          // this.notify._displayContactUsModal(true, 'upgrade_plan');
          if (this.credits) {
            this.presentModalChangePlan()
          } else {
            this.presentModalIncreaseMonltlResource()
          }

        }
        else {
          this.router.navigate(['project/' + this.projectId + '/pricing']);

        }
      } else {
        this.presentModalOnlyOwnerCanManageTheAccountPlan();
      }
    } else {
      this.notify._displayContactUsModal(true, 'upgrade_plan');
      // this.presentModalIncreaseMonltlResource()
    }
  }


  /** Credits project on a paid plan: the plan change goes through the same demo booking page of the pricing */
  presentModalChangePlan() {
    Swal.fire({
      title: this.translate.instant('Pricing.UpgradePlan'),
      text: this.translate.instant('ContactUsToChangeYourPlan'),
      icon: "info",
      showCloseButton: true,
      showCancelButton: false,
      confirmButtonText: this.translate.instant('BookADemo'),
      focusConfirm: false,
    }).then((result) => {
      if (result.isConfirmed) {
        window.open('https://meetings-eu1.hubspot.com/jovana-ugrinic?uuid=38bcd2c0-6393-4cf2-bca0-c7b01a0a1d7e', '_blank');
      }
    });
  }

  presentModalIncreaseMonltlResource() {
    Swal.fire({
      title: this.translate.instant('Pricing.UpgradePlan'),
      text: this.translate.instant('ContactUsToIncreaseYourMonthlyResourcesQuotas'), //"Contact us to increase your monthly resources quotas",
      // html: `contentText`,
      icon: "warning",
      showCloseButton: true,
      showCancelButton: false,
      confirmButtonText: this.translate.instant('ContactUs'),
      // confirmButtonColor: "var(--blue-light)",
      focusConfirm: false,
      // reverseButtons: true,
    }).then((result) => {
      if (result.isConfirmed) {
        window.open(`mailto:${this.salesEmail}?subject=Increase quotas`);
      }
    });
  }

  // presentModalUpgradePlan() {

  //   this.notifyService.presentContactUsModalToUpgradePlan(true);
  //   if (!isDevMode()) {
  //     if (window['analytics']) {

  //       try {
  //         window['analytics'].track('Update plan', {
  //           "email": this.user.email,
  //         }, {
  //           "context": {
  //             "groupId": this.projectId
  //           }
  //         });
  //       } catch (err) {
  //         this.logger.error('track [NAVBAR] Update plan error', err);
  //       }

  //       let userFullname = ''
  //       if (this.user.firstname && this.user.lastname)  {
  //         userFullname = this.user.firstname + ' ' + this.user.lastname
  //       } else if (this.user.firstname && !this.user.lastname) {
  //         userFullname = this.user.firstname
  //       }

  //       try {
  //         window['analytics'].identify(this.user._id, {
  //           name: userFullname,
  //           email: this.user.email,
  //           logins: 5,
  //           plan: this.prjct_profile_name_for_segment,
  //         });
  //       } catch (err) {
  //         this.logger.error('identify [NAVBAR] Update plan error', err);
  //       }

  //       try {
  //         window['analytics'].group(this.projectId, {
  //           name: this.projectName,
  //           plan: this.prjct_profile_name_for_segment,
  //         });
  //       } catch (err) {
  //         this.logger.error('group [NAVBAR] Update plan error', err);
  //       }
  //     }
  //   }

  // }



  // goToPayment() {
  //   var _this = this;
  //   if (this.USER_ROLE === 'owner') {
  //     if (this.prjct_profile_type === 'payment' && this.subscription_is_active === true) {
  //       this.router.navigate(['project/' + this.projectId + '/project-settings/payments']);
  //     }
  //   } else {
  //     this.presentModalOnlyOwnerCanManageTheAccountPlan()
  //   }
  // }


  presentModalOnlyOwnerCanManageTheAccountPlan() {
    this.notifyService.presentModalOnlyOwnerCanManageTheAccountPlan(this.onlyOwnerCanManageTheAccountPlanMsg, this.learnMoreAboutDefaultRoles)
  }



  getIfIsCreatedNewProject() {
    this.projectService.hasCreatedNewProject$.subscribe((hasCreatedNewProject) => {
      this.logger.log('[NAVBAR] »»» »»» getIfIsCreatedNewProject hasCreatedNewProject', hasCreatedNewProject)
      if (hasCreatedNewProject) {
        this.getProjects();
      }
    })
  }


  goToProjects() {
    this.logger.log('[NAVBAR] HAS CLICCKED GO TO PROJECT ')
    this.router.navigate(['/projects']);
    // (in AUTH SERVICE ) RESET PROJECT_BS AND REMOVE ITEM PROJECT FROM STORAGE WHEN THE USER GO TO PROJECTS PAGE
    this.auth.hasClickedGoToProjects();

    this.project = null

    // this.subscription.unsubscribe();
    // this.unsubscribe$.next();
    // this.unsubscribe$.complete();

    this.logger.log('[NAVBAR] project AFTER GOTO PROJECTS ', this.project)
  }

  // WHEN A USER CLICK ON A PROJECT IN THE NAVBAR DROPDOWN 
  goToHome(
    prjct_user: any,
    project: any,
    project_role,
    id_project: string,) {
    this.logger.log('[NAVBAR] goToHome prjct ', project)
    this.logger.log('[NAVBAR] goToHome project_role ', project_role)
    this.logger.log('[NAVBAR] goToHome id_project ', id_project)

    project['role'] = project_role
    localStorage.setItem('last_project', JSON.stringify(prjct_user))

    // RUNS ONLY IF THE THE USER CLICK OVER A PROJECT WITH THE ID DIFFERENT FROM THE CURRENT PROJECT ID
    if (id_project !== this.projectId) {

      this.auth.projectSelected(project, 'navbar')
      this.router.navigate([`/project/${id_project}/home`]);
      // this.logger.log('[NAVBAR] goToHome prjct ', project )
      this.quotesService.resetFetchStatus()
    }
  }


  goToCreateProject() {
    this.router.navigate(['/create-new-project']);
    this.subscription.unsubscribe();
    this.unsubscribe$.next();
    this.unsubscribe$.complete();
  }

  goToUserProfile() {
    this.logger.log('[NAVBAR] »»» »»» GO TO USER PROFILE ', this.project)
    if (this.project) {
      this.router.navigate(['/project/' + this.project._id + '/user-profile']);

    }
  }


  // goToOperatingHours() {
  //   this.router.navigate(['project/' + this.projectId + '/hours']);
  // }

  getTestSiteUrl() {
    this.TESTSITE_BASE_URL = this.appConfigService.getConfig().WIDGET_BASE_URL + 'assets/twp/index.html';
    this.logger.log('[NAVBAR] AppConfigService getAppConfig TESTSITE_BASE_URL', this.TESTSITE_BASE_URL);
  }

  testWidgetPage() {
    const simulateVisitorBtnElem = <HTMLElement>document.querySelector('.simulate-visitor-btn');
    simulateVisitorBtnElem.blur();
    // + '&isOpen=true'
    const url = this.TESTSITE_BASE_URL + '?tiledesk_projectid=' + this.projectId + '&project_name=' + encodeURIComponent(this.projectName) + '&role=' + this.USER_ROLE
    window.open(url, '_blank');
  }


  /** Request visible to the logged-in agent (visibility / agents / participants). */
  isRequestVisible(request: any): boolean {
    return isRequestVisibleToAgent(request, this.currentUserId, this.projectUserCreatedAt);
  }

  // NEW
  updateUnservedRequestCount() {
    // this.requestsService.requestsList_bs.subscribe((requests) => {
    this.subscription = this.wsRequestsService.wsRequestsList$
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((requests) => {

        if (requests) {
          let count = 0;
          requests.forEach(r => {
            // this.logger.log('NAVBAR - UPDATE-UNSERVED-REQUEST-COUNT request agents', r.agents)
            // *bug fix: when the user is an agent also for the unserved we have to consider if he is present in agents
            if (r.status === 100 && this.ROLE_IS_AGENT === true) {
              if (this.isRequestVisible(r) === true) {
                count = count + 1;
              }
            }
            if (r.status === 100 && this.ROLE_IS_AGENT === false) {
              count = count + 1;
            }
          });
          this.unservedRequestCount = count;
        }
      }, error => {
        this.logger.error('[NAVBAR] updateUnservedRequestCount * error * ', error)
      }, () => {
        this.logger.log('[NAVBAR] updateUnservedRequestCount */* COMPLETE */*')
      })
  }

  updateCurrentUserRequestCount() {
    // this.requestsService.requestsList_bs.subscribe((requests) => {
    this.subscription = this.wsRequestsService.wsRequestsList$
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((requests) => {
        if (requests) {
          let count = 0;
          requests.forEach(r => {

            // const membersArray = Object.keys(r.members);
            const participantsArray = r.participants // new used with ws 
            // this.logger.log('[NAVBAR] »» WIDGET updateCurrentUserRequestCount REQUEST currentUserRequestCount membersArray ', membersArray);

            // const currentUserIsInParticipants = membersArray.includes(this.user._id);
            const currentUserIsInParticipants = participantsArray.includes(this.user._id); // new used with ws 

            // this.logger.log('[NAVBAR] »» WIDGET updateCurrentUserRequestCount REQUEST currentUserRequestCount currentUserIsInParticipants ', currentUserIsInParticipants);
            if (currentUserIsInParticipants === true) {
              count = count + 1;
            }
          });
          this.currentUserRequestCount = count;
          // this.logger.log('»» NAVBAR notifyLastUnservedRequest REQUEST currentUserRequestCount ', this.currentUserRequestCount);
        }
      }, error => {
        this.logger.error('[NAVBAR] updateCurrentUserRequestCount * error * ', error)
      }, () => {
        this.logger.log('[NAVBAR] updateCurrentUserRequestCount */* COMPLETE */*')
      })

  }

  // IS USED FOR: A REQUEST CHANGE STATE
  // FROM -> 100 (THE R. RECIPIENT IS ADDED AND SET TO TRUE IN  shown_requests )
  // TO -> 200 (THE R. RECIPIENT IS SET TO FALSE IN  shown_requests )
  // SO IF THE REQUEST CHANGE AGAIN STATUS IN 100 THE NOTICATION IS AGAIN DISPLAYED
  checkRequestStatusInShown_requests() {
    this.logger.log('[NAVBAR] shown_requests object ', this.shown_requests)
    // this.requestsService.requestsList_bs.subscribe((requests) => {
    this.subscription = this.wsRequestsService.wsRequestsList$
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((requests) => {
        // const storedRequest = []
        if (requests) {
          requests.forEach(r => {

            if (r.status !== 100) {
              // this.logger.log('REQUEST WITH STATUS != 100 ', r.status)
              this.shown_requests[r.id] = false;
            }
          });

        }
      }, error => {
        this.logger.error('[NAVBAR] checkRequestStatusInShown_requests * ERROR * ', error)
      }, () => {
        this.logger.log('[NAVBAR] checkRequestStatusInShown_requests */* COMPLETE */*')
      })
  }



  notifyLastUnserved() {
    // Sound for unserved stack is played by DashboardToastrService (one pling per burst / project enter).

    this.notifyService.unservedRepublish$
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe(() => {
        this.pendingLiveArmSeed = false;
        this.forceNextUnservedPublish = true;
        this.publishCurrentUnservedFromWsList();
      });

    this.notifyService.unservedLiveArm$
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe(() => {
        // Seed current backlog as already-seen; if list not ready yet, first publish will seed.
        this.forceNextUnservedPublish = false;
        this.pendingLiveArmSeed = true;
        const requests = this.wsRequestsService.wsRequestsList$.value || [];
        if (requests.length) {
          this.seedShownUnservedFromRequests(requests);
          this.pendingLiveArmSeed = false;
        }
      });

    this.subscription = this.wsRequestsService.wsRequestsList$
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((requests) => {
        this.logger.log('[NAVBAR] notifyLastUnserved - requests  ', requests)
        this.publishUnservedFromRequests(requests);
      }, error => {
        this.logger.error('[NAVBAR] notifyLastUnservedRequest * ERROR * ', error)
      }, () => {
        this.logger.log('[NAVBAR] notifyLastUnservedRequest */* COMPLETE */*')
      })
  }

  /** Re-scan current WS list after project enter (list may not re-emit). */
  private publishCurrentUnservedFromWsList(): void {
    const requests = this.wsRequestsService.wsRequestsList$.value || [];
    this.publishUnservedFromRequests(requests, { ignoreShown: true });
  }

  private seedShownUnservedFromRequests(requests: any[]): void {
    (requests || [])
      .filter((r: any) => r?.status === 100 && r?.id)
      .forEach((r: any) => {
        this.shown_requests[r.id] = true;
      });
  }

  private publishUnservedFromRequests(
    requests: any[],
    options?: { ignoreShown?: boolean }
  ): void {
    if (!requests || !requests.length) {
      return;
    }

    const unserved = requests.filter((r: any) => r.status === 100);

    // While disarmed (e.g. refresh hydrate): remember current unserved so that
    // arming for live events later does not flood with the pre-existing backlog.
    if (!this.notifyService.isUnservedPresentationArmed()) {
      this.seedShownUnservedFromRequests(unserved);
      return;
    }

    // First emission after refresh live-arm: seed only, do not toast backlog.
    if (
      this.pendingLiveArmSeed &&
      options?.ignoreShown !== true &&
      !this.forceNextUnservedPublish
    ) {
      this.seedShownUnservedFromRequests(unserved);
      this.pendingLiveArmSeed = false;
      return;
    }

    const unservedCount = unserved.length;
    this.logger.log('[NAVBAR] notifyLastUnserved - unservedCount  ', unservedCount);
    if (!unservedCount) {
      // Keep forceNextUnservedPublish so the next non-empty list after project
      // switch still presents (WS often reconnects after republish).
      return;
    }

    const ignoreShown =
      options?.ignoreShown === true || this.forceNextUnservedPublish;
    if (this.forceNextUnservedPublish) {
      this.forceNextUnservedPublish = false;
    }

    unserved.forEach((r) => {
      const storageKey = r.id + '_' + r.status;
      // Opened (permanent) or soft-hidden for this visit.
      if (
        DashboardToastrService.isUnservedHandled(storageKey) ||
        this.notifyService.isUnservedSuppressed(storageKey)
      ) {
        return;
      }
      if (r.status !== 100 || this.user === null) {
        return;
      }
      // Skip backlog already seen (unless project-enter republish).
      if (!ignoreShown && this.shown_requests[r.id]) {
        return;
      }

      if (this.ROLE_IS_AGENT === true) {
        if (this.isRequestVisible(r) === true) {
          this.displayUnservedInAppNotification(r);
        }
      } else {
        this.displayUnservedInAppNotification(r);
      }
    });
  }

  playSoundForUnservedNotifications() {
    // Check permission before playing sound for unassigned notifications
    if (!this.PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS) {
      this.logger.log('[NAVBAR] - playSoundForUnservedNotifications - Permission denied: PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS is false');
      return;
    }

    this.logger.log('[NAVBAR] NOTIFICATION_SOUND (showNotification) hasPlayed before', this.hasPlayed)
    if (this.NOTIFICATION_SOUND === 'enabled' && this.IS_REQUEST_FOR_PANEL_ROUTE === false && this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE === false && !this.hasPlayed) {

      this.audio = new Audio();

      this.audio.src = 'assets/pling.mp3';
      // this.logger.log('sidebar audio src ',  this.audio.src )
      this.audio.load();

      this.audio.play().then(() => {

        this.hasPlayed = true
        this.logger.log('[NAVBAR] - SOUND HAS PLAYED  hasPlayed ', this.hasPlayed)

        setTimeout(() => {
          this.hasPlayed = false;
          this.logger.log('[NAVBAR] - SOUND HAS PLAYED  hasPlayed ', this.hasPlayed)

        }, 4000);
      }).catch((error: any) => {
        this.logger.log('[NAVBAR] ***soundMessage error*', error);
      });
      // }
    }
  }


  displayUnservedInAppNotification(r) {

    // const url = '#/project/' + this.projectId + '/request/' + r.id + '/messages'
    const url = '#/project/' + this.projectId + '/wsrequest/' + r.request_id + '/messages'
    this.logger.log('[NAVBAR] unserved request url ', url);

    this.logger.log('[NAVBAR] NOTIFICATION_SOUND (showNotification) before to show notification (unserved) this.notify ', this.notify)

    let contact_fullname = ''
    if (r.lead && r.lead.fullname) {
      contact_fullname = r.lead.fullname
    } else {
      contact_fullname = ""
    }

    if (this.IS_REQUEST_FOR_PANEL_ROUTE === false && this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE === false) {
      // Check permission before showing unassigned chat notification
      if (this.PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS) {
        // Do not write localStorage here: flag is set only when the user dismisses /
        // opens the toast, so undismissed items can reappear after refresh.
        this.notifyService.showUnservedNotication(
          contact_fullname,
          r.first_text,
          url,
          r.createdAt,
          this.projectId,
          r.id + '_' + r.status
        )

        this.shown_requests[r.id] = true;
      } else {
        this.logger.log('[NAVBAR] - displayUnservedInAppNotification - Permission denied: PERMISSION_TO_VIEW_UNASSIGNED_NOTIFICATIONS is false');
      }
    }

  }



  /*** from 14 feb 19 are displayed also the request assigned to the current user */
  // NOTE: ARE DISPLAYED IN THE NOTIFICATION ONLY THE UNSERVED REQUEST (support_status = 100)
  // THAT ARE NOT FOUND (OR HAVE THE VALUE FALSE) IN THE LOCAL DICTIONARY shown_requests
  // FURTHERMORE THE NOTICATIONS WILL NOT BE DISPLAYED IF THE USER OBJECT IS NULL (i.e THERE ISN'T USER LOGGED IN)
  // notifyLastUnservedAndCurrentUserRequest() {
  //   // this.requestsService.requestsList_bs.subscribe((requests) => {
  //   this.subscription = this.wsRequestsService.wsRequestsList$
  //     .pipe(
  //       takeUntil(this.unsubscribe$)
  //     )
  //     .subscribe((requests) => {

  //       if (requests) {
  //         requests.forEach(r => {

  //           const participantsArray = r.participants // new used with ws 
  //           // this.logger.log([NAVBAR] participantsArray ', participantsArray);

  //           // const currentUserIsInMembers = membersArray.includes(this.user._id);  // old used with firestore 
  //           const currentUserIsInParticipants = participantsArray.includes(this.user._id); // new used with ws 
  //           // this.logger.log('[NAVBAR] notifyLastUnservedRequest REQUEST currentUserIsInParticipants ', currentUserIsInParticipants);


  //           // --------------------------------------------------------------------------
  //           // @ get stored request
  //           // --------------------------------------------------------------------------
  //           const storedRequest = localStorage.getItem(r.id + '_' + r.status);
  //           // this.logger.log('[NAVBAR] IN-APP-NOTIFICATION >> get storedRequest served >> ', r.id + '_' + r.updatedAt, ' - ', storedRequest);

  //           // if (r.status === 100 && !this.shown_requests[r.id] && this.user !== null) {
  //           if (r.status === 100 && !storedRequest && this.user !== null) {


  //             // *bug fix: when the user is an agent also for the unserved we have to consider if he is present in agents
  //             if (this.ROLE_IS_AGENT === true) {
  //               if (this.hasmeInAgents(r.agents) === true) {
  //                 this.doUnservedDateDiffAndShowNotification(r)
  //               }
  //             } else {
  //               this.doUnservedDateDiffAndShowNotification(r)
  //             }
  //           }


  //           if (this.user !== null && !storedRequest && currentUserIsInParticipants === true) {
  //             // const requestCreationDate = moment(r.createdAt);
  //             const requestUpdatedTime = moment(r.updatedAt);

  //             const currentTime = moment();

  //             // const dateDiff = currentTime.diff(requestCreationDate, 'h');
  //             const dateDiff = currentTime.diff(requestUpdatedTime, 's');

  //             const url = '#/project/' + this.projectId + '/wsrequest/' + r.request_id + '/messages'

  //             let contact_fullname = ''
  //             this.logger.log('[NAVBAR] -  currentUserIsInParticipants DATE DIFF (s) ', dateDiff);
  //             if (r.lead && r.lead.fullname) {
  //               contact_fullname = r.lead.fullname
  //             } else {
  //               contact_fullname = ""
  //             }

  //             this.showNotification(
  //               '<span style="font-weight: 400; font-family: Poppins, sans-serif; color:#2d323e!important">' + contact_fullname + '</span>' +
  //               '<em style="font-family: Poppins, sans-serif;color:#7695a5!important">' + r.first_text +
  //               '</em>' + `<a href="${url}" target="_self" data-notify="url" style="height: 100%; left: 0px; position: absolute; top: 0px; width: 100%; z-index: 1032;"></a>`,
  //               4,
  //               'border-left-color: rgb(77, 175, 79)',
  //               'new-chat-icon-served-by-me.png'
  //             );


  //             this.shown_my_requests[r.id] = true;


  //             // --------------------------------------------------------------------------
  //             // @ set request to store (notifyLastUnservedAndCurrentUserRequest)
  //             // --------------------------------------------------------------------------
  //             localStorage.setItem(r.id + '_' + r.status, 'true');

  //           }

  //         });
  //       }
  //     }, error => {
  //       this.logger.error('[NAVBAR] notifyLastUnservedRequest * ERROR * ', error)
  //     }, () => {
  //       this.logger.log('[NAVBAR] notifyLastUnservedRequest */* COMPLETE */*')
  //     })
  // }

  // doUnservedDateDiffAndShowNotification(r) {
  //   // const requestCreationDate = moment(r.createdAt);
  //   const requestUpdatedTime = moment(r.updatedAt);
  //   const currentTime = moment();
  //   this.logger.log('[NAVBAR] notifyLastUnservedRequest REQUEST TODAY ', currentTime);

  //   // const dateDiff = currentTime.diff(requestCreationDate, 'h');
  //   const dateDiff = currentTime.diff(requestUpdatedTime, 's');
  //   // this.logger.log('IN-APP-NOTIFICATION  notifyLastUnservedRequest DATE DIFF (second)', dateDiff);

  //   /**
  //    * *** NEW 29JAN19: the unserved requests notifications are not displayed if it is older than one day ***
  //    */


  //   // if (dateDiff < 5) {

  //   // this.lastRequest = requests[requests.length - 1];
  //   // this.logger.log('!!! »»» LAST UNSERVED REQUEST ', this.lastRequest)

  //   // this.logger.log('!!! »»» UNSERVED REQUEST IN BOOTSTRAP NOTIFY ', r)
  //   // const url = '#/project/' + this.projectId + '/request/' + r.id + '/messages'
  //   const url = '#/project/' + this.projectId + '/wsrequest/' + r.request_id + '/messages'
  //   this.logger.log('[NAVBAR] unserved request url ', url);

  //   this.logger.log('[NAVBAR] NOTIFICATION_SOUND (showNotification) before to show notification (unserved) this.notify ', this.notify)

  //   let contact_fullname = ''
  //   if (r.lead && r.lead.fullname) {
  //     contact_fullname = r.lead.fullname
  //   } else {
  //     contact_fullname = ""
  //   }

  //   this.showNotification(
  //     '<span style="font-weight: 400; font-family: Poppins, sans-serif;color:#2d323e!important">' + contact_fullname + '</span>' +
  //     '<em style="font-family: Poppins, sans-serif;color:#7695a5!important">' + r.first_text +
  //     '</em>' + `<a href="${url}" target="_self" data-notify="url" style="height: 100%; left: 0px; position: absolute; top: 0px; width: 100%; z-index: 1032;"></a>`,
  //     3,
  //     'border-left-color: rgb(237, 69, 55)',
  //     'new-chat-icon-unserved.png'
  //   );

  //   this.shown_requests[r.id] = true;
  //   // this.logger.log('IN-APP-NOTIFICATION shown_requests ', this.shown_requests)
  //   // r.notification_already_shown = true;

  //   // --------------------------------------------------------------------------
  //   // @ set request to store (doUnservedDateDiffAndShowNotification)
  //   // --------------------------------------------------------------------------
  //   localStorage.setItem(r.id + '_' + r.status, 'true');


  // }


  // showNotification(text: string, notificationColor: number, borderColor: string, chatIcon: string) {
  //   // this.logger.log('show notification' )
  //   const type = ['', 'info', 'success', 'warning', 'danger'];

  //   // const color = Math.floor((Math.random() * 4) + 1);
  //   // the tree corresponds to the orange
  //   const color = notificationColor

  //   // this.logger.log('COLOR ', color)
  //   // const color = '#ffffff';

  //   // the in-app notifications are not displayed if the route is /request-for-panel
  //   if (this.IS_REQUEST_FOR_PANEL_ROUTE === false && this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE === false) {


  //     // const elemNotificationAlert = $('#request-notify');
  //     // this.logger.log('[NAVBAR] NAV NOTIFICATION_SOUND (showNotification) notify alert get by id ', elemNotificationAlert)


  //     this.notify = $.notify({
  //       icon: 'notifications',
  //       // message: 'Welcome to <b>Material Dashboard</b> - a beautiful freebie for every web developer.'
  //       // this.lastRequest.text + '<br>ID: ' + request_recipient,
  //       message: text
  //       // url: 'routerLink="/requests"',
  //       // url: 'https://github.com/mouse0270/bootstrap-notify',
  //       // url: '<a routerLink="/requests">',
  //       // url: this.router.navigate(['/requests']),
  //       // target: '_self'
  //       // border-left-color: rgb(255, 179, 40);

  //     }, {
  //       type: type[color],
  //       timer: 1000,
  //       template:
  //         `<div id="request-notify" data-notify="container" style="padding:10px!important;background-color:rgb(255, 255, 238);box-shadow:0px 0px 5px rgba(51, 51, 51, 0.3);cursor:pointer;border-left:15px solid;${borderColor}"
  //                   class="col-xs-11 col-sm-3 alert alert-{0}" role="alert">` +
  //         '<button type="button" aria-hidden="true" class="close custom-hover" data-notify="dismiss" style="background-color:beige; padding-right:4px;padding-left:4px;border-radius:50%;">×</button>' +
  //         '<div class="row">' +
  //         '<div class="col-xs-2 col-sm-2 col-md-2 col-lg-2">' +
  //         '<span data-notify="icon" class="notify-icon"> ' + `<img style="width:30px!important"src="assets/img/${chatIcon}" alt="Notify Icon"></span>` +
  //         '</div>' +
  //         '<div class="col-xs-10 col-sm-10 col-md-10 col-lg-10">' +
  //         '<span data-notify="title">{1}</span>' +
  //         '<span data-notify="message">{2}</span>' +
  //         '</div>' +
  //         '</div>' +
  //         '</div>'
  //       // placement: {
  //       //     from: from,
  //       //     align: align
  //       // }
  //     },
  //       {
  //         // onClose: this.test(),
  //       }
  //     );

  //   } // end if IS_REQUEST_FOR_PANEL_ROUTE


  //   //------------------------------------------
  //   // Notification Sound
  //   //------------------------------------------


  //   this.NOTIFICATION_SOUND = localStorage.getItem(this.storedValuePrefix + 'sound');
  //   // this.logger.log('[NAVBAR] NAV NOTIFICATION_SOUND (showNotification)', this.NOTIFICATION_SOUND)
  //   // this.logger.log('[NAVBAR] NAV NOTIFICATION_SOUND (showNotification) hasPlayed ', this.hasPlayed)
  //   if (this.NOTIFICATION_SOUND === 'enabled' && this.IS_REQUEST_FOR_PANEL_ROUTE === false && this.IS_UNSERVEDREQUEST_FOR_PANEL_ROUTE === false) {
  //     // this.logger.log('[NAVBAR] NOTIFICATION_SOUND (showNotification) hasPlayed ', this.hasPlayed)
  //     if (this.hasPlayed === false) {
  //       // this.logger.log('[NAVBAR] NOTIFICATION_SOUND (showNotification) hasPlayed (HERE IN IF)', this.hasPlayed)
  //       this.audio = new Audio();
  //       // this.audio.src = 'assets/Carme.mp3';
  //       // this.audio.src = 'assets/microbounce.mp3';
  //       // this.audio.src = 'assets/justsaying.mp3';
  //       this.audio.src = 'assets/intuition-561.mp3';

  //       this.audio.load();
  //       this.audio.play();

  //     }

  //   }
  //   this.hasPlayed = true
  //   // this.logger.log('[NAVBAR] NOTIFICATION_SOUND (showNotification) hasPlayed ', this.hasPlayed)
  //   setTimeout(() => {
  //     this.hasPlayed = false
  //   }, 3000);
  // }  // end show notification



  soundON() {
    this.NOTIFICATION_SOUND = 'enabled';
    this.setNoticationSoundUserPreference(this.NOTIFICATION_SOUND);
    this.wsRequestsService.hasChangedSoundPreference(this.NOTIFICATION_SOUND)
  }
  soundOFF() {
    this.NOTIFICATION_SOUND = 'disabled';
    this.setNoticationSoundUserPreference(this.NOTIFICATION_SOUND);
    this.wsRequestsService.hasChangedSoundPreference(this.NOTIFICATION_SOUND)
  }

  setNoticationSoundUserPreference(value) {
    // this.logger.log('[NAVBAR] NOTIFICATION_SOUND (setNoticationSoundUserPreference)', value)
    localStorage.setItem(this.storedValuePrefix + 'sound', value);
  }

  ngAfterContentChecked() {
    // this.logger.log('[NAVBAR] -- --- *** ngAfterContentChecked');
  }

  ngAfterViewChecked() {
    // this.logger.log('[NAVBAR]++ ++ +++ ngAfterViewChecked');
  }




  sidebarOpen() {
    if (this.toggleButton) {
      const toggleButton = this.toggleButton;
      const body = document.getElementsByTagName('body')[0];
      setTimeout(function () {
        toggleButton.classList.add('toggled');
      }, 500);
      body.classList.add('nav-open');

      this.sidebarVisible = true;
    }

    try {
      if (window && window['tiledesk_widget_hide']) {
        this.logger.log('[NAV] - HIDE WIDGET - HERE 1')
        window['tiledesk_widget_hide']();
      }
    } catch (e) {
      this.logger.error('tiledesk_widget_hide ERROR', e)
    }
  };
  sidebarClose() {
    // this.logger.log('[NAVBAR] sidebarClose clicked')
    const body = document.getElementsByTagName('body')[0];
    if (this.toggleButton) {
      this.toggleButton.classList.remove('toggled');
    }
    this.sidebarVisible = false;
    body.classList.remove('nav-open');

    // try {
    //   if (window && window['tiledesk_widget_show']) {
    //     this.logger.log('[NAV] - SHOW WIDGET - HERE 1')
    //     window['tiledesk_widget_show']();
    //   }
    // } catch (e) {
    //   this.logger.error('tiledesk_widget_show ERROR', e)
    // }

  };

  sidebarToggle() {
    this.logger.log('[NAVBAR] sidebarToggle clicked')
    // const toggleButton = this.toggleButton;
    // const body = document.getElementsByTagName('body')[0];
    if (this.sidebarVisible === false) {
      this.sidebarOpen();
    } else {
      this.sidebarClose();
    }
  };

  getTitle() {
    var titlee = this.location.prepareExternalUrl(this.location.path());
    this.logger.log('[NAVBAR] sidebarToggle titlee ', titlee)
    if (titlee.charAt(0) === '#') {
      titlee = titlee.slice(2);
    }
    titlee = titlee.split('/').pop();

    for (var item = 0; item < this.listTitles.length; item++) {
      if (this.listTitles[item].path === titlee) {
        return this.listTitles[item].title;
      }
    }
    return 'Dashboard';
  }

  getProjectUserId() {
    this.usersService.project_user_id_bs.subscribe((projectUser_id) => {
      this.logger.log('[NAVBAR] - PROJECT-USER-ID ', projectUser_id);
      this.projectUser_id = projectUser_id;
    });
  }

  openLogoutModal() {
    // this.displayLogoutModal = 'block';
    this.auth.hasOpenedLogoutModal(true);

    this.logger.log('[NAVBAR] PRESENT LOGOUT-MODAL ')
    const dialogRef = this.dialog.open(LogoutModalComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '600px',
      data: {
        calledby: 'navbar'
      },
    });

    dialogRef.afterClosed().subscribe(calledBy => {
      if (calledBy) {
        this.logger.log(`[NAVBAR] LOGOUT-MODAL AFTER CLOSED :`, calledBy);
        this.logout()
      }
    });
  }

  logout() {
    this.logger.log('[NAVBAR] RUN LOGOUT FROM NAV-BAR')
    this.auth.showExpiredSessionPopup(false);
    this.auth.signOut('navbar');
  }

  onCloseModal() {
    this.displayLogoutModal = 'none';
  }

  onCloseLogoutModalHandled() {
    this.displayLogoutModal = 'none';
  }

  onLogoutModalHandled() {
    this.logout();
    this.displayLogoutModal = 'none';
  }



  testExpiredSessionFirebaseLogout() {
    this.auth.testExpiredSessionFirebaseLogout(true)
  }

  // NOT USED
  // openChat() {
  //     const url = this.CHAT_BASE_URL;
  //     window.open(url, '_blank');
  // }

  getFromLocalStorageHasOpenedTheChat() {
    const storedChatOpenedValue = localStorage.getItem('chatOpened');
    this.logger.log('[NAVBAR] + + + STORED CHAT OPENED VALUE ', storedChatOpenedValue);
    if (storedChatOpenedValue && storedChatOpenedValue === 'true') {
      this.HAS_OPENED_THE_CHAT = true;
      this.logger.log('[NAVBAR] + + + HAS OPENED THE CHAT ', this.HAS_OPENED_THE_CHAT);
    } else {
      this.HAS_OPENED_THE_CHAT = false;
      this.logger.log('[NAVBAR] + + + HAS OPENED THE CHAT ', this.HAS_OPENED_THE_CHAT);
    }
  }


  openFeedback(): void {
    // this.logger.log('[NAVBAR] open Sleekplan ', window['Sleekplan']) 
    // if (window['Sleekplan']?.open) {
    //   window['Sleekplan'].open();
    // }this.user
    this.logger.log('[NAVBAR] open Sleekplan this.user', this.user)
    this.logger.log('[NAVBAR] open Sleekplan ', window['$sleek'])
    window['$sleek'].toggle();

    const lastSeen = Date.now()
    this.logger.log('[NAVBAR] open Sleekplan lastSeen ', lastSeen)
    // localStorage.setItem('lastSeenTimestamp', this.lastSeen.toString());
    localStorage.setItem(`lastSeenTimestamp-${this.user._id}`, lastSeen.toString())
    this.newChangelogCount = false

  }




  listenToLiveAnnouncementOpened() {
    this.sleekplanApi.hasOpenedChangelogfromPopup$
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .pipe(skip(1))
      .subscribe((hasSeenChangelog) => {
        // console.log('[NAVBAR] listenToLiveAnnouncementOpened hasSeenChangelog', hasSeenChangelog);
        const lastSeen = Date.now()
        localStorage.setItem(`lastSeenTimestamp-${this.user._id}`, lastSeen.toString())
        this.newChangelogCount = false
      })
  }

  fetchNewChangelogCount(user) {
    let storedLastSeen = localStorage.getItem(`lastSeenTimestamp-${user._id}`)

    this.logger.log('[NAVBAR] changelog lastSeen form storedLastSeen', storedLastSeen);
    this.logger.log('[NAVBAR] changelog lastSeen form storage type of', typeof storedLastSeen);
    let lastSeen = 0
    if (storedLastSeen !== null) {
      lastSeen = +storedLastSeen
    }
    this.sleekplanApi.getNewChangelogCount().subscribe(
      (resp) => {
        // this.newChangelogCount = data.count;
        this.logger.log('[NAVBAR] changelog count resp', resp);
        this.logger.log('[NAVBAR] changelog count  resp data ', resp['data']);
        this.logger.log('[NAVBAR] changelog count  resp data items ', resp['data']['items']);
        const data = resp['data']['items']

        const firstKey = Object.keys(data)[0]; // Get the first key in the object
        const createdValue = data[firstKey].created; // Access the created property

        this.logger.log('[NAVBAR] last changelog createdValue ', createdValue);
        const createdValueTimestamp = new Date(createdValue).getTime();
        this.logger.log('[NAVBAR] last changelog createdValue as Timestamp  ', createdValueTimestamp);
        this.logger.log('[NAVBAR] lastSeen ', lastSeen);
        if (lastSeen) {
          if (createdValueTimestamp > lastSeen) {
            this.newChangelogCount = true
            this.logger.log('[NAVBAR]  there is A notification Changelog created at', createdValueTimestamp, ' last seen ', lastSeen, ' newChangelogCount ', this.newChangelogCount);
          } else {
            this.newChangelogCount = false
            this.logger.log('[NAVBAR]  there is NOT notification Changelog created at', createdValueTimestamp, ' last seen ', lastSeen, ' newChangelogCount ', this.newChangelogCount);
          }
        } else {
          this.newChangelogCount = true;
          this.logger.log('[NAVBAR] there is A notification (else) Changelog created at', createdValueTimestamp, ' last seen ', lastSeen, ' newChangelogCount ', this.newChangelogCount);

        }
      },
      (error) => {
        this.logger.error('Failed to fetch new changelog count', error);
        this.newChangelogCount = true;
      }
    );
  }

  // changeThemeColor() {
  //   this.document.body.classList.add('dark');
  // }
}


