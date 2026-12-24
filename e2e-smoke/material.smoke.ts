import { Page } from '@playwright/test';
import { covers, expect, open, test } from './fixtures';

const dialog = (page: Page) => page.locator('mat-dialog-container');
const KB = 'knowledge-bases/';

test('Executions: list, detail, menu, dialog closed with Cancel and Esc', covers(
  'bots/executions/executions-list/executions-list.component.ts',
  'bots/executions/execution-detail/execution-detail.component.ts',
  'bots/executions/shared/stop-dialog.component.ts',
  'bots/executions/shared/destroy-dialog.component.ts',
), async ({ page }) => {
  await open(page, 'bots/executions');
  const rows = page.locator('tr.exec-row');
  await expect(rows.or(page.locator('.exec-empty')).first()).toBeVisible();

  await page.locator('.exec-filter-status .ng-select-container').click();
  await expect(page.locator('ng-dropdown-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('ng-dropdown-panel')).toHaveCount(0);

  test.skip(await rows.count() === 0, 'no executions in the default list: detail, menu and dialogs not checked');
  await rows.first().click({ position: { x: 200, y: 10 } });

  const more = page.locator('button.ex-more');
  const menu = page.locator('.mat-mdc-menu-panel');
  await more.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  const stop = page.locator('.ex-controls .ex-ctl-stop:enabled');
  const canStop = await stop.count() > 0;
  const openDialog = async () => {
    if (canStop) { return stop.click(); }
    await more.click();
    await menu.locator('.ex-ctl-destroy').click();
  };
  if (!canStop) {
    await more.click();
    const canDestroy = await menu.locator('.ex-ctl-destroy:enabled').count() > 0;
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    test.skip(!canDestroy, 'the first execution offers neither stop nor destroy: dialogs not checked');
  }

  await openDialog();
  await expect(dialog(page)).toBeVisible();
  if (canStop && await dialog(page).getByRole('radio').count()) {
    await dialog(page).getByRole('radio').last().check();
    await expect(dialog(page).getByRole('radio').last()).toBeChecked();
  }
  await dialog(page).locator('.mat-dialog-close-btn').click();
  await expect(dialog(page)).toHaveCount(0);

  await openDialog();
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});

test('Knowledge Base: AI settings dialog with ng-select', covers(
  KB + 'knowledge-bases.component.ts',
  KB + 'modals/knowledge-base-table/knowledge-base-table.component.ts',
  KB + 'modals/modal-preview-settings/modal-preview-settings.component.ts',
), async ({ page }) => {
  await open(page, 'knowledge-bases/0');
  await page.locator('#ai-settings').click();
  await expect(dialog(page)).toBeVisible();
  await dialog(page).locator('.select-llm-model .ng-select-container').click();
  const panel = page.locator('ng-dropdown-panel');
  await expect(panel.locator('.ng-option').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await dialog(page).locator('.m-top-right-icon span').click();
  await expect(dialog(page)).toHaveCount(0);
});

test('Knowledge Base: help popover opens on hover and closes', covers(
  KB + 'modals/modal-preview-settings/modal-preview-settings.component.ts',
), async ({ page }) => {
  await open(page, 'knowledge-bases/0');
  await page.locator('#ai-settings').click();
  await dialog(page).locator('label.setting-label').first().hover();
  const popover = page.locator('.sat-popover-container');
  await expect(popover).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(popover).toHaveCount(0);
  await dialog(page).locator('.m-top-right-icon span').click();
  await expect(dialog(page)).toHaveCount(0);
});

test('History: tooltip and date range picker', covers(
  'ws_requests/history-and-nort-convs/history-and-nort-convs.component.ts',
), async ({ page }) => {
  await open(page, 'history');
  const advanced = page.locator('button.toggle-advanced');
  await advanced.hover();
  await expect(page.locator('.mat-mdc-tooltip')).toBeVisible();
  await advanced.locator('svg').click();
  await page.locator('mat-datepicker-toggle button').click();
  const calendar = page.locator('mat-calendar');
  await expect(calendar).toBeVisible();
  const period = calendar.locator('.mat-calendar-period-button');
  const before = await period.innerText();
  await calendar.locator('.mat-calendar-previous-button').click();
  await expect(period).not.toHaveText(before);
  await page.keyboard.press('Escape');
  await expect(calendar).toHaveCount(0);
});

test('Knowledge Base: tabs and slide toggle in the upload dialog', covers(
  KB + 'modals/modal-add-content/modal-add-content.component.ts',
  KB + 'modals/modal-upload-file/modal-upload-file.component.ts',
), async ({ page }) => {
  await open(page, 'knowledge-bases/0');
  await page.locator('#kb-add-content').click();
  await dialog(page).locator('.add-content-card-wpr').last().click();
  const upload = dialog(page).filter({ has: page.locator('mat-tab-group') });
  await expect(upload).toBeVisible();
  await upload.getByRole('tab').last().click();
  await expect(upload.locator('#file-import-url')).toBeVisible();
  const toggle = upload.getByRole('switch').first();
  const on = await toggle.isChecked();
  await toggle.click();
  await expect(toggle).toBeChecked({ checked: !on });
  await upload.locator('.mat-dialog-close-btn').click();
  await expect(dialog(page)).toHaveCount(0);
});

test('Email notifications: navigation tabs', covers(
  'project-edit-add/notification-email/notification-email.component.ts',
), async ({ page }) => {
  await open(page, 'notification-email');
  const tabs = page.locator('nav[mat-tab-nav-bar] a');
  await expect(tabs.nth(1)).toBeVisible();
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
});
