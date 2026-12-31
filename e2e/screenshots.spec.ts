import { test, type Page } from '@playwright/test';

// Writes the README screenshots. Run with `pnpm screenshots`.
const out = (name: string) => `docs/screenshots/${name}.png`;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function settle(page: Page) {
  await page.locator('main h1').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

test('statement', async ({ page }) => {
  await page.goto('/');
  await settle(page);
  await page.getByRole('button', { name: 'Got it' }).click();
  for (const name of [
    /^ScribeLeaf: Release 8 unused seats/,
    /^ScribeLeaf: Reclaim 7 idle seats/,
    /^TeleVisit Health: Bill annually/,
    /^ChartWell EHR: Release 4 unused seats/,
  ])
    await page.getByRole('button', { name }).click();
  await page.getByRole('button', { name: /^ScribeLeaf, 30 seats/ }).click();
  await page.mouse.move(8, 890);
  await page.waitForTimeout(400);
  await page.screenshot({ path: out('statement') });
});

test('renewals', async ({ page }) => {
  await page.goto('/renewals');
  await settle(page);
  await page.screenshot({ path: out('renewals') });
});

test('unlisted apps', async ({ page }) => {
  await page.goto('/unlisted?app=transcribemate-app');
  await settle(page);
  await page.screenshot({ path: out('unlisted') });
});

test('ledger', async ({ page }) => {
  await page.goto('/ledger');
  await settle(page);
  await page.screenshot({ path: out('ledger') });
});
