import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

import { FooterComponent } from './footer/footer.component';
import { NavbarComponent } from './navbar/navbar.component';
import { SidebarComponent } from './sidebar/sidebar.component';
import { TranslateModule } from '@ngx-translate/core';
import { SmallSidebarComponent } from './small-sidebar/small-sidebar.component';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { OverlayModule } from '@angular/cdk/overlay';
import { SidebarUserDetailsComponent } from './sidebar-user-details/sidebar-user-details.component';
import { SidebarUserMenuComponent } from './sidebar-user-menu/sidebar-user-menu.component';
import {FormsModule} from '@angular/forms';
import { NgSelectModule } from '@ng-select/ng-select';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonModule } from '@angular/material/button';
import { MatRippleModule } from '@angular/material/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { MatInputModule } from '@angular/material/input';
import { MatSortModule } from '@angular/material/sort';
import { MomentModule } from 'ngx-moment';
import { AssistantModule } from '../assistant/assistant.module';
import { UnservedNotificationsComponent } from './unserved-notifications/unserved-notifications.component';
import { CreditsPipe } from 'app/credits/credits.pipe';


@NgModule({
  imports: [
    CommonModule,
    RouterModule,
    TranslateModule,
    MatTooltipModule,
    MatSlideToggleModule,
    MatMenuModule,
    MatButtonModule,
    MatRippleModule,
    MatIconModule,
    MatProgressBarModule,
    OverlayModule,
    FormsModule,
    NgSelectModule,
    MatCardModule,
    MatTableModule,
    MatSortModule,
    MatInputModule,
    MomentModule,
    CreditsPipe,
    AssistantModule,
  ],
  declarations: [
    FooterComponent,
    NavbarComponent,
    SidebarComponent,
    SmallSidebarComponent,
    SidebarUserDetailsComponent,
    SidebarUserMenuComponent,
    UnservedNotificationsComponent,
  ],
  exports: [
    FooterComponent,
    NavbarComponent,
    SidebarComponent,
    SidebarUserDetailsComponent,
    SidebarUserMenuComponent,
    SmallSidebarComponent,
    UnservedNotificationsComponent,
    TranslateModule,
    MatTooltipModule,
  ],
  providers: [

  ]
})
export class ComponentsModule { }
