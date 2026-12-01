/** The dashboard pages the assistant can open, and who may open each one.
 *
 *  This array is the single source of the route index in the assistant's system prompt:
 *  tiledesk-agent-runtime's generators/gen-route-index.mjs reads it AS TEXT (it is never run there)
 *  and picks `id`, `title` and `roles` out of each entry. Keep entries flat object literals: string
 *  `id`, `path`, `title`, an array of role strings, optional `permission` string and `params` array.
 *
 *  `path` is relative to `project/:projectid/` and must be a path of app.routing.ts.
 *  Access mirrors the sidebar and the pages (ruling R10: the assistant can do only what the user can):
 *  - owner / admin: by role, when listed;
 *  - agent: by role, only where the dashboard shows the page to agents;
 *  - supervisor and custom roles: only with `permission` in the project user's rolePermissions,
 *    so `supervisor` is listed only on routes that have one;
 *  - `feature`: the switch the sidebar hides the page behind (public-key code such as `KNB`, or
 *    `CHATBOT` for the plan's chatbot customization). Off means nobody opens it, owners included;
 *    the pages themselves do not check it. */
export type AssistantRole = 'owner' | 'admin' | 'supervisor' | 'agent';

export interface AssistantRoute {
  id: string;
  path: string;
  title: string;
  roles: AssistantRole[];
  permission?: string;
  params?: string[];
  feature?: string;
}

/** Whether a feature switch is on for this deployment and project. */
export type FeatureCheck = (feature: string) => boolean;

export const ASSISTANT_ROUTES: AssistantRoute[] = [
  { id: 'home', path: 'home', title: 'Home', roles: ['owner', 'admin', 'supervisor', 'agent'], permission: 'home_read' },
  { id: 'knowledge_bases', path: 'knowledge-bases', title: 'Knowledge bases', roles: ['owner', 'admin', 'supervisor'], permission: 'kb_read', feature: 'KNB' },
  { id: 'flows', path: 'bots/my-chatbots/all', title: 'Flows', roles: ['owner', 'admin', 'supervisor'], permission: 'flows_read', feature: 'CHATBOT' },
  { id: 'monitor', path: 'wsrequests', title: 'Monitor (conversations)', roles: ['owner', 'admin', 'supervisor', 'agent'], permission: 'inbox_read', feature: 'MON' },
  { id: 'data_tables', path: 'data-tables', title: 'Data tables', roles: ['owner', 'admin', 'supervisor'], permission: 'datatables_read', feature: 'DTB' },
  { id: 'automations', path: 'automations', title: 'Automations (broadcasts)', roles: ['owner', 'admin', 'supervisor'], permission: 'automationslog_read', feature: 'AUT' },
  { id: 'contacts', path: 'contacts', title: 'Contacts', roles: ['owner', 'admin', 'supervisor', 'agent'], permission: 'leads_read', feature: 'CNT' },
  { id: 'analytics', path: 'analytics', title: 'Analytics', roles: ['owner', 'admin', 'supervisor'], permission: 'analytics_read', feature: 'ANA' },
  { id: 'activities', path: 'activities', title: 'Activities', roles: ['owner', 'admin', 'supervisor'], permission: 'activities_read', feature: 'ACT' },
  { id: 'history', path: 'history', title: 'History', roles: ['owner', 'admin', 'supervisor', 'agent'], permission: 'history_read' },
  { id: 'widget_setup', path: 'widget-set-up', title: 'Settings: widget', roles: ['owner', 'admin', 'supervisor'], permission: 'widgetsetup_read' },
  { id: 'departments', path: 'departments', title: 'Departments', roles: ['owner', 'admin', 'supervisor'], permission: 'department_list_read' },
  { id: 'department_create', path: 'department/create', title: 'New department', roles: ['owner', 'admin', 'supervisor'], permission: 'department_create' },
  { id: 'department_edit', path: 'department/edit/:deptid', title: 'Department detail', roles: ['owner', 'admin', 'supervisor'], permission: 'department_detail_read', params: ['deptid'] },
];

export type ResolveResult =
  | { ok: true; url: string }
  | { ok: false; code: 'unknown_route' | 'not_allowed' | 'missing_param' };

export interface MatchedView {
  route_id: string | null;
  params: Record<string, string>;
  project_id: string | null;
}

export const ROUTE_ID_PATTERN = /^[a-z0-9_]+$/;

function findRoute(id: unknown): AssistantRoute | undefined {
  if (typeof id !== 'string' || !ROUTE_ID_PATTERN.test(id)) { return undefined; }
  return ASSISTANT_ROUTES.find(r => r.id === id);
}

/** Whether `role` may open `route`. An unknown (empty) role may open nothing. */
export function canOpenRoute(route: AssistantRoute, role: string | null | undefined, permissions: string[] | null | undefined): boolean {
  if (!role) { return false; }
  if (role === 'owner' || role === 'admin' || role === 'agent') {
    return route.roles.includes(role);
  }
  // supervisor and custom roles
  return route.roles.includes('supervisor') && !!route.permission
    && Array.isArray(permissions) && permissions.includes(route.permission);
}

/** A param value usable as one path segment: a non-empty string that is not a dot segment. */
function usableParam(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value !== '.' && value !== '..';
}

/** The dashboard url of route `id` for this user, or why there is none. A route behind a
 *  feature switch needs `featureOn` to say it is on. */
export function resolveRoute(
  id: unknown,
  params: Record<string, unknown> | null | undefined,
  role: string | null | undefined,
  permissions: string[] | null | undefined,
  projectId: string,
  featureOn: FeatureCheck = () => false
): ResolveResult {
  const route = findRoute(id);
  if (!route) { return { ok: false, code: 'unknown_route' }; }
  if (!projectId || !canOpenRoute(route, role, permissions)) { return { ok: false, code: 'not_allowed' }; }
  if (route.feature && !featureOn(route.feature)) { return { ok: false, code: 'not_allowed' }; }

  const given = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
  const segments: string[] = [];
  for (const segment of route.path.split('/')) {
    if (segment.startsWith(':')) {
      const name = segment.slice(1);
      const value = Object.prototype.hasOwnProperty.call(given, name) ? given[name] : undefined;
      if (!usableParam(value)) { return { ok: false, code: 'missing_param' }; }
      segments.push(encodeURIComponent(value));
    } else {
      segments.push(segment);
    }
  }
  return { ok: true, url: `/project/${encodeURIComponent(projectId)}/${segments.join('/')}` };
}

function safeDecode(segment: string): string {
  try { return decodeURIComponent(segment); } catch { return segment; }
}

/** Which route of the index a dashboard url shows, with its params. */
export function matchRoute(url: string): MatchedView {
  const path = (url || '').split(/[?#]/)[0];
  const segments = path.split('/').filter(s => s !== '').map(s => s.split(';')[0]);
  if (segments[0] !== 'project' || segments.length < 2) {
    return { route_id: null, params: {}, project_id: null };
  }
  const projectId = safeDecode(segments[1]);
  const rest = segments.slice(2);
  for (const route of ASSISTANT_ROUTES) {
    const pattern = route.path.split('/');
    if (pattern.length !== rest.length) { continue; }
    const params: Record<string, string> = {};
    const matches = pattern.every((p, i) => {
      if (p.startsWith(':')) { params[p.slice(1)] = safeDecode(rest[i]); return true; }
      return p === rest[i];
    });
    if (matches) { return { route_id: route.id, params, project_id: projectId }; }
  }
  return { route_id: null, params: {}, project_id: projectId };
}
