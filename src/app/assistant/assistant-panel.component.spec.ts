import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { AssistantPanelComponent } from './assistant-panel.component';
import { AssistantState } from './assistant-state';
import { AssistantHostService } from './assistant-host.service';
import {
  ASSISTANT_WIDTH_KEY, ASSISTANT_OFFSET_VAR, clampAssistantWidth, assistantOffset
} from './assistant-layout';

describe('AssistantPanelComponent', () => {
  let fixture: ComponentFixture<AssistantPanelComponent>;
  let state: any;
  let hostSvc: any;

  const q = (sel: string) => fixture.nativeElement.querySelector(sel);
  const root = document.documentElement;
  const offset = () => root.style.getPropertyValue(ASSISTANT_OFFSET_VAR);
  let viewport = 1440;

  beforeEach(async () => {
    viewport = 1440;
    spyOnProperty(window, 'innerWidth', 'get').and.callFake(() => viewport);
    localStorage.removeItem(ASSISTANT_WIDTH_KEY);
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

  afterEach(() => {
    fixture.destroy();
    localStorage.removeItem(ASSISTANT_WIDTH_KEY);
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

  it('an open panel gets its iframe back after disabled then enabled', () => {
    state.open$.next(true);
    fixture.detectChanges();
    state.enabled$.next(false);
    fixture.detectChanges();
    state.enabled$.next(true);
    fixture.detectChanges();
    expect(q('iframe')).not.toBeNull();
    expect(hostSvc.attach).toHaveBeenCalledTimes(2);
  });

  it('retries attach on the next open after a failed attach', async () => {
    spyOn(console, 'error');
    hostSvc.attach.and.returnValue(Promise.reject(new Error('unreachable')));
    state.open$.next(true);
    fixture.detectChanges();
    await Promise.resolve(); await Promise.resolve();
    fixture.detectChanges();
    expect(q('iframe')).toBeNull();
    hostSvc.attach.and.returnValue(Promise.resolve());
    state.open$.next(false);
    state.open$.next(true);
    fixture.detectChanges();
    expect(q('iframe')).not.toBeNull();
    expect(hostSvc.attach).toHaveBeenCalledTimes(2);
  });

  describe('layout', () => {
    const recreate = () => {
      fixture.destroy();
      fixture = TestBed.createComponent(AssistantPanelComponent);
      fixture.detectChanges();
    };
    const resizeTo = (w: number) => {
      viewport = w;
      window.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
    };
    const openPanel = () => { state.open$.next(true); fixture.detectChanges(); };
    const handle = (): HTMLElement => q('.assistant-resize-handle');
    const keydown = (key: string) => {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      handle().dispatchEvent(ev);
      fixture.detectChanges();
      return ev;
    };
    const pointer = (target: EventTarget, type: string, clientX: number) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 7, clientX }));

    it('closed: no offset and no open class, nothing shifted', () => {
      expect(offset()).toBe('');
      expect(root.classList).not.toContain('td-assistant-open');
      expect(root.classList).not.toContain('td-assistant-full');
      expect(q('.assistant-resize-handle')).toBeNull();
    });

    it('open: the offset is the column width (default 420px)', () => {
      openPanel();
      expect(offset()).toBe('420px');
      expect(root.classList).toContain('td-assistant-open');
      expect(q('.assistant-panel').style.width).toBe('420px');
      expect(handle().getAttribute('aria-valuenow')).toBe('420');
      state.open$.next(false);
      fixture.detectChanges();
      expect(offset()).toBe('');
      expect(root.classList).not.toContain('td-assistant-open');
    });

    it('under 1024px the open column takes the full width, without a handle', () => {
      openPanel();
      resizeTo(900);
      expect(offset()).toBe('100vw');
      expect(root.classList).toContain('td-assistant-full');
      expect(handle()).toBeNull();
      resizeTo(1300);
      expect(offset()).toBe('420px');
      expect(root.classList).not.toContain('td-assistant-full');
    });

    it('compacts the navbar only while the dashboard beside the column is under 1000px', () => {
      viewport = 1920;
      recreate();
      openPanel();
      expect(root.classList).not.toContain('td-assistant-compact');
      resizeTo(1440);
      expect(root.classList).toContain('td-assistant-compact');
      state.open$.next(false);
      fixture.detectChanges();
      expect(root.classList).not.toContain('td-assistant-compact');
    });

    it('clamps the width to [360, min(50vw, 720)]', () => {
      expect(clampAssistantWidth(100, 1440)).toBe(360);
      expect(clampAssistantWidth(2000, 1440)).toBe(720);
      expect(clampAssistantWidth(700, 1100)).toBe(550);
      expect(clampAssistantWidth(NaN, 1440)).toBe(420);
      expect(assistantOffset({ enabled: true, open: true, narrow: false, width: 500, viewport: 1440 })).toBe('500px');
      expect(assistantOffset({ enabled: true, open: false, narrow: false, width: 500, viewport: 1440 })).toBeNull();
    });

    it('reads the persisted width, clamped, and re-clamps on window resize', () => {
      localStorage.setItem(ASSISTANT_WIDTH_KEY, '700');
      recreate();
      openPanel();
      expect(offset()).toBe('700px');
      resizeTo(1100);
      expect(offset()).toBe('550px');
      expect(handle().getAttribute('aria-valuemax')).toBe('550');
      resizeTo(1440);
      expect(offset()).toBe('700px');
      localStorage.setItem(ASSISTANT_WIDTH_KEY, '5000');
      recreate();
      openPanel();
      expect(offset()).toBe('720px');
    });

    it('keyboard: arrows resize by 16px, clamp, and persist', () => {
      openPanel();
      const h = handle();
      expect(h.getAttribute('role')).toBe('separator');
      expect(h.getAttribute('aria-orientation')).toBe('vertical');
      expect(h.tabIndex).toBe(0);
      expect(h.getAttribute('aria-valuemin')).toBe('360');
      expect(h.getAttribute('aria-valuemax')).toBe('720');
      expect(keydown('ArrowRight').defaultPrevented).toBe(true);
      expect(offset()).toBe('436px');
      expect(localStorage.getItem(ASSISTANT_WIDTH_KEY)).toBe('436');
      expect(handle().getAttribute('aria-valuenow')).toBe('436');
      keydown('ArrowLeft'); keydown('ArrowLeft'); keydown('ArrowLeft'); keydown('ArrowLeft'); keydown('ArrowLeft');
      expect(offset()).toBe('360px');
      keydown('End');
      expect(offset()).toBe('720px');
      expect(localStorage.getItem(ASSISTANT_WIDTH_KEY)).toBe('720');
      expect(keydown('a').defaultPrevented).toBe(false);
    });

    it('drag: the iframe stops taking the pointer, the width follows it and is persisted', () => {
      openPanel();
      const frame: HTMLIFrameElement = q('iframe');
      expect(getComputedStyle(frame).pointerEvents).toBe('auto');
      pointer(handle(), 'pointerdown', 420);
      fixture.detectChanges();
      expect(getComputedStyle(frame).pointerEvents).toBe('none');
      expect(root.classList).toContain('td-assistant-resizing');
      pointer(document, 'pointermove', 610);
      expect(offset()).toBe('610px');
      pointer(document, 'pointermove', 5000);
      expect(offset()).toBe('720px');
      pointer(document, 'pointerup', 5000);
      fixture.detectChanges();
      expect(getComputedStyle(frame).pointerEvents).toBe('auto');
      expect(root.classList).not.toContain('td-assistant-resizing');
      expect(localStorage.getItem(ASSISTANT_WIDTH_KEY)).toBe('720');
      pointer(document, 'pointermove', 400);
      expect(offset()).toBe('720px');
    });

    it('disabled (e.g. embed mode) while open: nothing is shifted', () => {
      openPanel();
      state.enabled$.next(false);
      fixture.detectChanges();
      expect(offset()).toBe('');
      expect(root.classList).not.toContain('td-assistant-open');
      expect(root.classList).not.toContain('td-assistant-enabled');
    });

    it('destroying the panel leaves nothing on <html>', () => {
      openPanel();
      fixture.destroy();
      expect(offset()).toBe('');
      expect(root.classList).not.toContain('td-assistant-open');
      expect(root.classList).not.toContain('td-assistant-enabled');
    });
  });
});
