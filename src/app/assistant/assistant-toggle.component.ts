import { ChangeDetectorRef, Component, Input, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { AssistantState } from './assistant-state';

/** The assistant's button at the left of the shared bar, next to the avatar slot (Ctrl/Cmd+Shift+K
 *  does the same). Renders nothing while the assistant does not exist here. */
@Component({
  selector: 'appdashboard-assistant-toggle',
  template: `
    <ng-container *ngIf="enabled">
      <li class="navbar-divider assistant-divider" aria-hidden="true"></li>
      <li class="navbar-assistant-item">
        <button type="button" class="assistant-toggle" [class.active]="open"
          [attr.aria-pressed]="open" [attr.aria-label]="label" [title]="label + ' (Ctrl/Cmd+Shift+K)'" (click)="toggle()">
          <span class="assistant-toggle__icon" aria-hidden="true">
            <svg class="lucide lucide-sparkles" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
              <path d="M20 3v4" />
              <path d="M22 5h-4" />
              <path d="M4 17v2" />
              <path d="M5 18H3" />
            </svg>
          </span>
          <span class="assistant-toggle__label">Ask AI</span>
        </button>
      </li>
    </ng-container>`,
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
