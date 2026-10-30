import { test, expect } from './support/fixtures';
import {
  createDocument,
  createTestUser,
  registerUser,
  uniqueTitle,
} from './support/api';
import {
  expectToast,
  loginViaUi,
  waitForEditableEditor,
} from './support/ui';

test.describe('Document resilience and access', () => {
  test('shows a retryable error when document metadata cannot load', async ({
    page,
    request,
  }) => {
    const user = createTestUser('doc-error');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Retry load')
    );

    await loginViaUi(page, user);

    // React StrictMode can issue the metadata request twice in development,
    // so fail both attempts until the retry button is pressed.
    let failMetadataRequests = true;
    await page.route(`**/api/documents/${document.id}`, async (route) => {
      if (route.request().method() === 'GET' && failMetadataRequests) {
        await route.abort('failed');
        return;
      }
      await route.continue();
    });

    await page.goto(`/documents/${document.id}`);
    await expect(
      page.getByRole('heading', { name: 'Document unavailable' })
    ).toBeVisible();
    await expect(
      page.getByText('We could not load this document. Check your connection and try again.')
    ).toBeVisible();

    failMetadataRequests = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await waitForEditableEditor(page);
    await expect(
      page.getByRole('button', { name: `Document title: ${document.title}` })
    ).toBeVisible();

    await page.unroute(`**/api/documents/${document.id}`);
  });

  test('redirects to the dashboard when the user cannot access a document', async ({
    page,
    request,
  }) => {
    const owner = createTestUser('access-owner');
    const outsider = createTestUser('access-outsider');
    const ownerAccount = await registerUser(request, owner);
    await registerUser(request, outsider);
    const document = await createDocument(
      request,
      ownerAccount.accessToken,
      uniqueTitle('Private')
    );

    await loginViaUi(page, outsider);
    await page.goto(`/documents/${document.id}`);

    await expect(page).toHaveURL(/\/dashboard$/);
    await expectToast(page, "Document not found or you don't have access.");
  });
});
