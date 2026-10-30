import { test, expect } from './support/fixtures';
import {
  createDocument,
  createTestUser,
  registerUser,
  uniqueTitle,
  waitForDocumentContent,
  waitForDocumentContentNotToContain,
} from './support/api';
import {
  expectToast,
  loginViaUi,
  typeInEditor,
  waitForEditableEditor,
} from './support/ui';

test.describe('Revision history', () => {
  test('creates revisions, previews an older version, and restores it', async ({
    page,
    request,
  }) => {
    const user = createTestUser('revision-restore');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Revisions')
    );

    const firstText = `First revision ${Date.now()}`;
    const secondText = ` Second revision ${Date.now()}`;

    await loginViaUi(page, user);
    await page.goto(`/documents/${document.id}`);
    const editor = await waitForEditableEditor(page);

    await typeInEditor(page, firstText);
    await waitForDocumentContent(
      request,
      registered.accessToken,
      document.id,
      firstText
    );

    await typeInEditor(page, secondText, { append: true });
    await waitForDocumentContent(
      request,
      registered.accessToken,
      document.id,
      secondText
    );

    await page
      .getByRole('button', { name: 'View revision history' })
      .click();

    const history = page.getByRole('dialog', { name: 'Revision History' });
    await expect(history).toBeVisible();

    const firstRevision = history.getByRole('button', { name: /v1/ });
    await expect(firstRevision).toBeVisible({ timeout: 15_000 });
    await expect(history.getByRole('button', { name: /v2/ })).toBeVisible();

    await firstRevision.click();

    const preview = page.getByRole('dialog', { name: 'Revision Preview' });
    await expect(preview).toBeVisible();
    await expect(preview).toContainText(firstText);
    await expect(preview).not.toContainText(secondText);

    await preview
      .getByRole('button', { name: 'Restore this version' })
      .click();

    const confirm = page.getByRole('alertdialog', { name: 'Restore revision' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Restore', exact: true }).click();

    await expectToast(page, 'Revision restored.');
    await expect(history.getByRole('button', { name: /v3/ })).toBeVisible({
      timeout: 15_000,
    });

    await expect(editor).toContainText(firstText);
    await expect(editor).not.toContainText(secondText);
    await waitForDocumentContentNotToContain(
      request,
      registered.accessToken,
      document.id,
      secondText
    );

    // Restored content must survive a fresh room load.
    await history
      .getByRole('button', { name: 'Close revision history' })
      .click();
    await expect(history).toBeHidden();
    await page.reload();
    const reloadedEditor = await waitForEditableEditor(page);
    await expect(reloadedEditor).toContainText(firstText);
    await expect(reloadedEditor).not.toContainText(secondText);
  });

  test('revision drawer closes on Escape and restores focus', async ({
    page,
    request,
  }) => {
    const user = createTestUser('revision-a11y');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Revision focus')
    );

    await loginViaUi(page, user);
    await page.goto(`/documents/${document.id}`);
    await waitForEditableEditor(page);

    const historyButton = page.getByRole('button', {
      name: 'View revision history',
    });
    await historyButton.click();

    const history = page.getByRole('dialog', { name: 'Revision History' });
    await expect(history).toBeVisible();
    await expect(
      history.getByRole('button', { name: 'Close revision history' })
    ).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(history).toBeHidden();
    await expect(historyButton).toBeFocused();
  });
});
