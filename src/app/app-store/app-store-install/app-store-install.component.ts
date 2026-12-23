import { AuthService } from './../../core/auth.service';
import { Component, OnInit, HostListener, NgZone } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer } from '@angular/platform-browser'
import { Location } from '@angular/common';
import { AppStoreService } from 'app/services/app-store.service';
import { KeycloakSessionService } from '../../core/keycloak-session';
import { AppLaunchService, isRefusedByAppsApi } from 'app/services/app-launch.service';
import { EMPTY, Observable, Subject, Subscription } from 'rxjs';
import { catchError, switchMap, takeUntil, tap } from 'rxjs/operators';
import { Router } from '@angular/router';
import { LoggerService } from '../../services/logger/logger.service';
import { RoleService } from 'app/services/role.service';


@Component({
  selector: 'appdashboard-app-store-install',
  templateUrl: './app-store-install.component.html',
  styleUrls: ['./app-store-install.component.scss']
})
export class AppStoreInstallComponent implements OnInit {

  subscription: Subscription;
  private unsubscribe$: Subject<any> = new Subject<any>();
  URL: any;
  iframeHeight: any;
  actualHeight: any;
  navbarAndFooterHeight = 67;
  newInnerHeight: any;
  app_title: string;
  result: any;
  TOKEN: string;
  showSpinner: boolean;
  /** Keycloak session only: this app has no way to sign the person in, the page shows a notice instead of it. */
  appUnavailable = false;
  project: any;
  projectId: string;
  isChromeVerGreaterThan100: boolean;
  reason: string;
  appurl: string;
  calledBy: string;

  isAuthorized = false;
  permissionChecked = false;

  constructor(
    public route: ActivatedRoute,
    private sanitizer: DomSanitizer,
    public location: Location,
    private appStoreService: AppStoreService,
    private appLaunchService: AppLaunchService,
    private auth: AuthService,
    private ngZone: NgZone,
    private router: Router,
    private logger: LoggerService,
    private roleService: RoleService,
    private keycloakSession: KeycloakSessionService,
  ) {
    // console.log('Here app-store-install!!!')
    this.getRouteParams();

  }

  /** The message posted to the app iframe; the token only in a legacy session (never posted in a Keycloak one). */
  installMessage(app): any {
    const msg: any = { appname: app.title, request: this.project }
    if (!AppLaunchService.appForStoreApp(app) && !this.keycloakSession.active) {
      msg.token = this.TOKEN
    }
    return msg
  }

  ngOnInit() {
    this.getCurrentProject();
    this.onInitframeHeight();
    this.getBrowserVersion();
    this.checkPermissions()
  }

   async checkPermissions() {
    const result = await this.roleService.checkRoleForCurrentProject('app-store')
    this.logger.log('[APP-STORE-INSTALL] result ', result)
    this.isAuthorized = result === true;
    this.permissionChecked = true;
    this.logger.log('[APP-STORE-INSTALL] isAuthorized ', this.isAuthorized)
    this.logger.log('[APP-STORE-INSTALL] permissionChecked ', this.permissionChecked)
  }


  getBrowserVersion() {
    this.auth.isChromeVerGreaterThan100.subscribe((isChromeVerGreaterThan100: boolean) => {
      this.isChromeVerGreaterThan100 = isChromeVerGreaterThan100;
      //  console.log("[BOT-CREATE] isChromeVerGreaterThan100 ",this.isChromeVerGreaterThan100);
    })
  }

  ngOnDestroy() {
    this.unsubscribe$.next();
    this.unsubscribe$.complete();
    // if ( this.subscription) {
    // this.subscription.unsubscribe();
    // }
  }

  getCurrentProject() {
    this.subscription = this.auth.project_bs.subscribe((project) => {
      if (project) {
        this.project = project

      }
    });
  }


  getRouteParams() {
    // switchMap: going to another app drops whatever the previous one is still waiting for
    this.route.params.pipe(
      tap((params) => this.resetForApp(params)),
      switchMap((params) => this.appStoreService.getAppDetail(params.appid).pipe(
        catchError((err) => {
          this.onAppDetailError(err);
          return EMPTY;
        }),
        switchMap((res) => this.launch(params, res)),
        catchError((err) => { // e.g. a broken app record: the next app must still open
          this.logger.error('[APP-STORE-INSTALL] - unable to read the app: ', err && err.message);
          return EMPTY;
        })
      )),
      takeUntil(this.unsubscribe$)
    ).subscribe();
  }

