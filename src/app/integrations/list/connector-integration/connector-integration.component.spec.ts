import { NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { MatDialog } from '@angular/material/dialog';
import { NotifyService } from 'app/core/notify.service';
import { authStub, coreProviders } from 'app/testing/service-mocks.testing';

import { ConnectorIntegrationComponent } from './connector-integration.component';

describe('ConnectorIntegrationComponent', () => {
  let component: ConnectorIntegrationComponent;
  let fixture: ComponentFixture<ConnectorIntegrationComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ HttpClientTestingModule, TranslateModule.forRoot() ],
      declarations: [ ConnectorIntegrationComponent ],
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
    fixture = TestBed.createComponent(ConnectorIntegrationComponent);
    component = fixture.componentInstance;
    component.integration = { name: 'connectors', value: {} };
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('initializes integration.value.items as an empty array when absent', () => {
    expect(component.integration.value.items).toEqual([]);
  });

  it('does not render a list of already-added connectors', () => {
    component.integration.value.items = [
      { name: 'Google Services', baseUrl: 'http://localhost:4000', actionCount: 58, triggerCount: 14 }
    ];
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.table-section')).toBeNull();
  });
});
