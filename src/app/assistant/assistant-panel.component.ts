import { ChangeDetectorRef, Component, ElementRef, HostListener, NgZone, OnDestroy, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { AssistantHostService } from './assistant-host.service';
import {
  ASSISTANT_KEY_STEP, ASSISTANT_MIN_WIDTH, ASSISTANT_RESIZING_CLASS, applyAssistantLayout, assistantMaxWidth,
  clampAssistantWidth, isNarrowViewport, readStoredAssistantWidth, storeAssistantWidth
} from './assistant-layout';
import { AssistantState } from './assistant-state';

/** A column at the right, under the shared bar, holding the chat iframe in a card; the content narrows to
 *  make room and the sidebar rail stays where it is. The dashboard draws nothing in it but the resize grip
 *  in the gap before the content. Closing only hides it, so the iframe and the host stay alive and the
 *  conversation with them. */
@Component({
  selector: 'appdashboard-assistant-panel',
  templateUrl: './assistant-panel.component.html',
  styleUrls: ['./assistant-panel.component.scss']
})
export class AssistantPanelComponent implements OnDestroy {
  enabled = false;
  open = false;
  /** The iframe is mounted on first open, so dashboards that never use the assistant never load the chat. */
  mounted = false;
  /** No room for a side column (under 1024px, or the dashboard would get under 900px). */
  narrow = false;
  /** The user expanded the column to the whole window from the chat's header. */
  expanded = false;
  /** The column's width in px, already clamped to the window. */
  width: number;
  resizing = false;
  readonly minWidth = ASSISTANT_MIN_WIDTH;
  maxWidth: number;

  /** What the user asked for; `width` is this clamped to the current window. */
  private preferredWidth = readStoredAssistantWidth();
  private frame: HTMLIFrameElement | null = null;
  private subscriptions = new Subscription();
  private readonly onDragMove = (event: PointerEvent) => this.dragTo(event.clientX);
  private readonly onDragEnd = () => this.endDrag();
  private reported: string | null = null;
  /** Width minus the pointer's x at grab time, so the column does not jump to the pointer. */
  private grabDelta = 0;
  /** The user the current iframe was mounted for; a different one gets a fresh iframe. */
  private userId: string | null = null;

  /** Full width, the dashboard hidden underneath; no resize handle. */
  get full(): boolean { return this.narrow || this.expanded; }

  @ViewChild('frame') set frameRef(ref: ElementRef<HTMLIFrameElement> | undefined) {
    const el = ref?.nativeElement ?? null;
    if (el === this.frame) { return; }
    this.frame = el;
    if (el) {
      this.host.attach(el).catch(err => {
        console.error('[ASSISTANT] attach failed', err);
        // Nothing is drawn for the error; unmounting lets the next open try again.
        if (this.frame === el) { this.mounted = false; this.cd.markForCheck(); }
      });
    } else {
      this.host.detach();
    }
  }

  constructor(
    private state: AssistantState,
    private host: AssistantHostService,
    private cd: ChangeDetectorRef,
    private zone: NgZone
  ) {
    this.measure();
    this.host.onPanel(action => this.zone.run(() => this.state.panelAction(action)));
    this.subscriptions.add(this.state.mode$.subscribe(mode => {
      this.expanded = mode === 'expanded';
      if (this.expanded) { this.endDrag(); }
      this.applyLayout();
      this.cd.markForCheck();
    }));
    this.subscriptions.add(this.state.userId$.subscribe(userId => {
      if (userId === this.userId) { return; }
      this.userId = userId;
      if (this.mounted) {
        // Render without the old iframe first so the host detaches from it, then mount anew.
        this.mounted = false;
        this.cd.detectChanges();
      }
      this.mounted = this.enabled && this.open && !!userId;
      this.cd.markForCheck();
    }));
    this.subscriptions.add(this.state.enabled$.subscribe(enabled => {
      this.enabled = enabled;
      this.mounted = enabled && !!this.userId && (this.mounted || this.open);
      if (!enabled) { this.endDrag(); }
      this.applyLayout();
      this.cd.markForCheck();
    }));
    this.subscriptions.add(this.state.open$.subscribe(open => {
      this.open = open;
      if (open && this.userId) { this.mounted = true; } else { this.endDrag(); }
      this.applyLayout();
      this.cd.markForCheck();
    }));
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.measure();
    this.applyLayout();
    this.cd.markForCheck();
  }

  onHandlePointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.full || !this.open) { return; }
    event.preventDefault();
    try { (event.target as HTMLElement).setPointerCapture?.(event.pointerId); } catch { /* synthetic pointer */ }
    this.resizing = true;
    this.grabDelta = this.width - (window.innerWidth - event.clientX);
    document.documentElement.classList.add(ASSISTANT_RESIZING_CLASS);
    // Moves only touch this column and one CSS variable: keep them out of app-wide change detection.
    this.zone.runOutsideAngular(() => {
      document.addEventListener('pointermove', this.onDragMove);
      document.addEventListener('pointerup', this.onDragEnd);
      document.addEventListener('pointercancel', this.onDragEnd);
    });
  }

  onHandleKeydown(event: KeyboardEvent): void {
    let next: number | null = null;
    switch (event.key) {
      // The grip sits at the column's left edge: moving left widens it, moving right narrows it.
      case 'ArrowLeft': next = this.width + ASSISTANT_KEY_STEP; break;
      case 'ArrowRight': next = this.width - ASSISTANT_KEY_STEP; break;
      case 'Home': next = this.minWidth; break;
      case 'End': next = this.maxWidth; break;
    }
    if (next === null) { return; }
    event.preventDefault();
    this.setWidth(next);
    storeAssistantWidth(this.width);
  }

  private dragTo(clientX: number): void {
    if (!this.resizing) { return; }
    // The column ends at the window's right edge, so the distance from the pointer to that edge (plus where it grabbed) is the width.
    this.setWidth(window.innerWidth - clientX + this.grabDelta);
    this.cd.detectChanges();
  }

  private endDrag(): void {
    document.removeEventListener('pointermove', this.onDragMove);
    document.removeEventListener('pointerup', this.onDragEnd);
    document.removeEventListener('pointercancel', this.onDragEnd);
    document.documentElement.classList.remove(ASSISTANT_RESIZING_CLASS);
    if (!this.resizing) { return; }
    this.resizing = false;
    storeAssistantWidth(this.width);
    this.zone.run(() => this.cd.markForCheck());
  }

  private setWidth(width: number): void {
    this.preferredWidth = clampAssistantWidth(width, window.innerWidth);
    this.width = this.preferredWidth;
    this.applyLayout();
  }

  private measure(): void {
    const viewport = window.innerWidth;
    this.narrow = isNarrowViewport(viewport);
    this.maxWidth = assistantMaxWidth(viewport);
    this.width = clampAssistantWidth(this.preferredWidth, viewport);
  }

  private applyLayout(): void {
    applyAssistantLayout({
      enabled: this.enabled, open: this.open, full: this.full, width: this.width, viewport: window.innerWidth
    });
    // The chat's header shows Expand or Restore from this; a window too narrow for a side column is "expanded".
    const panelState = this.full ? 'expanded' : 'side';
    const key = `${this.open}:${panelState}`;
    if (key !== this.reported) {
      this.reported = key;
      this.host.setPanelState(panelState);
    }
  }

  ngOnDestroy(): void {
    this.endDrag();
    this.subscriptions.unsubscribe();
    applyAssistantLayout(null);
    this.host.detach();
  }
}
