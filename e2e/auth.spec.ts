import { test, expect } from './support/fixtures';
import { createTestUser, registerUser } from './support/api';
import { loginViaUi, logoutViaUi, registerViaUi } from './support/ui';

test.describe('Authentication', () => {
  test('redirects unauthenticated visitors to the login page', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    await page.goto('/documents/does-not-exist');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('registers a new account through the UI', async ({ page }) => {
    const user = createTestUser('register');

    await registerViaUi(page, user);

    await expect(page.getByRole('banner').getByText(user.name)).toBeVisible();
    await expect(page.getByText('Account created!')).toBeVisible();
  });

  test('shows inline validation and a server error for invalid credentials', async ({
    page,
    request,
  }) => {
    const user = createTestUser('login');
    await registerUser(request, user);

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    // Client-side validation is announced inline and linked to the inputs.
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Email is required.')).toBeVisible();
    await expect(page.getByText('Password is required.')).toBeVisible();
    await expect(page.getByLabel('Email address')).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true'
    );

    // Server-side rejection stays on the page and is exposed as an alert.
    await page.getByLabel('Email address').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill('Wrong-Password-123!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'Invalid email or password.' })
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('signs out and protects the dashboard again', async ({ page }) => {
    const user = createTestUser('logout');

    await registerViaUi(page, user);
    await logoutViaUi(page);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('redirects authenticated users away from login and register', async ({
    page,
  }) => {
    const user = createTestUser('session');

    await registerViaUi(page, user);

    // A full navigation restores the session from the HttpOnly refresh cookie.
    await page.goto('/login');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/register');
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('logs in with an existing account', async ({ page, request }) => {
    const user = createTestUser('existing');
    await registerUser(request, user);

    await loginViaUi(page, user);

    await expect(page.getByRole('banner').getByText(user.name)).toBeVisible();
  });
});
