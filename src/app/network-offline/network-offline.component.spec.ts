import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkOfflineComponent } from './network-offline.component';

describe('NetworkOfflineComponent', () => {
  let component: NetworkOfflineComponent;
  let fixture: ComponentFixture<NetworkOfflineComponent>;
  let onLine: jasmine.Spy;

  beforeEach(async () => {
    onLine = spyOnProperty(navigator, 'onLine', 'get').and.returnValue(true);
    await TestBed.configureTestingModule({
      declarations: [ NetworkOfflineComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(NetworkOfflineComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => component.networkStatus$.unsubscribe());

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('follows the connection going down and up again', () => {
    expect(component.networkStatus).toBe(true);
    onLine.and.returnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(component.networkStatus).toBe(false);
    onLine.and.returnValue(true);
    window.dispatchEvent(new Event('online'));
    expect(component.networkStatus).toBe(true);
  });

  // BUG-07 (fixed), it was: there is no ngOnDestroy, the window listeners are never removed.
  it('BUG-07 removes the window listeners when destroyed', () => {
    fixture.destroy();
    expect(component.networkStatus$.closed).toBe(true);
  });
});
