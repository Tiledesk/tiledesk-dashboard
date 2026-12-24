import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Location } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from 'app/core/auth.service';
import { AppConfigService } from 'app/services/app-config.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { ProjectService } from 'app/services/project.service';
import { LocalDbService } from 'app/services/users-local-db.service';
import {
  AppSsoRequest, appSsoRoute, clearPendingAppSso, readAppSsoRequest, readPendingAppSso, returnWithCode,
  returnWithError, savePendingAppSso, SSO_APPS
} from 'app/utils/app-sso.util';

/** Where the login and the signup send the user after access (SigninComponent, SignupComponent). */
const WANNAGO_KEY = 'wannago';

interface ProjectChoice {
  id: string;
  name: string;
}

/**
 * `/#/sso/<app>`: single sign-on for the Tiledesk apps on their own domain (today Calendo), see app-sso.util.
 *
 * No AuthGuard on purpose, as `/build`: the request is saved before going to the login, and `wannago` (without a
 * query) brings the person back here. Then, signed in: the project the app asked for, or one picked here, and the
 * app's server gives a single-use code for it; the person goes back to the app with it. The Tiledesk token goes only
 * to that server, on this host.
 */
@Component({
  selector: 'appdashboard-sso-app',
  templateUrl: './sso-app.component.html',
  styleUrls: ['./sso-app.component.scss']
})
export class SsoAppComponent implements OnInit {

  appName = '';
  /** Shown when the person must pick the project. */
  projects: ProjectChoice[] | null = null;
  /** Shown instead of everything else: the request cannot go on from here. */
  error: string | null = null;
  sending = false;

  private request: AppSsoRequest | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly location: Location,
    private readonly http: HttpClient,
    private readonly auth: AuthService,
    private readonly projectService: ProjectService,
    private readonly localDbService: LocalDbService,
    private readonly appConfigService: AppConfigService,
    private readonly logger: LoggerService
  ) { }

  ngOnInit(): void {
    const app = this.route.snapshot.paramMap.get('app') || '';
    if (!SSO_APPS[app]) {
      this.error = 'SsoApp.UnknownApp';
      return;
    }
    this.appName = SSO_APPS[app].name;

    // A fresh request from the app wins over a saved one; either way the address loses the query.
    const fromQuery = readAppSsoRequest(app, this.route.snapshot.queryParams);
    if (fromQuery) {
      savePendingAppSso(fromQuery);
    }
    this.request = fromQuery || readPendingAppSso(app);
    this.location.replaceState(appSsoRoute(app));
    if (!this.request) {
      this.error = 'SsoApp.MissingRequest';
      return;
    }

    const user = this.loggedUser();
    if (!user?.token) {
      this.logger.log('[SSO-APP] not logged in: to the login, then back here');
      this.localDbService.setInStorage(WANNAGO_KEY, appSsoRoute(app));
      this.router.navigate(['/login'], { replaceUrl: true });
      return;
    }
    // Back from the login: left there, `wannago` would bring every later login to this page.
    if (this.localDbService.getFromStorage(WANNAGO_KEY) === appSsoRoute(app)) {
      this.localDbService.removeFromStorage(WANNAGO_KEY);
    }

    if (this.request.progetto) {
      this.issue(this.request.progetto);
    } else {
      this.loadProjects();
    }
  }

  /** The person picked a project in the list. */
  choose(project: ProjectChoice): void {
    if (!this.sending) {
      this.issue(project.id);
    }
  }

  /**
   * The person does not want to go on: the request is dropped and the dashboard opens. No way back to the app from
   * here: its return page is checked by the app's server only when a code is asked.
   */
  cancel(): void {
    clearPendingAppSso();
    this.router.navigate(['/projects'], { replaceUrl: true });
  }

  private loadProjects(): void {
    this.projectService._getProjects().subscribe({
      next: (rows: any[]) => {
        const projects = (rows || [])
          .filter((r) => r?.id_project?._id && ['owner', 'admin', 'supervisor', 'agent'].includes(r.role))
          .map((r) => ({ id: String(r.id_project._id), name: String(r.id_project.name || r.id_project._id) }));
        if (projects.length === 1) {
          this.issue(projects[0].id);
        } else if (projects.length === 0) {
          this.error = 'SsoApp.NoProjects';
        } else {
          this.projects = projects;
        }
      },
      error: (err) => {
        this.logger.error('[SSO-APP] projects', err);
        this.error = 'SsoApp.Unavailable';
      }
    });
  }

  private issue(projectId: string): void {
    const request = this.request!;
    const user = this.loggedUser();
    this.sending = true;
    const headers = new HttpHeaders({ 'Content-Type': 'application/json', Authorization: user.token });
    const body = { project_id: projectId, code_challenge: request.challenge, return_to: request.returnTo };
    this.http.post<{ code: string; return_to: string }>(this.endpoint(request.app), body, { headers }).subscribe({
      next: (r) => {
        clearPendingAppSso();
        // replace: the back button must not come back here and ask again.
        window.location.replace(returnWithCode(r.return_to, r.code, request.state));
      },
      error: (err: HttpErrorResponse) => {
        this.sending = false;
        const back: string | undefined = err.error?.return_to;
        this.logger.error('[SSO-APP] code refused', err.status);
        if (back) {
          // Only a return page the app's server has checked.
          clearPendingAppSso();
          const kind = err.status === 403 ? 'non_membro' : 'non_disponibile';
          window.location.replace(returnWithError(back, kind, request.state));
        } else {
          this.error = err.status === 400 ? 'SsoApp.InvalidRequest' : 'SsoApp.Unavailable';
        }
      }
    });
  }

  /** The app's server on this host; `<app>SsoUrl` in the dashboard config replaces it (local development). */
  private endpoint(app: string): string {
    const override = this.appConfigService.getConfig()?.[`${app}SsoUrl`];
    return typeof override === 'string' && override ? override : SSO_APPS[app].endpoint(window.location.origin);
  }

  /** The logged user, as the AuthService publishes it or as it stays in storage after a reload. */
  private loggedUser(): any {
    const published = this.auth.user_bs?.value;
    if (published) {
      return published;
    }
    try {
      const stored = localStorage.getItem('user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  }
}
