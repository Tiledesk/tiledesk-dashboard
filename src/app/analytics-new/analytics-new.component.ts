import { Component, OnDestroy, OnInit, ViewChild, ElementRef } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from 'app/core/auth.service';
import { AnalyticsEmbedService } from 'app/services/analytics-embed.service';
import { AppConfigService } from 'app/services/app-config.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { Subscription } from 'rxjs';
import { resolveProjectTimezone as resolveProjectTimezoneFromHours } from 'app/utils/project-timezone.util';

@Component({
  selector: 'appdashboard-analytics-new',
  templateUrl: './analytics-new.component.html',
  styleUrls: ['./analytics-new.component.scss']
})
export class AnalyticsNewComponent implements OnInit, OnDestroy {
  @ViewChild('analyticsIframe') analyticsIframeRef?: ElementRef<HTMLIFrameElement>;

  embedUrl: SafeResourceUrl | null = null;
  loading = true;
  configError = false;
  tokenError = false;

  private refreshTimer?: ReturnType<typeof setTimeout>;
  private userSub?: Subscription;
  private routeSub?: Subscription;
  private projectSub?: Subscription;
  private projectId: string | null = null;
  private tiledeskJwt: string | null = null;
  private postMessageTargetOrigin = '*';
  private embedRequestStarted = false;
  private keycloakUrl = '';

  constructor(
    private sanitizer: DomSanitizer,
    private embedService: AnalyticsEmbedService,
    private route: ActivatedRoute,
    private router: Router,
    private auth: AuthService,
    private appConfigService: AppConfigService,
    private logger: LoggerService
  ) {}

  ngOnInit(): void {
    this.setPostMessageTargetFromConfig();
    this.projectId = this.resolveProjectIdFromRoute();
    console.log('[AnalyticsNew] projectId' , this.projectId)
    if (!this.projectId) {
      this.logger.error('[AnalyticsNew] Missing projectid in route');
      this.loading = false;
      this.configError = true;
      return;
    }

    this.userSub = this.auth.user_bs.subscribe((user) => {
      if (!user) {
        return;
      }
      this.tiledeskJwt = user.token ?? null;
      if (!this.tiledeskJwt) {
        this.loading = false;
        this.tokenError = true;
        return;
      }
      this.tokenError = false;
      if (!this.embedRequestStarted || this.embedService.keycloakSession) {
        this.embedRequestStarted = true;
        this.fetchTokenAndSetUrl();
      }
    });

    window.addEventListener('message', this.handleMessage);

    if (this.embedService.keycloakSession) {
      // Another project on the same route keeps this component: load the iframe for the new project.
      this.routeSub = this.route.paramMap.subscribe(() => {
        const projectId = this.resolveProjectIdFromRoute();
        if (projectId && projectId !== this.projectId) {
          this.projectId = projectId;
          this.fetchTokenAndSetUrl();
        }
      });
      // The route can move before the project does (or the project is never published again, e.g. Back to a
      // previous project): the URL is built at once from the best known timezone, and corrected here once
      // project_bs holds the route's project. An unchanged URL does not reload the iframe.
      this.projectSub = this.auth.project_bs.subscribe(() => {
        if (this.embedRequestStarted && this.routeProject()) {
          this.fetchTokenAndSetUrl();
        }
      });
    }
  }

  private resolveProjectIdFromRoute(): string | null {
    let r: ActivatedRoute | null = this.route;
    while (r) {
      const id = r.snapshot.paramMap.get('projectid');
      if (id) {
        return id;
      }
      r = r.parent;
    }
    return null;
  }

  ngOnDestroy(): void {
    window.removeEventListener('message', this.handleMessage);
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.userSub?.unsubscribe();
    this.routeSub?.unsubscribe();
    this.projectSub?.unsubscribe();
  }

  private setPostMessageTargetFromConfig(): void {
    this.postMessageTargetOrigin = this.embedService.getEmbedPostMessageTargetOrigin();
  }

  onAnalyticsIframeLoad(): void {
    // Spinner covers token fetch + iframe boot; clear only when embed has loaded.
    this.loading = false;
    this.flushPendingKbChartClickToIframe();
  }

  goToLegacyAnalytics(): void {
    if (!this.projectId) {
      return;
    }
    this.router.navigate(['/project', this.projectId, 'analytics-legacy']);
  }

  private flushPendingKbChartClickToIframe(): void {
    const pending = this.embedService.consumePendingKbChartClick();
    if (!pending) {
      return;
    }
    this.postMessageToEmbed(pending);
  }

  private postMessageToEmbed(data: object): void {
    const iframe = this.analyticsIframeRef?.nativeElement;
    iframe?.contentWindow?.postMessage(data, this.postMessageTargetOrigin);
    console.log('[AnalyticsNew] postMessage to embed', data);
  }

  private getEmbedBase(): string {
    const c = this.appConfigService.getConfig();
    const base = c?.analyticsEmbedBase as string | undefined;
    console.log('[AnalyticsNew] EmbedBase ', base);
    return typeof base === 'string' ? base.replace(/\/?$/, '/') : '';
  }

