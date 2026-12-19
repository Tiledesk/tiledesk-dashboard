import { enableProdMode } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';
import { environment } from './environments/environment';
import { relayCalendoGooglePopupReturn } from './app/calendar-settings/calendo-google-popup';
// https://stackoverflow.com/questions/41322566/angular-could-not-find-hammerjs
import 'hammerjs'; 

if (environment.production) {
  enableProdMode();
}

// Calendo's Google Calendar consent popup coming back (calendo_popup=1): relay the outcome, do not boot the app in it.
if (!relayCalendoGooglePopupReturn(window)) {
  platformBrowserDynamic().bootstrapModule(AppModule);
}