  private resetForApp(params: any) {
    this.logger.log('[APP-STORE-INSTALL] - GET ROUTE PARAMS ', params);
    this.projectId = params.projectid
    this.showSpinner = true;
    this.appUnavailable = false;
    this.URL = undefined;
    this.appurl = undefined;
    const spinnerElem = document.querySelector('.stretchspinner_in_app_install');
    if (spinnerElem) {
      spinnerElem.classList.remove('hide-stretchspinner'); // the previous app's load hid it
    }
    if (params.calledby && params.calledby === 'h') {
      this.calledBy = 'home'
    }
  }

  private onAppDetailError(err: any) {
    this.logger.error('[APP-STORE-INSTALL] - GET APP DETAIL ERROR ', err && err.status);
    if (this.keycloakSession.active) {
      this.showSpinner = false;
      this.appUnavailable = isRefusedByAppsApi(this.keycloakSession, err, this.appStoreService.APPS_BASE_URL);
    }
  }

  /** Opens the app in the iframe, once per emitted user. */
  private launch(params: any, res: any): Observable<any> {
    this.logger.log("[APP-STORE-INSTALL] - GET APP DETAIL RESULT: ", res);
    if (!res) {
      this.logger.error('Error getting app details')
      return EMPTY;
    }
    this.result = res;
    this.app_title = this.result.title
    this.setAppUrl(params.reason);

    return this.auth.user_bs.pipe(switchMap((user) => {
      if (!user || this.appurl === undefined) {
        this.logger.log("[APP-STORE-INSTALL] - GET USER TOKEN: FAILED");
        this.showSpinner = false;
        return EMPTY;
      }
      this.TOKEN = user.token
      // use case 1 -> https://cms.tiledesk.com/
      // use case 2 -> https://cms.tiledesk.com/?version=v3
      const qsCharacterSeparator = this.hasQueryParams(this.appurl) ? '&' : '?'
      const launchApp = this.reason === 'Detail' ? undefined : AppLaunchService.appForStoreApp(this.result);
      // self-sso (D8), Keycloak session: configure and detail open with project_id and app_id only ('' credentials)
      const selfSso = AppLaunchService.isSelfSso(this.result);
      return this.appLaunchService.iframeCredentials(params.projectid, launchApp, this.TOKEN, selfSso).pipe(
        tap((credentials) => {
          const credentialsQs = credentials ? '&' + credentials : '';
          this.URL = this.sanitizer.bypassSecurityTrustResourceUrl(this.appurl + qsCharacterSeparator + 'project_id=' + encodeURIComponent(params.projectid) + '&app_id=' + encodeURIComponent(params.appid) + credentialsQs);
          this.appUnavailable = false;
          setTimeout(() => {
            this.getIframeHasLoaded(this.result)
          }, 0);
        }),
        catchError((err) => {
          this.logger.error("[APP-STORE-INSTALL] - unable to open the app: ", err && err.message);
          this.showSpinner = false;
          this.appUnavailable = this.keycloakSession.active;
          return EMPTY;
        })
      );
    }));
  }

  private setAppUrl(reason: string) {
    if (this.result.version === 'v1') {
      this.appurl = this.result.installActionURL
      this.reason = 'Manage'
    } else if (this.result.version === 'v2' && reason === 'run') {
      this.appurl = this.result.runURL
      this.reason = 'Run'
    } else if (this.result.version === 'v2' && reason === 'configure') {
      this.appurl = this.result.installActionURL
      this.reason = 'Configure'
    } else if (this.result.version === 'v2' && reason === 'detail') {
      if (this.result.learnMore) {
        this.appurl = JSON.parse(this.result.learnMore).url;
        this.reason = 'Detail'
      }
    }
  }

  hasQueryParams(url) {
    return url.includes('?');
  }

