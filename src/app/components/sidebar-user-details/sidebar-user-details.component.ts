import { Component, ElementRef, EventEmitter, HostListener, Input, OnInit, Output } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { AuthService } from 'app/core/auth.service';
import { AppConfigService } from 'app/services/app-config.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { UsersService } from 'app/services/users.service';
import { UploadImageService } from 'app/services/upload-image.service';
import { UploadImageNativeService } from 'app/services/upload-image-native.service';
import { WsRequestsService } from 'app/services/websocket/ws-requests.service';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { NotifyService } from '../../core/notify.service';
import { ProjectService } from 'app/services/project.service';
import { APP_SUMO_PLAN_NAME, getUserStatusFromProjectUser, PLAN_NAME, tranlatedLanguage } from 'app/utils/util';
import { avatarPlaceholder, getColorBck } from '../../utils/util'
import { PricingBaseComponent } from 'app/pricing/pricing-base/pricing-base.component';
import { ProjectPlanService } from 'app/services/project-plan.service';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { UserModalComponent } from 'app/users/user-modal/user-modal.component';
import { BrandService } from 'app/services/brand.service';
import { Project } from 'app/models/project-model';
import { LogoutModalComponent } from 'app/auth/logout-modal/logout-modal.component';
import { RolesService } from 'app/services/roles.service';
import { PERMISSIONS } from 'app/utils/permissions.constants';
import { LocalDbService } from 'app/services/users-local-db.service';

import { environment } from 'environments/environment';
import { CachePuService } from 'app/services/cache/cache-pu.service';
import { ProjectUser } from 'app/models/project-user';
import { TEAMMATE_STATUS } from 'app/utils/constants';
// import { slideInOutAnimation } from '../../../_animations/index';
@Component({
  selector: 'appdashboard-sidebar-user-details',
  templateUrl: './sidebar-user-details.component.html',
  styleUrls: ['./sidebar-user-details.component.scss'],

})
export class SidebarUserDetailsComponent implements OnInit {
  public version: string = environment.VERSION;
  PLAN_NAME = PLAN_NAME
  APP_SUMO_PLAN_NAME = APP_SUMO_PLAN_NAME
  public HAS_CLICKED_OPEN_USER_DETAIL: boolean = false;
  // @Output() onCloseUserDetailsSidebar = new EventEmitter();
  public _prjct_profile_name: string;
  public is_active_subscription: boolean;
  public plan_name: string;
  public plan_type: string;
  public isVisiblePAY: boolean;
  public prjct_name: string;
  public trialExpired: boolean;
  public extra3: string;
  public appSumoProfile: string;

  flag_url: string;
  dsbrd_lang: string;
  user: any;
  browserLang: string;
  tlangparams: any;
  projectId: string;

  UPLOAD_ENGINE_IS_FIREBASE: boolean;
  storageBucket: string;
  baseUrl: string;
  imageUrl: any;
  IS_INACTIVE: boolean;
  IS_AVAILABLE: boolean;
  PROFILE_STATUS: string;
  IS_BUSY: boolean;
  USER_ROLE: string;
  userProfileImageExist: boolean;
  userImageHasBeenUploaded: boolean;
  timeStamp: any;
  userProfileImageurl: string;
  project; any
  youAreCurrentlySetToUnavailable: string
  private unsubscribe$: Subject<any> = new Subject<any>();
  current_prjct: any;
  public_Key: any;
  currentUserId: string;
  selectedStatus: any;
  isChromeVerGreaterThan100: boolean;
  NOTIFICATION_SOUND: string;
  storedValuePrefix = 'dshbrd----'
  // new
  TEAMMATE_STATUS = TEAMMATE_STATUS
  // old
  // teammateStatus = [
  //   { id: 1, name: 'Available', avatar: 'assets/img/teammate-status/avaible.svg' },
  //   { id: 2, name: 'Unavailable', avatar: 'assets/img/teammate-status/unavaible.svg' },
  //   { id: 3, name: 'Inactive', avatar: 'assets/img/teammate-status/inactive.svg' },
  // ];

  dialogRef: MatDialogRef<any>;
  public hideHelpLink: boolean;
  public logoutBtnVisible: boolean;
  public editProfileBtnVisible: boolean;
  PERMISSION_TO_LOGOUT: boolean;
  PERMISSION_TO_CHANGE_PROJECT: boolean;

  projects: ProjectUser[] = [];
  selectedProjectForStatus: ProjectUser | null = null;
  public openDropdownProjects: boolean = false
  public openStatusDropdownProjectId: string | null = null
  statusDropdownPosition = { top: 0, left: 0, arrowTop: 17 };
  public isVisibleMPA = false;
  private userDetailsMutationObserver: MutationObserver | null = null;
  private statusDropdownCloseTimeout: any = null;


  constructor(
    public auth: AuthService,
    private logger: LoggerService,
    private translate: TranslateService,
    protected router: Router,
    public appConfigService: AppConfigService,
    private usersService: UsersService,
    private uploadImageService: UploadImageService,
    private uploadImageNativeService: UploadImageNativeService,
    public wsRequestsService: WsRequestsService,
    private eRef: ElementRef,
    public notifyService: NotifyService,
    public projectService: ProjectService,
    public dialog: MatDialog,
    public brandService: BrandService,
    private route: ActivatedRoute,
    private rolesService: RolesService,
    private localDbService: LocalDbService,
    private cachePuService: CachePuService
  ) {

    const brand = brandService.getBrand(); 
    this.hideHelpLink= brand['DOCS'];
    this.logoutBtnVisible = brand['LOGOUT_ENABLED'];
    this.editProfileBtnVisible = brand['DISPLAY_EDIT_PROFILE'];

  // this.logger.log('[SIDEBAR-USER-DETAILS] logoutBtnVisible ', this.logoutBtnVisible)
  // const brand = brandService.getBrand(); 
  // this.hideHelpLink= brand['DOCS'];
  }


  ngOnInit() {
    // this.logOutParam = this.route.snapshot.queryParamMap.get('tiledesk_logOut');
    // console.log('tiledesk_logOut:', this.logOutParam);
    
    this.getOSCODE();
    this.logger.log('HELLO SIDEBAR-USER-DETAILS')
    this.getLoggedUserAndCurrentDshbrdLang();
    this.getCurrentProject();
    this.getProfileImageStorage();
    this.getTeammateStatus();

    this.getUserUserIsBusy();
    this.checkUserImageExist();
    this.hasChangedAvailabilityStatusInUsersComp();
    this.checkUserImageUploadIsComplete();
    this.listenHasDeleteUserProfileImage();
    this.getUserRole();
    this.getTranslations();

    // this.getProjectUser()
    // this.listenTocurrentProjectUserUserAvailability$();
    this.getWsCurrentUserAvailability$()
    this.getWsCurrentUserIsBusy$()
    this.getBrowserVersion()
    // this.setNotificationSound();
    this.listenToProjectUser();
    // this.checkLogoutVisibility();
    // this.getQueryParams(); // tiledesk_logOut: disabilitato su questo branch
    this.setupUserDetailsCloseObserver();
  }

