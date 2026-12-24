import { HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { API, authStub, silentLogger, TOKEN } from '../../testing/service-mocks.testing';
import { WsRequestsService } from './ws-requests.service';

type Handlers = { create: Function; update: Function; data: Function };

describe('WsRequestsService', () => {
  let service: WsRequestsService;
  let http: HttpTestingController;
  let auth: ReturnType<typeof authStub>;
  let topics: Record<string, Handlers>;
  let ws: { ref: jasmine.Spy; unsubscribe: jasmine.Spy };
  let lists: string[][];

  beforeEach(() => {
    auth = authStub();
    topics = {};
    ws = {
      ref: jasmine.createSpy('ref').and.callFake((path: string, _by: string, create: Function, update: Function, data: Function) => {
        topics[path] = { create, update, data };
      }),
      unsubscribe: jasmine.createSpy('unsubscribe'),
    };
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    http = TestBed.inject(HttpTestingController);
    service = new WsRequestsService(
      auth as any,
      ws as any,
      { getConfig: () => ({ SERVER_BASE_URL: API }) } as any,
      silentLogger as any,
      { getForegrondNotificationsCount: () => '3', storeForegrondNotificationsCount: () => { } } as any,
      TestBed.inject(HttpClient),
    );
    lists = [];
    service.wsRequestsList$.subscribe((l) => lists.push(l.map((r: any) => r.id)));
  });

  afterEach(() => http.verify());

  const requests = (project = 'p1') => topics[`/${project}/requests`];
  const conv = (id: string, extra: any = {}) => ({ id, _id: '_' + id, status: 200, ...extra });
  const last = () => lists[lists.length - 1];

  it('publishes a burst of new conversations once, one second after the last', fakeAsync(() => {
    requests().create(conv('a'));
    tick(600);
    requests().create(conv('b'));
    tick(999);
    expect(lists).toEqual([[]]);
    tick(1);
    expect(lists).toEqual([[], ['a', 'b']]);
  }));

  it('does not add twice a conversation already in the list', fakeAsync(() => {
    requests().create(conv('a'));
    requests().create(conv('a'));
    tick(1000);
    expect(last()).toEqual(['a']);
  }));

  it('completes a new conversation from its snapshot', fakeAsync(() => {
    requests().create(conv('a', { snapshot: { lead: { fullname: 'Ann' }, department: { name: 'Sales' }, agents: ['x'], requester: { id: 'r' } } }));
    tick(1000);
    const a: any = service.wsRequestsList$.value[0];
    expect([a.lead.fullname, a.department.name, a.agents, a.requester.id]).toEqual(['Ann', 'Sales', ['x'], 'r']);
  }));

  it('an update replaces the conversation in place and is published immediately', fakeAsync(() => {
    requests().create(conv('a'));
    requests().create(conv('b'));
    tick(1000);
    requests().update(conv('a', { status: 100 }));
    expect(last()).toEqual(['a', 'b']);
    expect((service.wsRequestsList$.value[0] as any).status).toBe(100);
  }));

  it('an archived conversation leaves the list', fakeAsync(() => {
    requests().create(conv('a'));
    requests().create(conv('b'));
    tick(1000);
    requests().update(conv('a', { status: 1000 }));
    expect(last()).toEqual(['b']);
  }));

  it('publishes the number of conversations received, after they are processed', fakeAsync(() => {
    const counts: number[] = [];
    service.ws_All_RequestsLength$.subscribe((n) => counts.push(n));
    requests().data([conv('a'), conv('b')]);
    tick(99);
    expect(counts).toEqual([]);
    tick(1);
    expect(counts).toEqual([2]);
  }));

  it('changing project leaves every old topic, empties the list and listens to the new one', fakeAsync(() => {
    service.subscribeToWS_RequesterPresence('req1');
    service.subscriptionToWsCurrentUser('pu1');
    requests().create(conv('a'));
    tick(1000);
    auth.project_bs.next({ _id: 'p2' });
    expect(ws.unsubscribe.calls.allArgs().map((a) => a[0])).toEqual([
      '/p1/requests', '/p1/project_users/users/req1', '/p1/project_users/pu1',
    ]);
    expect(last()).toEqual([]);
    requests('p2').create(conv('z'));
    tick(1000);
    expect(last()).toEqual(['z']);
  }));

  it('opening a conversation leaves the previous one and its messages', () => {
    const seen: any[] = [];
    service.wsRequest$.subscribe((r: any) => seen.push(r.id));
    service.subscribeTo_wsRequestById('a');
    expect(ws.unsubscribe).not.toHaveBeenCalled();
    topics['/p1/requests/a'].create(conv('a'));
    service.subscribeTo_wsRequestById('b');
    expect(ws.unsubscribe.calls.allArgs()).toEqual([['/p1/requests/a'], ['/p1/requests/a/messages']]);
    topics['/p1/requests/b'].update(conv('b'));
    expect(seen).toEqual(['a', 'b']);
  });

  it('publishes the availability of the current user, busy defaulting to false', () => {
    const busy: any[] = [];
    service.currentUserWsIsBusy$.subscribe((b) => busy.push(b));
    service.subscriptionToWsCurrentUser('pu1');
    topics['/p1/project_users/pu1'].create({ isBusy: true });
    topics['/p1/project_users/pu1'].update({});
    expect(busy).toEqual([null, true, false]);
  });

  it('history: "all" becomes the open statuses, filters and page are kept, data comes from the snapshot', () => {
    let result: any;
    service.getHistoryAndNortRequests('>=', 'all', [], false, 'lead=l1', 2, true).subscribe((r) => result = r);
    const req = http.expectOne((r) => r.url.startsWith(API + 'p1/requests?'));
    expect(req.request.url).toBe(API + 'p1/requests?status=100,150,200&lead=l1&page=2&no_populate=true&no_textscore=true&preflight=false&rated=true');
    expect(req.request.headers.get('Authorization')).toBe(TOKEN);
    req.flush({ requests: [
      { snapshot: { lead: { fullname: 'Ann' }, agents: ['x'] } },
      { attributes: { userFullname: 'Bob', userEmail: 'b@x.it', requester_id: 'r2' } },
    ] });
    expect(result.requests[0].lead.fullname).toBe('Ann');
    expect(result.requests[0].agents).toEqual(['x']);
    expect(result.requests[1].lead).toEqual({ fullname: 'Bob', email: 'b@x.it', lead_id: 'r2' });
  });

  it('followers: add, remove one, remove all', () => {
    service.addFollower('pu1', 'a').subscribe();
    const add = http.expectOne(API + 'p1/requests/a/followers');
    expect([add.request.method, add.request.body]).toEqual(['POST', '{"member":"pu1"}']);
    service.removeFollower('pu1', 'a').subscribe();
    expect(http.expectOne(API + 'p1/requests/a/followers/pu1').request.method).toBe('DELETE');
    service.removeAllFollowers('a').subscribe();
    const all = http.expectOne(API + 'p1/requests/a/followers');
    expect([all.request.method, all.request.body]).toEqual(['PUT', []]);
  });

  // BUG-04 (fixed), it was: `subscription` is never assigned, so ngOnDestroy throws a TypeError.
  it('BUG-04 can be destroyed', () => {
    expect(() => service.ngOnDestroy()).not.toThrow();
    expect(auth.project_bs.observers.length).toBe(0);
  });

  // BUG-05 (fixed), it was: a conversation missing from the list is pushed and published before its status is checked.
  it('BUG-05 an archived conversation that was not in the list never shows up', () => {
    requests().update(conv('x', { status: 1000 }));
    expect(lists.some((l) => l.includes('x'))).toBe(false);
  });
});
