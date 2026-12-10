import { Component } from '@angular/core';
import { SidebarUserDetailsComponent } from '../sidebar-user-details/sidebar-user-details.component';

@Component({
  selector: 'appdashboard-sidebar-user-menu',
  templateUrl: './sidebar-user-menu.component.html',
  styleUrls: ['./sidebar-user-menu.component.scss'],
})
export class SidebarUserMenuComponent extends SidebarUserDetailsComponent {}
