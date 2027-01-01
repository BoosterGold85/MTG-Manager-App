import type { Page } from '@playwright/test';

// A small deterministic PNG (1x1 grey pixel). Card images are fixtures, not network dependencies.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

/** Serves every Scryfall image request from a local fixture so tests never depend on external image hosts. */
export async function routeCardImages(page: Page) {
  await page.route(/^https:\/\/(cards|c1|c2|c3)\.scryfall\.io\//, (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG }),
  );
}
