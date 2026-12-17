// tslint:disable:max-line-length
import { Injectable } from '@angular/core';
import { Observable, BehaviorSubject, of } from 'rxjs';
import { Project } from '../models/project-model';
import { AuthService } from '../core/auth.service';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { AppConfigService } from '../services/app-config.service';
import { LoggerService } from '../services/logger/logger.service';
import { catchError, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { AllProjectsCacheService } from './cache/all-projects-cache.service';
import { ProjectCacheService } from './cache/project-cache.service';

@Injectable()
export class ProjectService {

  SERVER_BASE_PATH: string;
  WHATSAPP_API_URL: string;
  PROJECTS_URL: string;
  TOKEN: string;
  user: any;
  currentUserID: string;
  projectID: string;

  APP_SUMO_API_BASE_URL = "https://tiledesk-sumo.tiledesk.repl.co/"

  public myAvailabilityCount: BehaviorSubject<number> = new BehaviorSubject<number>(null);
  public hasCreatedNewProject$: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);

  // cachedProjects$: Observable<Project[]>;
  cachedProjects$: any;

  constructor(
    public auth: AuthService,
    public _httpclient: HttpClient,
    public appConfigService: AppConfigService,
    private logger: LoggerService,
    private cacheService: AllProjectsCacheService,
    private projectCacheService: ProjectCacheService
  ) {

    this.user = auth.user_bs.value
    this.checkIfUserExistAndGetToken()

    this.auth.user_bs.subscribe((user) => {
      this.user = user;
      this.checkIfUserExistAndGetToken()
    });
    this.getAppConfigAndBuildUrl();
    this.getCurrentProject();

  }

  getAppConfigAndBuildUrl() {
    this.SERVER_BASE_PATH = this.appConfigService.getConfig().SERVER_BASE_URL;
    this.logger.log('[PROJECT-SERV] - SERVER_BASE_PATH ', this.SERVER_BASE_PATH);
    this.PROJECTS_URL = this.SERVER_BASE_PATH + 'projects/';
    this.logger.log('[PROJECT-SERV] - PROJECTS URL ', this.PROJECTS_URL);
    this.WHATSAPP_API_URL = this.appConfigService.getConfig().whatsappApiUrl;
  }

  countOfMyAvailability(numOfMyAvailability: number) {
    this.logger.log('[PROJECT-SERV] - BS PUBLISH countOfMyAvailability ', numOfMyAvailability);
    this.myAvailabilityCount.next(numOfMyAvailability);
  }

  newProjectCreated(newProjectCreated: boolean) {
    this.logger.log('[PROJECT-SERV] - BS PUBLISH newProjectCreated ', newProjectCreated);
    this.hasCreatedNewProject$.next(newProjectCreated);
  }

  getCurrentProject() {
    this.auth.project_bs.subscribe((project) => {
      if (project) {
        this.projectID = project._id;
        // this.logger.log('[PROJECT-SERV] project ID from AUTH service subscription ', this.projectID)
      }
    });
  }

  checkIfUserExistAndGetToken() {
    if (this.user) {

      this.currentUserID = this.user._id
      this.TOKEN = this.user.token
      // this.logger.log('[PROJECT-SERV] user is signed in');
    } else {
      this.logger.log('[PROJECT-SERV] - No user is signed in');
    }
  }

  // ------------------------------------------------------
  // READ (GET ALL PROJECTS) No cache
  // ------------------------------------------------------
  public _getProjects(): Observable<Project[]> {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };
    const url = this.PROJECTS_URL;
    this.logger.log('[PROJECT-SERV] - GET PROJECTS URL', url);

    return this._httpclient
      .get<Project[]>(url, httpOptions)
  }

  // ------------------------------------------------------
  // READ (GET ALL PROJECTS) with cache
  // ------------------------------------------------------
   public getProjects(): Observable<Project[]> {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };
  

    let projects$ = this.cacheService.getValue();

    if (!projects$) {
      // Cache non trovata o scaduta, faccio la chiamata HTTP
      const url = this.PROJECTS_URL;
      this.logger.log('[PROJECT-SERV] - GET PROJECTS - Cache miss, making HTTP request - URL:', url);
      projects$ = this._httpclient.get(url, httpOptions)
      .pipe( // Chains RxJS operators
        map((response: any) => response), // Maps the response to itself. In this case, it's necessary because the response is expected to be an array of Project objects. 
        shareReplay(1) // Shares the response with all subscribers and replays it for new subscribers. 1 indicates it keeps the latest emitted value and replays it for new subscribers.
      );
      this.logger.log('[PROJECT-SERV] - GET  projects$ from HTTP REQUEST  projects$');
      this.cacheService.setValue(projects$);
    } else {
      // Cache trovata, uso quella
      this.logger.log('[PROJECT-SERV] - GET PROJECTS - Using cached projects$');
    }

    return  projects$;
  }


  /**
   * DELETE PROJECT
   * @param projectid 
   * @returns 
   */
  public deleteProject(projectid: string) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + projectid;
    this.logger.log('[PROJECT-SERV] - DELETE URL ', url);

    return this._httpclient
      .delete(url, httpOptions)
  }


  /**
   * GET PROJECT BY PROJECT ID
   * @param id 
   * @returns 
   */
  public getProjectById(id: string): Observable<Project[]> {
    // Controlla se il progetto è in cache
    const cachedProject$ = this.projectCacheService.getProjectById(id);
    if (cachedProject$) {
      this.logger.log('[PROJECT-SERV] - GET PROJECT BY ID - Using cached project:', id);
      this.logger.log('[PROJECT-SERV][DEBUG] getProjectById CACHE HIT', { projectId: id });
      return cachedProject$.pipe(
        tap((project: any) => {
          this.logger.log('[PROJECT-SERV][DEBUG] getProjectById CACHE HIT response', {
            projectId: id,
            retentionDays: project?.settings?.retentionDays,
            settings: project?.settings,
          });
        }),
      );
    }

    // Se non in cache, fai la chiamata HTTP
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + id;
    this.logger.log('[PROJECT-SERV] - GET PROJECT BY ID - Cache miss, making HTTP request - URL:', url);
    this.logger.log('[PROJECT-SERV] - GET PROJECT BY ID - URL', url);

    const project$ = this._httpclient
      .get<Project[]>(url, httpOptions)
      .pipe(
        tap((project: any) => {
          this.logger.log('[PROJECT-SERV][DEBUG] getProjectById HTTP response', {
            projectId: id,
            url,
            retentionDays: project?.settings?.retentionDays,
            settings: project?.settings,
          });
        }),
        shareReplay(1) // Condivide il risultato tra più subscriber
      );

    // Salva in cache
    this.projectCacheService.setProjectById(id, project$);

    return project$;
  }

  /**
   * CREATE (POST) A NEW PROJECT
   * @param name
   * @param id_user
   */
  public createProject(name: string, calledBy) {
    this.logger.log('[PROJECT-SERV] CREATE PROJECT calledBy ', calledBy);
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.PROJECTS_URL;
    this.logger.log('[PROJECT-SERV] CREATE PROJECT POST REQUEST - URL ', url);

    const body = { 'name': name };
    this.logger.log('[PROJECT-SERV] CREATE PROJECT POST REQUEST - BODY ', body);

    const create$ = this._httpclient
      .post(url, JSON.stringify(body), httpOptions)
      .pipe(
        switchMap((project: any) => {
          // Seed Home filter dashlets: Overview + Current usage off; Flows on so home-flow
          // appears when the first chatbot exists (same as before). dateLimit on Home is safety net.
          if (!project || !project._id) {
            return of(project);
          }
          const attrsUrl = this.SERVER_BASE_PATH + 'projects/' + project._id + '/attributes';
          const dashletsBody = {
            dashlets: {
              homeFlow: true,
              overview: false,
              workspaceOverview: false,
              quotaBanner: false,
              homeKbAnalytics: false,
              convsGraph: false,
              analyticsIndicators: false,
              connectWhatsApp: false,
              createChatbot: true,
              knowledgeBase: true,
              inviteTeammate: true,
              customizeWidget: false,
              newsFeed: true,
              analyticsIframe: true,
            },
          };
          return this._httpclient.patch(attrsUrl, dashletsBody, httpOptions).pipe(
            map(() => project),
            catchError((err) => {
              this.logger.error('[PROJECT-SERV] CREATE PROJECT — seed dashlets prefs ERROR', err);
              return of(project);
            }),
          );
        }),
        tap(() => {
          // Clear the all projects cache after successful creation
          // (no need to clear ProjectCacheService because the new project is not yet in cache)
          this.cacheService.clearAllProjectsCache();
          this.logger.log('[PROJECT-SERV] - CREATE PROJECT - Cleared all projects cache');
        })
      );

    return create$;
  }

  // ----------------------------------------------------------
  // @ Stripe service 
  // ----------------------------------------------------------

  /**
   * Get stripe subscription payments
   * @param subscriptionId 
   * @returns 
   */
  public getSubscriptionPayments(subscriptionId: string): Observable<[any]> {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };
    const url = this.SERVER_BASE_PATH + 'modules/payments/stripe/' + subscriptionId;
    this.logger.log('[PROJECT-SERV] - GET SUBSCRIPTION PAYMENTS - URL', url);

    return this._httpclient
      .get<[any]>(url, httpOptions)
  }

  /**
   * Get stripe customer
   * @returns 
   */
  public getStripeCustomer() {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.SERVER_BASE_PATH + 'modules/payments/stripe/customer/' + this.projectID  // const url = 'https://cabd-151-35-162-143.ngrok.io/modules/payments/stripe/customer/' + this.projectID
    this.logger.log('[PROJECT-SERV] GET STRIPE CUSTOMER - URL ', url);

    return this._httpclient
      .get(url, httpOptions)
  }

  /**
   * Get customer payment methods
   * @param customerid 
   * @returns 
   */
  getCustomerPaymentMethodsList(customerid) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.SERVER_BASE_PATH + 'modules/payments/stripe/payment_methods/' + customerid    // const url = 'https://cabd-151-35-162-143.ngrok.io/modules/payments/stripe/payment_methods/' + customerid
    this.logger.log('[PROJECT-SERV]  GET PAYMENT METHODS LIST', url);

    return this._httpclient
      .get(url, httpOptions)
  }

  /**
   * Update stripe customer
   * @param customerid 
   * @param creditcardnum 
   * @param expirationDateMonth 
   * @param expirationDateYear 
   * @param creditcardcvc 
   * @returns 
   */
  public updateStripeCustomer(customerid, creditcardnum, expirationDateMonth, expirationDateYear, creditcardcvc) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.SERVER_BASE_PATH + 'modules/payments/stripe/customers/' + customerid  // const url = 'https://cabd-151-35-162-143.ngrok.io/modules/payments/stripe/customers/' + customerid
    this.logger.log('[PROJECT-SERV] UPDATE STRIPE CUSTOMER - URL ', url);

    const expirationDateMonthNum = +expirationDateMonth;
    const expirationDateYearNum = +expirationDateYear;
    const body = {
      'credit_card_num': creditcardnum,
      'expiration_date_month': expirationDateMonthNum,
      'expiration_date_year': expirationDateYearNum,
      'credit_card_cvc': creditcardcvc
    };
    this.logger.log('[PROJECT-SERV] UPDATE STRIPE CUSTOMER POST  BODY ', body);

    return this._httpclient
      .post(url, JSON.stringify(body), httpOptions)
  }

  /**
   * Cancel subscription
   * @returns 
   */
  public cancelSubscription() {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.SERVER_BASE_PATH + 'modules/payments/stripe/cancelsubscription';
    // const url = 'https://8ba8-79-8-190-172.eu.ngrok.io/modules/payments/stripe/cancelsubscription';
    // this.logger.log('[PROJECT-SERV] - CANCEL SUBSCRIPTION - PUT URL ', url);

    const body = { 'projectid': this.projectID, 'userid': this.user._id };
    this.logger.log('[PROJECT-SERV] - CANCEL SUBSCRIPTION - PUT REQUEST BODY ', body);

    return this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
  }

  // ----------------------------------------------------------
  // @ ./ Stripe service 
  // ----------------------------------------------------------


  // -----------------------------------------------------------------
  // Used to update the project name - todo from post to patch
  // -----------------------------------------------------------------
  public updateAppSumoProject(
    proiectid: string,
    projectProfileName: string,
    agentNumber: number,
    activationemail: string,
    licenseproductkeyuuid: string,
    plan_id: string,
    invoice_item_uuid: string) {
    // 'Authorization': this.TOKEN
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',

      })
    };

    let url = this.APP_SUMO_API_BASE_URL + 'updateproject';
    this.logger.log('[PROJECT-SERV] - UPDATE APPSUMO PRJECT - PUT URL ', url);

    const body = { 'proiectid': proiectid, profileName: projectProfileName, seats: agentNumber, 'extra1': activationemail, 'extra2': licenseproductkeyuuid, 'extra3': plan_id, 'extra4': invoice_item_uuid };
    this.logger.log('[PROJECT-SERV] - UPDATE APPSUMO PRJECT - PUT BODY ', body);

    const update$ = this._httpclient
      .post(url, body, httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful update
          this.projectCacheService.clearProjectCache(proiectid);
          this.logger.log('[PROJECT-SERV] - UPDATE APPSUMO PROJECT - Cleared cache for project:', proiectid);
        })
      );

    return update$;
  }

  public updateProject(id: string, project: Object) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    }

    let url = this.PROJECTS_URL + id;
    const update$ = this._httpclient.put(url, project, httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful update
          this.projectCacheService.clearProjectCache(id);
          this.cacheService.clearAllProjectsCache()
          this.logger.log('[PROJECT-SERV] - UPDATE PROJECT - Cleared cache for project:', id);
        })
      );
    
    return update$;
  }

  // -----------------------------------------------------------------
  // Used to update the project name - todo from put to patch
  // -----------------------------------------------------------------
  public updateProjectName(id: string, name: string) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + id;
    this.logger.log('[PROJECT-SERV] - UPDATE PROJECT NAME - PUT URL ', url);

    const body = { 'name': `${name}` };
    this.logger.log('[PROJECT-SERV] - UPDATE PROJECT NAME - PUT BODY ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful name update
          this.projectCacheService.clearProjectCache(id);
          this.logger.log('[PROJECT-SERV] - UPDATE PROJECT NAME - Cleared cache for project:', id);
        })
      );

    return update$;
  }

  public updateHasEmittedTrialEnded(id: string, triaended: boolean) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + id;
    this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WHITH THE KEY TRIAL ENDED - PUT URL ', url);

    const body = { 'trialEnded': triaended };
    this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WHITH THE KEY TRIAL ENDED - PUT BODY ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful trial ended update
          this.projectCacheService.clearProjectCache(id);
          this.logger.log('[PROJECT-SERV] - UPDATE HAS EMITTED TRIAL ENDED - Cleared cache for project:', id);
        })
      );

    return update$;
  }


  public addAllowedIPranges(id: string, ipFilterEnabled: boolean, ipFilterArray: any) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + id;
    this.logger.log('[PROJECT-SERV] - ADD ALLOWED IP RANGES - PUT URL ', url);


    const body = { 'ipFilterEnabled': ipFilterEnabled, 'ipFilter': ipFilterArray };
    this.logger.log('[PROJECT-SERV] - ADD ALLOWED IP RANGES - PUT BODY ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful IP ranges update
          this.projectCacheService.clearProjectCache(id);
          this.logger.log('[PROJECT-SERV] - ADD ALLOWED IP RANGES - Cleared cache for project:', id);
        })
      );

    return update$;
  }

  // --------------------------------
  // UPDATE PROJECT ADVANCED SETTINGS
  // --------------------------------
  public updateAdvancedSettings(chatlimit: number, reassignmenttimeout: number, automaticidlechats: number, chat_limit_on: boolean, reassignment_on: boolean, unavailable_status_on: boolean) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + this.projectID;;
    this.logger.log('[PROJECT-SERV] - UPDATE ADVANCED SETTINGS - PUT URL ', url);

    const body = {
      'settings.max_agent_assigned_chat': chatlimit,
      'settings.reassignment_delay': reassignmenttimeout,
      'settings.automatic_idle_chats': automaticidlechats,
      'settings.chat_limit_on': chat_limit_on,
      'settings.reassignment_on': reassignment_on,
      'settings.automatic_unavailable_status_on': unavailable_status_on,
    }

    this.logger.log('[PROJECT-SERV] - UPDATE ADVANCED SETTINGS - PUT BODY ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful advanced settings update
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - UPDATE ADVANCED SETTINGS - Cleared cache for project:', this.projectID);
        })
      );

    return update$;
  }

  // -------------------------------------------------------------------------------------
  // UPDATE PROJECT SETTINGS > AUTO SEND TRANSCRIPT TO REQUESTER  - todo from put to patch
  // -------------------------------------------------------------------------------------
  public updateAutoSendTranscriptToRequester(autosend: boolean) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + this.projectID;
    this.logger.log('[PROJECT-SERV] UPDATE AUTO SEND TRASCRIPT TO REQUESTER - PUT URL ', url);

    const body = { 'settings.email.autoSendTranscriptToRequester': autosend }
    this.logger.log('[PROJECT-SERV] UPDATE AUTO SEND TRASCRIPT TO REQUESTER - PUT BODY ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful auto send transcript update
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - UPDATE AUTO SEND TRANSCRIPT TO REQUESTER - Cleared cache for project:', this.projectID);
        })
      );

    return update$;
  }

  /**
   * Get email template
   * @param temaplateName 
   * @returns 
   */
  public getEmailTemplate(temaplateName) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.SERVER_BASE_PATH + this.projectID + '/emails/templates/' + temaplateName;
    this.logger.log('[PROJECT-SERV] - GET EMAIL TEMPLATE - URL', url);

    return this._httpclient
      .get(url, httpOptions)
  }

  // ------------------------------
  // Update Emai template
  // ------------------------------
  public updateEmailTempalte(temaplateName: string, template: any) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + this.projectID + '/'
    this.logger.log('[PROJECT-SERV] UPDATE EMAIL TEMPLATE - PUT URL ', url);
    this.logger.log('[PROJECT-SERV] UPDATE EMAIL TEMPLATE - temaplateName ', temaplateName);
    // this.logger.log('[PROJECT-SERV] UPDATE EMAIL TEMPLATE - template ', template);

    // const body = { "settings.email.templates": template }
    // Object.keys(body).forEach(k => {
    //   this.logger.log('body key: ', k)
    //   k + temaplateName
    // });

    let body = {}
    body["settings.email.templates." + temaplateName] = template;
    // body["settings.email.templates." + temaplateName + '.html'] = template;
    // -------------------------------------------------------
    // Andrea L
    // -------------------------------------------------------
    // let body = { settings: { email: { templates: { }} } }
    // body.settings.email.templates[temaplateName] = template

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful email template update
          this.projectCacheService.clearProjectCache(this.projectID);
          // Also clear all projects cache since project settings are updated
          this.cacheService.clearAllProjectsCache();
          this.logger.log('[PROJECT-SERV] - UPDATE EMAIL TEMPLATE - Cleared cache for project:', this.projectID, 'and all projects cache');
        })
      );

    return update$;
  }

  // ------------------------------
  // Update SMTP settings
  // ------------------------------
  public updateSMPTSettings(smtp_host_name, smtp_port, sender_email_address, smtp_usermame, smtp_pswd, smtp_connetion_security) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + this.projectID + '/'

    const body = {
      'settings.email.from': sender_email_address,
      'settings.email.config.host': smtp_host_name,
      'settings.email.config.port': smtp_port,
      'settings.email.config.secure': smtp_connetion_security,
      'settings.email.config.user': smtp_usermame,
      'settings.email.config.pass': smtp_pswd,
    }

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful SMTP settings update
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - UPDATE SMTP SETTINGS - Cleared cache for project:', this.projectID);
        })
      );

    return update$;
  }


  // ------------------------------
  // Reset to default SMTP settings
  // ------------------------------
  public resetToDefaultSMPTSettings() {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.PROJECTS_URL + this.projectID + '/'
    // this.logger.log('[PROJECT-SERV] SAVE SMTP SETTINGS - PUT URL ', url);
    let body = {"settings.email.from": null,"settings.email.config": null}
    // body["settings.email.from"] = null;
    // body["settings.email.config"] = null;
    // let body = {
    //   'settings.email.from': "",
    //   'settings.email.config.host': "",
    //   'settings.email.config.port': "",
    //   'settings.email.config.secure': "",
    //   'settings.email.config.user': "",
    //   'settings.email.config.pass': "",
    // }
    
  

    this.logger.log('[PROJECT-SERV] RESET TO DEFAULT SMTP - body ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful SMTP reset
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - RESET TO DEFAULT SMTP SETTINGS - Cleared cache for project:', this.projectID);
        })
      );

    return update$;
  }

  public sendTestEmail(recipientemail,sender_email_address, smtp_host_name, smtp_port_number, smtp_connetion_security, smtp_usermame, smtp_pswd) {
    let url = this.SERVER_BASE_PATH + this.projectID + '/emails/test/send'
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };
    // 'from':sender_email_address,
    const body = { "to": recipientemail, "config": { "host": smtp_host_name, 'port': smtp_port_number, 'secure': smtp_connetion_security, 'user': smtp_usermame, 'pass': smtp_pswd } }
    this.logger.log('[PROJECT-SERV] SEND TEST EMAIL POST - body ', body);

    return this._httpclient
      .post(url, JSON.stringify(body), httpOptions)

  }


  // -----------------------------------------------------------------
  // UPDATE WIDGET PROJECT  - todo from put to patch
  // -----------------------------------------------------------------
  public updateWidgetProject(widget_settings: any) {
    let url = this.PROJECTS_URL + this.projectID;

    this.logger.log('[PROJECT-SERV] - UPDATE WIDGET PROJECT - PUT URL ', url);

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const body = { 'widget': widget_settings };

    this.logger.log('[PROJECT-SERV] UPDATE WIDGET PROJECT - PUT BODY ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful widget update
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - UPDATE WIDGET PROJECT - Cleared cache for project:', this.projectID);
        })
      );

    return update$;
  }


  // -----------------------------------------------------------------
  // UPDATE OPERATING HOURS - todo from put to patch
  // -----------------------------------------------------------------
  public updateProjectOperatingHours(_activeOperatingHours: boolean, _operatingHours: any): Observable<Project[]> {
    const url = this.PROJECTS_URL + this.projectID;
    this.logger.log('[PROJECT-SERV] -  UPDATE PROJECT OPERATING HOURS - PUT URL ', url);

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const body = { 'activeOperatingHours': _activeOperatingHours, 'operatingHours': _operatingHours };

    this.logger.log('[PROJECT-SERV] - UPDATE PROJECT OPERATING HOURS PUT BODY ', body);

    const update$ = this._httpclient
      .put<Project[]>(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful operating hours update
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - UPDATE PROJECT OPERATING HOURS - Cleared cache for project:', this.projectID);
        })
      );

    return update$;
  }
  /// UPDATE TIMETABLE AND GET AVAILABLE PROJECT USER



  // -----------------------------------------------------------------
  // GENERATE SHARED SECRET
  // -----------------------------------------------------------------
  /* https://api.tiledesk.com/v1/PROJECTID/keys/generate */
  public generateSharedSecret() {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.SERVER_BASE_PATH + this.projectID + '/keys/generate';

    /** ********* FOR TEST  ********* **/
    // headers.append('Authorization', 'JWT eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyIkX18iOnsic3RyaWN0TW9kZSI6dHJ1ZSwic2VsZWN0ZWQiOnsiZW1haWwiOjEsImZpcnN0bmFtZSI6MSwibGFzdG5hbWUiOjEsInBhc3N3b3JkIjoxLCJlbWFpbHZlcmlmaWVkIjoxLCJpZCI6MX0sImdldHRlcnMiOnt9LCJfaWQiOiI1YWM3NTIxNzg3ZjZiNTAwMTRlMGI1OTIiLCJ3YXNQb3B1bGF0ZWQiOmZhbHNlLCJhY3RpdmVQYXRocyI6eyJwYXRocyI6eyJwYXNzd29yZCI6ImluaXQiLCJlbWFpbCI6ImluaXQiLCJlbWFpbHZlcmlmaWVkIjoiaW5pdCIsImxhc3RuYW1lIjoiaW5pdCIsImZpcnN0bmFtZSI6ImluaXQiLCJfaWQiOiJpbml0In0sInN0YXRlcyI6eyJpZ25vcmUiOnt9LCJkZWZhdWx0Ijp7fSwiaW5pdCI6eyJlbWFpbHZlcmlmaWVkIjp0cnVlLCJsYXN0bmFtZSI6dHJ1ZSwiZmlyc3RuYW1lIjp0cnVlLCJwYXNzd29yZCI6dHJ1ZSwiZW1haWwiOnRydWUsIl9pZCI6dHJ1ZX0sIm1vZGlmeSI6e30sInJlcXVpcmUiOnt9fSwic3RhdGVOYW1lcyI6WyJyZXF1aXJlIiwibW9kaWZ5IiwiaW5pdCIsImRlZmF1bHQiLCJpZ25vcmUiXX0sInBhdGhzVG9TY29wZXMiOnt9LCJlbWl0dGVyIjp7ImRvbWFpbiI6bnVsbCwiX2V2ZW50cyI6e30sIl9ldmVudHNDb3VudCI6MCwiX21heExpc3RlbmVycyI6MH0sIiRvcHRpb25zIjp0cnVlfSwiaXNOZXciOmZhbHNlLCJfZG9jIjp7ImVtYWlsdmVyaWZpZWQiOnRydWUsImxhc3RuYW1lIjoiTGFuemlsb3R0byIsImZpcnN0bmFtZSI6Ik5pY29sYSIsInBhc3N3b3JkIjoiJDJhJDEwJDEzZlROSnA3OUx5RVYvdzh6NXRrbmVrc3pYRUtuaWFxZm83TnR2aTZpSHdaQ2ZLRUZKd1kuIiwiZW1haWwiOiJuaWNvbGEubGFuemlsb3R0b0Bmcm9udGllcmUyMS5pdCIsIl9pZCI6IjVhYzc1MjE3ODdmNmI1MDAxNGUwYjU5MiJ9LCIkaW5pdCI6dHJ1ZSwiaWF0IjoxNTQwODE5MTUzfQ.af5nAtSYVmmWzmdgGummY6fQnt2dFTR0lCnrfP0vr6I');
    // const url = 'https://api.tiledesk.com/v1/5b55e806c93dde00143163dd/keys/generate'

    this.logger.log('[PROJECT-SERV] - GENERATE SHARED SECRET - POST URL ', url);
    const body = {};

    return this._httpclient
      .post(url, JSON.stringify(body), httpOptions)
  }


  // -----------------------------------------------------------------------------------------
  // @ Ban visitor 
  // -----------------------------------------------------------------------------------------
  public banVisitor(leadid: string, ipaddress: string) {

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.PROJECTS_URL + this.projectID + '/ban';

    const body = { "id": leadid, "ip": ipaddress }

    const ban$ = this._httpclient
      .post(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful ban (updates bannedUsers)
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - BAN VISITOR - Cleared cache for project:', this.projectID);
        })
      );

    return ban$;
  }


  // -----------------------------------------------------------------------------------------
  // @ Unban visitor  http://localhost:3000/projects/6307a210f6c98c2d6c9c74ef/ban/6307a22cf6c98c2d6c9c7525
  // -----------------------------------------------------------------------------------------
  public unbanVisitor(contactid: string) {
    let url = this.PROJECTS_URL + this.projectID + '/ban/' + contactid;
    // this.logger.log('[PROJECT-SERV] - DELETE URL ', url);

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const unban$ = this._httpclient
      .delete(url, httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful unban (updates bannedUsers)
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - UNBAN VISITOR - Cleared cache for project:', this.projectID);
        })
      );

    return unban$;
  }


  // ----------------------------------------------------------------------------
  // !!! not used -  UPDATE GETTING STARTED (IS THE MODAL WINDOW GETTING STARTED)
  // ----------------------------------------------------------------------------
  public updateGettingStartedProject(getting_started: any) {

    let url = this.PROJECTS_URL + this.projectID

    this.logger.log('[PROJECT-SERV] UPDATE GETTING-STARTED - URL ', url);

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const body = { 'gettingStarted': getting_started };

    this.logger.log('[PROJECT-SERV] UPDATE GETTING-STARTED - BODY ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions)
      .pipe(
        tap(() => {
          // Clear the project cache after successful getting started update
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - UPDATE GETTING STARTED PROJECT - Cleared cache for project:', this.projectID);
        })
      );

    return update$;
  }

  // --------------------------------------------------------------------------------------
  // ENABLE/DISABLE ASSIGNED NOTIFICATION - IS IN THE TAB NOTIFICATION OF PROJECT SETTINGS
  // --------------------------------------------------------------------------------------
  enableDisableAssignedNotification(status) {
    let promise = new Promise((resolve, reject) => {

      this.logger.log("[PROJECT-SERV]  ENABLE/DISABLE ASSIGNED NOTIFICATION status", status)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })

      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.email.notification.conversation.assigned": status }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - ENABLE/DISABLE ASSIGNED NOTIFICATION - Cleared cache for project:', this.projectID);
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }

  // --------------------------------------------------------------------------------------
  // ENABLE/DISABLE WIDGET VISIBILITY - IS IN THE TAB GENERAL OF PROJECT SETTINGS
  // --------------------------------------------------------------------------------------
  enableDisableSupportWidgetVisibility(status) {
    let promise = new Promise((resolve, reject) => {

      // this.logger.log("[PROJECT-SERV] ENABLE/DISABLE WIDGET VISIBILITY status", status)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })

      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.displayWidget": status }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - ENABLE/DISABLE SUPPORT WIDGET VISIBILITY - Cleared cache for project:', this.projectID);
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }

  // --------------------------------------------------------------------------------------
  // ENABLE/DISABLE UNASSIGNED NOTIFICATION - IS IN THE TAB NOTIFICATION OF PROJECT SETTINGS
  // --------------------------------------------------------------------------------------
  enableDisableUnassignedNotification(status) {
    let promise = new Promise((resolve, reject) => {
      this.logger.log("[PROJECT-SERV]  ENABLE/DISABLE UNASSIGNED NOTIFICATION status", status)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })

      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.email.notification.conversation.pooled": status }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - ENABLE/DISABLE UNASSIGNED NOTIFICATION - Cleared cache for project:', this.projectID);
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }

  // --------------------------------------------------------------------------------------
  // ENABLE/DISABLE Agents can only see their own conversations
  // --------------------------------------------------------------------------------------
  agentViewOnlyOwnConv(status) {
    let promise = new Promise((resolve, reject) => {
      this.logger.log("[PROJECT-SERV]  ENABLE/DISABLE Agents can only see their own conversations status", status)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    
      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.current_agent_my_chats_only": status }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - AGENT VIEW ONLY OWN CONV - Cleared cache for project:', this.projectID);
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }


  // --------------------------------------------------------------------------------------
  // HIDE/DISPLAY Chatbot attributes card in monitor page 
  // --------------------------------------------------------------------------------------
  switchChatbotAttributesVisibility (status) {
    let promise = new Promise((resolve, reject) => {
      this.logger.log("[PROJECT-SERV] HIDE/DISPLAY Chatbot attributes status", status)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    
      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.chatbots_attributes_hidden": status }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - SWITCH CHATBOT ATTRIBUTES VISIBILITY - Cleared cache for project:', this.projectID);
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }

  
  // --------------------------------------------------------------------------------------
  // ALLOW TO SEND EMOJI 
  // --------------------------------------------------------------------------------------
  switchAllowToSendEmoji (status) {
    let promise = new Promise((resolve, reject) => {
      this.logger.log("[PROJECT-SERV] ALLOW TO SEND EMOJI status", status)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    
      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.allow_send_emoji": status }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - SWITCH ALLOW TO SEND EMOJI - Cleared cache for project:', this.projectID);
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }

  // --------------------------------------------------------------------------------------
  // SWITCH ALLOWED URL
  // --------------------------------------------------------------------------------------
  switchAllowedURLS (status) {
    let promise = new Promise((resolve, reject) => {
      this.logger.log("[PROJECT-SERV] SWITCH ALLOWED URL status", status)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    
      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.allowed_urls": status }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - SWITCH ALLOWED URLS - Cleared cache for project:', this.projectID);
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }

  // --------------------------------------------------------------------------------------
  // SAVE URLs Whitelist
  // --------------------------------------------------------------------------------------
  saveURLsWhitelist (urlWhitelist) {
    let promise = new Promise((resolve, reject) => {
      this.logger.log("[PROJECT-SERV] SAVE URLs Whitelist urlWhitelist", urlWhitelist)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    
      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.allowed_urls_list": urlWhitelist }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - SAVE URLS WHITELIST - Cleared cache for project:', this.projectID);
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }

  // --------------------------------------------------------------------------------------
  // SAVE AGENTS CHAT ALLOWED EXTENTIONS
  // --------------------------------------------------------------------------------------
  saveAgentsChatAllowedExtensions (allowed_upload_extentions) {
    let promise = new Promise((resolve, reject) => {
      this.logger.log("[PROJECT-SERV] SAVE allowed_upload_extentions", allowed_upload_extentions)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    
      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.allowed_upload_extentions": allowed_upload_extentions }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.logger.log('[PROJECT-SERV] - SAVE AGENTS CHAT ALLOWED EXTENSIONS - Cleared cache for project:', this.projectID);
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }

  // --------------------------------------------------------------------------------------
  // SAVE RETENTION DAYS
  // --------------------------------------------------------------------------------------
  saveRetentionDays(retentionDays) {
    let promise = new Promise((resolve, reject) => {
      this.logger.log("[PROJECT-SERV] SAVE retention Days", retentionDays)
      let headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    
      this._httpclient.put(this.SERVER_BASE_PATH + "projects/" + this.projectID, { "settings.retentionDays": retentionDays }, { headers: headers })
        .toPromise().then((res) => {
          this.projectCacheService.clearProjectCache(this.projectID);
          this.cacheService.clearAllProjectsCache();
          this.logger.log('[PROJECT-SERV][DEBUG] saveRetentionDays success', {
            projectId: this.projectID,
            retentionDays,
            cacheCleared: true,
            response: res,
          });
          resolve(res)
        }).catch((err) => {
          reject(err)
        })
    })
    return promise;
  }


  // -------------------------------------
  // New home service
  // -------------------------------------
  updateProjectWithUserPreferences(segmentIdentifyAttributes) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH USER PREFERENCES - URL', url);
    // var key = 'ccp_'+propertyName;
    // const body = { [key]: propertyValue };
    const body = { userPreferences: segmentIdentifyAttributes }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH USER PREFERENCES- BODY', body);
    const update$ = this._httpclient
      .patch(url, JSON.stringify(body), httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WITH USER PREFERENCES - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT WITH USER PREFERENCES - Error:', error);
      }
    );

    return update$;
  }

  checkWAConnection() {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.WHATSAPP_API_URL + "/ext/" + this.projectID
    this.logger.log('[PROJECT-SERV] -  CHECK-WA-CONNECTION - URL', url);

    return this._httpclient
      .get(url, httpOptions)
  }

  updateProjectWithWAWizardSteps(wastep) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEPS - URL', url);
    const body = { wastep: wastep }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEPS - BODY', body);
    const update$ = this._httpclient
      .patch(url, body, httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD STEPS - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD STEPS - Error:', error);
      }
    );

    return update$;
  }

  updateProjectWithWAWizardStep1(step1) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEP 1 - URL', url);
    const body = { wastep1: step1 }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEP 1 - BODY', body);
    const update$ = this._httpclient
      .patch(url, body, httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD STEP 1 - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD STEP 1 - Error:', error);
      }
    );

    return update$;
  }

  updateProjectWithWAWizardStep2(step2) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEP 2 - URL', url);
    const body = { wastep2: step2 }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEP 2 - BODY', body);
    const update$ = this._httpclient
      .patch(url, body, httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD STEP 2 - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD STEP 2 - Error:', error);
      }
    );

    return update$;
  }

  updateProjectWithWAWizardStep3(step3) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEP 3 - URL', url);
    const body = { wastep3: step3 }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEP 3 - BODY', body);
    const update$ = this._httpclient
      .patch(url, body, httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD STEP 3 - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD STEP 3 - Error:', error);
      }
    );

    return update$;
  }


  updateProjectWithWAOneStepWizard(oneStepWizard) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEPS - URL', url);
    const body = { oneStepWizard: oneStepWizard }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEPS - BODY', body);
    const update$ = this._httpclient
      .patch(url, body, httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WITH WA ONE STEP WIZARD - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT WITH WA ONE STEP WIZARD - Error:', error);
      }
    );

    return update$;
  }

  updateProjectWithWASettings(wasettings) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA SETTINGS - URL', url);
    const body = { wasettings: wasettings }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA SETTINGS - BODY', body);
    const update$ = this._httpclient
      .patch(url, body, httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WITH WA SETTINGS - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT WITH WA SETTINGS - Error:', error);
      }
    );

    return update$;
  }

  updateProjectRemoveWASettings() {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEPS - URL', url);
    const body = { wasettings: {} }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD STEPS - BODY', body);
    const update$ = this._httpclient
      .patch(url, body, httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT REMOVE WA SETTINGS - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT REMOVE WA SETTINGS - Error:', error);
      }
    );

    return update$;
  }


  updateProjectWithWAWizardCompleted() {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD COMPLETED - URL', url);
    const body = { wizardCompleted: true }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH WA WIZARD COMPLETED - BODY', body);
    const update$ = this._httpclient
      .patch(url, body, httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD COMPLETED - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT WITH WA WIZARD COMPLETED - Error:', error);
      }
    );

    return update$;
  }


  updateProjectUserHasRemovedWA(hasuninstalled) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH USER HAS UNISTALLED WA - URL', url);
    const body = { userHasReMovedWA: hasuninstalled }
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH USER HAS UNISTALLED WA - BODY', body);
    const update$ = this._httpclient
      .patch(url, JSON.stringify(body), httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT USER HAS REMOVED WA - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT USER HAS REMOVED WA - Error:', error);
      }
    );

    return update$;
  }


  updateProjectWithDisplayWAWizard(displaywawizard) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH DISPLAY WA WIZARD - URL', url);
    const body = { displayWAWizard: displaywawizard }
    this.logger.log('[PROJECT-SERV] - UPDATE PRJCT WITH DISPLAY WA WIZARD - BODY', body);
    const update$ = this._httpclient
      .patch(url, JSON.stringify(body), httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE PROJECT WITH DISPLAY WA WIZARD - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE PROJECT WITH DISPLAY WA WIZARD - Error:', error);
      }
    );

    return update$;
  }

  updateDashletsPreferences(
    displayHomeFlow: boolean,
    displayOverview: boolean,
    displayHomeKbAnalytics: boolean,
    displayConnectWhatsApp: boolean,
    displayCreateChatbot: boolean,
    displayKnowledgeBase: boolean,
    displayInviteTeammate: boolean,
    displayCustomizeWidget: boolean,
    displayNewsFeed: boolean,
    displayAnalyticsIframe: boolean = true,
    displayQuotaBanner: boolean = true) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    let url = this.SERVER_BASE_PATH + "projects/" + this.projectID + "/attributes"
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH DASHLET PREFERENCES - URL', url);
    const body =
    {
      dashlets:
      {
        homeFlow: displayHomeFlow,
        overview: displayOverview,
        homeKbAnalytics: displayHomeKbAnalytics,
        quotaBanner: displayQuotaBanner,
        // Keep legacy keys in sync for older clients / home_old
        convsGraph: displayOverview,
        analyticsIndicators: displayOverview,
        connectWhatsApp: displayConnectWhatsApp,
        createChatbot: displayCreateChatbot,
        knowledgeBase: displayKnowledgeBase,
        inviteTeammate: displayInviteTeammate,
        customizeWidget: displayCustomizeWidget,
        newsFeed: displayNewsFeed,
        analyticsIframe: displayAnalyticsIframe,
      }
    }
    // JSON.stringify()
    this.logger.log('[PROJECT-SERV] -  UPDATE PRJCT WITH DASHLET PREFERENCES - BODY', body);
    const update$ = this._httpclient
      .patch(url, body, httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE DASHLETS PREFERENCES - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE DASHLETS PREFERENCES - Error:', error);
      }
    );

    return update$;
  }



  // -------------------------------------
  // ./ New home service
  // -------------------------------------


  // -------------------------------------
  // UPDATE SUBSCRIPTION !! Used for test
  // -------------------------------------
  public updatesubscription(price) {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.SERVER_BASE_PATH + 'modules/payments/stripe/updatesubscription';
    this.logger.log('[PROJECT-SERV] UPDATE SUBSCRIPTION PUT URL ', url);

    const body = { 'projectid': this.projectID, 'userid': this.user._id, price: price };
    this.logger.log('[PROJECT-SERV] UPDATE SUBSCRIPTION PUT  BODY ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(this.projectID);
        this.logger.log('[PROJECT-SERV] - UPDATE SUBSCRIPTION - Cleared cache for project:', this.projectID);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - UPDATE SUBSCRIPTION - Error:', error);
      }
    );

    return update$;
  }

  // ----------------------------------------------------------------
  // Not used service
  // ----------------------------------------------------------------

  // -----------------------------------
  //  GET SUBSCRIPTION by ID !! Not used
  // -----------------------------------
  public getSubscriptionById(subscriptionId: string): Observable<[any]> {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const url = this.SERVER_BASE_PATH + 'modules/payments/stripe/stripesubs/' + subscriptionId;
    this.logger.log('[PROJECT-SERV] - GET SUBSCRIPTION BY ID - ID', subscriptionId);
    this.logger.log('[PROJECT-SERV] - GET SUBSCRIPTION BY ID - URL', url);


    return this._httpclient
      .get<[any]>(url, httpOptions)
  }

  // -----------------------------------
  //  GET STRIPE SESSION by SESSION ID 
  // -----------------------------------
  public getStripeSessionById(sessionid: string): Observable<[any]> {
    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      }),
      // responseType: 'text' as 'json'
    };

    const url = this.SERVER_BASE_PATH + 'modules/payments/stripe/checkoutSession/' + sessionid;
    // const url = 'https://c1a0-79-8-190-172.eu.ngrok.io/modules/payments/stripe/checkoutSession/' + sessionid;
    // this.logger.log('[PROJECT-SERV] - GET STRIPE SESSION BY ID - ID', sessionid);
    // this.logger.log('[PROJECT-SERV] - GET STRIPE SESSION BY ID - URL', url);


    return this._httpclient
      .get<[any]>(url, httpOptions)
  }

  // ----------------------------------------------------------------------
  // !!! NOT USED -  DOWNGRADE PLAN - todo from put to patch & TODO SERVICE
  // ----------------------------------------------------------------------
  public downgradePlanToFree(projectid: string) {
    const url = this.PROJECTS_URL + projectid + '/downgradeplan';
    this.logger.log('[PROJECT-SERV] DOWNGRADE PLAN TO FREE  - URL ', url);

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };

    const body = { 'profile.type': 'free', 'profile.name': 'free' };
    this.logger.log('[PROJECT-SERV] - DOWNGRADE PLAN TO FREE - body ', body);

    const update$ = this._httpclient
      .put(url, JSON.stringify(body), httpOptions);

    // Dopo l'update, pulisci la cache del progetto
    update$.subscribe(
      () => {
        this.projectCacheService.clearProjectCache(projectid);
        this.logger.log('[PROJECT-SERV] - DOWNGRADE PLAN TO FREE - Cleared cache for project:', projectid);
      },
      (error) => {
        this.logger.error('[PROJECT-SERV] - DOWNGRADE PLAN TO FREE - Error:', error);
      }
    );

    return update$;
  }

  // --------------------------------
  //  GET CUSTOMER by ID !! Not used   
  // --------------------------------
  public getCustomerById(customerId: string): Observable<[any]> {
    const url = this.SERVER_BASE_PATH + 'modules/payments/stripe/customers/' + customerId;
    // const url =  'https://cabd-151-35-162-143.ngrok.io/modules/payments/stripe/customers/' + customerId;
    this.logger.log('[PROJECT-SERV] - GET CUSTOMER BY ID - ID', customerId);
    this.logger.log('[PROJECT-SERV] - GET CUSTOMER BY ID - URL', url);

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': this.TOKEN
      })
    };
    return this._httpclient
      .get<[any]>(url, httpOptions)
  }

  // --------------------------------
  //  APPSUMO TEST 
  // --------------------------------
  public activateAppSumoTier() {

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',

      })
    };

    const url = "https://tiledesk-sumo.tiledesk.repl.co/notification";

    const body = "action=activate&plan_id=tiledesk_tier1&uuid=65b9528a-702d-4326-9b23-3e0c37ce4553&activation_email=padokes502@lieboe.com&invoice_item_uuid=01ae3d93-ec5f-44a8-b4b9-093cbd662164"

    return this._httpclient
      .post(url, body, httpOptions)
  }

  public updateAppSumoTier() {

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',

      })
    };

    const url = "https://tiledesk-sumo.tiledesk.repl.co/notification";

    const body = "action=enhance_tier&plan_id=tiledesk_tier2&uuid=65b9528a-702d-4326-9b23-3e0c37ce4553&activation_email=padokes502@lieboe.com"

    return this._httpclient
      .post(url, body, httpOptions)
  }

  public downgradeAppSumoTier() {

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',

      })
    };

    const url = "https://tiledesk-sumo.tiledesk.repl.co/notification";

    const body = "action=reduce_tier&plan_id=tiledesk_tier1&uuid=65b9528a-702d-4326-9b23-3e0c37ce4553&activation_email=padokes502@lieboe.com"

    return this._httpclient
      .post(url, body, httpOptions)
  }

  refundAppSumoTier() {

    const httpOptions = {
      headers: new HttpHeaders({
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',

      })
    };

    const url = "https://tiledesk-sumo.tiledesk.repl.co/notification";

    const body = "action=refund&plan_id=yourproduct_tier1&uuid=65b9528a-702d-4326-9b23-3e0c37ce4553&activation_email=padokes502@lieboe.com&invoice_item_uuid=01ae3d93-ec5f-44a8-b4b9-093cbd662164"

    return this._httpclient
      .post(url, body, httpOptions)

  }



}
