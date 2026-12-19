import { enableProdMode } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';
import { environment } from './environments/environment';
import { relayMs365PopupReturn } from './app/knowledge-bases/utils/ms365-popup-return';
import { relayCalendoGooglePopupReturn } from './app/calendar-settings/calendo-google-popup';
// https://stackoverflow.com/questions/41322566/angular-could-not-find-hammerjs
import 'hammerjs'; 

if (environment.production) {
  enableProdMode();
}

// Microsoft 365 sign-in popup (ms365_popup=1) or Calendo's Google Calendar consent popup (calendo_popup=1) coming back:
// relay the result and do not boot the app in it.
if (!relayMs365PopupReturn(window) && !relayCalendoGooglePopupReturn(window)) {
  platformBrowserDynamic().bootstrapModule(AppModule);
}
