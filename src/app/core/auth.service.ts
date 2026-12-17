// tslint:disable:max-line-length
import { Injectable, Injector } from '@angular/core'
import {
  Router,
  NavigationEnd,
  ActivatedRoute,
  NavigationStart,
} from '@angular/router'
import { NotifyService } from './notify.service'
import { Observable } from 'rxjs'
import { environment } from '../../environments/environment'
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { User } from '../models/user-model'
import { Project } from '../models/project-model'
import { LocalDbService } from '../services/users-local-db.service'
import { Location } from '@angular/common'
import { Subscription, BehaviorSubject } from 'rxjs'
import { isDevMode } from '@angular/core'
import * as firebase from 'firebase/app'
import 'firebase/messaging'
import 'firebase/database'
import { AppConfigService } from '../services/app-config.service'
import { WebSocketJs } from '../services/websocket/websocket-js'
import { LoggerService } from '../services/logger/logger.service'
import { ScriptService } from '../services/script/script.service'
import { APP_SUMO_PLAN_NAME, PLAN_NAME } from 'app/utils/util'
import { BrandService } from 'app/services/brand.service'
import { AllProjectsCacheService } from 'app/services/cache/all-projects-cache.service'
import { ProjectCacheService } from 'app/services/cache/project-cache.service'
import { CachePuService } from 'app/services/cache/cache-pu.service'
import { DepartmentsCacheService } from 'app/services/cache/departments-cache.service'
import { SleekplanSsoService } from 'app/services/sleekplan-sso.service'
import { SleekplanService } from 'app/services/sleekplan.service'
import { KeycloakSessionService } from './keycloak-session'
// UsersService and RolesService are loaded inside projectSelected() (require)
// so this module can finish initializing. A top-level import cycles back through
// FaqKbService / RolesService before this class exists.
// import { ProjectService } from 'app/services/project.service'
// import { AppComponent } from 'app/app.component'
// import { ProjectPlanService } from 'app/services/project-plan.service'

// import { SsoService } from './sso.service';

// start SUPER USER
export class SuperUser {
  constructor(
    public email: string, // FOR SUPERUSER
  ) { }
}

// .end SUPER USER

@Injectable()
export class AuthService {
  PLAN_NAME = PLAN_NAME;
  APP_SUMO_PLAN_NAME = APP_SUMO_PLAN_NAME;
  SERVER_BASE_PATH: string
  SIGNUP_BASE_URL: string
  SIGNIN_BASE_URL: string
  VERIFY_EMAIL_URL: string
  CREATE_CUSTOM_TOKEN_URL: string

  // public version: string = require('../../../package.json').version;
  public version: string = environment.VERSION
  token: string
  displayName?: string
  FCMcurrentToken: string

