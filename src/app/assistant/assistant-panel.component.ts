import { ChangeDetectorRef, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { AssistantHostService } from './assistant-host.service';
import { AssistantState } from './assistant-state';

/** A fixed right-hand container for the chat iframe. The dashboard draws nothing else in it.
 *  Closing only hides it, so the iframe and the host stay alive and the conversation with them. */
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

  private frame: HTMLIFrameElement | null = null;
  private subscriptions = new Subscription();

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

  constructor(private state: AssistantState, private host: AssistantHostService, private cd: ChangeDetectorRef) {
    this.subscriptions.add(this.state.enabled$.subscribe(enabled => {
      this.enabled = enabled;
      this.mounted = enabled && (this.mounted || this.open);
      this.cd.markForCheck();
    }));
    this.subscriptions.add(this.state.open$.subscribe(open => {
      this.open = open;
      if (open) { this.mounted = true; }
      this.cd.markForCheck();
    }));
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.host.detach();
  }
}
