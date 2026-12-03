import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { switchMap, take } from 'rxjs/operators';
import { AuthService } from 'app/core/auth.service';
import { AppLaunchService } from 'app/services/app-launch.service';
import { LoggerService } from 'app/services/logger/logger.service';

@Component({
  selector: 'ext-integration',
  templateUrl: './ext-integration.component.html',
  styleUrls: ['./ext-integration.component.scss']
})
export class ExtIntegrationComponent implements OnInit, OnDestroy {

  @Input() id_project: string;
  @Input() renderUrl: string;
  @Input() launchApp: string;

  URL: any;
  showSpinner: Boolean = true;
  private urlSubscription: Subscription;

  constructor(
    private sanitizer: DomSanitizer,
    private auth: AuthService,
    private appLaunchService: AppLaunchService,
    private logger: LoggerService
  ) { }

  ngOnInit(): void {
    // console.log("Starting External App Integration");


  }

  ngOnChanges(): void {
    
    this.showSpinner = true;
    this.logger.log("id_project: ", this.id_project);
    this.logger.log("renderUlr: ", this.renderUrl);

    if (this.urlSubscription) {
      this.urlSubscription.unsubscribe();
    }
    this.urlSubscription = this.auth.user_bs.pipe(
      take(1),
      switchMap((user) => {
        if (!user) {
          throw new Error("Get user token failed");
        }
        return this.appLaunchService.iframeCredentials(this.id_project, this.launchApp, user.token);
      })
    ).subscribe((credentials) => {
      this.URL = this.sanitizer.bypassSecurityTrustResourceUrl(this.renderUrl + "?project_id=" + this.id_project + "&" + credentials);
      //this.getIframeHasLoaded();
    }, (err) => {
      this.logger.error("[EXT-INTEGRATION] unable to open the app: ", err && err.message);
      this.showSpinner = false;
    });
  }

  ngOnDestroy(): void {
    if (this.urlSubscription) {
      this.urlSubscription.unsubscribe();
    }
  }

  onIframeLoaded() {
    this.logger.log("onIframeLoaded")
    this.showSpinner = false;
  }

  // getIframeHasLoaded() {
  //   // console.log("[APP-STORE-INSTALL] -  getIframeHasLoaded ")
  //   var self = this;
  //   var iframe = document.getElementById('i_frame') as HTMLIFrameElement;
  //   this.logger.log('[APP-STORE-INSTALL] GET iframe ', iframe)
  //   if (iframe) {
  //     iframe.addEventListener("load", function () {
  //       self.logger.log("[APP-STORE-INSTALL] GET - Finish");
  //       self.showSpinner = false;
  //       iframe.style.display = 'block';
  //     });
  //   }
  // }

}
