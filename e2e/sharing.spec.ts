import { test, expect, blockExternalFonts } from './support/fixtures';
import {
  API_BASE_URL,
  addDocumentMember,
  authHeaders,
  createDocument,
  createTestUser,
  registerUser,
  uniqueTitle,
  waitForDocumentContent,
} from './support/api';
import {
  expectToast,
  loginViaUi,
  typeInEditor,
  waitForEditableEditor,
  waitForEditor,
} from './support/ui';

test.describe('Sharing and roles', () => {
  test('owner invites a viewer who can open the document read-only', async ({
    page,
    request,
    browser,
  }) => {
    const owner = createTestUser('share-owner');
    const viewer = createTestUser('share-viewer');
    const ownerAccount = await registerUser(request, owner);
    const viewerAccount = await registerUser(request, viewer);
    const document = await createDocument(
      request,
      ownerAccount.accessToken,
      uniqueTitle('Shared')
    );

    await loginViaUi(page, owner);
    await page.goto(`/documents/${document.id}`);
    await waitForEditableEditor(page);

    await page.getByRole('button', { name: 'Share document' }).click();
    const dialog = page.getByRole('dialog', {
      name: `Share "${document.title}"`,
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('People with access')).toBeVisible();
    await expect(dialog.getByText(owner.email)).toBeVisible();

    await dialog.getByLabel('Invite email').fill(viewer.email);
    await dialog.getByLabel('Select role').selectOption('VIEWER');
    await dialog.getByRole('button', { name: 'Invite' }).click();

    await expectToast(page, `${viewer.email} has been invited as viewer.`);
    const memberRow = dialog
      .getByRole('listitem')
      .filter({ hasText: viewer.email });
    await expect(memberRow).toBeVisible();
    await expect(memberRow).toContainText('Viewer');

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    const viewerContext = await browser.newContext();
    await blockExternalFonts(viewerContext);
    const viewerPage = await viewerContext.newPage();

    try {
      await loginViaUi(viewerPage, viewer);
      await expect(
        viewerPage.getByRole('heading', { name: 'Shared With Me' })
      ).toBeVisible();
      await viewerPage
        .getByRole('link', { name: document.title, exact: true })
        .click();
      await expect(viewerPage).toHaveURL(/\/documents\/[^/]+$/);

      const editor = await waitForEditor(viewerPage);
      await expect(editor).toHaveAttribute('contenteditable', 'false');
      await expect(viewerPage.getByText('View only')).toBeVisible();
      await expect(
        viewerPage.getByRole('button', { name: 'Share document' })
      ).toHaveCount(0);
      await expect(
        viewerPage.getByRole('button', { name: /Document title:/ })
      ).toHaveCount(0);
      await expect(
        viewerPage.getByRole('button', { name: 'View revision history' })
      ).toBeVisible();

      await editor.click();
      await viewerPage.keyboard.type('A viewer must not be able to type this.');
      await expect(editor).not.toContainText(
        'A viewer must not be able to type this.'
      );

      // The API enforces the same rule, not only the UI.
      const forbiddenRename = await request.patch(
        `${API_BASE_URL}/api/documents/${document.id}`,
        {
          headers: authHeaders(viewerAccount.accessToken),
          data: { title: 'Viewer should not rename this' },
        }
      );
      expect(forbiddenRename.status()).toBe(403);
    } finally {
      await viewerContext.close();
    }
  });

  test('owner promotes a viewer to editor and the member can edit after reconnecting', async ({
    page,
    request,
    browser,
  }) => {
    const owner = createTestUser('role-owner');
    const member = createTestUser('role-member');
    const ownerAccount = await registerUser(request, owner);
    await registerUser(request, member);
    const document = await createDocument(
      request,
      ownerAccount.accessToken,
      uniqueTitle('Role change')
    );
    await addDocumentMember(
      request,
      ownerAccount.accessToken,
      document.id,
      member.email,
      'VIEWER'
    );

    await loginViaUi(page, owner);
    await page.goto(`/documents/${document.id}`);
    await waitForEditableEditor(page);
    await page.getByRole('button', { name: 'Share document' }).click();

    const dialog = page.getByRole('dialog', {
      name: `Share "${document.title}"`,
    });
    const memberRow = dialog
      .getByRole('listitem')
      .filter({ hasText: member.email });
    await expect(memberRow).toBeVisible();

    const memberContext = await browser.newContext();
    await blockExternalFonts(memberContext);
    const memberPage = await memberContext.newPage();

    try {
      await loginViaUi(memberPage, member);
      await memberPage.goto(`/documents/${document.id}`);
      const readOnlyEditor = await waitForEditor(memberPage);
      await expect(readOnlyEditor).toHaveAttribute('contenteditable', 'false');

      await dialog
        .getByLabel(`Change role for ${member.name}`)
        .selectOption('EDITOR');
      await expectToast(page, 'Role updated.');
      await expect(memberRow).toContainText('Editor');

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();

      // Roles are cached when a socket joins a room, so rejoin by reloading.
      await memberPage.reload();
      const editableEditor = await waitForEditableEditor(memberPage);
      const text = `Promoted editor content ${Date.now()}`;
      await typeInEditor(memberPage, text);
      await expect(editableEditor).toContainText(text);

      await waitForDocumentContent(
        request,
        ownerAccount.accessToken,
        document.id,
        text
      );
    } finally {
      await memberContext.close();
    }
  });

  test('share dialog traps focus, closes on Escape, and restores focus', async ({
    page,
    request,
  }) => {
    const owner = createTestUser('share-a11y');
    const ownerAccount = await registerUser(request, owner);
    const document = await createDocument(
      request,
      ownerAccount.accessToken,
      uniqueTitle('Dialog')
    );

    await loginViaUi(page, owner);
    await page.goto(`/documents/${document.id}`);
    await waitForEditableEditor(page);

    const shareButton = page.getByRole('button', { name: 'Share document' });
    await shareButton.click();

    const dialog = page.getByRole('dialog', {
      name: `Share "${document.title}"`,
    });
    const closeButton = dialog.getByRole('button', { name: 'Close dialog' });
    await expect(closeButton).toBeFocused();

    // Focus wraps from the first focusable element to the last one.
    await page.keyboard.press('Shift+Tab');
    await expect(
      dialog.getByRole('button', { name: /Copy document link/ })
    ).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(shareButton).toBeFocused();
  });
});
