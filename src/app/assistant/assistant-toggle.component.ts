import { ChangeDetectorRef, Component, Input, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { AssistantState } from './assistant-state';

/** The assistant's button at the left of the shared bar, next to the avatar slot (Ctrl/Cmd+Shift+K
 *  does the same). Renders nothing while the assistant does not exist here. */
@Component({
  selector: 'appdashboard-assistant-toggle',
  template: `
    <button *ngIf="enabled" type="button" class="assistant-toggle" [class.active]="open"
      [attr.aria-pressed]="open" [attr.aria-label]="label" [title]="label + ' (Ctrl/Cmd+Shift+K)'" (click)="toggle()">
      <i class="material-icons" aria-hidden="true">auto_awesome</i>
    </button>`,
  styleUrls: ['./assistant-toggle.component.scss']
})
export class AssistantToggleComponent implements OnDestroy {
  @Input() label = 'Assistant';
  enabled = false;
  open = false;
  private subscriptions = new Subscription();

  constructor(private state: AssistantState, private cd: ChangeDetectorRef) {
    this.subscriptions.add(this.state.enabled$.subscribe(v => { this.enabled = v; this.cd.markForCheck(); }));
    this.subscriptions.add(this.state.open$.subscribe(v => { this.open = v; this.cd.markForCheck(); }));
  }

  toggle(): void { this.state.toggle(); }

  ngOnDestroy(): void { this.subscriptions.unsubscribe(); }
}
