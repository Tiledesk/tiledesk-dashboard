import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { PLAN_NAME } from 'app/utils/util';
import { UsersService } from 'app/services/users.service';
import { ProjectPlanService } from '../services/project-plan.service';
import { authStub, coreProviders } from '../testing/service-mocks.testing';
import { ProjectProfileGuard } from './project-profile.guard';

describe('ProjectProfileGuard', () => {
  let guard: ProjectProfileGuard;
  let router: { navigateByUrl: jasmine.Spy };
  let project: any;

  beforeEach(() => {
    router = { navigateByUrl: jasmine.createSpy('navigateByUrl') };
    TestBed.configureTestingModule({
      providers: [
        ProjectProfileGuard,
        ...coreProviders(authStub()),
        { provide: Router, useValue: router },
        { provide: Location, useValue: {} },
        { provide: UsersService, useValue: {} },
        { provide: ProjectPlanService, useValue: { _getProjectById: () => Promise.resolve(project) } },
      ],
    });
    guard = TestBed.inject(ProjectProfileGuard);
  });

  const free = (name: string, trialExpired: boolean) => ({ profile: { type: 'free', name }, trialExpired });
  const paid = (name: string, isActiveSubscription = true) => ({ profile: { type: 'payment', name }, isActiveSubscription });
  const activate = (p: any, page: string) => {
    project = p;
    return guard.canActivate({ params: { projectid: 'p1' } } as any, { url: '/project/p1/' + page } as any);
  };

  const cases: [string, any, string, boolean][] = [
    ['trial running', free('Sandbox', false), 'analytics', true],
    ['trial expired', free('Sandbox', true), 'analytics', false],
    ['trial running, activities need Plus or Custom', free('Sandbox', false), 'activities', false],
    ['Starter without analytics', paid(PLAN_NAME.D), 'analytics', false],
    ['Starter without groups', paid(PLAN_NAME.D), 'groups', false],
    ['Starter with contacts', paid(PLAN_NAME.D), 'contacts', true],
    ['Pro with analytics', paid(PLAN_NAME.E), 'analytics', true],
    ['Pro without activities', paid(PLAN_NAME.E), 'activities', false],
    ['Business without email', paid(PLAN_NAME.EE), 'email', false],
    ['Custom with activities', paid(PLAN_NAME.F), 'activities', true],
    ['Custom with email', paid(PLAN_NAME.F), 'email', true],
    ['Custom with expired subscription', paid(PLAN_NAME.F, false), 'activities', false],
  ];
  cases.forEach(([name, p, page, allowed]) => {
    it(`${name}: ${page} ${allowed ? 'allowed' : 'goes to the demo page'}`, async () => {
      expect(await activate(p, page)).toBe(allowed);
      if (allowed) {
        expect(router.navigateByUrl).not.toHaveBeenCalled();
      } else {
        expect(router.navigateByUrl.calls.allArgs()).toEqual([[`/project/p1/${page}-demo`]]);
      }
    });
  });

  it('both analytics variants go to the same demo page', async () => {
    await activate(free('Sandbox', true), 'analytics/new');
    await activate(free('Sandbox', true), 'analytics-legacy');
    expect(router.navigateByUrl.calls.allArgs()).toEqual([['/project/p1/analytics-demo'], ['/project/p1/analytics-demo']]);
  });

  // BUG-03 (fixed), it was: userIsAuthorized is an instance field that no branch resets.
  it('BUG-03 an unknown plan does not inherit the answer given to the previous project', async () => {
    expect(await activate(paid(PLAN_NAME.F), 'activities')).toBe(true);
    expect(await activate({ profile: { type: 'unknown', name: 'x' } }, 'activities')).toBe(false);
  });
});