  /**
   * Project IANA timezone from Operating Hours (`tzname`), fallback browser TZ.
   * Same source as project Hours settings / History.
   */
  private resolveProjectTimezone(): string {
    return resolveProjectTimezoneFromHours(this.auth.project_bs.getValue());
  }

  /** The current project when it is the route's one; null while it is still the previous project (or none). */
  private routeProject(): any | null {
    const project: any = this.auth.project_bs.getValue();
    return this.isRouteProject(project) ? project : null;
  }

  private isRouteProject(project: any): boolean {
    const id = project?._id ?? project?.id_project?._id ?? project?.id_project;
    return !!id && id === this.projectId;
  }

  /** The project JSON the dashboard stores per project id, when it names the route's project. */
  private storedRouteProject(): any | null {
    try {
      const stored = this.projectId ? JSON.parse(localStorage.getItem(this.projectId) || 'null') : null;
      return this.isRouteProject(stored) ? stored : null;
    } catch {
      return null;
    }
  }

  /**
   * The route's project timezone: from project_bs when it holds that project, else from the stored project JSON,
   * else the browser's. Never from another project.
   */
  private routeProjectTimezone(): string {
    return resolveProjectTimezoneFromHours(this.routeProject() ?? this.storedRouteProject());
  }

  private fetchTokenAndSetUrl(): void {
    const apiBase = this.appConfigService.getConfig()?.analyticsApiBase as string | undefined;
    const embedBase = this.getEmbedBase();
    if (!apiBase || !embedBase) {
      this.loading = false;
      this.configError = true;
      this.logger.error('[AnalyticsNew] analyticsApiBase or analyticsEmbedBase missing in config');
      return;
    }

    if (!this.projectId || !this.tiledeskJwt) {
      this.loading = false;
      return;
    }

    if (this.embedService.keycloakSession) {
      this.showKeycloakEmbed();
      return;
    }

    this.loading = true;
    this.tokenError = false;
    this.embedService.getEmbedToken(this.projectId, this.tiledeskJwt).subscribe({
      next: (resp) => {
        console.log('[AnalyticsNew] resp ', resp);
        const sep = embedBase.includes('?') ? '&' : '?';
        const timezone = this.resolveProjectTimezone();
        const url =
          `${embedBase}${sep}token=${encodeURIComponent(resp.token)}` +
          `&timezone=${encodeURIComponent(timezone)}`;
        // Keep loading=true until iframe (load); only set URL so the embed can start.
        this.embedUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
        console.log('[AnalyticsNew] embedUrl ',  this.embedUrl);
        if (this.refreshTimer) {
          clearTimeout(this.refreshTimer);
        }
        const refreshInMs = Math.max((resp.expires_in - 300) * 1000, 60_000);
        this.refreshTimer = setTimeout(() => this.sendRefreshedToken(), refreshInMs);
      },
      error: (err) => {
        this.logger.error('[AnalyticsNew] embed token error', err);
        this.loading = false;
        this.tokenError = true;
      }
    });
  }

  /**
   * Keycloak session: the iframe signs itself in, this page only loads it. An unchanged URL keeps the same source object
   * (a new one would reload the iframe).
   */
  private showKeycloakEmbed(): void {
    const url = this.embedService.keycloakEmbedUrl(this.projectId, undefined, this.routeProjectTimezone());
    if (!url) {
      this.embedUrl = null;
      this.loading = false;
      this.configError = !this.embedService.embedOrigin();
      this.tokenError = !this.configError;
      this.logger.error('[AnalyticsNew] analytics iframe not loaded: no usable analyticsEmbedBase or no identity');
      return;
    }
    this.configError = false;
    this.tokenError = false;
    if (this.embedUrl && url === this.keycloakUrl) {
      return;
    }
    this.keycloakUrl = url;
    this.loading = true;
    this.embedUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }

  private sendRefreshedToken(): void {
    if (!this.projectId || !this.tiledeskJwt) {
      return;
    }
    this.embedService.getEmbedToken(this.projectId, this.tiledeskJwt).subscribe({
      next: (resp) => {
        const iframe = this.analyticsIframeRef?.nativeElement;
        iframe?.contentWindow?.postMessage(
          // projectId too: the analytics web requires it in keycloak and uses it in legacy/dual.
          { type: 'ANALYTICS_TOKEN', token: resp.token, projectId: this.projectId },
          this.postMessageTargetOrigin
        );
        if (this.refreshTimer) {
          clearTimeout(this.refreshTimer);
        }
        const refreshInMs = Math.max((resp.expires_in - 300) * 1000, 60_000);
        this.refreshTimer = setTimeout(() => this.sendRefreshedToken(), refreshInMs);
      },
      error: (err) => this.logger.error('[AnalyticsNew] token refresh failed', err)
    });
  }

  private handleMessage = (event: MessageEvent): void => {
    // Legacy only: in a Keycloak session the iframe refreshes its own token.
    if (event.data?.type === 'ANALYTICS_TOKEN_REFRESH_NEEDED' && !this.embedService.keycloakSession) {
      this.sendRefreshedToken();
    }
  };
}
