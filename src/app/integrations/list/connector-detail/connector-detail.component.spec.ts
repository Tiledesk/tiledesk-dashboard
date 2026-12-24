import { NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { MatDialog } from '@angular/material/dialog';
import { NotifyService } from 'app/core/notify.service';
import { authStub, coreProviders } from 'app/testing/service-mocks.testing';

import { ConnectorDetailComponent } from './connector-detail.component';

describe('ConnectorDetailComponent', () => {
  let component: ConnectorDetailComponent;
  let fixture: ComponentFixture<ConnectorDetailComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ HttpClientTestingModule, TranslateModule.forRoot() ],
      declarations: [ ConnectorDetailComponent ],
      providers: [
        ...coreProviders(authStub()),
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => ({ subscribe: () => {} }) }) } },
        { provide: NotifyService, useValue: { showWidgetStyleUpdateNotification: () => {} } },
      ],
      schemas: [ NO_ERRORS_SCHEMA ]
    })
    .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ConnectorDetailComponent);
    component = fixture.componentInstance;
    component.integration = {
      name: 'connectors',
      value: {
        items: [
          { name: 'Google Services', baseUrl: 'http://localhost:4000', actionCount: 58, triggerCount: 14 },
          { name: 'Salesforce', baseUrl: 'https://salesforce.example.com', actionCount: 3, triggerCount: 1 }
        ]
      }
    };
    component.connectorItem = component.integration.value.items[0];
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders the selected connector name and URL', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Google Services');
    expect(compiled.textContent).toContain('http://localhost:4000');
  });
});
