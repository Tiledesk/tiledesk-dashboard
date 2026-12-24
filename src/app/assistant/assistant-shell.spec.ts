import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { AssistantPanelComponent } from './assistant-panel.component';
import { AssistantToggleComponent } from './assistant-toggle.component';
import { AssistantState } from './assistant-state';
import { AssistantHostService } from './assistant-host.service';
import { ASSISTANT_BAR_HEIGHT, ASSISTANT_CARD_GAP, ASSISTANT_WIDTH_KEY } from './assistant-layout';

/** The dashboard shell around the assistant, measured with the real global styles (demo.scss and
 *  material-dashboard are in the karma build): a shared bar across the window, then
 *  [sidebar rail] [main content] [assistant card]. */
describe('Assistant shell layout', () => {
  let panel: ComponentFixture<AssistantPanelComponent>;
  let toggle: ComponentFixture<AssistantToggleComponent>;
  let state: any;
  let shell: HTMLElement;
  let viewport = 1440;
  const root = document.documentElement;
  const BAR = ASSISTANT_BAR_HEIGHT;
  const GAP = ASSISTANT_CARD_GAP;
  /** The rail is 52px wide (sidebar component); the column is 420px (the default width). */
  const RAIL = 52;
  const COLUMN = 420;

  const rect = (sel: string) => (document.querySelector(sel) as HTMLElement).getBoundingClientRect();
  const nav = () => rect('.wrapper .main-panel nav.navbar');
  const rail = () => rect('.wrapper > .sidebar');
  const render = () => { panel.detectChanges(); toggle.detectChanges(); };
  const assistantClasses = () => Array.from(root.classList).filter(c => c.startsWith('td-assistant'));

  beforeEach(async () => {
    viewport = 1440;
    spyOnProperty(window, 'innerWidth', 'get').and.callFake(() => viewport);
    localStorage.removeItem(ASSISTANT_WIDTH_KEY);
    shell = document.createElement('div');
    shell.innerHTML = `
      <div class="wrapper">
        <div class="sidebar"><app-sidebar><div class="logo" style="min-height:60px;width:52px"></div>
          <div id="sidebar_wrapper" class="sidebar-wrapper" style="width:52px"></div></app-sidebar></div>
        <div class="user-details-sidebar"></div>
        <div class="main-panel">
          <app-navbar><nav class="navbar navbar-absolute" style="height:61px"><div class="container-fluid">
            <a class="navbar-brand">Home</a><ul class="navbar-nav"><li id="usage-stats"><a class="nav-link quote-modal-btn"><span>Usage</span></a></li></ul></div></nav></app-navbar>
          <div class="main-content">content</div>
        </div>
      </div>`;
    document.body.appendChild(shell);
    state = {
      open$: new BehaviorSubject(false), enabled$: new BehaviorSubject(true), userId$: new BehaviorSubject<string | null>('A'),
      mode$: new BehaviorSubject('side'), panelAction: jasmine.createSpy('panelAction'),
      toggle: jasmine.createSpy('toggle').and.callFake(() => state.open$.next(!state.open$.value))
    };
    await TestBed.configureTestingModule({
      declarations: [AssistantPanelComponent, AssistantToggleComponent],
      providers: [
        { provide: AssistantState, useValue: state },
        {
          provide: AssistantHostService, useValue: {
            attach: () => Promise.resolve(), detach: () => {}, onPanel: () => {}, setPanelState: () => {}
          }
        }
      ]
    }).compileComponents();
    panel = TestBed.createComponent(AssistantPanelComponent);
    toggle = TestBed.createComponent(AssistantToggleComponent);
    // TestBed keeps only the last root in the document: attach both to the real page.
    document.body.appendChild(panel.nativeElement);
    document.body.appendChild(toggle.nativeElement);
    render();
  });

  afterEach(() => {
    panel.destroy();
    toggle.destroy();
    panel.nativeElement.remove();
    toggle.nativeElement.remove();
    shell.remove();
    localStorage.removeItem(ASSISTANT_WIDTH_KEY);
  });

  describe('feature enabled', () => {
    it('closed: the navbar is a full-width bar from x=0 and the rail starts below it', () => {
      expect(root.classList).toContain('td-assistant-enabled');
      const bar = nav();
      expect(bar.left).toBe(0);
      expect(bar.top).toBe(0);
      expect(bar.width).toBe(root.clientWidth);
      expect(rail().top).toBe(BAR);
      expect(rail().left).toBe(0);
      // The rail's avatar sits in the bar's left slot, so nothing is lost or duplicated.
      const logo = rect('.wrapper > .sidebar .logo');
      expect(logo.left).toBe(0);
      expect(logo.top).toBe(0);
      expect(logo.height).toBe(BAR);
    });

    it('closed: the bar keeps the dark sidebar tone (it does not turn white)', () => {
      expect(root.classList).not.toContain('td-assistant-open');
      expect(getComputedStyle(document.querySelector('.wrapper .navbar')).backgroundColor).toBe('rgb(45, 50, 62)');
    });

    it('the bar does not move when the assistant opens, resizes or expands', () => {
      const before = JSON.stringify(nav());
      state.open$.next(true);
      render();
      expect(JSON.stringify(nav())).toBe(before);
      const handle: HTMLElement = panel.nativeElement.querySelector('.assistant-resize-handle');
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      render();
      expect(JSON.stringify(nav())).toBe(before);
      state.mode$.next('expanded');
      render();
      expect(JSON.stringify(nav())).toBe(before);
      expect(getComputedStyle(document.querySelector('.wrapper .navbar')).visibility).toBe('visible');
    });

    it('open: [rail] [content] [card] under the bar; the rail stays and only the content narrows', () => {
      state.open$.next(true);
      render();
      const card = rect('.assistant-card');
      expect(card.left).toBe(root.clientWidth - COLUMN + GAP);
      expect(card.top).toBe(BAR + GAP);
      expect(card.right).toBe(root.clientWidth - GAP);
      expect(card.bottom).toBe(root.clientHeight - GAP);
      expect(getComputedStyle(document.querySelector('.assistant-card')).borderTopLeftRadius).toBe('8px');
      expect(rail().left).toBe(0);
      expect(rail().top).toBe(BAR);
      expect(getComputedStyle(document.querySelector('.wrapper > .sidebar')).borderTopLeftRadius).toBe('0px');
      expect(rect('.wrapper > .main-panel').left).toBe(RAIL);
      // Light grey page, dark bar in the sidebar colour; the rail and the content are flush, the assistant card floats.
      expect(getComputedStyle(document.body).backgroundColor).toBe('rgb(239, 242, 246)');
      expect(getComputedStyle(document.querySelector('.wrapper .navbar')).backgroundColor).toBe('rgb(45, 50, 62)');
      expect(getComputedStyle(document.querySelector('.wrapper .navbar .navbar-brand')).color).toBe('rgb(255, 255, 255)');
      // The usage pill is a white button elsewhere: on the black bar it is transparent with light ink.
      const pill = document.querySelector('#usage-stats a.quote-modal-btn');
      expect(getComputedStyle(pill).backgroundColor).toBe('rgba(0, 0, 0, 0)');
      expect(getComputedStyle(pill.querySelector('span')).color).toBe('rgb(255, 255, 255)');
      const content = rect('.wrapper > .main-panel');
      expect(content.top).toBe(BAR);
      expect(content.right).toBe(root.clientWidth - COLUMN);
      expect(content.bottom).toBe(root.clientHeight);
      const rs = getComputedStyle(document.querySelector('.wrapper > .main-panel'));
      expect(rs.backgroundColor).toBe('rgb(255, 255, 255)');
      expect([rs.borderTopRightRadius, rs.borderBottomRightRadius]).toEqual(['0px', '0px']);
      const ls = getComputedStyle(document.querySelector('.wrapper > .sidebar'));
      expect([ls.borderTopLeftRadius, ls.borderBottomLeftRadius]).toEqual(['0px', '0px']);
      expect(rail().bottom).toBe(root.clientHeight);
    });

    it('open: settings pages keep the tabs row inside the card, under a title that does not overlap it', () => {
      const main = document.querySelector('.wrapper > .main-panel .main-content') as HTMLElement;
      main.innerHTML = `
        <div class="page-title--sidebar-settings page-title--sidebar-settings_opened">Project Settings</div>
        <div class="container-fluid"><ul class="bottom-nav" style="position:relative;top:-9px;float:left;width:100%;height:50px;margin:0;padding:0">
          <li>General</li></ul></div>`;
      state.open$.next(true);
      render();
      const card = rect('.wrapper > .main-panel');
      const tabs = rect('.wrapper .main-content .bottom-nav');
      const title = rect('.wrapper .main-content .page-title--sidebar-settings');
      expect(tabs.top).toBeGreaterThanOrEqual(card.top);
      expect(title.top).toBeGreaterThanOrEqual(card.top);
      expect(title.bottom).toBeLessThanOrEqual(tabs.top);
    });

    it('the resize grip sits centred in the gap between the card and the rail', () => {
      state.open$.next(true);
      render();
      const grip = rect('.assistant-resize-handle .assistant-resize-grip');
      expect(grip.width).toBe(4);
      expect(grip.height).toBe(24);
      expect(grip.left + grip.width / 2).toBe(root.clientWidth - COLUMN + GAP / 2);
      const handle = document.querySelector('.assistant-resize-handle') as HTMLElement;
      expect(getComputedStyle(handle).cursor).toBe('col-resize');
      expect(handle.tabIndex).toBe(0);
    });

    it('expanded: the card fills the area under the bar with the same margins', () => {
      state.open$.next(true);
      state.mode$.next('expanded');
      render();
      const card = rect('.assistant-card');
      expect(card.left).toBe(GAP);
      expect(card.top).toBe(BAR + GAP);
      expect(card.right).toBe(root.clientWidth - GAP);
      expect(card.bottom).toBe(root.clientHeight - GAP);
    });

    it('narrow window: full width under the shared bar', () => {
      state.open$.next(true);
      viewport = 900;
      window.dispatchEvent(new Event('resize'));
      render();
      expect(root.classList).toContain('td-assistant-full');
      expect(rect('.assistant-card').top).toBe(BAR + GAP);
      expect(nav().top).toBe(0);
    });

    it('closing gives back the look of today under the bar: no card background', () => {
      state.open$.next(true);
      render();
      state.open$.next(false);
      render();
      expect(rail().left).toBe(0);
      expect(rail().top).toBe(BAR);
      expect(getComputedStyle(document.querySelector('.wrapper > .sidebar')).borderTopLeftRadius).toBe('0px');
    });
  });

  describe('toggle in the bar', () => {
    const btn = (): HTMLButtonElement => toggle.nativeElement.querySelector('button.assistant-toggle');

    it('is a sparkle button showing the open state', () => {
      expect(btn().querySelector('svg.lucide-sparkles')).not.toBeNull();
      expect(btn().textContent).toContain('Ask AI');
      expect(btn().getAttribute('aria-pressed')).toBe('false');
      expect(btn().classList).not.toContain('active');
      state.open$.next(true);
      render();
      expect(btn().getAttribute('aria-pressed')).toBe('true');
      expect(btn().classList).toContain('active');
    });

    it('active state is the brand colour', () => {
      document.body.style.setProperty('--blue-20', '#2196f3'); // the theme variables live on body
      document.documentElement.classList.add('td-assistant-open');
      state.open$.next(true);
      render();
      const brand = document.createElement('i');
      brand.style.color = '#2196f3';
      document.body.appendChild(brand);
      const brandRgb = getComputedStyle(brand).color;
      brand.remove();
      expect(getComputedStyle(btn()).borderTopColor).toBe(brandRgb);
      document.body.style.removeProperty('--blue-20');
      document.documentElement.classList.remove('td-assistant-open');
    });

    it('clicking toggles the panel', () => {
      btn().click();
      expect(state.toggle).toHaveBeenCalledTimes(1);
    });

    it('is absent while the feature is disabled', () => {
      state.enabled$.next(false);
      render();
      expect(btn()).toBeNull();
    });
  });

  describe('feature disabled', () => {
    beforeEach(() => {
      state.open$.next(true);
      state.enabled$.next(false);
      render();
    });

    it('leaves no td-assistant class on <html>', () => {
      expect(assistantClasses()).toEqual([]);
    });

    it('the shell is as today: navbar inside the main panel, rail from the top', () => {
      expect(getComputedStyle(document.querySelector('.wrapper .navbar')).position).toBe('absolute');
      expect(nav().left).toBe(rect('.wrapper > .main-panel').left);
      expect(rail().top).toBe(0);
      expect(rect('.wrapper > .sidebar .logo').top).toBe(0);
      expect(getComputedStyle(document.querySelector('.wrapper > .sidebar .logo')).position).not.toBe('fixed');
      expect(getComputedStyle(document.body).backgroundColor).toBe('rgb(255, 255, 255)');
    });
  });
});
