import { BehaviorSubject } from 'rxjs';
import { AuthService } from 'app/core/auth.service';
import { AppConfigService } from 'app/services/app-config.service';
import { LoggerService } from 'app/services/logger/logger.service';

/** Doubles shared by the service specs: no real HTTP, Firebase or WebSocket behind them. */
export const API = 'http://api/';
export const ANALYTICS_API = 'http://analytics';
export const TOKEN = 'JWT test-token';
export const USER: any = { _id: 'u1', token: TOKEN };

export const silentLogger = { log() { }, debug() { }, info() { }, warn() { }, error() { } };

export function authStub(user: any = USER, project: any = { _id: 'p1' }) {
  return {
    user_bs: new BehaviorSubject<any>(user),
    project_bs: new BehaviorSubject<any>(project),
    projectSelected: jasmine.createSpy('projectSelected'),
  };
}

export function coreProviders(auth: any, config: any = {}) {
  return [
    { provide: AuthService, useValue: auth },
    { provide: LoggerService, useValue: silentLogger },
    { provide: AppConfigService, useValue: { getConfig: () => ({ SERVER_BASE_URL: API, analyticsApiBase: ANALYTICS_API, ...config }) } },
  ];
}
