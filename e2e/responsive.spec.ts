import { test, expect } from './support/fixtures';
import {
  createDocument,
  createTestUser,
  registerUser,
  uniqueTitle,
} from './support/api';
import {
  expectNoHorizontalOverflow,
  loginViaUi,
  waitForConnection,
  waitForEditableEditor,
} from './support/ui';

test.describe('Responsive layout', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('login page fits a mobile viewport', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('dashboard exposes keyboard-accessible actions on mobile', async ({
    page,
    request,
  }) => {
    const user = createTestUser('mobile-dashboard');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Mobile card')
    );

    await loginViaUi(page, user);
    await expect(
      page.getByRole('link', { name: document.title, exact: true })
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const actions = page.getByRole('button', {
      name: `Document actions for ${document.title}`,
    });
    await expect(actions).toBeVisible();

    // The action button is always visible on touch layouts, not hover-only.
    const opacity = await actions.evaluate(
      (element) => window.getComputedStyle(element).opacity
    );
    expect(opacity).toBe('1');

    await actions.click();
    await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Share' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(actions).toBeFocused();
  });

  test('document editor fits a mobile viewport and hides desktop controls', async ({
    page,
    request,
  }) => {
    const user = createTestUser('mobile-editor');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Mobile editor')
    );

    await loginViaUi(page, user);
    await page.goto(`/documents/${document.id}`);
    await waitForEditableEditor(page);
    await waitForConnection(page);
    await expectNoHorizontalOverflow(page);

    await expect(
      page.getByRole('button', { name: 'Share document' })
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'View revision history' })
    ).toBeVisible();

    const presence = page.getByText('Just you');
    await presence.waitFor({ state: 'attached' });
    await expect(presence).toBeHidden();
  });
});
