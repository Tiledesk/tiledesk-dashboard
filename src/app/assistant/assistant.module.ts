import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AssistantPanelComponent } from './assistant-panel.component';

@NgModule({
  imports: [CommonModule],
  declarations: [AssistantPanelComponent],
  exports: [AssistantPanelComponent]
})
export class AssistantModule { }