  getIframeHasLoaded(app) {
    // console.log("[APP-STORE-INSTALL] -  getIframeHasLoaded ")
    var self = this;
    var iframe = document.getElementById('i_frame') as HTMLIFrameElement;;
    this.logger.log('[APP-STORE-INSTALL] GET iframe ', iframe)
    if (iframe) {
      iframe.addEventListener("load", function () {
        self.logger.log("[APP-STORE-INSTALL] GET - Finish");
        let spinnerElem = <HTMLElement>document.querySelector('.stretchspinner_in_app_install')
        // let spinnerElem = document.getElementsByClassName("stretchspinner_in_app_install")  as HTMLCollectionOf<HTMLElement>;
        // self.logger.log('[APP-STORE-INSTALL] GET iframeDoc readyState spinnerElem', spinnerElem)
        // console.log('[APP-STORE-INSTALL] GET iframeDoc readyState spinnerElem', spinnerElem)
        if (spinnerElem) { // already gone when an earlier attempt failed
          spinnerElem.classList.add("hide-stretchspinner")
        }

        // console.log("[APP-STORE-INSTALL]  - app", app)
        if (app.version === 'v2' && app.where.appsstore === true) {
          const isIFrame = (input: HTMLElement | null): input is HTMLIFrameElement =>
            input !== null && input.tagName === 'IFRAME';

          if (isIFrame(iframe) && iframe.contentWindow) {
            iframe.contentWindow.postMessage(self.installMessage(app), '*');
          }
        }
      });
    }
  }


  // _getIframeHaLoaded() {
  //   var self = this;
  //   var iframe = document.getElementById('i_frame') as HTMLIFrameElement;;
  //   this.logger.log('APP-STORE-INSTALL GET iframe ', iframe)
  //   var iframeDoc = iframe.contentDocument;
  //   this.logger.log('APP-STORE-INSTALL GET iframeDoc ', iframeDoc)

  //   // Check if loading is complete
  //   if (iframeDoc.readyState == 'complete') {
  //     this.logger.log('APP-STORE-INSTALL GET iframeDoc readyState', iframeDoc.readyState)
  //     this.logger.log('APP-STORE-INSTALL GET iframeDoc readyState  iframeDoc', iframeDoc)
  //     // this.ngZone.run( () => {
  //     self.showSpinner = false;
  //     let spinnerElem = <HTMLElement>document.querySelector('.stretchspinner_in_app_install')
  //     // let spinnerElem = document.getElementsByClassName("stretchspinner_in_app_install")  as HTMLCollectionOf<HTMLElement>;
  //     this.logger.log('APP-STORE-INSTALL GET iframeDoc readyState spinnerElem', spinnerElem)
  //     spinnerElem.classList.add("hide-stretchspinner")
  //     // });
  //     this.logger.log('APP-STORE-INSTALL GET iframeDoc readyState   this.showSpinner', self.showSpinner)
  //   } else {
  //     // If we are here, it is not loaded. Set things up so we check   the status again in 100 milliseconds
  //     window.setTimeout(this._getIframeHaLoaded, 100)
  //   }
  // }

  @HostListener('window:resize', ['$event'])
  onResize(event: any) {
    // this.newInnerWidth = event.target.innerWidth;
    this.newInnerHeight = event.target.innerHeight;
    this.logger.log('[APP-STORE-INSTALL] NEW INNER HEIGHT ', this.newInnerHeight);
    // this.iframeHeight = this.newInnerHeight - this.navbarHeight;
    this.iframeHeight = this.newInnerHeight - this.navbarAndFooterHeight;
    this.logger.log('[APP-STORE-INSTALL] ON RESIZE -> IFRAME HEIGHT (ACTUAL HEIGHT - NAVBAR HEIGHT) ', this.iframeHeight);

    return { 'height': this.iframeHeight += 'px' };
  }

  onInitframeHeight(): any {
    this.actualHeight = window.innerHeight;
    this.logger.log('[APP-STORE-INSTALL] ACTUAL HEIGHT ', this.actualHeight);
    // this.iframeHeight = this.actualHeight += 'px';
    // this.iframeHeight = this.actualHeight - this.navbarHeight;
    this.iframeHeight = this.actualHeight - this.navbarAndFooterHeight;
    this.logger.log('[APP-STORE-INSTALL] ON INIT -> IFRAME HEIGHT (ACTUAL HEIGHT - NAVBAR HEIGHT) ', this.iframeHeight);

    return { 'height': this.iframeHeight += 'px' };
  }

  goBack() {
    // console.log("[APP-STORE-INSTALL] - goBack to app store calledBy ", this.calledBy);
    // this.location.back();
    if (this.calledBy === 'home') {
      this.router.navigate(['project/' + this.projectId + '/home'])
    } else {
      this.router.navigate(['project/' + this.projectId + '/app-store'])
    }
  }


}
