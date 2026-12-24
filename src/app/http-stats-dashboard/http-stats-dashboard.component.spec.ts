import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, discardPeriodicTasks, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { HttpStatsService } from 'app/services/http-stats.service';

import { HttpStatsDashboardComponent } from './http-stats-dashboard.component';

describe('HttpStatsDashboardComponent', () => {
  let component: HttpStatsDashboardComponent;
  let fixture: ComponentFixture<HttpStatsDashboardComponent>;
  let stats: HttpStatsService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [ HttpStatsDashboardComponent ],
      schemas: [ NO_ERRORS_SCHEMA ],
    }).overrideTemplate(HttpStatsDashboardComponent, '');
    stats = TestBed.inject(HttpStatsService);
    fixture = TestBed.createComponent(HttpStatsDashboardComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('refreshes every two seconds and weighs the average by number of requests', fakeAsync(() => {
    component.ngOnInit();
    stats.updateStats('/a', 'GET', 100);
    stats.updateStats('/a', 'GET', 100);
    stats.updateStats('/b', 'POST', 400);
    tick(1999);
    expect(component.dataSource.data).toEqual([]);
    tick(1);
    expect(component.dataSource.data.map((r) => [r.method, r.endpoint, r.count])).toEqual([['GET', '/a', 2], ['POST', '/b', 1]]);
    expect(component.getTotalRequests()).toBe(3);
    expect(component.getTotalAvgTime()).toBe(200);
    component.resetStats();
    expect(component.getTotalAvgTime()).toBe(0);
    discardPeriodicTasks();
  }));

  // BUG-08 (fixed), it was: the setInterval handle is not kept, so it can never be cleared.
  it('BUG-08 stops refreshing when destroyed', fakeAsync(() => {
    component.ngOnInit();
    fixture.destroy();
    const refresh = spyOn(component, 'refreshData');
    tick(4000);
    discardPeriodicTasks();
    expect(refresh).not.toHaveBeenCalled();
  }));
});
