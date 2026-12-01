import { appRoutes } from '../app.routing';
import { ASSISTANT_ROUTES, matchRoute, resolveRoute } from './assistant-routes';

describe('ASSISTANT_ROUTES', () => {
  it('only lists paths the dashboard routes', () => {
    const known = new Set(appRoutes.map(r => r.path));
    const missing = ASSISTANT_ROUTES.filter(r => !known.has(`project/:projectid/${r.path}`)).map(r => r.path);
    expect(missing).toEqual([]);
  });

  it('has unique ids in the route_id alphabet', () => {
    const ids = ASSISTANT_ROUTES.map(r => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach(id => expect(id).toMatch(/^[a-z0-9_]+$/));
  });

  it('declares exactly the placeholders its path has', () => {
    ASSISTANT_ROUTES.forEach(r => {
      const inPath = r.path.split('/').filter(s => s.startsWith(':')).map(s => s.slice(1));
      expect(r.params || []).toEqual(inPath);
    });
  });

  it('gives supervisor only routes with a permission key', () => {
    ASSISTANT_ROUTES.filter(r => r.roles.includes('supervisor'))
      .forEach(r => expect(r.permission).toBeTruthy(r.id));
  });

  it('covers the departments pages', () => {
    const byId = (id: string) => ASSISTANT_ROUTES.find(r => r.id === id);
    expect(byId('departments')).toEqual(jasmine.objectContaining(
      { path: 'departments', roles: ['owner', 'admin', 'supervisor'], permission: 'department_list_read' }));
    expect(byId('department_create')).toEqual(jasmine.objectContaining(
      { path: 'department/create', permission: 'department_create' }));
    expect(byId('department_edit')).toEqual(jasmine.objectContaining(
      { path: 'department/edit/:deptid', params: ['deptid'], permission: 'department_detail_read' }));
  });
});

describe('resolveRoute', () => {
  it('builds the url for owner and admin', () => {
    expect(resolveRoute('departments', {}, 'owner', [], 'p1')).toEqual({ ok: true, url: '/project/p1/departments' });
    expect(resolveRoute('department_edit', { deptid: 'd9' }, 'admin', [], 'p1'))
      .toEqual({ ok: true, url: '/project/p1/department/edit/d9' });
  });

  it('encodes params into their segments', () => {
    expect(resolveRoute('department_edit', { deptid: 'a/b?c' }, 'owner', [], 'p1'))
      .toEqual({ ok: true, url: '/project/p1/department/edit/a%2Fb%3Fc' });
  });

  it('refuses an unknown route id', () => {
    expect(resolveRoute('nope', {}, 'owner', [], 'p1')).toEqual({ ok: false, code: 'unknown_route' });
    expect(resolveRoute('Departments', {}, 'owner', [], 'p1')).toEqual({ ok: false, code: 'unknown_route' });
    expect(resolveRoute('constructor', {}, 'owner', [], 'p1')).toEqual({ ok: false, code: 'unknown_route' });
  });

  it('refuses the departments pages to an agent', () => {
    expect(resolveRoute('departments', {}, 'agent', ['department_list_read'], 'p1'))
      .toEqual({ ok: false, code: 'not_allowed' });
  });

  it('lets an agent open the pages the dashboard shows agents', () => {
    expect(resolveRoute('monitor', {}, 'agent', [], 'p1')).toEqual({ ok: true, url: '/project/p1/wsrequests' });
  });

  it('opens a page to supervisor and custom roles only with its permission', () => {
    expect(resolveRoute('departments', {}, 'supervisor', [], 'p1')).toEqual({ ok: false, code: 'not_allowed' });
    expect(resolveRoute('departments', {}, 'supervisor', ['department_list_read'], 'p1')).toEqual(
      { ok: true, url: '/project/p1/departments' });
    expect(resolveRoute('departments', {}, 'my_custom_role', ['department_list_read'], 'p1')).toEqual(
      { ok: true, url: '/project/p1/departments' });
    expect(resolveRoute('department_create', {}, 'my_custom_role', ['department_list_read'], 'p1')).toEqual(
      { ok: false, code: 'not_allowed' });
  });

  it('refuses when the role is unknown', () => {
    expect(resolveRoute('home', {}, undefined, ['home_read'], 'p1')).toEqual({ ok: false, code: 'not_allowed' });
    expect(resolveRoute('home', {}, '', ['home_read'], 'p1')).toEqual({ ok: false, code: 'not_allowed' });
  });

  it('reports a missing or unusable param', () => {
    expect(resolveRoute('department_edit', {}, 'owner', [], 'p1')).toEqual({ ok: false, code: 'missing_param' });
    expect(resolveRoute('department_edit', undefined, 'owner', [], 'p1')).toEqual({ ok: false, code: 'missing_param' });
    expect(resolveRoute('department_edit', { deptid: '' }, 'owner', [], 'p1')).toEqual({ ok: false, code: 'missing_param' });
    expect(resolveRoute('department_edit', { deptid: '..' }, 'owner', [], 'p1')).toEqual({ ok: false, code: 'missing_param' });
  });
});

describe('matchRoute', () => {
  it('reads the route and its params from a dashboard url', () => {
    expect(matchRoute('/project/p1/department/edit/d9')).toEqual(
      { route_id: 'department_edit', params: { deptid: 'd9' }, project_id: 'p1' });
  });

  it('ignores query, fragment and matrix params', () => {
    expect(matchRoute('/project/p1/departments;x=1?tab=2#top')).toEqual(
      { route_id: 'departments', params: {}, project_id: 'p1' });
  });

  it('decodes params', () => {
    expect(matchRoute('/project/p1/department/edit/a%2Fb')).toEqual(
      { route_id: 'department_edit', params: { deptid: 'a/b' }, project_id: 'p1' });
  });

  it('returns a null route_id for pages outside the index', () => {
    expect(matchRoute('/project/p1/somewhere/else')).toEqual({ route_id: null, params: {}, project_id: 'p1' });
    expect(matchRoute('/projects')).toEqual({ route_id: null, params: {}, project_id: null });
  });
});
