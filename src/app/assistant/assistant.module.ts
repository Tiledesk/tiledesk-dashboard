import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AssistantPanelComponent } from './assistant-panel.component';
import { AssistantToggleComponent } from './assistant-toggle.component';

@NgModule({
  imports: [CommonModule],
  declarations: [AssistantPanelComponent, AssistantToggleComponent],
  exports: [AssistantPanelComponent, AssistantToggleComponent]
})
export class AssistantModule { }
