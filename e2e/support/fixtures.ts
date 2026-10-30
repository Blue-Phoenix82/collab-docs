import { test as base, expect } from '@playwright/test';
import type { BrowserContext } from '@playwright/test';

/**
 * The client stylesheet imports Google Fonts. In offline or restricted CI
 * environments that request can hang and prevent the page's `load` event from
 * firing, making navigation time out even though the app rendered. Blocking the
 * font hosts keeps the suite deterministic without changing application code.
 */
export async function blockExternalFonts(context: BrowserContext): Promise<void> {
  await context.route(
    /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//,
    (route) => route.abort()
  );
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await blockExternalFonts(context);
    await use(context);
  },
});

export { expect };
