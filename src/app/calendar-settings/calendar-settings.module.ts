import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { SettingsSidebarModule } from 'app/components/settings-sidebar/settings-sidebar.module';
import { SharedModule } from 'app/shared/shared.module';
import { CalendarSettingsComponent } from './calendar-settings.component';

const routes: Routes = [
  { path: '', component: CalendarSettingsComponent },
];

/** The «Calendario» section: Calendo's calendars, hours, visit types and Google Calendar link. */
@NgModule({
  declarations: [CalendarSettingsComponent],
  imports: [
    RouterModule.forChild(routes),
    CommonModule,
    FormsModule,
    TranslateModule,
    SettingsSidebarModule,
    SharedModule,
  ],
})
export class CalendarSettingsModule {}
