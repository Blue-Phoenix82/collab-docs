import { Locator, Page, expect } from '@playwright/test';
import type { TestUser } from './api';

export async function loginViaUi(page: Page, user: TestUser): Promise<void> {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await waitForDashboard(page);
}

/**
 * Wait for the authenticated dashboard shell. The "My Documents" heading is
 * intentionally hidden while the document list is in its error state, so tests
 * that force a list failure must not depend on it.
 */
export async function waitForDashboard(page: Page): Promise<void> {
  await expect(
    page.getByRole('link', { name: 'CollabDocs dashboard' })
  ).toBeVisible();
}

export async function registerViaUi(page: Page, user: TestUser): Promise<void> {
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();

  await page.getByLabel('Full name').fill(user.name);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByLabel('Confirm password').fill(user.password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'My Documents' })).toBeVisible();
}

export async function logoutViaUi(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

export function editorLocator(page: Page): Locator {
  return page.getByRole('textbox', { name: 'Document content' });
}

export async function waitForEditor(page: Page): Promise<Locator> {
  const editor = editorLocator(page);
  await expect(editor).toBeVisible({ timeout: 30_000 });
  return editor;
}

export async function waitForEditableEditor(page: Page): Promise<Locator> {
  const editor = await waitForEditor(page);
  await expect(editor).toHaveAttribute('contenteditable', 'true', {
    timeout: 30_000,
  });
  return editor;
}

export async function typeInEditor(
  page: Page,
  text: string,
  { append = false }: { append?: boolean } = {}
): Promise<Locator> {
  const editor = editorLocator(page);
  await editor.click();

  if (append) {
    await page.keyboard.press('End');
  }

  await page.keyboard.type(text);
  return editor;
}

export async function openDocumentFromDashboard(
  page: Page,
  title: string
): Promise<void> {
  await page.getByRole('link', { name: title, exact: true }).click();
  await expect(page).toHaveURL(/\/documents\/[^/]+$/);
}

/**
 * Wait for a full save cycle. `Saved` is also shown immediately after the
 * socket connects, so asserting on it alone can pass before the edit is
 * persisted. Waiting for `Saving…` first ties the assertion to the edit.
 */
export async function waitForSaveCycle(page: Page, timeout = 20_000): Promise<void> {
  await expect(page.getByText('Saving…', { exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout });
}

export async function waitForSaved(page: Page, timeout = 20_000): Promise<void> {
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout });
}

export async function waitForOfflineBanner(page: Page, timeout = 30_000): Promise<void> {
  await expect(page.getByText(/You're offline\./)).toBeVisible({ timeout });
}

export async function waitForConnection(page: Page, timeout = 30_000): Promise<void> {
  await expect(
    page.getByText('Connected to the collaboration server')
  ).toBeVisible({ timeout });
}

export async function waitForPresenceCount(
  page: Page,
  count: number,
  timeout = 15_000
): Promise<void> {
  await expect(
    page.getByText(`${count} editor${count === 1 ? '' : 's'}`, { exact: true })
  ).toBeVisible({ timeout });
}

export async function expectToast(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.getByText(text).first()).toBeVisible({ timeout: 10_000 });
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: window.document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));

  expect(
    scrollWidth,
    `Expected no horizontal overflow, but the page is ${scrollWidth}px wide in a ${innerWidth}px viewport.`
  ).toBeLessThanOrEqual(innerWidth + 1);
}
