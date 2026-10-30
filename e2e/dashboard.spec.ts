import { test, expect } from './support/fixtures';
import {
  API_BASE_URL,
  authHeaders,
  createDocument,
  createTestUser,
  registerUser,
  uniqueTitle,
  waitForDocumentTitle,
} from './support/api';
import { loginViaUi, waitForEditor } from './support/ui';

test.describe('Dashboard', () => {
  test('lists the documents owned by the signed-in user', async ({
    page,
    request,
  }) => {
    const user = createTestUser('dashboard-list');
    const registered = await registerUser(request, user);
    const first = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('First')
    );
    const second = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Second')
    );

    await loginViaUi(page, user);

    await expect(
      page.getByRole('link', { name: first.title, exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: second.title, exact: true })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My Documents' })).toBeVisible();
  });

  test('creates a document from the dashboard', async ({ page, request }) => {
    const user = createTestUser('dashboard-create');
    await registerUser(request, user);

    await loginViaUi(page, user);
    await page.getByRole('button', { name: 'New document' }).click();

    await expect(page).toHaveURL(/\/documents\/[^/]+$/);
    await waitForEditor(page);

    await page.goto('/dashboard');
    await expect(
      page.getByRole('link', { name: 'Untitled Document', exact: true })
    ).toBeVisible();
  });

  test('filters documents by title and clears the search', async ({
    page,
    request,
  }) => {
    const user = createTestUser('dashboard-search');
    const registered = await registerUser(request, user);
    const alpha = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Alpha')
    );
    const beta = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Beta')
    );

    await loginViaUi(page, user);

    const search = page.getByRole('searchbox', { name: 'Search documents' });
    await search.fill(alpha.title);

    await expect(
      page.getByRole('link', { name: alpha.title, exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: beta.title, exact: true })
    ).toHaveCount(0);

    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(
      page.getByRole('link', { name: beta.title, exact: true })
    ).toBeVisible();
  });

  test('renames a document with the keyboard action menu', async ({
    page,
    request,
  }) => {
    const user = createTestUser('dashboard-rename');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Rename me')
    );
    const newTitle = uniqueTitle('Renamed');

    await loginViaUi(page, user);

    const actions = page.getByRole('button', {
      name: `Document actions for ${document.title}`,
    });
    await actions.focus();
    await page.keyboard.press('Enter');

    const renameItem = page.getByRole('menuitem', { name: 'Rename' });
    await expect(renameItem).toBeFocused();
    await page.keyboard.press('Enter');

    const renameInput = page.getByRole('textbox', { name: 'Rename document' });
    await expect(renameInput).toBeFocused();
    await renameInput.fill(newTitle);
    await page.keyboard.press('Enter');

    await expect(
      page.getByRole('link', { name: newTitle, exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: document.title, exact: true })
    ).toHaveCount(0);

    await waitForDocumentTitle(
      request,
      registered.accessToken,
      document.id,
      newTitle
    );
  });

  test('cancels and confirms document deletion', async ({ page, request }) => {
    const user = createTestUser('dashboard-delete');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Delete me')
    );

    await loginViaUi(page, user);

    const actions = page.getByRole('button', {
      name: `Document actions for ${document.title}`,
    });
    const link = page.getByRole('link', {
      name: document.title,
      exact: true,
    });

    await actions.click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();

    const dialog = page.getByRole('alertdialog', { name: 'Delete Document' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(link).toBeVisible();

    await actions.click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();

    await expect(link).toHaveCount(0);
    await expect
      .poll(
        async () => {
          const response = await request.get(
            `${API_BASE_URL}/api/documents/${document.id}`,
            { headers: authHeaders(registered.accessToken) }
          );
          return response.status();
        },
        { message: 'Expected the deleted document to return 404', timeout: 10_000 }
      )
      .toBe(404);
  });

  test('shows a retryable error when the document list cannot load', async ({
    page,
    request,
  }) => {
    const user = createTestUser('dashboard-error');
    const registered = await registerUser(request, user);
    const document = await createDocument(
      request,
      registered.accessToken,
      uniqueTitle('Recovered')
    );

    // React StrictMode can issue the list request twice in development, so
    // reject every list request until the retry button is pressed.
    let failListRequests = true;
    await page.route('**/api/documents', async (route) => {
      if (route.request().method() === 'GET' && failListRequests) {
        await route.abort('failed');
        return;
      }
      await route.continue();
    });

    await loginViaUi(page, user);
    await expect(page.getByText('Documents could not be loaded')).toBeVisible();

    failListRequests = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(
      page.getByRole('link', { name: document.title, exact: true })
    ).toBeVisible();

    await page.unroute('**/api/documents');
  });
});
