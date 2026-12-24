import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, throwError } from 'rxjs';
import { TestScheduler } from 'rxjs/testing';
import { KnowledgeBaseService } from 'app/services/knowledge-base.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { silentLogger } from 'app/testing/service-mocks.testing';
import { HomeKbAnalyticsComponent } from './home-kb-analytics.component';

/** Marble tests of the load pipeline: namespaces, then both periods in parallel. The template is not rendered. */
describe('HomeKbAnalyticsComponent loading', () => {
  let scheduler: TestScheduler;
  let namespaces: Observable<any>[];
  let charts: Record<string, Observable<any>>;
  let component: HomeKbAnalyticsComponent;

  beforeEach(() => {
    scheduler = new TestScheduler((actual, expected) => expect(actual).toEqual(expected));
    TestBed.configureTestingModule({
      declarations: [HomeKbAnalyticsComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: LoggerService, useValue: silentLogger },
        {
          provide: KnowledgeBaseService, useValue: {
            getAllNamespaces: () => namespaces.shift(),
            getAnwseredUnansweredQuestionsForCharts: (from: string) => charts[from],
            getLast10DaysChartRange: () => ({ from: 'current', to: 't' }),
            getPrevious10DaysChartRange: () => ({ from: 'previous', to: 't' }),
            getProjectTimezone: () => 'UTC',
          },
        },
      ],
    });
    component = TestBed.createComponent(HomeKbAnalyticsComponent).componentInstance;
    component.PERMISSION_TO_VIEW_KB = true;
    component.project = { _id: 'p1' };
  });

  const NS = { n: [{ id: 'k1' }] };

  it('requests both periods together after the namespaces and ends loading when both are done', () => {
    scheduler.run(({ cold, expectObservable, expectSubscriptions, flush }) => {
      const current = cold('---(c|)', { c: null }), previous = cold('-----(p|)', { p: null });
      namespaces = [cold('--(n|)', NS)];
      charts = { current, previous };
      const loading: [number, boolean][] = [];
      component.ngOnInit();
      cold('------x-x').subscribe(() => loading.push([scheduler.now(), component.loading]));
      expectSubscriptions(current.subscriptions).toBe('--^--!');
      expectSubscriptions(previous.subscriptions).toBe('--^----!');
      flush();
      expect(loading).toEqual([[6, true], [8, false]]);
    });
  });

  it('one period failing does not prevent the other from ending the load', () => {
    scheduler.run(({ cold, flush }) => {
      namespaces = [cold('-(n|)', NS)];
      charts = { current: cold('--(c|)', { c: null }), previous: cold('-#') };
      component.ngOnInit();
      flush();
      expect(component.loading).toBe(false);
      expect(component.hasData).toBe(false);
    });
  });

  it('a namespaces error ends the load without asking for charts', () => {
    namespaces = [throwError({ status: 500 })];
    charts = {};
    component.ngOnInit();
    expect(component.loading).toBe(false);
  });

  it('a slower answer for the previous project does not end the load of the new one', () => {
    scheduler.run(({ cold, flush }) => {
      namespaces = [cold('---(n|)', { n: [] }), cold('------(n|)', { n: [] })];
      const states: boolean[] = [];
      component.ngOnInit();
      component.project = { _id: 'p2' };
      component.ngOnChanges({ project: { firstChange: false } } as any);
      cold('----x--x').subscribe(() => states.push(component.loading));
      flush();
      expect(states).toEqual([true, false]);
    });
  });

  it('destroying while the namespaces load cancels them', () => {
    scheduler.run(({ cold, expectSubscriptions }) => {
      const ns = cold('-----(n|)', NS);
      namespaces = [ns];
      component.ngOnInit();
      cold('--x').subscribe(() => component.ngOnDestroy());
      expectSubscriptions(ns.subscriptions).toBe('^-!');
    });
  });

  // BUG-06 (fixed), it was: takeUntil comes before switchMap, so the inner requests outlive the component
  // (same pattern in home-flow and home-pickup-flow).
  it('BUG-06 destroying while the charts load cancels them', () => {
    scheduler.run(({ cold, expectSubscriptions }) => {
      const chart = cold('-----(c|)', { c: null });
      namespaces = [cold('-(n|)', NS)];
      charts = { current: chart, previous: chart };
      component.ngOnInit();
      cold('---x').subscribe(() => component.ngOnDestroy());
      expectSubscriptions(chart.subscriptions).toBe(['-^-!', '-^-!']);
    });
  });
});
