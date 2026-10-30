import { test, expect } from './support/fixtures';
import {
  createDocument,
  createTestUser,
  registerUser,
  uniqueTitle,
  waitForDocumentContent,
} from './support/api';
import {
  loginViaUi,
  typeInEditor,
  waitForConnection,
  waitForEditableEditor,
  waitForOfflineBanner,
} from './support/ui';

test.describe('Offline and reconnect', () => {
  test('keeps offline edits and syncs them after reconnecting', async ({
    page,
    request,
    context,
  }) => {
    const user = createTestUser('reconnect');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Offline')
    );
    const offlineText = `Offline edit ${Date.now()}`;

    await loginViaUi(page, user);
    await page.goto(`/documents/${document.id}`);
    const editor = await waitForEditableEditor(page);
    await waitForConnection(page);

    await context.setOffline(true);
    await waitForOfflineBanner(page);

    await typeInEditor(page, offlineText);
    await expect(editor).toContainText(offlineText);
    await expect(page.getByText('Offline', { exact: true })).toBeVisible();

    await context.setOffline(false);
    await waitForConnection(page, 45_000);
    await waitForDocumentContent(
      request,
      registered.accessToken,
      document.id,
      offlineText,
      30_000
    );

    await page.reload();
    const reloadedEditor = await waitForEditableEditor(page);
    await expect(reloadedEditor).toContainText(offlineText);
  });
});
