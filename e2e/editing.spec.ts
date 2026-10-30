import { test, expect, blockExternalFonts } from './support/fixtures';
import {
  addDocumentMember,
  createDocument,
  createTestUser,
  registerUser,
  uniqueTitle,
  waitForDocumentContent,
  waitForDocumentTitle,
} from './support/api';
import {
  editorLocator,
  loginViaUi,
  typeInEditor,
  waitForEditableEditor,
  waitForPresenceCount,
  waitForSaveCycle,
} from './support/ui';

test.describe('Editing', () => {
  test('autosaves editor content and restores it after a reload', async ({
    page,
    request,
  }) => {
    const user = createTestUser('editing-persist');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Persisted')
    );
    const text = `Persisted editor content ${Date.now()}`;

    await loginViaUi(page, user);
    await page.goto(`/documents/${document.id}`);

    const editor = await waitForEditableEditor(page);
    await typeInEditor(page, text);
    await waitForSaveCycle(page);
    await waitForDocumentContent(
      request,
      registered.accessToken,
      document.id,
      text
    );

    await page.reload();
    const reloadedEditor = await waitForEditableEditor(page);
    await expect(reloadedEditor).toContainText(text);
  });

  test('renames the document from the editor title', async ({ page, request }) => {
    const user = createTestUser('editing-title');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Editor title')
    );
    const newTitle = uniqueTitle('Renamed in editor');

    await loginViaUi(page, user);
    await page.goto(`/documents/${document.id}`);
    await waitForEditableEditor(page);

    await page
      .getByRole('button', { name: `Document title: ${document.title}` })
      .click();

    const titleInput = page.getByRole('textbox', { name: 'Document title' });
    await expect(titleInput).toBeFocused();
    await titleInput.fill(newTitle);
    await titleInput.press('Enter');

    await expect(
      page.getByRole('button', { name: `Document title: ${newTitle}` })
    ).toBeVisible();
    await waitForDocumentTitle(
      request,
      registered.accessToken,
      document.id,
      newTitle
    );
  });

  test('syncs edits between two collaborators in real time', async ({
    page,
    request,
    browser,
  }) => {
    const owner = createTestUser('sync-owner');
    const collaborator = createTestUser('sync-collaborator');
    const ownerAccount = await registerUser(request, owner);
    await registerUser(request, collaborator);

    const document = await createDocument(
      request,
      ownerAccount.accessToken,
      uniqueTitle('Realtime')
    );
    await addDocumentMember(
      request,
      ownerAccount.accessToken,
      document.id,
      collaborator.email,
      'EDITOR'
    );

    const ownerText = `Owner edit ${Date.now()}`;
    const collaboratorText = `Collaborator edit ${Date.now()}`;

    await loginViaUi(page, owner);
    await page.goto(`/documents/${document.id}`);
    const ownerEditor = await waitForEditableEditor(page);

    const collaboratorContext = await browser.newContext();
    await blockExternalFonts(collaboratorContext);
    const collaboratorPage = await collaboratorContext.newPage();

    try {
      await loginViaUi(collaboratorPage, collaborator);
      await collaboratorPage.goto(`/documents/${document.id}`);
      const collaboratorEditor = await waitForEditableEditor(collaboratorPage);

      // Presence proves both sockets joined the same Yjs room before typing.
      await waitForPresenceCount(page, 2);
      await waitForPresenceCount(collaboratorPage, 2);

      await typeInEditor(page, ownerText);
      await expect(collaboratorEditor).toContainText(ownerText);

      await typeInEditor(collaboratorPage, collaboratorText);
      await expect(ownerEditor).toContainText(collaboratorText);

      await waitForDocumentContent(
        request,
        ownerAccount.accessToken,
        document.id,
        ownerText
      );
      await waitForDocumentContent(
        request,
        ownerAccount.accessToken,
        document.id,
        collaboratorText
      );

      await expect(editorLocator(page)).toContainText(ownerText);
      await expect(editorLocator(collaboratorPage)).toContainText(ownerText);
    } finally {
      await collaboratorContext.close();
    }
  });
});
