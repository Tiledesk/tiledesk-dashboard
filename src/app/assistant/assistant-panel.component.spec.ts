import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { AssistantPanelComponent } from './assistant-panel.component';
import { AssistantState } from './assistant-state';
import { AssistantHostService } from './assistant-host.service';

describe('AssistantPanelComponent', () => {
  let fixture: ComponentFixture<AssistantPanelComponent>;
  let state: any;
  let hostSvc: any;

  const q = (sel: string) => fixture.nativeElement.querySelector(sel);

  beforeEach(async () => {
    state = { open$: new BehaviorSubject(false), enabled$: new BehaviorSubject(true) };
    hostSvc = { attach: jasmine.createSpy('attach').and.returnValue(Promise.resolve()), detach: jasmine.createSpy('detach') };
    await TestBed.configureTestingModule({
      declarations: [AssistantPanelComponent],
      providers: [
        { provide: AssistantState, useValue: state },
        { provide: AssistantHostService, useValue: hostSvc }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(AssistantPanelComponent);
    fixture.detectChanges();
  });

  it('renders no panel when the assistant is disabled', () => {
    state.enabled$.next(false);
    fixture.detectChanges();
    expect(q('.assistant-panel')).toBeNull();
  });

  it('does not load the chat until first opened', () => {
    expect(q('iframe')).toBeNull();
    expect(hostSvc.attach).not.toHaveBeenCalled();
  });

  it('opens: mounts the iframe once and attaches the host', () => {
    state.open$.next(true);
    fixture.detectChanges();
    expect(q('.assistant-panel').classList).toContain('open');
    expect(hostSvc.attach).toHaveBeenCalledTimes(1);
    expect(hostSvc.attach.calls.mostRecent().args[0]).toBe(q('iframe'));
  });

  it('closing keeps the iframe mounted and does not destroy the host', () => {
    state.open$.next(true);
    fixture.detectChanges();
    const frame = q('iframe');
    state.open$.next(false);
    fixture.detectChanges();
    expect(q('.assistant-panel').classList).not.toContain('open');
    expect(q('iframe')).toBe(frame);
    expect(hostSvc.detach).not.toHaveBeenCalled();
    state.open$.next(true);
    fixture.detectChanges();
    expect(hostSvc.attach).toHaveBeenCalledTimes(1);
  });

  it('detaches the host when the assistant becomes disabled', () => {
    state.open$.next(true);
    fixture.detectChanges();
    state.enabled$.next(false);
    fixture.detectChanges();
    expect(hostSvc.detach).toHaveBeenCalled();
  });
});
