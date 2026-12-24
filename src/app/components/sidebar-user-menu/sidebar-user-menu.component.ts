import { Component, HostListener } from '@angular/core';
import { SidebarUserDetailsComponent } from '../sidebar-user-details/sidebar-user-details.component';
import { INFO_MENU_ITEMS } from 'app/support/support-utils';

@Component({
  selector: 'appdashboard-sidebar-user-menu',
  templateUrl: './sidebar-user-menu.component.html',
  styleUrls: ['./sidebar-user-menu.component.scss'],
})
export class SidebarUserMenuComponent extends SidebarUserDetailsComponent {

  private readonly brand = this.brandService.getBrand();

  companyName: string = this.brand['COMPANY_NAME'];
  currentYear: number = new Date().getFullYear();

  // Sezione "Centro di assistenza" (true) o "Info" white-label (false)
  isVisibleSupportMenu: boolean = this.brand['SUPPORT_MENU'];
  HELP_MENU_ITEMS = INFO_MENU_ITEMS.filter(item => item.status === 'active');

  // Link legali (mostrati solo quando isVisibleSupportMenu === true)
  display_terms_and_conditions_link: boolean = this.brand['signup_page']?.display_terms_and_conditions_link;
  terms_and_conditions_url: string = this.brand['terms_and_conditions_url'];
  display_dpa: boolean = this.brand['display_dpa_link'];
  dpa_url: string = this.brand['dpa_url'];
  privacy_policy_url: string = this.brand['privacy_policy_url'];
  privacy_policy_link_text: string = this.brand['privacy_policy_link_text'];

  helpPopoverOpen: boolean = false;
  helpPopoverPosition = { top: 0, left: 0, arrowTop: 18 };

  toggleHelpPopover(event: MouseEvent) {
    event.stopPropagation();
    if (this.helpPopoverOpen) {
      this.helpPopoverOpen = false;
      return;
    }
    const triggerEl = event.currentTarget as HTMLElement;
    const rect = triggerEl.getBoundingClientRect();
    this.helpPopoverPosition = {
      top: rect.top,
      left: rect.right + 12,
      arrowTop: rect.height / 2,
    };
    this.helpPopoverOpen = true;

    // The user menu is anchored at the bottom now: keep the side popover inside the viewport.
    requestAnimationFrame(() => {
      if (!this.helpPopoverOpen) {
        return;
      }
      const popover = document.querySelector('.sum-help-popover') as HTMLElement;
      if (!popover) {
        return;
      }
      const popoverRect = popover.getBoundingClientRect();
      const maxTop = Math.max(8, window.innerHeight - popoverRect.height - 8);
      const top = Math.min(Math.max(8, this.helpPopoverPosition.top), maxTop);
      if (top !== this.helpPopoverPosition.top) {
        // Keep the arrow aligned with the trigger after shifting the popover.
        const triggerCenter = rect.top + rect.height / 2 - top;
        const arrowTop = Math.min(Math.max(18, triggerCenter), popoverRect.height - 18);
        this.helpPopoverPosition = { ...this.helpPopoverPosition, top, arrowTop };
      }
    });
  }

  @HostListener('document:click')
  onDocumentClick() {
    if (this.helpPopoverOpen) {
      this.helpPopoverOpen = false;
    }
  }

  closeHelpPopover() {
    this.helpPopoverOpen = false;
  }

  override closeUserDetailSidePanel() {
    this.helpPopoverOpen = false;
    super.closeUserDetailSidePanel();
  }

  onHelpItemClick(item: { key: string, src?: string }) {
    this.closeUserDetailSidePanel();
    if (item.key === 'SUPPORT') {
      this.router.navigate(['/project/' + this.projectId + '/support']);
    } else if (item.src) {
      window.open(item.src, '_blank');
    }
  }
}
