import { Component, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, IsActiveMatchOptions, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { NavigationService } from 'app/services/navigation.service';
import { ProjectPlanService } from 'app/services/project-plan.service';
import { RoleService } from 'app/services/role.service';
import { CreditsStore } from './credits-store.service';

/**
 * Credits section: header, notices and tabs, with the pages (overview, AI models, history, prices) as children.
 * The styles are not encapsulated so that the pages share them (every class starts with credits-).
 */
@Component({
  selector: 'appdashboard-credits',
  templateUrl: './credits.component.html',
  styleUrls: ['./credits.component.scss'],
  encapsulation: ViewEncapsulation.None,
  providers: [CreditsStore]
})
export class CreditsComponent implements OnInit, OnDestroy {

  readonly tabs = [
    { page: '', label: 'Credits.Tabs.Overview' },
    { page: 'models', label: 'Credits.Tabs.Models' },
    { page: 'history', label: 'Credits.Tabs.History' },
    { page: 'prices', label: 'Credits.Tabs.Prices' }
  ];

  // the overview is active only on its own path, with or without the checkout outcome
  readonly tabMatch: IsActiveMatchOptions = { paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' };

  checkoutOutcome: 'success' | 'cancel' | null = null;

  /** name of the plan from the project profile (Pro, Custom, ...), as it is */
  profileName: string | null = null;

  /** true for a moment after a manual refresh: the sync icon turns once */
  syncSpinning = false;

  private unsubscribe$ = new Subject<void>();

  /**
   * The credits were reached from another page of the dashboard (not a direct link, a bookmark or a reload):
   * only then there is a page to go back to.
   */
  private readonly hasPreviousPage: boolean;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private location: Location,
    private projectPlanService: ProjectPlanService,
    private navSvc: NavigationService,
    private roleService: RoleService,
    public store: CreditsStore
  ) {
    // read here: the navigation that creates the component is still the current one
    this.hasPreviousPage = !!this.router.getCurrentNavigation()?.previousNavigation;
  }

  /** Back arrow of the navbar: back to the page the credits were opened from, or to the project home when there is none */
  goBack() {
    if (this.hasPreviousPage) {
      this.location.back();
    } else {
      this.router.navigate(['/project', this.store.projectId, 'home']);
    }
  }

  /**
   * True during the trial and after it has ended: the profile is still the generic free one (Sandbox),
   * so the plan name is always "Prova" / "Trial".
   */
  get isTrial(): boolean {
    const status = this.store.summary?.billing?.status;
    return status === 'trial' || status === 'trial_ended';
  }

  ngOnInit() {
    // agents and the custom roles without the permission of the credits chip go to the "unauthorized" page
    this.roleService.checkRoleForCurrentProject('credits');
    // back arrow of the navbar
    this.navSvc.onBack().pipe(takeUntil(this.unsubscribe$)).subscribe(() => this.goBack());
    this.projectPlanService.projectPlan$.pipe(takeUntil(this.unsubscribe$)).subscribe((projectPlan) => {
      this.profileName = projectPlan?.profile_name || null;
    });
    this.route.paramMap.pipe(takeUntil(this.unsubscribe$)).subscribe((params) => {
      this.store.setProject(params.get('projectid'));
    });
    this.route.queryParamMap.pipe(takeUntil(this.unsubscribe$)).subscribe((params) => {
      const outcome = params.get('credits_checkout');
      this.checkoutOutcome = outcome === 'success' || outcome === 'cancel' ? outcome : null;
    });
  }

  /** Manual refresh from the button: reloads the credits and turns the sync icon once */
  refreshNow() {
    this.syncSpinning = true;
    this.store.load();
    setTimeout(() => this.syncSpinning = false, 800);
  }

  ngOnDestroy() {
    this.unsubscribe$.next();
    this.unsubscribe$.complete();
  }
}