  ngOnDestroy(): void {
    this.cancelStatusDropdownClose();
    this.userDetailsMutationObserver?.disconnect();
    this.userDetailsMutationObserver = null;
  }



  /**
   * Osserva la rimozione della classe 'active' da #user-details (es. chiusura via click avatar nel sidebar)
   * per chiudere i dropdown aperti
   */
  // 
  private setupUserDetailsCloseObserver(): void {
    setTimeout(() => {
      const el = document.getElementById('user-details');
      if (!el) return;
    this.userDetailsMutationObserver = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
          const target = mutation.target as HTMLElement;
          if (!target.classList.contains('active')) {
            this.closeDropdowns();
          }
        }
      });
    });
    this.userDetailsMutationObserver.observe(el, { attributes: true, attributeFilter: ['class'] });
    }, 0);
  }

  private closeDropdowns(): void {
    this.openDropdownProjects = false;
    this.openStatusDropdownProjectId = null;
    this.selectedProjectForStatus = null;
  }



   listenToProjectUser() {
      this.rolesService.listenToProjectUserPermissions(this.unsubscribe$);
      this.rolesService.getUpdateRequestPermission()
        .pipe(takeUntil(this.unsubscribe$))
        .subscribe(status => {
          this.logger.log('[SIDEBAR-USER-DETAILS] - Role:', status.role);
      
          this.logger.log('[SIDEBAR-USER-DETAILS] - Permissions:', status.matchedPermissions);
  
  
          // -------------------------------
          // PERMISSION_TO_LOGOUT
          // -------------------------------
          if (status.role !== 'owner' && status.role !== 'admin' && status.role !== 'agent') {
  
            if (status.matchedPermissions.includes(PERMISSIONS.LOGOUT)) {
              this.PERMISSION_TO_LOGOUT = true
              this.logger.log('[SIDEBAR-USER-DETAILS] - PERMISSION_TO_LOGOUT ', this.PERMISSION_TO_LOGOUT);
            } else {
              this.PERMISSION_TO_LOGOUT = false
  
              this.logger.log('[SIDEBAR-USER-DETAILS] - PERMISSION_TO_LOGOUT ', this.PERMISSION_TO_LOGOUT);
            }
          } else {
            this.PERMISSION_TO_LOGOUT = true
            this.logger.log('[SIDEBAR-USER-DETAILS] - Project user has a default role ', status.role, 'PERMISSION_TO_LOGOUT ', this.PERMISSION_TO_LOGOUT);
          }

          // -------------------------------
          // PERMISSION_TO_CHANGE_PROJECT
          // -------------------------------
          if (status.role !== 'owner' && status.role !== 'admin' && status.role !== 'agent') {
            this.PERMISSION_TO_CHANGE_PROJECT = status.matchedPermissions.includes(PERMISSIONS.CHANGE_PROJECT);
          } else {
            this.PERMISSION_TO_CHANGE_PROJECT = true;
          }
  
        });
    }

    // getQueryParams() {
    //   this.route.queryParamMap
    //     .subscribe(params => {
    //       if (params['params']['tiledesk_logOut']) {
    //         this.logoutBtnVisible = params['params']['tiledesk_logOut'] == "true" ? true: false
    //         this.logger.log('[SIDEBAR-USER-DETAILS] params tiledeskLogout', this.logoutBtnVisible);
    //       } else {
    //         this.logoutBtnVisible = true
    //       }
    //     })
    // }

  // checkLogoutVisibility(): void {
  //   const tiledeskLogOut = this.localDbService.getFromStorage('tiledesk_logOut');
  //   this.logger.log('[SIDEBAR] tiledesk_logOut:', tiledeskLogOut);
  //   this.logoutBtnVisible = tiledeskLogOut !== 'false';
  // }




  // setNotificationSound() {
  //   // NOTIFICATION_SOUND = 'enabled';
  //   const storedNotificationSound = localStorage.getItem(this.storedValuePrefix + 'sound');
  //   this.logger.log('[NAVBAR] NOTIFICATION_SOUND STORED ', storedNotificationSound)

  //   if (storedNotificationSound !== 'undefined' && storedNotificationSound !== null) {
  //     this.logger.log('[NAVBAR] NOTIFICATION_SOUND - EXIST STORED SO SET STORED VALUE', storedNotificationSound)
  //     this.NOTIFICATION_SOUND = storedNotificationSound;
  //   } else {

  //     this.NOTIFICATION_SOUND = 'enabled';

  //     localStorage.setItem(this.storedValuePrefix + 'sound', this.NOTIFICATION_SOUND);
  //     this.logger.log('[NAVBAR] NOTIFICATION_SOUND - NOT EXIST STORED SO SET DEFAULT ', this.NOTIFICATION_SOUND)
  //   }

  // }

  getBrowserVersion() {
    this.auth.isChromeVerGreaterThan100.subscribe((isChromeVerGreaterThan100: boolean) => {
      this.isChromeVerGreaterThan100 = isChromeVerGreaterThan100;
      // this.logger.log("[WS-REQUESTS-LIST] isChromeVerGreaterThan100 ",this.isChromeVerGreaterThan100);
    })
  }

  onMouseOutBusyIcon() {

    const busyIconEl = <HTMLElement>document.querySelector('.busy-status-tooltip');
    //  this.logger.log('[SIDEBAR] onMouseOutBusyIcon ', busyIconEl)
    busyIconEl.style.opacity = "0";
  }

  onMouseOverBusyIcon() {
    const busyIconEl = <HTMLElement>document.querySelector('.busy-status-tooltip');
    // this.logger.log('[SIDEBAR] onMouseOverBusyIcon ',busyIconEl)
    busyIconEl.style.opacity = "1";
  }


  presentDialogResetBusy() {
    this.logger.log('[SIDEBAR-USER-DETAILS] presentDialogResetBusy ')
    if (this.dialogRef) {
      this.dialogRef.close();
      return
    }
    this.dialogRef = this.dialog.open(UserModalComponent, {
      width: '600px',
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      data: {},
    });



    this.dialogRef.afterClosed().subscribe(result => {
      this.logger.log(`[SIDEBAR-USER-DETAILS] Dialog result: ${result}`);
      this.dialogRef = null
    });


  }



  getOSCODE() {
    this.public_Key = this.appConfigService.getConfig().t2y12PruGU9wUtEGzBJfolMIgK;
    this.logger.log('[SIDEBAR-USER-DETAILS] AppConfigService getAppConfig public_Key', this.public_Key);
    let keys = this.public_Key.split("-");
    this.logger.log('[SIDEBAR-USER-DETAILS] PUBLIC-KEY - public_Key keys', keys)
    keys.forEach(key => {
      if (key.includes("PAY")) {
        let pay = key.split(":");
        if (pay[1] === "F") {
          this.isVisiblePAY = false;
        } else {
          this.isVisiblePAY = true;
        }
      }

      if (key.includes("MPA")) {
        let pay = key.split(":");
        if (pay[1] === "F") {
          this.isVisibleMPA = false;
        } else {
          this.isVisibleMPA = true;
        }
      }

    });
    if (!this.public_Key.includes("PAY")) {
      this.isVisiblePAY = false;
    }
    if (!this.public_Key.includes("MPA")) {
      this.isVisibleMPA = false;
    }

  }

  getCurrentProject() {
    // this.project = this.auth.project_bs.value;
    this.auth.project_bs.subscribe((project) => {
      if (project) {
        this.project = project
        this.projectId = project._id;
        this.logger.log('[SIDEBAR-USER-DETAILS] projectId ', this.projectId);
        this.logger.log('[SIDEBAR-USER-DETAILS] project from $ubscription', this.project);
        this.destructureProjectAndBuildProjectPlanName(this.project)
        // Allinea avatar stato disponibilità (MPA) se la lista progetti è già stata caricata prima del project_bs
        this.syncCurrentProjectTeammateStatusFromProjectsList();

        // this.findCurrentProjectAmongAll(this.projectId)
        // this.projectName = project.name;
      }
    });
  }

  /**
   * Imposta `project.teammateStatus` per il progetto corrente usando la lista `projects`
   * (l'API espone l'id progetto come `id_project._id`, non `id_project.id`).
   */
  private syncCurrentProjectTeammateStatusFromProjectsList(): void {
    if (!this.project || !this.projectId || !this.projects?.length) {
      return;
    }
    const match = this.projects.find((prj: ProjectUser) => {
      const pid = prj?.id_project?._id ?? prj?.id_project?.id;
      return pid === this.projectId;
    });
    if (match?.teammateStatus) {
      this.project.teammateStatus = match.teammateStatus;
    }
  }

  /**
   * MPA: icona accanto al nome progetto nel drawer (`project.teammateStatus?.avatar`).
   * Deve seguire gli stessi dati della sidebar (WS / project user), non solo GET projects (cache).
   */
  private applyMpaTeammateStatusToCurrentProjectAndList(
    statusOption: (typeof TEAMMATE_STATUS)[number]
  ): void {
    if (!this.isVisibleMPA || !this.project) {
      return;
    }
    this.project.teammateStatus = statusOption;
    if (!this.projects?.length || !this.projectId) {
      return;
    }
    const match = this.projects.find((prj: ProjectUser) => {
      const pid = prj?.id_project?._id ?? prj?.id_project?.id;
      return pid === this.projectId;
    });
    if (match) {
      match.teammateStatus = statusOption;
    }
  }

  getProjects() {
    this.logger.log('[SIDEBAR-USER-DETAILS] calling getProjects ... ');
    this.projectService.getProjects().subscribe((projects: ProjectUser[]) => {
      this.logger.log('[SIDEBAR-USER-DETAILS] getProjects PROJECTS ', projects);
      if (projects) {
        this.projects = projects.filter((prj: ProjectUser) => prj?.id_project?.status === 100);
        this.projects.forEach((prj: ProjectUser) => {
          prj.teammateStatus = getUserStatusFromProjectUser(prj as any);
        });
        this.logger.log('[SIDEBAR-USER-DETAILS] getProjects this.project ', this.project);
        this.syncCurrentProjectTeammateStatusFromProjectsList();
        this.logger.log('[SIDEBAR-USER-DETAILS] getProjects this.project after ', this.project);
      }
    }, (error) => {
      this.logger.error('[SIDEBAR-USER-DETAILS] getProjects - ERROR ', error);
    }, () => {
      this.logger.log('[SIDEBAR-USER-DETAILS] getProjects - COMPLETE');
    });
  }



  destructureProjectAndBuildProjectPlanName(project: Project) {
    this.is_active_subscription = project.isActiveSubscription;

    this.prjct_name = project.name;
    this.logger.log('[SIDEBAR-USER-DETAILS] prjct_name ', this.prjct_name) 
    this.trialExpired = project.trialExpired
    this.logger.log('[SIDEBAR-USER-DETAILS] trialExpired ', this.trialExpired) 
    
    if (project.profile) {
      
      this.plan_type = project.profile.type;
      this.logger.log('[SIDEBAR-USER-DETAILS] plan_type ', this.plan_type) 

      this.extra3 = project.profile.extra3;
      this.logger.log('[SIDEBAR-USER-DETAILS] extra3 ', this.extra3) 


      this.plan_name = project.profile.name

      if (this.extra3) {
        this.appSumoProfile = APP_SUMO_PLAN_NAME[this.extra3];
      }

      if (this.plan_type === 'free') {
        // USECASE: TRIAL ACTIVE 
        if (this.trialExpired === false) {
          if (this.plan_name === 'free') {
            this._prjct_profile_name = PLAN_NAME.B + " plan (trial)"
          } else if (this.plan_name === 'Sandbox') {
            this._prjct_profile_name = PLAN_NAME.E + " plan (trial)"
          }
          // USECASE: TRIAL EXPIRED 
        } else {
          if (this.plan_name === 'free') {
            this._prjct_profile_name = "Free plan"
          } else if (this.plan_name === 'Sandbox') {
            this._prjct_profile_name = "Sandbox plan"
          }
        }
      } else if (this.plan_type === 'payment') {

        if (this.is_active_subscription === true) {
          if (this.plan_name === PLAN_NAME.A) {
            if (!this.appSumoProfile) {
              this._prjct_profile_name = PLAN_NAME.A + " plan";
            } else {
              this._prjct_profile_name = PLAN_NAME.A + " plan " + '(' + this.appSumoProfile + ')';
            }
          } else if (this.plan_name === PLAN_NAME.B) {
            if (!this.appSumoProfile) {
              this._prjct_profile_name = PLAN_NAME.B + " plan";
            } else {
              this._prjct_profile_name = PLAN_NAME.B + " plan " + '(' + this.appSumoProfile + ')';
            }
          } else if (this.plan_name === PLAN_NAME.C) {
            this._prjct_profile_name = PLAN_NAME.C + " plan";
          } else if (this.plan_name === PLAN_NAME.D) {
            this._prjct_profile_name = PLAN_NAME.D + " plan";
          } else if (this.plan_name === PLAN_NAME.E) {
            this._prjct_profile_name = PLAN_NAME.E + " plan";
          } else if (this.plan_name === PLAN_NAME.EE) {
              this._prjct_profile_name = PLAN_NAME.EE + " plan";
          } else if (this.plan_name === PLAN_NAME.F) {
            this._prjct_profile_name = PLAN_NAME.F + " plan";
          }

        } else if (this.is_active_subscription === false) {
          if (this.plan_name === PLAN_NAME.A) {
            this._prjct_profile_name = PLAN_NAME.A + " plan";
          } else if (this.plan_name === PLAN_NAME.B) {
            this._prjct_profile_name = PLAN_NAME.B + " plan";
          } else if (this.plan_name === PLAN_NAME.C) {
            this._prjct_profile_name = PLAN_NAME.C + " plan";
          } else if (this.plan_name === PLAN_NAME.D) {
            this._prjct_profile_name = PLAN_NAME.D + " plan";
          } else if (this.plan_name === PLAN_NAME.E) {
            this._prjct_profile_name = PLAN_NAME.E + " plan";
          } else if (this.plan_name === PLAN_NAME.EE) {
            this._prjct_profile_name = PLAN_NAME.EE + " plan";
          } else if (this.plan_name === PLAN_NAME.F) {
            this._prjct_profile_name = PLAN_NAME.F + " plan";
          }
        }
      }
    }
  }



  getTranslations() {
    this.translate.get('YouAreCurrentlySetToUnavailable')
      .subscribe((text: string) => {
        // this.deleteContact_msg = text;
        // this.logger.log('+ + + BotsPage translation: ', text)
        this.youAreCurrentlySetToUnavailable = text;
      });
  }

  openLogoutModal() {
    // this.notifyService.presentLogoutModal()
    this.auth.hasOpenedLogoutModal(true);
    this.logger.log('[PROJECTS] PRESENT LOGOUT-MODAL ')
    const dialogRef = this.dialog.open(LogoutModalComponent, {
      backdropClass: 'cdk-overlay-transparent-backdrop',
      hasBackdrop: true,
      width: '600px',
      data: {
        calledby: 'userdetailsidebar'
      },
    });

    dialogRef.afterClosed().subscribe(calledBy => {
      if (calledBy) {
        this.logger.log(`[PROJECTS] LOGOUT-MODAL AFTER CLOSED :`, calledBy);
        this.logout()
      }
    });
  }
  

  logout() {
    this.closeUserDetailSidePanel()
    
    this.auth.signOut('userdetailsidebar');
  }


  getUserRole() {
    this.usersService.project_user_role_bs
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((userRole) => {

        // this.logger..log('[SIDEBAR-USER-DETAILS] - SUBSCRIPTION TO USER ROLE »»» ', userRole)
        // used to display / hide 'WIDGET' and 'ANALITCS' in home.component.html
        this.USER_ROLE = userRole;
      })
  }


  @HostListener('document:click', ['$event'])
  clickout(event) {
    //   this.logger..log('[SIDEBAR-USER-DETAILS] clickout event.target)', event.target)
    //  this.logger..log('[SIDEBAR-USER-DETAILS] clickout event.target.id)', event.target.id)
    //  this.logger..log('[SIDEBAR-USER-DETAILS] clickout event.target.className)', event.target.classList)
    const target = event.target as HTMLElement;
    const clicked_element_id = target.id || '';
    const isSidebarUserTrigger = target.closest?.('#sidebaravatar-img-wpr, .sb-user-footer') != null;
    if (this.eRef.nativeElement.contains(event.target)) {
      this.logger.log('[SIDEBAR-USER-DETAILS] clicked inside')
    } else {
      const elSidebarUserDtls = <HTMLElement>document.querySelector('#user-details');
      this.logger.log('[SIDEBAR-USER-DETAILS] clicked outside elSidebarUserDtls ', elSidebarUserDtls)

      this.logger.log('[SIDEBAR-USER-DETAILS] HAS_CLICKED_OPEN_USER_DETAIL ', this.HAS_CLICKED_OPEN_USER_DETAIL)
      // && (!event.target.classList.contains('ng-option'))
      // clicked_element_id !== 'a0da04ac7772' && 
      if (!isSidebarUserTrigger && !clicked_element_id.startsWith("sidebaravatar") && (!target.classList?.contains('ng-option'))) {
        this.closeUserDetailSidePanel();
        // }
        this.logger.log('[SIDEBAR-USER-DETAILS] clicked outside')
      }
    }
  }


  hasChangedAvailabilityStatusInUsersComp() {
    this.usersService.has_changed_availability_in_users.subscribe((has_changed_availability) => {
      this.logger.log('[SIDEBAR-USER-DETAILS] SUBSCRIBES TO HAS CHANGED AVAILABILITY FROM THE USERS COMP', has_changed_availability)

      if (this.project) {
        this.getProjectUser()
      }
      // this.getWsCurrentUserAvailability$()
    })
  }


  // NOTE_nk: this method set the selected option in the sidebar user details dropdown based on the current user's availability and profile status for the current project
  // _getTeammateStatus() {
  //   this.usersService.projectUser_bs.subscribe((projectUser_bs) => {
  //     // this.PROFILE_STATUS = projectUser_bs;
  //     this.logger.log('[SIDEBAR-USER-DETAILS] - projectUser_bs ', projectUser_bs);

  //     if (projectUser_bs) {
  //       if (projectUser_bs.user_available === false && projectUser_bs.profileStatus === 'inactive') {
  //         this.logger.log('teammateStatus ', this.teammateStatus) 
  //         this.selectedStatus = this.teammateStatus[2].id;
  //         this.logger.log('[SIDEBAR-USER-DETAILS] - PROFILE_STATUS selected option', this.teammateStatus[2].name);
  //         this.teammateStatus = this.teammateStatus.slice(0)
  //       } else if (projectUser_bs.user_available === false && (projectUser_bs.profileStatus === '' || !projectUser_bs.profileStatus)) {
  //         this.selectedStatus = this.teammateStatus[1].id;
  //         this.logger.log('[SIDEBAR-USER-DETAILS] - PROFILE_STATUS selected option', this.teammateStatus[1].name);
  //         this.teammateStatus = this.teammateStatus.slice(0)
  //       } else if (projectUser_bs.user_available === true && (projectUser_bs.profileStatus === '' || !projectUser_bs.profileStatus)) {
  //         this.selectedStatus = this.teammateStatus[0].id
  //         this.teammateStatus = this.teammateStatus.slice(0)
  //         this.logger.log('[SIDEBAR-USER-DETAILS] - PROFILE_STATUS selected option', this.teammateStatus[0].name);
  //       }
  //     }
  //     //  this.teammateStatus = this.teammateStatus.slice(0)
  //   });

  // }

  // NOTE_nk: this method refactored by @Gab set the selected option in the sidebar user details dropdown based on the current user's availability and profile status for the current project
  getTeammateStatus() {

    this.usersService.projectUser_bs.subscribe((projectUser_bs) => {
      // this.PROFILE_STATUS = projectUser_bs;
      this.logger.log('[SIDEBAR-USER-DETAILS] - projectUser_bs ', projectUser_bs);

      if (projectUser_bs) {
        const statusOption = getUserStatusFromProjectUser(projectUser_bs);
        if (statusOption) {
          this.selectedStatus = statusOption.id;
          this.logger.log('[SIDEBAR-USER-DETAILS] - PROFILE_STATUS selected option', statusOption.name);
          this.TEAMMATE_STATUS = this.TEAMMATE_STATUS.slice(0);
          this.applyMpaTeammateStatusToCurrentProjectAndList(statusOption);
        }
      }
      //  this.teammateStatus = this.teammateStatus.slice(0)
    });

  }

  getUserUserIsBusy() {
    this.usersService.user_is_busy$.subscribe((user_isbusy) => {
      this.IS_BUSY = user_isbusy;
      // THE VALUE OS  IS_BUSY IS THEN UPDATED WITH THE VALUE RETURNED FROM THE WEBSOCKET getWsCurrentUserIsBusy$()
      // WHEN, FOR EXAMPLE IN PROJECT-SETTINGS > ADVANCED THE NUM OF MAX CHAT IS 3 AND THE 
      // this.logger.log('[SIDEBAR-USER-DETAILS] - USER IS BUSY (from db)', this.IS_BUSY);
    });
  }



  getProjectUser() {
    this.logger.log('[SIDEBAR-USER-DETAILS]  !!! SIDEBAR CALL GET-PROJECT-USER')
    // this.usersService.getProjectUserByUserId(this.user._id).subscribe((projectUser: any) => {
    this.usersService.getCurrentProjectUser().subscribe((projectUser: any) => {
      this.logger.log('[SIDEBAR-USER-DETAILS] PROJECT-USER GET BY USER-ID - PROJECT-ID ', this.projectId);
      this.logger.log('[SIDEBAR-USER-DETAILS] PROJECT-USER GET BY USER-ID - CURRENT-USER-ID ', this.user._id);
      // this.logger..log('[SIDEBAR-USER-DETAILS] PROJECT-USER GET BY USER-ID - PROJECT USER ', projectUser);
      this.logger.log('[SIDEBAR-USER-DETAILS] PROJECT-USER GET BY USER-ID - PROJECT USER LENGTH', projectUser.length);
      if ((projectUser) && (projectUser.length !== 0)) {
        // this.logger.log('[SIDEBAR] PROJECT-USER ID ', projectUser[0]._id)
        // this.logger.log('[SIDEBAR] USER IS AVAILABLE ', projectUser[0].user_available)
        // this.logger.log('[SIDEBAR] USER IS BUSY (from db)', projectUser[0].isBusy)
        // this.user_is_available_bs = projectUser.user_available;

        // NOTE_nk: comment this this.subsTo_WsCurrentUser(projectUser[0]._id)
        this.subsTo_WsCurrentUser(projectUser[0]._id)

        if (projectUser[0].user_available !== undefined) {

          this.usersService.user_availability(projectUser[0]._id, projectUser[0].user_available, projectUser[0].isBusy, projectUser[0])

        }

        const statusFromMe = getUserStatusFromProjectUser(projectUser[0]);
        if (statusFromMe) {
          this.applyMpaTeammateStatusToCurrentProjectAndList(statusFromMe);
        }

        // ADDED 21 AGO
        if (projectUser[0].role !== undefined) {
          this.logger.log('[SIDEBAR-USER-DETAILS] GET PROJECT USER ROLE FOR THE PROJECT ', this.projectId, ' »» ', projectUser[0].role);

          // ASSIGN THE projectUser[0].role VALUE TO USER_ROLE
          this.USER_ROLE = projectUser[0].role;

          // SEND THE ROLE TO USER SERVICE THAT PUBLISH
          this.usersService.user_role(projectUser[0].role);

        }
      } else {
        // this could be the case in which the current user was deleted as a member of the current project
        this.logger.log('[SIDEBAR-USER-DETAILS] PROJECT-USER UNDEFINED ')
      }

    }, (error) => {
      this.logger.error('[SIDEBAR-USER-DETAILS] PROJECT-USER GET BY PROJECT-ID & CURRENT-USER-ID  ', error);
    }, () => {
      this.logger.log('[SIDEBAR-USER-DETAILS] PROJECT-USER GET BY PROJECT ID & CURRENT-USER-ID  * COMPLETE *');
    });
  }

  // NOTE_nk: this method change the availability status of the current user for the current project and then notify to the users service that the availability button has been clicked to update the availability status in the users component and in the websocket
  _changeAvailabilityState(selecedstatusID) {
    this.logger.log('[SIDEBAR-USER-DETAILS] - CHANGE STATUS - USER SELECTED STATUS ID ', selecedstatusID);

    let IS_AVAILABLE = null
    let profilestatus = ''
    if (selecedstatusID === 1) {
      IS_AVAILABLE = true
    } else if (selecedstatusID === 2) {
      IS_AVAILABLE = false
    } else if (selecedstatusID === 3) {
      IS_AVAILABLE = false
      profilestatus = 'inactive'
    }
    this.usersService.updateCurrentUserAvailability(this.projectId, IS_AVAILABLE, profilestatus)
      .subscribe((projectUser: any) => {
       this.logger.log('[SIDEBAR-USER-DETAILS] changeAvailabilityState PROJECT-USER UPDATED  RES ', projectUser)
        // NOTIFY TO THE USER SERVICE WHEN THE AVAILABLE / UNAVAILABLE BUTTON IS CLICKED
        this.usersService.availability_btn_clicked(true)

      }, (error) => {
        this.logger.error('[SIDEBAR-USER-DETAILS] PROJECT-USER UPDATED ERR  ', error);
        // =========== NOTIFY ERROR ===========
        // this.notifyService.showNotification('An error occurred while updating status', 4, 'report_problem');
        // this.notifyService.showWidgetStyleUpdateNotification(this.changeAvailabilityErrorNoticationMsg, 4, 'report_problem');

      }, () => {
        this.logger.log('[SIDEBAR-USER-DETAILS] PROJECT-USER UPDATED  * COMPLETE *');

        // =========== NOTIFY SUCCESS===========
        // this.notifyService.showNotification('status successfully updated', 2, 'done');
        // this.notifyService.showWidgetStyleUpdateNotification(this.changeAvailabilitySuccessNoticationMsg, 2, 'done');
        this.cachePuService.clearPuCache()


        // this.getProjectUser();
      });
  }

   // NOTE_nk: this method refactored by @Gab change the availability status of the current user for the current project and then notify to the users service that the availability button has been clicked to update the availability status in the users component and in the websocket
   changeAvailabilityStateInUserDetailsSidebar(selectedStatusID) {
    this.logger.log('[SIDEBAR-USER-DETAILS] - changeAvailabilityState projectid', this.project._id, ' available 1: ', selectedStatusID);
    
    let IS_AVAILABLE = null
    let profilestatus = ''
    if (selectedStatusID === 1) {
      IS_AVAILABLE = true
    } else if (selectedStatusID === 2) {
      IS_AVAILABLE = false
    } else if (selectedStatusID === 3) {
      IS_AVAILABLE = false
      profilestatus = 'inactive'
    }

    this.usersService.updateCurrentUserAvailability(this.project._id, IS_AVAILABLE, profilestatus).subscribe((projectUser: any) => {

        this.logger.log('[SIDEBAR-USER-DETAILS] - PROJECT-USER UPDATED ', projectUser)
         // NOTIFY TO THE USER SERVICE WHEN THE AVAILABLE / UNAVAILABLE BUTTON IS CLICKED
         this.usersService.availability_btn_clicked(true)

      }, (error) => {
        this.logger.error('[SIDEBAR-USER-DETAILS] - PROJECT-USER UPDATED - ERROR  ', error);

      }, () => {
        this.logger.log('[SIDEBAR-USER-DETAILS] - PROJECT-USER UPDATED  * COMPLETE *');
        this.cachePuService.clearPuCache()
      });
  }

  // Lista/cambio progetto visibile solo con flag MPA e permesso CHANGE_PROJECT.
  // Senza permesso resta solo il selettore dello stato di disponibilità.
  get showProjectSwitcher(): boolean {
    return this.isVisibleMPA && this.PERMISSION_TO_CHANGE_PROJECT === true;
  }

  toggleProjectsDropdown() {
    this.openDropdownProjects = !this.openDropdownProjects;
    if (!this.openDropdownProjects) {
      this.openStatusDropdownProjectId = null;
      this.selectedProjectForStatus = null;
    }
  }

  openStatusDropdownOnHover(event: Event, prjct: any) {
    this.cancelStatusDropdownClose();
    const projectId = prjct?.id_project?._id;
    const el = event.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    const popoverHeight = TEAMMATE_STATUS.length * 36 + 12;
    const maxTop = Math.max(8, window.innerHeight - popoverHeight - 8);
    const top = Math.min(Math.max(8, rect.top), maxTop);
    // The arrow follows the hovered row even when the popover is shifted to stay in the viewport.
    const rowCenter = rect.top + rect.height / 2 - top;
    this.statusDropdownPosition = {
      top,
      left: rect.right + 10,
      arrowTop: Math.min(Math.max(16, rowCenter), popoverHeight - 16)
    };
    this.selectedProjectForStatus = prjct;
    this.openStatusDropdownProjectId = projectId;
  }

  closeStatusDropdownOnLeave() {
    this.cancelStatusDropdownClose();
    this.statusDropdownCloseTimeout = setTimeout(() => {
      this.closeDropdowns();
      this.statusDropdownCloseTimeout = null;
    }, 150);
  }

  cancelStatusDropdownClose() {
    if (this.statusDropdownCloseTimeout) {
      clearTimeout(this.statusDropdownCloseTimeout);
      this.statusDropdownCloseTimeout = null;
    }
  }

  onChangeProjectStatus(projectUser: ProjectUser, selectedStatusID: any) {
    this.logger.log('[SIDEBAR-USER-DETAILS] onChangeProjectStatus', projectUser, selectedStatusID)
    this.openStatusDropdownProjectId = null
    this.selectedProjectForStatus = null

    let IS_AVAILABLE = null
    let profilestatus = ''
    if (selectedStatusID === 1) {
      IS_AVAILABLE = true
    } else if (selectedStatusID === 2) {
      IS_AVAILABLE = false
    } else if (selectedStatusID === 3) {
      IS_AVAILABLE = false
      profilestatus = 'inactive'
    }

    this.usersService.updateCurrentUserAvailability(projectUser.id_project._id, IS_AVAILABLE, profilestatus).subscribe((projectUserUpdated: any) => {

        this.logger.log('[NAVBAR] - PROJECT-USER UPDATED ', projectUser)
        this.projects.find(p => p.id_project._id === projectUser.id_project._id).teammateStatus = getUserStatusFromProjectUser(projectUserUpdated as any);

        this.project.teammateStatus = this.projects.find(p => p.id_project._id === this.projectId).teammateStatus;
      }, (error) => {
        this.logger.error('[NAVBAR] - PROJECT-USER UPDATED - ERROR  ', error);
      }, () => {
        this.logger.log('[NAVBAR] - PROJECT-USER UPDATED  * COMPLETE *');
    });
  }

 

  subsTo_WsCurrentUser(currentuserprjctuserid) {
    // this.logger.log('[SIDEBAR-USER-DETAILS] - SUBSCRIBE TO WS CURRENT-USER AVAILABILITY  prjct user id of current user ', currentuserprjctuserid);
    // this.usersService.subscriptionToWsCurrentUser(currentuserprjctuserid);
    this.wsRequestsService.subscriptionToWsCurrentUser(currentuserprjctuserid);

    this.getWsCurrentUserAvailability$();
    this.getWsCurrentUserIsBusy$();
  }

