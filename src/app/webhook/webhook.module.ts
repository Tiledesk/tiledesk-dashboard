import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Routes } from '@angular/router';
import { WebhookComponent } from './webhook.component';
import { TranslateModule } from '@ngx-translate/core';
import { SharedModule } from 'app/shared/shared.module';
import { FormsModule } from '@angular/forms';
import { WebhookAddEditComponent } from './webhook-add-edit/webhook-add-edit.component';
import { NgSelectModule } from '@ng-select/ng-select';
import { SettingsSidebarModule } from 'app/components/settings-sidebar/settings-sidebar.module';
import { UnauthorizedForSettingsModule } from 'app/auth/unauthorized-for-settings/unauthorized-for-settings.module';
import { MatTooltipModule } from '@angular/material/tooltip';

const routes: Routes = [
  { path: "", component: WebhookComponent},
];


@NgModule({
  declarations: [
    WebhookComponent,
    WebhookAddEditComponent
  ],
  imports: [
    RouterModule.forChild(routes),
    CommonModule,
    TranslateModule,
    SharedModule,
    FormsModule,
    NgSelectModule,
    SettingsSidebarModule,
    UnauthorizedForSettingsModule,
    MatTooltipModule
  ]
})
export class WebhookModule { }
