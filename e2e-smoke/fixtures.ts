import { expect, Page, test as base } from '@playwright/test';

export interface Issues {
  js: { message: string; stack: string }[];
  http: string[];
  blocked: string[];
}

const READ = ['GET', 'HEAD', 'OPTIONS'];
// Statistics and marketing scripts: not under test, slow, and they would record the tests as real visits.
const TRACKERS = /clarity\.ms|segment\.(com|io)|hubspot|hs-scripts|hs-analytics|hs-banner|hscollectedforms|googletagmanager|google-analytics|panel\.tiledesk\.com\/v3\/scripts\//;
const clean = (s: string) => s.replace(/JWT\s+[^\s"']+|eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').replace(/\?[^\s"')]*/g, '');

/** Nothing but reads leaves the browser: the target may be production. */
export async function readOnly(page: Page, blocked: string[], allow?: RegExp) {
  await page.context().route('**/*', (route) => {
    const r = route.request();
    if (TRACKERS.test(r.url())) { return route.abort('blockedbyclient'); }
    if (READ.includes(r.method()) || allow?.test(r.url())) { return route.continue(); }
    blocked.push(`${r.method()} ${clean(r.url())}`);
    return route.abort('blockedbyclient');
  });
}

export const test = base.extend<{ issues: Issues }>({
  issues: [async ({ page }, use, info) => {
    const issues: Issues = { js: [], http: [], blocked: [] };
    await readOnly(page, issues.blocked);
    page.on('pageerror', (e) => issues.js.push({ message: clean(e.message), stack: clean(e.stack || '') }));
    page.on('console', (m) => {
      if (m.type() !== 'error' || /Failed to load resource|ERR_BLOCKED_BY_CLIENT/.test(m.text())) { return; }
      const [message, ...stack] = clean(m.text()).split('\n');
      issues.js.push({ message, stack: stack.join('\n') });
    });
    page.on('response', (r) => {
      if (r.status() >= 400) { issues.http.push(`${r.status()} ${r.request().method()} ${clean(r.url())}`); }
    });
    await use(issues);
    await info.attach('issues', { body: JSON.stringify(issues), contentType: 'application/json' });
  }, { auto: true }],
});

/** The sources a test exercises: they are the ones to check by hand when it reports something. */
export const covers = (...files: string[]) => ({ annotation: files.map((f) => ({ type: 'file', description: 'src/app/' + f })) });

export async function open(page: Page, path: string) {
  if (!process.env.E2E_PROJECT_ID) { throw new Error('E2E_PROJECT_ID is missing: see docs/test-regressione.md'); }
  await page.goto(`/#/project/${process.env.E2E_PROJECT_ID}/${path}`, { waitUntil: 'commit' });
  await expect(page.locator('app-sidebar, #password').first()).toBeAttached({ timeout: 60_000 });
  await expect(page, 'session expired: run npm run smoke:login').not.toHaveURL(/login/);
}

export { expect };
