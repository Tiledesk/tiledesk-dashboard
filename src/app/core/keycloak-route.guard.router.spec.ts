import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { KeycloakRouteGuard } from './keycloak-route.guard';
import { KeycloakSessionService } from './keycloak-session';

@Component({ template: '' }) class Dummy { }

describe('autologin link through the router, Keycloak session', () => {
  it('the final URL has no token', async () => {
    TestBed.configureTestingModule({
      imports: [RouterTestingModule.withRoutes([
        { path: 'autologin/:route/:token', component: Dummy, canActivate: [KeycloakRouteGuard], data: { kcRoute: 'autologin' } },
        { path: 'project/:id/home', component: Dummy },
        { path: '', component: Dummy },
      ])],
      declarations: [Dummy],
      providers: [{ provide: KeycloakSessionService, useValue: { active: true } }],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/autologin/project%2Fp1%2Fhome/SECRETTOKEN');
    expect(router.url).toBe('/project/p1/home');
    expect(router.url).not.toContain('SECRET');
  });
});