  public user_bs: BehaviorSubject<User> = new BehaviorSubject<User>(null)
  public project_bs: BehaviorSubject<Project> = new BehaviorSubject<Project>(null)
  public hasChangedProjectFroList$: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false)
  public settingSidebarIsOpned: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(true)
  public nativeBotSidebarIsOpened: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(null)
  public tilebotSidebarIsOpened: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(null)
  public botsSidebarIsOpened: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(null)
  public isChromeVerGreaterThan100: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(null)
  public hasChangedProject: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false)

  show_ExpiredSessionPopup: boolean

  _user_role: string
  nav_project_id: string
  subscription: Subscription
  userId: string
  APP_IS_DEV_MODE: boolean
  // FCM: Firebase Cloud Massaging
  FCM_Supported: boolean

  project_trial_expired: boolean
  IS_ANALYTICS_PAGE: boolean
  IS_ANALYTICS_DEMO_PAGE: boolean
  current_project_trial_expired: boolean

  URL_last_fragment: string
  HAS_JWT: boolean

  selected_project_id: string
  public_Key: string;
  appSumoProfile: string;
  prjct_profile_name_for_segment: string;
  customRedirectAfterLogout: boolean;
  afterLogoutRedirectURL: string
  isActivePAY: boolean;
  keycloakURLToRedirectAfterLogout:string;
  redirectToKeycloakURLAfterLogout:boolean;

  constructor(
    private _httpClient: HttpClient,
    private router: Router,
    private notify: NotifyService,
    private localDbService: LocalDbService,
    private route: ActivatedRoute,
    public location: Location,
    public appConfigService: AppConfigService,
    public webSocketJs: WebSocketJs,
    private logger: LoggerService,
    public brandService: BrandService,
    private scriptService: ScriptService,
    private injector: Injector,
    private cacheService: AllProjectsCacheService,
    private projectCacheService: ProjectCacheService,
    private cachePuService: CachePuService,
    private departmentsCacheService: DepartmentsCacheService,
    private sleekplanSsoService: SleekplanSsoService,
    private sleekplanService: SleekplanService,
    private keycloakSession: KeycloakSessionService
    // private projectService: ProjectService,
    // public myapp: AppComponent
    // private prjctPlanService: ProjectPlanService,

  ) // public ssoService: SsoService

  {
    this.isActivePAY = this.getPAYValue()
    this.logger.log('[AUTH-SERV] isActivePAY ', this.isActivePAY)
    const brand = brandService.getBrand();
    this.customRedirectAfterLogout = brand['custom_redirect_after_logout'];
    this.logger.log('[AUTH-SERV] customRedirectAfterLogout ', this.customRedirectAfterLogout)
    if (this.customRedirectAfterLogout === true) {
      this.afterLogoutRedirectURL = brand['after_logout_redirect_URL'];
      this.logger.log('[AUTH-SERV] afterLogoutRedirectURL ', this.afterLogoutRedirectURL)
    }

     this.getKeycloakURLToRedirectAfterLogout()

    this.logger.log('[AUTH-SERV] !!! ====== HELLO AUTH SERVICE ====== DASHBOARD version ', this.version)
    this.APP_IS_DEV_MODE = isDevMode()
    // this.logger.log('[AUTH-SERV] ====== isDevMode ', this.APP_IS_DEV_MODE);

    if (this.keycloakSession.active) {
      // Keycloak session: the user comes from GET users (KeycloakSessionService), never from localStorage.
      this.user_bs.next(this.keycloakSession.user)
    } else {
      this.checkIfExistStoredUserAndPublish()
    }
    this.checkStoredProjectAndPublishIfPublishedProjectIsNull()

    this.logger.log('[AUTH-SERV] appConfigService.getConfig().pushEngine 1 ', appConfigService.getConfig().pushEngine)
    if (appConfigService.getConfig().pushEngine === 'firebase') {
      this.logger.log('[AUTH-SERV] appConfigService.getConfig().pushEngine 2 ', appConfigService.getConfig().pushEngine)
      this.checkIfFCMIsSupported()
    }

    this.checkIfExpiredSessionModalIsOpened()
    this.getAppConfigAnBuildUrl()
    // this.getProjectPlan()
  }


  getKeycloakURLToRedirectAfterLogout() {
    this.keycloakURLToRedirectAfterLogout = this.appConfigService.getConfig().logoutURL
    this.redirectToKeycloakURLAfterLogout =  typeof this.keycloakURLToRedirectAfterLogout === 'string' && this.keycloakURLToRedirectAfterLogout.trim() !== '';
    this.logger.log('[AUTH-SERV] keycloakURLToRedirectAfterLogout ', this.keycloakURLToRedirectAfterLogout)
    // console.log('[AUTH-SERV] redirectToKeycloakURLAfterLogout ', this.redirectToKeycloakURLAfterLogout)
  }

  getPAYValue() {
    this.public_Key = this.appConfigService.getConfig().t2y12PruGU9wUtEGzBJfolMIgK;

    let parts = this.public_Key.split('-');

    let pay = parts.find((part) => part.startsWith('PAY'));
    this.logger.log('[AUTH-SERV] pay ', pay);
    let payParts = pay.split(':');
    this.logger.log('[AUTH-SERV] payParts ', payParts);
    let payValue = payParts[1]
    this.logger.log('[AUTH-SERV] payParts ', payParts);
    if (payValue === 'T') {
      return true
    } else if (payValue === 'F') {
      return false
    }

  }



  browserNameAndVersion(browserName, browserVersion) {
    // this.logger.log('[AUTH-SERV] browserName ', browserName)
    // this.logger.log('[AUTH-SERV] browserVersion ', browserVersion)
    const browserbrowserVersionArray = browserVersion.split(" ")
    // this.logger.log('[AUTH-SERV] browserbrowserVersionArray ', browserbrowserVersionArray)
    if (browserName === 'chrome') {
      const version = +browserbrowserVersionArray[1];
      // this.logger.log('[AUTH-SERV] version ', version)
      if (version === 101 || version > 101) {
        this.isChromeVerGreaterThan100.next(true)
      }
    }
  }

  getAppConfigAnBuildUrl() {
    const firebase_conf = this.appConfigService.getConfig().firebase
    // this.logger.log('[AUTH-SERV] AppConfigService getAppConfig firebase_conf', firebase_conf)

    this.SERVER_BASE_PATH = this.appConfigService.getConfig().SERVER_BASE_URL
    this.SIGNUP_BASE_URL = this.SERVER_BASE_PATH + 'auth/signup'
    this.SIGNIN_BASE_URL = this.SERVER_BASE_PATH + 'auth/signin'
    this.VERIFY_EMAIL_URL = this.SERVER_BASE_PATH + 'auth/verifyemail/'
    this.CREATE_CUSTOM_TOKEN_URL = this.SERVER_BASE_PATH + 'chat21/firebase/auth/createCustomToken'

    // this.logger.log('[AUTH-SERV] AppConfigService getAppConfig SERVER_BASE_PATH', this.SERVER_BASE_PATH);
    // this.logger.log('[AUTH-SERV] AppConfigService getAppConfig SIGNUP_BASE_URL', this.SIGNUP_BASE_URL);
    // this.logger.log('[AUTH-SERV] AppConfigService getAppConfig SIGNIN_BASE_URL', this.SIGNIN_BASE_URL);
    // this.logger.log('[AUTH-SERV] AppConfigService getAppConfig VERIFY_EMAIL_URL', this.VERIFY_EMAIL_URL);
    // this.logger.log('[AUTH-SERV] AppConfigService getAppConfig CREATE_CUSTOM_TOKEN_URL', this.CREATE_CUSTOM_TOKEN_URL);
  }

  // -------------------------------------------------------------------------
  // CHECK IF TRIAL HAS EXPIRED - THE VALUE IS PASSED TO PROJECT-PROFILE-GUARD
  // -------------------------------------------------------------------------
  public checkTrialExpired(): Promise<boolean> {
    return new Promise<boolean>((resolve, reject) => {
      this.logger.log('[AUTH-SERV] »> »> PROJECT-PROFILE GUARD (WF in AUTH SERV) called checkTrialExpired!')
      resolve(this.project_trial_expired)
    })
  }

  // --------------------------------------------------------------------------------------
  // GET THE USER OBJECT FROM LOCAL STORAGE AND PUBLISH IT WITH THE BehaviorSubject user_bs
  // --------------------------------------------------------------------------------------
  checkIfExistStoredUserAndPublish() {
    const storedUser = localStorage.getItem('user')
    // this.logger.log('[AUTH-SERV] »> »> PUBLISH STORED USER ', storedUser);
    if (storedUser !== null) {
      this.user_bs.next(JSON.parse(storedUser))

      // window.addEventListener('load', () => {
      //   try {
      //     this.logger.log('[AUTH-SERV] Calling tiledesk_widget_login ')
      //     if (window && window['tiledesk_widget_login']) {
      //       // this.logger.log('window', window)
      //       window['tiledesk_widget_login']()
      //     }
      //   } catch (err) {
      //     this.logger.error('[AUTH-SERV] Calling tiledesk_widget_login err', err)
      //   }
      // })

      // /**
      //  * *** WIDGET - pass data to the widget function setTiledeskWidgetUser in index.html ***
      //  */
      // const _storedUser = JSON.parse(storedUser);
      // this.logger.log('SetTiledeskWidgetUserSignin (AUTH-SERVICE) - storedUser', _storedUser)
      // const userFullname = _storedUser['firstname'] + ' ' + _storedUser['lastname'];
      // this.logger.log('SetTiledeskWidgetUserSignin (AUTH-SERVICE) - userFullname', userFullname);
      // const userEmail = _storedUser['email']
      // this.logger.log('SetTiledeskWidgetUserSignin (AUTH-SERVICE) - userEmail', userEmail);
      // const userId = _storedUser['_id']
      // this.logger.log('SetTiledeskWidgetUserSignin (AUTH-SERVICE) - userId', userId);
      // this.logger.log('SetTiledeskWidgetUserSignin (AUTH-SERVICE) - window', window);
      // // window['setTiledeskWidgetUser'](userFullname, userEmail, userId)
    }
  }

  // --------------------------------------------------------------------------------------
  // CALLED BY AUTOLOGIN AFTER  getCurrentAuthenticatedUser(JWT)
  // --------------------------------------------------------------------------------------
  publishSSOloggedUser() {
    if (this.keycloakSession.active) { return }
    const storedUser = localStorage.getItem('user')
    // this.logger.log('[AUTH-SERV] publishSSOloggedUser storedUser ', storedUser)
    if (storedUser !== null) {
      this.user_bs.next(JSON.parse(storedUser))

      window.addEventListener('load', () => {
        this.logger.log('[AUTH-SERV] window load - window ', window)
        try {
          this.logger.log('[AUTH-SERV] Calling tiledesk_widget_autologin ')
          if (window && window['tiledesk_widget_autologin']) {
            // this.logger.log('window', window)
            window['tiledesk_widget_autologin']()
          }
        } catch (err) {
          this.logger.error('[AUTH-SERV] Calling tiledesk_widget_autologin err', err)
        }
      })
    }
  }

  /** The current user as JSON: from memory in a Keycloak session, else the legacy `user` key (as always). */
  storedUserJson(): string | null {
    if (this.keycloakSession.active) {
      return this.user_bs.value ? JSON.stringify(this.user_bs.value) : null
    }
    return localStorage.getItem('user')
  }

  checkIfFCMIsSupported() {
    if (firebase.messaging.isSupported()) {
      // Supported
      this.FCM_Supported = true
      this.logger.log('[AUTH-SERV] *** >>>> FCM is Supported: ', this.FCM_Supported)
    } else {
      // NOT Supported
      this.FCM_Supported = false
      this.logger.log('[AUTH-SERV] *** >>>> FCM is Supported: ', this.FCM_Supported)
    }
  }

  // USED ONLY FOR A TEST
  getParamsProjectId() {
    this.route.params.subscribe((params) => {
      this.logger.log('[AUTH-SERV] - »»» TEST »»»- GET PROJECT ID ', params)
    })
  }

  // RECEIVE FROM VARIOUS COMP THE OBJECT PROJECT AND PUBLISH
  projectSelected(project: Project, calledBy) {
    this.cachePuService.clearPuCache();
    
    // Reset BehaviorSubjects BEFORE publishing project to prevent stale permission data when switching projects
    // Project user permissions are different per project (e.g., admin in one project, agent in another)
    // This ensures that checkRoleForCurrentProject() won't use old permission data from the previous project
    // Sidebar and Navbar will reload project user data via getProjectUser() after receiving the new project
    // Using Injector to avoid circular dependency issues
    try {
      // Loaded here, not at module scope, to avoid a circular import with UsersService.
      const { UsersService } = require('app/services/users.service');
      const { RolesService } = require('app/services/roles.service');
      const usersService = this.injector.get(UsersService);
      if (usersService && usersService.project_user_role_bs && usersService.projectUser_bs) {
        usersService.project_user_role_bs.next('');
        usersService.projectUser_bs.next(null);
        this.logger.log('[AUTH-SERV] - PROJECT SELECTED - Reset project user BehaviorSubjects to ensure fresh permission data for new project');
      }
      
      // Also reset permissions in RolesService to ensure listenToProjectUser() gets fresh data
      const rolesService = this.injector.get(RolesService);
      if (rolesService) {
        rolesService.resetPermissions();
      }
    } catch (error) {
      this.logger.error('[AUTH-SERV] - PROJECT SELECTED - Error resetting BehaviorSubjects:', error);
    }
    
    // PUBLISH THE project so components (sidebar, navbar) can react and reload project user data
    this.logger.log('[AUTH-SERV] - PUBLISH THE PROJECT OBJECT RECEIVED project', project, ' calledBy ', calledBy)
    this.logger.log('[AUTH-SERV] PUBLISH THE PROJECT OBJECT RECEIVED  > selected_project_id ', project._id,)
    
    // Clear cache when switching projects
    this.cacheService.clearAllProjectsCache();
    this.projectCacheService.clearAllProjectCache();
    this.cachePuService.clearPuCache();
    this.departmentsCacheService.clearDepartmentsCache();
    this.logger.log('[AUTH-SERV] - PROJECT SELECTED - Cleared all projects cache, project cache, project users cache and departments cache')
    
    this.selected_project_id = project._id // used in checkRoleForCurrentProject if nav_project_id is undefined
    this.project_bs.next(project)

    if (calledBy === 'PROJECTS') {
      this.hasChangedProjectFroList$.next(true)
      this.logger.log('[AUTH-SERV][HAS CHANGED PROJECT FROM LIST] PUBLISH ')
    }

    if (calledBy === 'navbar') {
      this.hasChangedProjectFroList$.next(false)
      this.logger.log('[AUTH-SERV][HAS CHANGED PROJECT FROM LIST] PUBLISH ')
    }


  }

  projectProfile(projectprofile) {
    this.logger.log('[AUTH-SERV] - PROJECT PROFILE ', projectprofile)
    this.prjct_profile_name_for_segment = projectprofile
  }

  toggleSettingsSidebar(isopened) {
    this.logger.log('[AUTH-SERV] - TOGGLE SETTINGS SIDEBAR IS OPENED ', isopened)
    this.settingSidebarIsOpned.next(isopened)
  }

  toggleNativeBotSidebar(isopened) {
    this.logger.log('[AUTH-SERV] - TOGGLE NATIVE BOT SIDEBAR IS OPENED ', isopened)
    this.nativeBotSidebarIsOpened.next(isopened)
  }

  toggletilebotSidebar(isopened) {
    this.tilebotSidebarIsOpened.next(isopened)
    // this.logger.log('[AUTH-SERV] - TOGGLE NATIVE BOT SIDEBAR IS OPENED ', isopened)
  }


  /**
   * // REPLACE getProjectFromLocalStorage()
   * IF THE PROJECT RETURNED FROM THE project_bs SUBSCRIPTION IS NULL
   * GOT THE PROJECT ID FROM THE URL, AND THEN (WITH PROJECT ID) THE NAME OF THE PROJECT FROM LOCAL STORAGE - (^NOTE),
   * THEN PROJECT ID AND PROJECT NAME THAT ARE PUBLISHED
   * **** THIS RESOLVE THE BUG: WHEN A PAGE IS RELOADED (BY HAND OR BY ACCESSING THE DASHBOARD BY LINK)
   *  THE PROJECT ID AND THE PROJECT NAME RETURNED FROM SUBDCRIPTION TO project_bs ARE NULL
   * **** ^NOTE: THE ITEMS PROJECT ID AND PROJECT NAME IN THE STORAGE ARE SETTED IN PROJECT-COMP
   * A SIMILAR 'WORKFLOW' IS PERFORMED IN THE AUTH.GUARD IN CASE, AFTER A CHECK FOR ID PROJECT IN THE STORAGE, THE PROJECT JSON IS NULL */
  // getAndPublish_NavProjectIdAndProjectName() {
  checkStoredProjectAndPublishIfPublishedProjectIsNull() {
    this.project_bs.subscribe((prjct) => {
      this.logger.log('[AUTH-SERV] - PROJECT FROM SUBSCRIPTION TO project_bs ', prjct)

      if (prjct !== null && prjct._id !== undefined) {
        this.project_trial_expired = prjct.trial_expired
        // tslint:disable-next-line:max-line-length
        this.logger.log('[AUTH-SERV] - PROJECT FROM SUBSCRIPTION TO project_bs > project_trial_expired',
          this.project_trial_expired,
        )
      }

      if (prjct == null) {
        this.logger.log('[AUTH-SERV] - PROJECT FROM SUBSCRIPTION TO project_bs IS NULL ', prjct)

        this.subscription = this.router.events.subscribe((e) => {
          if (e instanceof NavigationEnd) {
            const current_url = e.url
            this.logger.log('[AUTH-SERV] - NavigationEnd CURRENT-URL ', current_url,)

            const url_segments = current_url.split('/')
            this.logger.log('[AUTH-SERV] - NavigationEnd CURRENT-URL SEGMENTS ', url_segments)

            this.nav_project_id = url_segments[2]
            this.logger.log('[AUTH-SERV] - CURRENT-URL SEGMENTS > NAVIGATION PROJECT ID: ', this.nav_project_id,)

            // USECASE: ROUTES /projects (i.e., Recent Projects) /create-new-project
            if (this.nav_project_id === undefined) {
              this.logger.log('[AUTH-SERV] - CURRENT-URL SEGMENTS > NAVIGATION-PROJECT-ID IS UNDEFINED 1', this.nav_project_id, ' - UNSUBSCRIBE FROM ROUTER-EVENTS')
              this.subscription.unsubscribe()
            }
            /**
             * (note: the NAVIGATION PROJECT ID returned from CURRENT URL SEGMENTS is = to 'email'
             * if the user navigate to the e-mail verification page)
             * the url_segments[1] is = to 'user' instead of 'project' when the user not yet has select a project
             * (i.e. from the project list page) and go to user profile > change password
             * If the CURRENT URL has only one element (for example /create-project (i.e. the wizard for the creation a of a project)
             * the url_segments[2] (that is the project id) is undefined)
             * and the Workflow not proceed with the below code
             */
            // -----------------------------------------------------------------
            // this check is in auth.guard - auth.service - project-plan.service
            // -----------------------------------------------------------------
            if (
              this.nav_project_id &&
              this.nav_project_id !== 'email' &&
              url_segments[1] !== 'user' &&
              url_segments[1] !== 'handle-invitation' &&
              url_segments[1] !== 'signup-on-invitation' &&
              url_segments[1] !== 'resetpassword' &&
              url_segments[1] !== 'autologin' &&
              url_segments[1] !== 'get-chatbot' &&
              url_segments[1] !== 'activate-product' &&
              url_segments[1] !== 'install-template' &&
              url_segments[1] !== 'create-project-itw' &&
              url_segments[1] !== 'install-template-np' &&
              url_segments[1] !== 'install-template-np' &&
              url_segments[1] !== 'success' &&
              current_url !== '/projects'
            ) {
              this.logger.log('[AUTH-SERV] NAVIGATION-PROJECT-ID IS UNDEFINED 2', this.nav_project_id, ' - UNSUBSCRIBE FROM ROUTER-EVENTS')

              this.subscription.unsubscribe()

              const storedProjectJson = localStorage.getItem(this.nav_project_id)
              this.logger.log('[AUTH-SERV] - STORED PROJECT: ', storedProjectJson)

              // RUN THE BELOW ONLY IF EXIST THE PROJECT JSON SAVED IN THE STORAGE
              if (storedProjectJson) {
                const storedProjectObject = JSON.parse(storedProjectJson)
                this.logger.log('[AUTH-SERV] - STORED PROJECT OBJECT', storedProjectObject)

                this.logger.log('[AUTH-SERV] BEFORE TO PUBLISH this.project_bs.value ', this.project_bs.value)
                if (this.project_bs.value == null) {
                  this.logger.log('[AUTH-SERV] PROJECT (get from storage) THAT IS PUBLISHED ', storedProjectObject)
                  this.project_bs.next(storedProjectObject)
                }

                // const project_name = storedProjectObject['name']
                // const project_profile_name = storedProjectObject['profile_name']
                // const project_trial_expired = storedProjectObject['trial_expired']
                // const project_trial_days_left = storedProjectObject['trial_days_left']
                // this.project_trial_expired = storedProjectObject['trial_expired']
                // const storedProjectOH = storedProjectObject['operatingHours']

                // // tslint:disable-next-line:max-line-length
                // this.logger.log('[AUTH-SERV] - PROJECT NAME GET FROM STORAGE: ', project_name)

                // const project: Project = {
                //   _id: this.nav_project_id,
                //   name: project_name,
                //   profile_name: project_profile_name,
                //   trial_expired: project_trial_expired,
                //   trial_days_left: project_trial_days_left,
                //   operatingHours: storedProjectOH,
                // }
                // this.logger.log('!! AUTH in auth.serv  - 1) PROJECT THAT IS PUBLISHED: ', project);
                // // SE NN C'è IL PROJECT NAME COMUNQUE PUBBLICO PERCHè CON L'ID DEL PROGETTO VENGONO EFFETTUATE DIVERSE CALLBACK

                // /**** ******* ******* NEW BUG FIX ***** *** ** ***/

                // this.logger.log('[AUTH-SERV] BEFORE TO PUBLISH this.project_bs.value ', this.project_bs.value)
                // if (this.project_bs.value == null) {
                //   this.logger.log('[AUTH-SERV] PROJECT (get from storage) THAT IS PUBLISHED ', project)
                //   this.project_bs.next(project)
                // }
              } else {
                this.logger.log('[AUTH-SERV] THERE IS NOT STORED PRJCT-JSON - FOR THE PROJECT WITH ID ', this.nav_project_id, 'SEE AUTH GUARD')
                // USE-CASE: FOR THE ID (GOT FROM URL) OF THE CURRENT PROJECT THERE IS NO THE JSON SAVED IN THE STORAGE:
                // IT IS THE CASE IN WHICH THE USER ACCESS TO A NEW PROJECT IN THE DASHBOARD BY LINKS
                // WITHOUT BEING PASSED FROM THE PROJECT LIST.
                // IF THE STORED JSON OF THE PROJECT IS NULL  IS THE AUTH-GUARD THAT RUNS A REMOTE CALLBACK TO OBTAIN THE
                // PROJECT BY ID AND THAT THEN PUBLISH IT AND SAVE IT (THE REMOTE CALLBACK IS PERFORMED IN AUTH-GUARD BECAUSE
                // IS NOT POSSIBLE TO DO IT IN THIS SERVICE (BECAUSE OF THE CIRCULAR DEPEDENCY WARNING)

                // -------------------------------------------------------------------------
                // PUBLISH anyway to immediately make the project id available to subscribers
                // the project name will be published by the auth.guard
                // -------------------------------------------------------------------------
                const project: Project = {
                  _id: this.nav_project_id,
                }
                this.logger.log('[AUTH-SERV] PROJECT THAT IS PUBLISHED (ONLY THE PROJECT ID BECAUSE THE PROJECT IS NOT PRESENT IN THE STORAGE)', project)

                this.project_bs.next(project)
              }
            }
          }
        }) // this.router.events.subscribe((e)
      }
    })
  }

  checkRoleForCurrentProjectPermissionOnlyToOwner() {
    this.logger.log('[AUTH-SERV] - CHECK ROLE »»»»» CALLING CHECK-ROLE-FOR-CURRENT-PRJCT')
    let project_id = ''
    if (this.nav_project_id !== undefined) {
      project_id = this.nav_project_id
    } else {
      project_id = this.selected_project_id
    }

    const storedProjectJson = localStorage.getItem(project_id)
    this.logger.log('[AUTH-SERV] - CHECK ROLE - JSON OF STORED PROJECT iD', project_id)
    this.logger.log('[AUTH-SERV] - CHECK ROLE - JSON OF STORED PROJECT', storedProjectJson)
    if (storedProjectJson) {
      const storedProjectObject = JSON.parse(storedProjectJson)
      this.logger.log('[AUTH-SERV] - CHECK ROLE - OBJECT OF STORED PROJECT', storedProjectObject)

      this._user_role = storedProjectObject['role']

      if (this._user_role) {
        if (
          this._user_role === 'agent' ||
          this._user_role === 'admin' ||
          this._user_role === undefined
        ) {
          this.logger.log('[AUTH-SERV] - CHECK ROLE (GOT FROM STORAGE) »»» ', this._user_role)

          this.router.navigate([`project/${project_id}/unauthorized`])
          // this.router.navigate(['/unauthorized']);
        } else {
          this.logger.log('[AUTH-SERV] - CHECK ROLE (GOT FROM STORAGE) »»» ', this._user_role)
        }
      }
    }
  }

  checkRoleForCurrentProject() {
    this.logger.log('[AUTH-SERV] - CHECK ROLE »»»»» CALLING CHECK-ROLE-FOR-CURRENT-PRJCT')
    let project_id = ''
    if (this.nav_project_id !== undefined) {
      project_id = this.nav_project_id
    } else {
      project_id = this.selected_project_id
    }
    const storedProjectJson = localStorage.getItem(project_id)
    this.logger.log('[AUTH-SERV] - CHECK ROLE - JSON OF STORED PROJECT iD', project_id)
    // this.logger.log('[AUTH-SERV] - CHECK ROLE - JSON OF STORED PROJECT', storedProjectJson)
    if (storedProjectJson) {
      const storedProjectObject = JSON.parse(storedProjectJson)
      this.logger.log('[AUTH-SERV] - CHECK ROLE - OBJECT OF STORED PROJECT', storedProjectObject)
      this._user_role = storedProjectObject['role']
      if (this._user_role) {
        if (this._user_role === 'agent' || this._user_role === undefined) {
          this.logger.log('[AUTH-SERV] - CHECK ROLE (GOT FROM STORAGE) »»» ', this._user_role, ' RUN NAVIGATE')
          this.router.navigate([`project/${project_id}/unauthorized`])
          // this.router.navigate(['/unauthorized']);
        } else {
          this.logger.log('[AUTH-SERV] - CHECK ROLE (GOT FROM STORAGE) »»» ', this._user_role)
        }
      }
    }
  }

  // -------------------------------------------------------------
  // USED FOR PRICING WHOSE ACCESS IS PERMITTED ONLY TO THE OWNERS
  // -------------------------------------------------------------
  checkRoleForCurrentProjectAndRedirectAdminAndAgent() {
    this.logger.log('[AUTH-SERV] - CHECK ROLE »»»»» CALLING CHECK-ROLE-FOR-CURRENT-PRJCT (USED X PRICING) AND BLOCK ADMIN AND AGENT')

    let project_id = ''
    if (this.nav_project_id !== undefined) {
      project_id = this.nav_project_id
    } else {
      project_id = this.selected_project_id
    }

    const storedProjectJson = localStorage.getItem(project_id)
    this.logger.log('[AUTH-SERV] - CHECK ROLE - JSON OF STORED PROJECT iD', project_id)
    this.logger.log('[AUTH-SERV] - CHECK ROLE - JSON OF STORED PROJECT', storedProjectJson,)
    if (storedProjectJson) {
      const storedProjectObject = JSON.parse(storedProjectJson)
      this.logger.log('[AUTH-SERV] - CHECK ROLE - OBJECT OF STORED PROJECT', storedProjectObject)

      this._user_role = storedProjectObject['role']

      if (this._user_role) {
        if (
          this._user_role === 'agent' ||
          this._user_role === 'admin' ||
          this._user_role === undefined
        ) {
          this.logger.log('[AUTH-SERV] - CHECK ROLE (GOT FROM STORAGE) »»» ', this._user_role)

          this.router.navigate([`project/${project_id}/unauthorized-access`])
          // this.router.navigate(['/unauthorized']);
        } else {
          this.logger.log('[AUTH-SERV] - CHECK ROLE (GOT FROM STORAGE) »»» ', this._user_role)
        }
      }
    }
  }

  /**
   * SIGNUP - CREATE (POST)
   * @param email
   * @param password
   * @param first_name
   * @param last_name
   */
  public signup(email: string, password: string, first_name: string, last_name: string): Observable<any> {

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      })
    };

    const body = {
      email: email,
      password: password,
      firstname: first_name,
      lastname: last_name,
    }
    this.logger.log('[AUTH-SERV] - SIGNUP POST REQUEST BODY ', body)

    const url = this.SIGNUP_BASE_URL
    this.logger.log('[AUTH-SERV] - SIGNUP URL ', url)

    return this._httpClient
      .post(url, JSON.stringify(body), httpOptions)

  }




  /**
   * NODEJS SIGN-IN: SIGN-IN THE USER AND CREATE THE 'OBJECT USER' INCLUDED THE RETURNED (FROM SIGNIN) JWT TOKEN
   * NODEJS FIREBASE SIGN-IN: GET FIREBASE TOKEN THEN USED FOR
   * FIREBASE SIGN-IN USING CUSTOM TOKEN
   * @param email
   * @param password
   */
  signin(email: string, password: string, baseUrl: string, callback) {
    const self = this


    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      })
    };

    const body = { email: email, password: password }
    this.logger.log('[AUTH-SERV] - SIGNIN POST REQUEST BODY ', body)

    // const url = this.SIGNIN_BASE_URL
    const url = baseUrl + 'auth/signin';
    // this.logger.log('[AUTH-SERV] - SIGNIN URL ', url)

    return this._httpClient
      .post(url, JSON.stringify(body), httpOptions)
      .toPromise()
      .then((res) => {
        this.logger.log('[AUTH-SERV] SIGNIN RES: ', res)
        const jsonRes = res
        const user: User = jsonRes['user']

        if (user) {
          // used in signOut > removeInstanceId
          this.userId = user._id;

          // this.logger.log('[AUTH-SERV] isActivePAY in signin ', this.isActivePAY)
          // this.sleekplanSso(user, this.isActivePAY)

        }


        // ASSIGN THE RETURNED TOKEN TO THE USER OBJECT
        user.token = jsonRes['token']

        // const userRole = 


        // PUBLISH THE USER OBJECT
        this.user_bs.next(user)

        // SET USER IN LOCAL STORAGE
        if (!this.keycloakSession.active) {
          localStorage.setItem('user', JSON.stringify(user))
          localStorage.setItem('tiledesk_token', user.token) // x autologin of Chat ionic
        }
        this.logger.log('[AUTH-SERV] > USER ', user)

        ///////////////////
        this.logger.log('[AUH-SERV] SSO - LOGIN 1. POST DATA ', jsonRes)
        if (jsonRes['success'] === true) {
          this.logger.log('[AUTH-SERV] SSO - LOGIN getConfig firebaseAuth', this.appConfigService.getConfig().firebaseAuth)

          if (this.appConfigService.getConfig().firebaseAuth === true) {
            this.logger.log('[AUTH-SERV] SSO - LOGIN - WORKS WITH FIREBASE ')

            this.chat21CreateFirebaseCustomToken(jsonRes['token']).subscribe(
              (fbtoken: string) => {
                // this.firebaseSignin(email, password).subscribe(fbtoken => {
                this.logger.log('[AUTH-SERV] SSO - LOGIN 2. FIREBASE SIGNIN RESPO ', fbtoken)

                if (fbtoken) {
                  // Firebase Sign in using custom token
                  // firebase.auth().setPersistence(firebase.auth.Auth.Persistence.NONE).then(() => {

                  // this.logger.log('[AUTH-SERV] SSO - LOGIN - 3. FIREBASE CUSTOM AUTH setPersistence ');

                  firebase
                    .auth()
                    .signInWithCustomToken(fbtoken)
                    .then((firebase_user) => {
                      this.logger.log('[AUTH-SERV] SSO - LOGIN - 4. FIREBASE CUSTOM AUTH DATA ', firebase_user)

                      if (this.appConfigService.getConfig().pushEngine === 'firebase') {
                        // if (!this.APP_IS_DEV_MODE && this.FCM_Supported === true) {
                        this.getPermission()
                        // } else {
                        //   this.logger.log('[AUTH-SERV] SSO - Unable to get permission FCM_Supported because of ', this.FCM_Supported , 'but APP_IS_DEV_MODE ', this.APP_IS_DEV_MODE);
                        // }
                      }

                      callback(null, user)
                    })
                    .catch((error) => {
                      // return error;
                      callback(error)
                      // Handle Errors here.
                      // const errorCode = error.code;
                      this.logger.error('[AUTH-SERV] SSO - LOGIN - FIREBASE CUSTOM AUTH ERROR CODE ', error)
                    })
                } else {
                  callback({
                    code: '4569',
                    message: 'Error token not generated',
                  })
                }
              },
            )
          } else {
            this.logger.log('[AUTH-SERV] SSO - LOGIN - FIREBASE- AUTH false - !!!! SIGNIN WITHOUT FIREBASE CUSTOM TOKEN ')

            if (this.appConfigService.getConfig().pushEngine === 'firebase') {
              this.getPermission()
            }

            callback(null, user)
          } // ./end condition for X FIREBASE- AUTH
        } else {
          this.logger.error('[AUTH-SERV] SSO - LOGIN - POST REQUEST ERROR jsonRes[success] NOT IS === true')
          callback({ code: jsonRes['code'], message: jsonRes['message'] })
        }
      })
      .catch((error) => {
        this.logger.error('[AUTH-SERV] SSO - LOGIN - SIGNIN POST REQUEST ERROR', error)
        callback(error)
      })
  }

  // No more used
  sleekplanSso(user, isActivePAY) {
    this.logger.log('[AUTH-SERV] calling sleekplanSso ')
    this.logger.log('[AUTH-SERV] isActivePAY in sleekplanSso ', isActivePAY)
    
  
    if (isActivePAY) {
      //  this.logger.log('[Auth-SERV] calling sleekplanSso ')
      this.sleekplanSsoService.getSsoToken(user).subscribe(
        (response) => {
          this.logger.log('[Auth-SERV] sleekplanSso response ', response)
          this.logger.log('[Auth-SERV] sleekplanSso response token', response['token'])
          this.logger.log('[Auth-SERV] sleekplanSso response $sleek', window['$sleek'])


          window['SLEEK_USER'] = { token: response['token'] }

          // Load the Sleekplan widget
          this.sleekplanService.loadSleekplan()

          // .then(() => {
          //  this.logger.log('[Auth-SERV] - Sleekplan successfully initialized');
          // })
          //   .catch(err => {
          //     this.logger.error('[Auth-SERV] - Sleekplan initialization failed', err);
          //   });
        },
        (error) => {
          this.logger.error('[Auth-SERV] - Failed to fetch Sleekplan SSO token', error);
        }
      );
    } else {
      this.logger.log('[Auth-SERV] NOT calling sleekplanSso ')
    }
  }




  getPermission() {
    this.logger.log('[AUTH-SERV] SSO - LOGIN - 5. getPermission ')

    if (firebase.messaging.isSupported()) {
      const messaging = firebase.messaging()
      // messaging.requestPermission()
      Notification.requestPermission()
        .then((permission) => {
          this.logger.log('[AUTH-SERV] SSO - LOGIN - 5B. >>>> getPermission Notification permission granted. - permission', permission)
          this.logger.log('[AUTH-SERV] SSO - LOGIN - 5B. - vapidKey >>>> ', this.appConfigService.getConfig().firebase.vapidKey)

          return messaging.getToken({
            vapidKey: this.appConfigService.getConfig().firebase.vapidKey,
          })

        })
        .then((FCMtoken) => {
          this.logger.log('[AUTH-SERV] >>>> getPermission FCMtoken', FCMtoken)
          // Save FCM Token in Firebase
          this.FCMcurrentToken = FCMtoken
          this.updateToken(FCMtoken)
        })
        .catch((err) => {
          this.logger.error('[AUTH-SERV] SSO - LOGIN - 5C. >>>> getPermission Unable to get permission to notify.', err)
        })
    } else {
      this.logger.log('[AUTH-SERV] SSO - LOGIN - 5F. FCM NOT SUPPORTED')
    }
  }

  updateToken(FCMcurrentToken) {
    this.logger.log('[AUTH-SERV] >>>> updateToken ', FCMcurrentToken)
    // this.afAuth.authState.take(1).subscribe(user => {
    if (!this.userId || !FCMcurrentToken) {
      return
    }
    this.logger.log('[AUTH-SERV] updated token in db')
    const connection = FCMcurrentToken
    const updates = {}
    const urlNodeFirebase = '/apps/tilechat'
    const connectionsRefinstancesId =
      urlNodeFirebase + '/users/' + this.userId + '/instances/'

    // this.connectionsRefinstancesId = this.urlNodeFirebase + "/users/" + userUid + "/instances/";
    const device_model = {
      device_model: navigator.userAgent,
      language: navigator.language,
      platform: 'web/dashboard',
      platform_version: this.version,
    }

    updates[connectionsRefinstancesId + connection] = device_model

    this.logger.log('[AUTH-SERV] Firebase Cloud Messaging  - Update token updates ', updates)
    firebase.database().ref().update(updates)
  }

  chat21CreateFirebaseCustomToken(JWT_token: any) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': JWT_token
      }),
      responseType: 'text' as 'json'
    };

    const url = this.CREATE_CUSTOM_TOKEN_URL

    this.logger.log('[AUTH-SERV] chat21CreateFirebaseCustomToken  URL', url)

    return this._httpClient
      .post(url, null, httpOptions)
  }

  // ------------------------------------------------------------
  // VERIFY EMAIL
  // ------------------------------------------------------------
  emailVerify(user_id: string, code: string): Observable<User[]> {

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      })
    };

    // const url = this.VERIFY_EMAIL_URL + user_id
    const url = this.VERIFY_EMAIL_URL + user_id + '/' + code
    this.logger.log('[AUTH-SERV] VERIFY EMAIL URL ', url)
    const body = { emailverified: true }
    return this._httpClient
      .put<User[]>(url, JSON.stringify(body), httpOptions)
  }



  // --------------------------------------------------
  // REPUBLISH AND RESET IN STORAGE THE (UPDATED) USER
  // --------------------------------------------------

  // * WHEN THE USER UPGRADES HIS OWN PROFILE (NAME AND / OR SURNAME) THE USER-SERVICE
  //   SEND THE UPDATED USER OBJECT TO AUTH SERVICE (THIS COMPONENT) THAT REPUBLISH IT
  // * WHEN THE USER VERIFY HIS EMAIL THE VERIFY-EMAIL.COMP SENT UPDATED USER OBJECT
  // TO AUTH SERVICE (THIS COMPONENT) THAT REPUBLISH IT
  public publishUpdatedUser(updated_user) {
    this.logger.log('[AUTH-SERV] - UPDATED USER OBJECT RECEIVED FROM USER.SERV or VERY-EMAIL.COM (BEFORE TO REPUBLISH IT): ', updated_user)

    if (this.keycloakSession.active) {
      // Keycloak session: keep the one user object (its token is kept current in place on every refresh) and merge
      // the edit into it, so what consumers read never drifts from the session's token.
      const current = this.keycloakSession.user
      const token = current.token
      Object.assign(current, updated_user, { token })
      this.user_bs.next(current)
      return
    }

    // REPUBLISH THE (UPDATED) USER OBJECT
    this.user_bs.next(updated_user)

    // RESET THE (UPDATED) USER OBJECT IN LOCAL STORAGE (never in a Keycloak session)
    if (!this.keycloakSession.active) {
      localStorage.setItem('user', JSON.stringify(updated_user))
    }
  }

  ////// SUPER USER AUTH //////
  // superUserAuth(currentUserEmailgetFromStorage) {
  //   const authenticatedSuperUser = superusers.find(
  //     (u) => u.email === currentUserEmailgetFromStorage,
  //   )
  //   if (
  //     authenticatedSuperUser &&
  //     authenticatedSuperUser.email === currentUserEmailgetFromStorage
  //   ) {
  //     // this.logger.log('AUTENTICATED SUPER USER ', authenticatedUser)
  //     // this.logger.log('AUTENTICATED SUPER USER EMAIL ', authenticatedUser.email)
  //     // this.logger.log('AUTH SERVICE C. USER EMAIL ', authenticatedUser.email)
  //     return true
  //   }
  //   return false
  // }

  hasClickedGoToProjects() {
    this.logger.log('[AUTH-SERV] - HAS CLICKED GO TO PROJECT')
    this.hasChangedProject.next(true)
    this.logger.log('[AUTH-SERV] After Update:', this.hasChangedProject.value); // Debugging
    this.project_bs.next(null);
    
    
    this.logger.log('[AUTH-SERV] - HAS CLICKED GO TO PROJECT - PUBLISH PRJCT = ', this.project_bs.next(null))
    this.logger.log('[AUTH-SERV] - HAS CLICKED GO TO PROJECT - PRJCT VALUE = ', this.project_bs.value)
    // this.logger.log('!!C-U »»»»» AUTH SERV - HAS BEEN CALLED "HAS CLICKED GOTO PROJECTS" - PUBLISH PRJCT = ', this.project_bs.next(null))
    localStorage.removeItem('project') // NOTE: questo serve????
  }

  // -----------------------------------------------------------------------
  // EXPIRED SESSION MODAL
  // -----------------------------------------------------------------------
  // RUN THE FIREBASE LOGOUT FOR TEST OF THE EXIPERD SESIION MODAL WINDOW
  testExpiredSessionFirebaseLogout(logoutFromFireBase) {
    const self = this
    this.logger.log('[AUTH-SERV] TEST EXIPERD SESSION - LOGOUT FROM FIREBASE')
    firebase
      .auth()
      .signOut()
      .then(
        function () {
          self.logger.log('[AUTH-SERV] Signed Out')
        },
        function (error) {
          self.logger.error('[AUTH-SERV] Sign Out Error', error)
        },
      )
  }

  // -----------------------------------------------------------------------------------------------------------
  // Run showExpiredSessionPopup(); with the passed parameter IF firebaseAuth === 'firebase' else is always False
  // -------------------------------------------------------------------------------------------------------------
  showExpiredSessionPopup(showExpiredSessionPopup) {
    if (this.appConfigService.getConfig().firebaseAuth === true) {
      this.show_ExpiredSessionPopup = showExpiredSessionPopup
      this.logger.log('[AUTH-SERV]- SHOW EXPIRED SESSION POPUP - (USE CASE FIREBASE AUTH) ', this.show_ExpiredSessionPopup)
    } else {
      this.show_ExpiredSessionPopup = false
      this.logger.log('[AUTH-SERV] - SHOW EXPIRED SESSION POPUP - (USE CASE NO FIREBASE AUTH) ', this.show_ExpiredSessionPopup)
    }
  }

  // ----------------------------------------------------------------------------------------------------------------------------
  // @ ShowExiperdSessionPopup  when userIsSignedIn if firebaseAuth === 'firebase else is always False
  // ----------------------------------------------------------------------------------------------------------------------------
  // PASSED FROM APP.COMPONENT.TS
  userIsSignedIn(user_is_signed_in: boolean) {
    if (this.appConfigService.getConfig().firebaseAuth === true) {
      this.logger.log('[AUTH-SERV] - USER-IS-SIGNED-IN - SHOW EXPIRED SESSION POPUP - (USE CASE FIREBASE AUTH) ', user_is_signed_in)

      if (this.show_ExpiredSessionPopup === true) {
        this.notify.showExiperdSessionPopup(user_is_signed_in)
      }
    } else {
      this.logger.log('[AUTH-SERV] - USER-IS-SIGNED-IN - SHOW EXPIRED SESSION POPUP - (USE CASE NO FIREBASE AUTH) - DOES NOT RUN this.notify.showExiperdSessionPopup')
    }
  }

  // --------------------------------------------------------------------------------------------------------------
  // @ Subscribe to isOpenedExpiredSessionModal (which the run checkIfFCMIsSupported) IF firebaseAuth === 'firebase'
  // --------------------------------------------------------------------------------------------------------------
  checkIfExpiredSessionModalIsOpened() {
    if (this.appConfigService.getConfig().firebaseAuth === true) {
      this.logger.log(
        '[AUTH-SERV] - CHECK-IF-EXPIRED-SESSSION-MODAL-IS-OPENED (USE CASE FIREBASE AUTH) subscribe to isOpenedExpiredSessionModal',
      )
      this.notify.isOpenedExpiredSessionModal.subscribe(
        (isOpenedExpiredSession: boolean) => {
          this.logger.log('[AUTH-SERV] - isOpenedExpiredSession ', isOpenedExpiredSession, '*** >>>> FCM is Supported: ', this.FCM_Supported)
          if (isOpenedExpiredSession) {
            this.logger.log('[AUTH-SERV] - CHECK-IF-EXPIRED-SESSSION-MODAL-IS-OPENED (USE CASE FIREBASE) checkIfFCMIsSupported')
            if (this.FCM_Supported === undefined) {
              this.checkIfFCMIsSupported()
            }
          }
        },
      )
    } else {
      this.logger.log('[AUTH-SERV]- CHECK-IF-EXPIRED-SESSSION-MODAL-IS-OPENED (USE CASE NO FIREBASE AUTH) DOES subscribe to isOpenedExpiredSessionModal')
    }
  }

  // -----------------------------------------------------------------------------------
  // @ Run when hasOpenedLogoutModal checkIfFCMIsSupported IF uploadEngine === 'firebase'
  // -----------------------------------------------------------------------------------
  hasOpenedLogoutModal(isOpenedlogoutModal: boolean) {
    this.logger.log('[AUTH-SERV] - HAS-OPENED-LOGOUT-MODAL getConfig pushEngine', this.appConfigService.getConfig().pushEngine)
    if (this.appConfigService.getConfig().pushEngine === 'firebase') {
      this.logger.log('[AUTH-SERV] - HAS-OPENED-LOGOUT-MODAL - WORKS WITH FIREBASE  RUN checkIfFCMIsSupported',)
      this.logger.log('[AUTH-SERV] - HAS-OPENED-LOGOUT-MODAL ', isOpenedlogoutModal, '*** >>>> FCM is Supported: ', this.FCM_Supported)
      if (isOpenedlogoutModal) {
        if (this.FCM_Supported === undefined) {
          this.checkIfFCMIsSupported()
        }
      }
    } else {
      this.logger.log('[AUTH-SERV] - HAS-OPENED-LOGOUT-MODAL - WORKS WITHOUT FIREBASE DOES NOT RUN checkIfFCMIsSupported')
    }
  }
  deleteCookie(name) {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
    this.logger.log(`Cookie "${name}" has been removed.`);
  }

  removeSleekScript() {
    const scripts = document.querySelectorAll('script');
    scripts.forEach((script) => {
      if (script.src === 'https://client.sleekplan.com/sdk/e.js') {
        script.remove(); // Remove the script element
        this.logger.log('Sleekplan script removed successfully.');
      }
    });

    // Manually reset the $sleek object
    if (window['$sleek']) {
      delete window['$sleek'];
      // window['$sleek'] = undefined; // Force reset
      this.logger.log('$sleek object reset.');

      // Add an additional safeguard
      Object.defineProperty(window, '$sleek', {
        value: null,
        configurable: true, // Allows future overwrites
        writable: true,
      });

      this.logger.log('Sleekplan state fully reset.');
    }
  }

  resetSleekplanUser() {
    if (window && window['$sleek']) {
      window['$sleek']?.shutdown()
    }


    // Force reload the page
    // this.logger.log('Reloading page to reset Sleekplan state.');
    // window.location.reload();

    // this.removeSleekScript();
    // this.sleekplanService.hasLogout()
    // if (window.hasOwnProperty('SLEEK_USER')) { 
    //   this.logger.log('[AUTH-SERV] SLEEK_USER window ', window['SLEEK_USER']);
    //   delete window['SLEEK_USER'];
    //   this.logger.log('[AUTH-SERV] SLEEK_USER has been removed from the window object.');
    //   // this.deleteCookie('_sleek_product');
    //   // this.logger.log('Current cookies:', document.cookie);
    // } else {
    //   this.logger.warn('SLEEK_USER does not exist on the window object.');
    // }

    // if (window.hasOwnProperty('SLEEK_PRODUCT_ID')) { 
    //   this.logger.log('[AUTH-SERV] SLEEK_PRODUCT_ID window ', window['SLEEK_PRODUCT_ID']);
    //   delete window['SLEEK_PRODUCT_ID'];
    //   this.logger.log('[AUTH-SERV] SLEEK_PRODUCT_ID has been removed from the window object.');
    //   // this.deleteCookie('_sleek_product');
    //   // this.logger.log('Current cookies:', document.cookie);
    // } else {
    //   this.logger.warn('SLEEK_PRODUCT_ID does not exist on the window object.');
    // }
  }

  closeSleekplanWidget() {
    const sleekIframe = document.getElementById('sleek-widget-wrap');
    this.logger.log('[AUTH-SERV] - closeSleekplanWidget sleekIframe ', sleekIframe)
    if (sleekIframe) {
      this.logger.log('AUTH-SERV] - closeSleekplanWidget Sleekplan widget is open. Closing it now.');
      if (window && window['$sleek']) {
        this.logger.log('[AUTH-SERV] - closeSleekplanWidget window[$sleek] usecase 1 ', window['$sleek'])
        window['$sleek'].close();
      }
    } else {
      this.logger.log('[AUTH-SERV] - closeSleekplanWidget Sleekplan widget is already closed')
    }
  }

  /** AuthGuard must not rewrite `wannago` with the page we leave on logout (e.g. /project/…/home). */
  static readonly LOGOUT_NO_WANNAGO_KEY = 'logout-no-wannago'

  signOut(calledby: string) {    
    this.cacheService.clearAllProjectsCache()
    // Pulisci anche la cache dei progetti al logout
    this.projectCacheService.clearAllProjectCache()
    // Pulisci anche la cache dei project users al logout
    this.cachePuService.clearPuCache()
    // Pulisci anche la cache dei departments al logout
    this.departmentsCacheService.clearDepartmentsCache()
    this.logger.log('[AUTH-SERV] - SIGNOUT - Cleared all project cache, project users cache and departments cache')
    // this.resetSleekplanUser()
    this.closeSleekplanWidget()
    this.logger.log('[AUTH-SERV] SSO Signout calledby +++++ ', calledby)
    if (this.keycloakSession.active) {
      this.signOutKeycloak()
      return
    }
    if (calledby !== 'autologin') {
      // Before clearing user: AuthGuard will re-run on the current protected URL and would
      // otherwise set wannago to that URL → signup skips onboarding / lands on a stale project.
      this.localDbService.setInStorage(AuthService.LOGOUT_NO_WANNAGO_KEY, 'true')
      this.localDbService.removeFromStorage('tiledesk_logOut');
      try {
        if (window && window['tiledesk_widget_logout']) {
          // this.logger.log('window', window)
          window['tiledesk_widget_logout']()
        }
      } catch (err) {
        this.logger.error('[AUTH-SERV] tiledesk_widget_logout err ', err)
      }
    }

    if (calledby !== 'account-settings' && calledby !== 'autologin') { // in account-settings in tracked the acccont deleted event 
      const storedUser = localStorage.getItem('user')
      let storedUserParsed = null
      if (storedUser) {
        storedUserParsed = JSON.parse(storedUser)
      }

      const currentUrl = this.router.url;
      // this.logger.log('[AUTH-SERV] currentUrl ', currentUrl)
      const currentUrlSegment = currentUrl.split('/')
      // this.logger.log('[AUTH-SERV] currentUrlSegment ', currentUrlSegment)

      let projectId = null;
      let storedPrjctParsed = null;
      let projectProfileName = null;

      if (currentUrlSegment[2] && currentUrlSegment[2].match(/^\d+/)[0]) { // regex exp to Check if String starts with Number -> .match(/^\d+/)[0]
        projectId = currentUrlSegment[2]
      }
      // this.logger.log('[AUTH-SERV] projectId ', projectId)

      if (projectId) {

        // this.logger.log('[AUTH-SERV] projectProfileName ', projectProfileName)
        if (!isDevMode()) {
          if (window['analytics']) {

            let userFullname = ''
            if (storedUserParsed && storedUserParsed.firstname && storedUserParsed.lastname) {
              userFullname = storedUserParsed.firstname + ' ' + storedUserParsed.lastname
            } else if (storedUserParsed.firstname && !storedUserParsed.lastname) {
              userFullname = storedUserParsed.firstname
            }

            try {
              window['analytics'].identify(storedUserParsed._id, {
                name: userFullname,
                email: storedUserParsed.email,
                logins: 5,
                plan: this.prjct_profile_name_for_segment
              });
            } catch (err) {
              // this.logger.error('identify Signed Out error', err);
            }

            try {
              window['analytics'].track('Signed Out', {
                "username": userFullname,
                "userId": storedUserParsed._id,
              }, {
                "context": {
                  "groupId": projectId
                }
              });
            } catch (err) {
              // this.logger.error('track Signed Out event error', err);
            }

            try {
              window['analytics'].group(projectId, {
                name: storedPrjctParsed.name,
                plan: this.prjct_profile_name_for_segment,
              });
            } catch (err) {
              // this.logger.error('group Signed Out error', err);
            }
          }
        }
      }

      if (!projectId) {
        if (!isDevMode()) {
          if (window['analytics']) {

            let userFullname = ''
            if (storedUserParsed.firstname && storedUserParsed.lastname) {
              userFullname = storedUserParsed.firstname + ' ' + storedUserParsed.lastname
            } else if (storedUserParsed.firstname && !storedUserParsed.lastname) {
              userFullname = storedUserParsed.firstname
            }

            try {
              window['analytics'].identify(storedUserParsed._id, {
                name: userFullname,
                email: storedUserParsed.email,
                logins: 5,
                plan: 'not project selected'
              });
            } catch (err) {
              // this.logger.error('identify Signed Out error', err);
            }

            try {
              window['analytics'].track('Signed Out', {
                "username": userFullname,
                "userId": storedUserParsed._id
              });
            } catch (err) {
              // this.logger.error('track Signed Out event error', err);
            }
          }
        }
      }

      if (!isDevMode()) {
        if (window['analytics']) {
          try {
            window['analytics'].reset()
          } catch (err) {
            // this.logger.error('analytics reset', err);
          }
        }
      }

    }

    this.user_bs.next(null)
    this.project_bs.next(null)
    
    this.logger.log('[AUTH-SERV] SIGNOUT project_bs VALUE: ', this.project_bs.value)

    const storedRoute = this.localDbService.getFromStorage('wannago')
    this.logger.log('[AUTH-SERV] storedRoute: ', storedRoute)
    if (storedRoute) {
      this.localDbService.removeFromStorage('wannago')
    }

    localStorage.removeItem('user')
    localStorage.removeItem('project')
    localStorage.removeItem('role')
    localStorage.removeItem('current_project_user')


    // if (calledby !== 'autologin') {
    this.logger.log('[AUTH-SERV] Signout this.router.url +++++ ', this.router.url)
    const current_url = this.router.url
    // const chatPrefix = this.appConfigService.getConfig().chatStoragePrefix;

    if (current_url.indexOf('request-for-panel') === -1) {
      this.logger.log('[AUTH-SERV] Signout current url  NOT contains request-for-panel ')

      const stored__tiledeskToken = localStorage.getItem('tiledesk_token')
      if (stored__tiledeskToken) {
        localStorage.removeItem('tiledesk_token')
        this.logger.log('[AUTH-SERV] SIGNOUT - STORED stored__tiledeskToken : ', stored__tiledeskToken)
      }

      const stored__lastProject = localStorage.getItem('last_project')
      if (stored__lastProject) {
        localStorage.removeItem('last_project')
        this.logger.log('[AUTH-SERV] SIGNOUT - STORED stored__lastProjectn : ', stored__lastProject)
      }

      this.webSocketClose()
    } else {
      this.logger.log('[AUTH-SERV] Signout current url contains request-for-panel ')
    }

    // ------------------------------------------------------------------------------------------------------------
    // RUN removeInstanceIdAndSignout() if pushEngine === 'firebase' +
    // in  removeInstanceIdAndSignout if  firebaseAuth === 'firebase' run  firebaseSignout else signoutNoFirebase
    // ---------------------------------------------------------------------------------------------------------
    // this.public_Key = this.appConfigService.getConfig().t2y12PruGU9wUtEGzBJfolMIgK
    this.logger.log(
      '[AUTH-SERV] signOut getConfig pushEngine',
      this.appConfigService.getConfig().pushEngine,
    )
    this.logger.log(
      '[AUTH-SERV] signOut getConfig firebaseAuth',
      this.appConfigService.getConfig().firebaseAuth,
    )

    // && this.appConfigService.getConfig().firebaseAuth === true
    if (this.appConfigService.getConfig().pushEngine === 'firebase') {
      this.logger.log('[AUTH-SERV] signOut pushEngine FIREBASE')
      if (!this.APP_IS_DEV_MODE && this.FCM_Supported === true) {
        this.logger.log('[AUTH-SERV] signOut this.FCMcurrentToken ', this.FCMcurrentToken)
        this.logger.log('[AUTH-SERV] signOut here 1 ')
        if (this.FCMcurrentToken !== undefined && this.userId !== undefined) {
          this.logger.log('[AUTH-SERV] signOut here 2 ')

          // if (this.appConfigService.getConfig().firebaseAuth === true) {
          this.removeInstanceIdAndSignout(
            calledby,
            this.FCMcurrentToken,
            this.userId,
          )
          // }
        } else {
          this.logger.log('AUTH-SERV] signOut here 3 ')
          // use case: FCMcurrentToken is undefined
          // (e.g. the user refresh the page or not is FCMcurrentToken created at the login)
          const messaging = firebase.messaging()
          messaging
            .getToken({
              vapidKey: this.appConfigService.getConfig().firebase.vapidKey,
            })
            .then((FCMtoken) => {
              this.logger.log('[AUTH-SERV] signOut >>>> getToken FCMtoken', FCMtoken)
              this.FCMcurrentToken = FCMtoken
              const storedUser = localStorage.getItem('user')
              const storedUserObj = JSON.parse(storedUser)
              this.logger.log('[AUTH-SERV] signOut >>>> getToken storedUserObj ', storedUserObj)
              if (storedUserObj) {
                this.userId = storedUserObj._id
              }
              // if (this.appConfigService.getConfig().firebaseAuth === true) {
              this.removeInstanceIdAndSignout(
                calledby,
                this.FCMcurrentToken,
                this.userId,
              )
              // }
            })
            .catch((err) => {
              this.logger.error('[AUTH-SERV] signOut >>>> getToken err: ', err)
              if (this.appConfigService.getConfig().firebaseAuth === true) {
                this.firebaseSignout(calledby)
              } else {
                this.signoutNoFirebase(calledby)
              }
            })
        }
      } else {
        if (this.appConfigService.getConfig().firebaseAuth === true) {
          this.firebaseSignout(calledby)
        } else {
          this.signoutNoFirebase(calledby)
        }
      }
    } else {
      this.logger.log('[AUTH-SERV] signOut here 4 ')
      if (this.appConfigService.getConfig().firebaseAuth === true) {
        this.firebaseSignout(calledby)
      } else {
        this.signoutNoFirebase(calledby)
      }
    }
  }

  /** Keycloak session: close the websocket, drop the in-memory state, RP-initiated logout (ends the SSO session for the studio too). */
  private signOutKeycloak() {
    try {
      if (window && window['tiledesk_widget_logout']) {
        window['tiledesk_widget_logout']()
      }
    } catch (err) {
      this.logger.error('[AUTH-SERV] tiledesk_widget_logout err ', err)
    }
    const userId = this.keycloakSession.user && this.keycloakSession.user._id
    this.webSocketClose()
    this.user_bs.next(null)
    this.project_bs.next(null)
    // Same cleanup as the legacy sign-out (pushEngine firebase): this browser stops receiving the person's notifications.
    const cleanup = this.appConfigService.getConfig().pushEngine === 'firebase' && !this.APP_IS_DEV_MODE && this.FCM_Supported === true
      ? this.fcmTokenForSignOut().then((fcm) => (fcm && userId ? this.removeFcmInstance(userId, fcm) : undefined))
      : undefined
    if (!cleanup) {
      void this.keycloakSession.logout()
      return
    }
    // Capped: a slow or offline Firebase never blocks the logout. The logout starts now, so its guard blocks a
    // login racing the cleanup (which would sign the person straight back in), and waits for the cleanup.
    const capped = Promise.race([cleanup, new Promise((r) => setTimeout(r, 3000))])
      .catch((err) => this.logger.error('[AUTH-SERV] Keycloak sign-out - FCM instance removal failed ', err))
    void this.keycloakSession.logout(capped)
  }

  /** The FCM token of this browser (known since login, else asked to Firebase), or undefined. */
  private fcmTokenForSignOut(): Promise<string | undefined> {
    if (this.FCMcurrentToken !== undefined) {
      return Promise.resolve(this.FCMcurrentToken)
    }
    try {
      return firebase.messaging()
        .getToken({ vapidKey: this.appConfigService.getConfig().firebase.vapidKey })
        .then((t) => t || undefined, () => undefined)
    } catch (err) {
      return Promise.resolve(undefined)
    }
  }

  /** Removes this browser's push instance of the user (the node removeInstanceIdAndSignout removes in legacy). */
  removeFcmInstance(userId: string, fcmToken: string): Promise<void> {
    const ref = '/apps/tilechat/users/' + userId + '/instances//' + fcmToken
    return firebase.database().ref().child(ref).remove()
  }

  removeInstanceIdAndSignout(calledby, FCMcurrentToken, userId) {
    // this.logger.log('[AUTH-SERV] - removeInstanceIdAndSignout calledby ', calledby)
    // this.logger.log('[AUTH-SERV] - removeInstanceIdAndSignout - FCM Token: ', FCMcurrentToken);
    // this.logger.log('[AUTH-SERV] - removeInstanceIdAndSignout - USER ID: ', userId);
    // this.connectionsRefinstancesId = this.urlNodeFirebase+"/users/"+userUid+"/instances/";
    const urlNodeFirebase = '/apps/tilechat'
    const connectionsRefinstancesId = urlNodeFirebase + '/users/' + userId + '/instances/'

    let connectionsRefURL = ''
    if (connectionsRefinstancesId) {
      connectionsRefURL = connectionsRefinstancesId + '/' + FCMcurrentToken
      const connectionsRef = firebase.database().ref().child(connectionsRefURL)
      const that = this
      connectionsRef
        .remove()
        .then(function () {
          if (that.appConfigService.getConfig().firebaseAuth === true) {
            that.firebaseSignout(calledby)
          } else {
            that.signoutNoFirebase(calledby)
          }
        })
        .catch((err) => {
          that.logger.error('[AUTH-SERV] - removeInstanceId - err: ', err)

          if (that.appConfigService.getConfig().firebaseAuth === true) {
            that.firebaseSignout(calledby)
          } else {
            that.signoutNoFirebase(calledby)
          }
        })
    }
  }

  /**
   * Whether sign-out ends at the identity provider's logout URL. Not when the
   * server rejected the stored session ('session-expired'): there is nothing
   * left to end there, and the agent just needs the login page.
   */
  private useKeycloakLogout(calledby: string): boolean {
    return this.redirectToKeycloakURLAfterLogout === true && calledby !== 'session-expired';
  }

  firebaseSignout(calledby) {
    const that = this
    firebase
      .auth()
      .signOut()
      .then(
        function () {
          that.logger.log('[AUTH-SERV] firebaseSignout SIGN-OUT OK')
          // that.widgetReInit()

          if (calledby !== 'autologin') {
            // that.router.navigate(['/login']) // nk commented
            // if ( this.customRedirectAfterLogout  === false) {
            //   that.router.navigate(['/login'])
            // } else {
            //   window.open( this.afterLogoutRedirectURL, '_self');
            // }
            
            // ----------------------------------------
            // KeycloakURLAfterLogout
            // ----------------------------------------
            if (!this.useKeycloakLogout(calledby)) {
              this.logger.log('[AUTH-SERV] HERE firebaseSignout 1 ', '/login')
              that.router.navigate(['/login'])
            } else {
              this.logger.log('[AUTH-SERV] HERE firebaseSignout 1 ', 'REDIRECT')
              location.replace( this.keycloakURLToRedirectAfterLogout);
            }
          }
        },
        function (error) {
          that.logger.error('[AUTH-SERV] firebaseSignout SIGN-OUT - Error', error)
          // that.widgetReInit()

          if (calledby !== 'autologin') {
            that.router.navigate(['/login']) // nk commented
            // if ( this.customRedirectAfterLogout  === false) {
            //   that.router.navigate(['/login'])
            // } else {
            //   window.open( this.afterLogoutRedirectURL, '_self');
            // }

            // ----------------------------------------
            if ( !this.useKeycloakLogout(calledby)) {
              this.logger.log('[AUTH-SERV] HERE firebaseSignout 2 ', '/login')
              that.router.navigate(['/login'])
            } else {
              // window.open( this.keycloakURLToRedirectAfterLogout, '_self');
              this.logger.log('[AUTH-SERV] HERE firebaseSignout 2 ', 'REDIRECT')
              location.replace( this.keycloakURLToRedirectAfterLogout);
            }
          }
        },
      )
  }

  signoutNoFirebase(calledby) {
    this.logger.log('[AUTH-SERV] signoutNoFirebase called By (1)', calledby)
    if (calledby !== 'autologin') {
      this.logger.log('[AUTH-SERV] signoutNoFirebase called By (2)', calledby)
      // this.router.navigate(['/login']) // nk commented
      // if ( this.customRedirectAfterLogout  === false) {
      //   this.router.navigate(['/login'])
      // } else {
      //   window.open( this.afterLogoutRedirectURL, '_self');
      // }

       if ( !this.useKeycloakLogout(calledby)) {
        this.logger.log('[AUTH-SERV] HERE signoutNoFirebase ', '/login')
        this.router.navigate(['/login'])
       
      } else {
        // window.open( this.keycloakURLToRedirectAfterLogout, '_self');
        this.logger.log('[AUTH-SERV] HERE signoutNoFirebase ', 'REDIRECT')
        // location.replace( this.keycloakURLToRedirectAfterLogout);
        this.router.navigateByUrl('/', { replaceUrl: true }).then(() => {
          location.replace(this.keycloakURLToRedirectAfterLogout);
        });
      }
    }
  }

  webSocketClose() {
    this.logger.log('[AUTH-SERV] SIGNOUT has called webSocketClose')
    this.webSocketJs.close()
  }

  widgetReInit() {
    if (window && window['tiledesk']) {
      this.logger.log('[AUTH-SERV] window[tiledesk] ', window['tiledesk'])
      try {
        window['tiledesk'].reInit()
      } catch (err) {
        this.logger.error('[AUTH-SERV] widgetReInit error ', err)
      }
      // alert('logout');
    }
  }



  public siginWithGoogle() {
    // Do not set redirect_url=#/build for a pending website prompt: /build has no
    // AuthGuard, so the JWT never reaches Autologin and the user bounces back to
    // login. Keep the server default; Autologin honours wannago=/build after SSO.
    const url = this.googleAuthUrl()
    window.open(url, '_self');
    this.localDbService.setInStorage('swg', 'true')
  }

  public siginUpWithGoogle() {
    // Always land on create-project-gs (AuthGuard → Autologin). That page (and
    // Autologin) already send wannago=/build + pending prompt to /build.
    const url = this.googleAuthUrl('%23%2Fcreate-project-gs')
    window.open(url, '_self');
    this.localDbService.setInStorage('swg', 'true')
  }

  /** Google OAuth entry URL; optional encoded redirect_url (e.g. %23%2Fcreate-project-gs). */
  private googleAuthUrl(defaultRedirectEncoded?: string): string {
    if (defaultRedirectEncoded) {
      return this.SERVER_BASE_PATH + 'auth/google?redirect_url=' + defaultRedirectEncoded
    }
    return this.SERVER_BASE_PATH + 'auth/google'
  }

  signinWithOAuth2() {
    const url = this.SERVER_BASE_PATH + 'auth/oauth2'
    this.logger.log('[AUTH-SERV] signinWithOAuth2 url ', url)
    window.open(url, '_self');
  }


}