// NOTE_nk: this method listen to the WS for the current user's availability and update the selected option in the sidebar user details dropdown
  // _getWsCurrentUserAvailability$() {
  //   // this.usersService.currentUserWsAvailability$
  //   this.wsRequestsService.currentUserWsAvailability$
  //     .pipe(
  //       takeUntil(this.unsubscribe$)
  //     )
  //     .subscribe((projectUser) => {
  //       this.logger.log('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER - projectUser ', projectUser);
  //       if (projectUser) {
  //         if (projectUser['user_available'] === false && projectUser['profileStatus'] === 'inactive') {
  //           this.selectedStatus = this.teammateStatus[2].id;
  //           this.logger.log('[SIDEBAR-USER-DETAILS] - PROFILE_STATUS selected option', this.teammateStatus[2].name);
  //           this.teammateStatus = this.teammateStatus.slice(0)
  //         } else if (projectUser['user_available'] === false && (projectUser['profileStatus'] === '' || !projectUser['profileStatus'])) {
  //           this.selectedStatus = this.teammateStatus[1].id;
  //           this.logger.log('[SIDEBAR-USER-DETAILS] - PROFILE_STATUS selected option', this.teammateStatus[1].name);
  //           this.teammateStatus = this.teammateStatus.slice(0)
  //         } else if (projectUser['user_available'] === true && (projectUser['profileStatus'] === '' || !projectUser['profileStatus'])) {
  //           this.selectedStatus = this.teammateStatus[0].id
  //           this.teammateStatus = this.teammateStatus.slice(0)
  //           this.logger.log('[SIDEBAR-USER-DETAILS] - PROFILE_STATUS selected option', this.teammateStatus[0].name);
  //         }

  //       }
  //     }, error => {
  //       this.logger.error('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER AVAILABILITY * error * ', error)
  //     }, () => {
  //       this.logger.log('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER AVAILABILITY *** complete *** ')
  //     });
  // }
  // NOTE_nk: this method refactored by @Gab listen to the WS for the current user's availability and update the selected option in the sidebar user details dropdown
  getWsCurrentUserAvailability$() {
    this.wsRequestsService.currentUserWsAvailability$
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((projectUser) => {
        this.logger.log('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER - projectUser ', projectUser);
        if (projectUser && typeof projectUser === 'object') {
          const statusOption = getUserStatusFromProjectUser(projectUser);
          if (statusOption) {
            this.selectedStatus = statusOption.id;
            this.logger.log('[SIDEBAR-USER-DETAILS] - PROFILE_STATUS selected option', statusOption.name);
            this.TEAMMATE_STATUS = this.TEAMMATE_STATUS.slice(0);
            this.applyMpaTeammateStatusToCurrentProjectAndList(statusOption);
          }
        }
      }, error => {
        this.logger.error('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER AVAILABILITY * error * ', error)
      }, () => {
        this.logger.log('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER AVAILABILITY *** complete *** ')
      });
  }

  getWsCurrentUserIsBusy$() {
    // this.usersService.currentUserWsIsBusy$
    this.wsRequestsService.currentUserWsIsBusy$
      .pipe(
        takeUntil(this.unsubscribe$)
      )
      .subscribe((currentuser_isbusy) => {
        // this.logger.log('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER - currentuser_isbusy? ', currentuser_isbusy);
        if (currentuser_isbusy !== null) {
          this.IS_BUSY = currentuser_isbusy;
          // this.logger.log('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER (from ws)- this.IS_BUSY? ', this.IS_BUSY);
        }
      }, error => {
        this.logger.error('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER IS BUSY * error * ', error)
      }, () => {
        this.logger.log('[SIDEBAR-USER-DETAILS] - GET WS CURRENT-USER IS BUSY *** complete *** ')
      });
  }



  checkUserImageExist() {
    this.usersService.userProfileImageExist.subscribe((image_exist) => {
      this.logger.log('[SIDEBAR-USER-DETAILS] - USER PROFILE EXIST ? ', image_exist);
      this.userProfileImageExist = image_exist;

      if (this.appConfigService.getConfig().uploadEngine === 'firebase') {
        if (this.storageBucket && this.userProfileImageExist === true) {
          this.logger.log('[SIDEBAR-USER-DETAILS] - USER PROFILE EXIST - BUILD userProfileImageurl');
          this.setImageProfileUrl(this.storageBucket)
        }
      } else {
        if (this.baseUrl && this.userProfileImageExist === true) {
          this.setImageProfileUrl_Native(this.baseUrl)
        }
      }
    });
  }

  setImageProfileUrl_Native(storage) {
    this.userProfileImageurl = storage + 'files?path=uploads%2Fusers%2F' + this.user._id + '%2Fimages%2Fthumbnails_200_200-photo.jpg';
    this.logger.log('[SIDEBAR-USER-DETAILS] PROFILE IMAGE (USER-PROFILE ) - userProfileImageurl ', this.userProfileImageurl);
    this.timeStamp = (new Date()).getTime();
  }

  setImageProfileUrl(storageBucket) {
    this.userProfileImageurl = 'https://firebasestorage.googleapis.com/v0/b/' + storageBucket + '/o/profiles%2F' + this.user._id + '%2Fphoto.jpg?alt=media';
    this.timeStamp = (new Date()).getTime();
  }

  getUserProfileImage() {
    if (this.timeStamp) {
      // this.logger.log('PROFILE IMAGE (USER-PROFILE IN SIDEBAR-COMP) - getUserProfileImage ', this.userProfileImageurl);
      return this.userProfileImageurl + '&' + this.timeStamp;
    }
    return this.userProfileImageurl
  }

  checkUserImageUploadIsComplete() {
    if (this.appConfigService.getConfig().uploadEngine === 'firebase') {
      this.uploadImageService.userImageWasUploaded.subscribe((image_exist) => {
        this.logger.log('[SIDEBAR-USER-DETAILS] - IMAGE UPLOADING IS COMPLETE ? ', image_exist, '(usecase Firebase)');
        this.userImageHasBeenUploaded = image_exist;
        if (this.storageBucket && this.userImageHasBeenUploaded === true) {
          this.logger.log('[SIDEBAR-USER-DETAILS] - IMAGE UPLOADING IS COMPLETE - BUILD userProfileImageurl ');
          this.setImageProfileUrl(this.storageBucket)
        }
      });
    } else {

      // NATIVE
      this.uploadImageNativeService.userImageWasUploaded_Native.subscribe((image_exist) => {
        this.logger.log('[SIDEBAR-USER-DETAILS] USER PROFILE IMAGE - IMAGE UPLOADING IS COMPLETE ? ', image_exist, '(usecase Native)');

        this.userImageHasBeenUploaded = image_exist;
        this.uploadImageNativeService.userImageDownloadUrl_Native.subscribe((imageUrl) => {
          this.userProfileImageurl = imageUrl
          this.timeStamp = (new Date()).getTime();
        })
      })
    }
  }

  listenHasDeleteUserProfileImage() {
    if (this.appConfigService.getConfig().uploadEngine === 'firebase') {
      this.uploadImageService.hasDeletedUserPhoto.subscribe((hasDeletedImage) => {
        this.logger.log('[SIDEBAR-USER-DETAILS] - hasDeletedImage ? ', hasDeletedImage, '(usecase Firebase)');
        this.userImageHasBeenUploaded = false
        this.userProfileImageExist = false
      });
    } else {
      this.uploadImageNativeService.hasDeletedUserPhoto.subscribe((hasDeletedImage) => {
        this.logger.log('[SIDEBAR-USER-DETAILS] - hasDeletedImage ? ', hasDeletedImage, '(usecase Native)');
        this.userImageHasBeenUploaded = false
        this.userProfileImageExist = false
      });
    }

  }

  getProfileImageStorage() {
    if (this.appConfigService.getConfig().uploadEngine === 'firebase') {
      this.UPLOAD_ENGINE_IS_FIREBASE = true
      const firebase_conf = this.appConfigService.getConfig().firebase;
      this.storageBucket = firebase_conf['storageBucket'];
      this.logger.log('[SIDEBAR-USER-DETAILS] IMAGE STORAGE ', this.storageBucket, '(usecase Firebase)')

    } else {
      this.UPLOAD_ENGINE_IS_FIREBASE = false
      this.baseUrl = this.appConfigService.getConfig().SERVER_BASE_URL;

      this.logger.log('[SIDEBAR-USER-DETAILS] IMAGE STORAGE ', this.baseUrl, 'usecase native')

    }
  }



  goToUserProfileLanguageSection() {
    if(!this.editProfileBtnVisible) {
      return;
    }
    this.router.navigate(['project/' + this.projectId + '/user-profile'], { fragment: 'language' });
    this.closeUserDetailSidePanel();
  }

  goToUserProfile() {
    if(!this.editProfileBtnVisible) {
      return;
    }
    this.router.navigate(['project/' + this.projectId + '/user-profile']);
    this.closeUserDetailSidePanel();
  }

  /** Same destination as the former Home plan badge → project settings Subscription. */
  goToSubscription(): void {
    if (this.USER_ROLE === 'owner') {
      this.router.navigate(['project/' + this.projectId + '/project-settings/payments']);
      this.closeUserDetailSidePanel();
    } else {
      this.notifyService.presentModalOnlyOwnerCanManageTheAccountPlan(
        this.translate.instant('OnlyUsersWithTheOwnerRoleCanManageTheAccountPlan'),
        this.translate.instant('LearnMoreAboutDefaultRoles'),
      );
    }
  }

  goToHelpCenter() {
    const url = "https://gethelp.tiledesk.com/"
    window.open(url, '_blank');
  }

  getLoggedUserAndCurrentDshbrdLang() {
    //  this.logger..log('[SIDEBAR-USER-DETAILS] BrowserLang ', this.translate.getBrowserLang())
    this.auth.user_bs.subscribe((user) => {
      this.logger.log('[SIDEBAR-USER-DETAILS] »»» »»» USER GET IN SIDEBAR-USER-DETAILS', user)
      // tslint:disable-next-line:no-debugger
      // debugger

      // GET ALL PROJECTS WHEN IS PUBLISHED THE USER
      if (user) {
        this.user = user;
        this.currentUserId = user._id;

        this.createUserAvatar(user);

        this.getProjects();

        const stored_preferred_lang = localStorage.getItem(this.user._id + '_lang')

        if (stored_preferred_lang) {
          this.dsbrd_lang = stored_preferred_lang;
          this.logger.log('[SIDEBAR-USER-DETAILS] - dsbrd_lang ', this.dsbrd_lang)
          this.getLangTranslation(this.dsbrd_lang)
          this.flag_url = "assets/img/language_flag/" + this.dsbrd_lang + ".png"

          this.logger.log('[SIDEBAR-USER-DETAILS] flag_url (from stored_preferred_lang) ', this.flag_url)

          this.logger.log('[SIDEBAR-USER-DETAILS] stored_preferred_lang ', stored_preferred_lang)
        } else {
          this.browserLang = this.translate.getBrowserLang();
          this.dsbrd_lang = this.browserLang;
          this.getLangTranslation(this.dsbrd_lang)
          this.logger.log('[SIDEBAR-USER-DETAILS] - dsbrd_lang ', this.dsbrd_lang)
          this.flag_url = "assets/img/language_flag/" + this.dsbrd_lang + ".png"
          this.logger.log('[SIDEBAR-USER-DETAILS] flag_url (from browser_lang) ', this.flag_url)
        }


        if (tranlatedLanguage.includes(this.dsbrd_lang)) {
          this.logger.log('[SIDEBAR-USER-DETAILS] tranlatedLanguage includes', this.dsbrd_lang, ': ', tranlatedLanguage.includes(this.dsbrd_lang))

          this.flag_url = "assets/img/language_flag/" + this.dsbrd_lang + ".png"
        } else {
          this.logger.log('[SIDEBAR-USER-DETAILS] tranlatedLanguage includes', this.dsbrd_lang, ': ', tranlatedLanguage.includes(this.dsbrd_lang))
          this.translate.use('en');
          this.flag_url = "assets/img/language_flag/en.png"
          this.dsbrd_lang = 'en'
        }
      }
    });
  }

  createUserAvatar(user) {
    this.logger.log('[SIDEBAR-USER-DETAILS] - createProjectUserAvatar ', user)
    let fullname = ''
    if (user && user.firstname && user.lastname) {
      fullname = user.firstname + ' ' + user.lastname
      user['fullname_initial'] = avatarPlaceholder(fullname)
      user['fillColour'] = getColorBck(fullname)
    } else if (user && user.firstname) {
      fullname = user.firstname
      user['fullname_initial'] = avatarPlaceholder(fullname)
      user['fillColour'] = getColorBck(fullname)
    } else {
      user['fullname_initial'] = 'N/A'
      user['fillColour'] = 'rgb(98, 100, 167)'
    }
  }

  getLangTranslation(dsbrd_lang_code) {
    this.translate.get(dsbrd_lang_code)
      .subscribe((translation: any) => {
        this.logger.log('[SIDEBAR-USER-DETAILS] getLangTranslation', translation)
        this.tlangparams = { language_name: translation }
      });
  }

  ngOnChanges() {
    this.logger.log('[SIDEBAR-USER-DETAILS] HAS_CLICKED_OPEN_USER_DETAIL', this.HAS_CLICKED_OPEN_USER_DETAIL)
    var element = document.getElementById('user-details');
    this.logger.log('[SIDEBAR-USER-DETAILS] element', element)
    if (this.HAS_CLICKED_OPEN_USER_DETAIL === true) {
      element.classList.add("active");
    }
  }


  closeUserDetailSidePanel() {
    var element = document.getElementById('user-details');
    element.classList.remove("active");
    this.logger.log('[SIDEBAR-USER-DETAILS] element', element)
    // this.onCloseUserDetailsSidebar.emit(false);
  }



  openSnackBar() {
    this.notifyService.showWidgetStyleUpdateNotification(
      this.youAreCurrentlySetToUnavailable,
      3,
      'warning'
    );
  }


}

