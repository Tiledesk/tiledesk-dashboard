import { expect, test as setup } from '@playwright/test';
import { readOnly } from './fixtures';

// You sign in by hand, in the window that opens: the page is protected by reCAPTCHA, and no password has to be stored.
setup('login', async ({ page }) => {
  setup.setTimeout(300_000);
  await readOnly(page, [], /\/auth\/signin$|\/recaptcha\//);
  await page.goto('/#/login');
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('user')), { timeout: 280_000, message: 'waiting for the sign-in' }).toBe(true);
  await expect(page).not.toHaveURL(/login/);
  await page.context().storageState({ path: 'e2e-smoke/.auth/user.json' });
});
