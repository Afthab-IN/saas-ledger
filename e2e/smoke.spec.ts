import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Every test runs against `vite preview`, which serves the same headers as vercel.json, so the app is
// exercised under the production Content Security Policy. Any console error, page error or CSP
// violation fails the test.

type Watched = Page & { __errors: string[] };

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  (page as Watched).__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as Watched).__errors).toEqual([]);
});

const lead = (page: Page) => page.locator('main h1').first();
const receipt = (page: Page) => page.getByRole('article', { name: 'Annual software statement' });
const total = (page: Page) => receipt(page).locator('.rc-total dd');

test('the statement prints the bill and explains itself', async ({ page }) => {
  await page.goto('/');
  await expect(lead(page)).toContainText('$692,693');
  await expect(lead(page)).toContainText('a year on 35 software tools.');
  await expect(page.locator('.st-claim')).toContainText('$84,856');
  await expect(receipt(page).getByRole('button', { name: /^ChartWell EHR, 120 seats/ })).toBeVisible();
  await expect(total(page)).toHaveText('692,692.80');
  // The margin note opens on the tool with the most to take back.
  await expect(page.getByRole('complementary', { name: 'Notes on ScribeLeaf' })).toBeVisible();

  const welcome = page.getByRole('complementary', { name: 'How to read this' });
  await expect(welcome).toBeVisible();
  await welcome.getByRole('button', { name: 'Got it' }).click();
  await expect(welcome).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.reload();
  await expect(lead(page)).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'How to read this' })).toHaveCount(0);

  await page.getByRole('button', { name: 'About' }).click();
  const about = page.getByRole('dialog', { name: 'What this is' });
  await expect(about).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(about).toBeHidden();
});

test('ticking a saving prints it in red and the receipt adds up again', async ({ page }) => {
  await page.goto('/');
  const line = receipt(page).getByRole('button', { name: /^ScribeLeaf: Release 8 unused seats/ });
  await expect(line).toHaveAttribute('aria-pressed', 'false');
  await line.click();
  await expect(line).toHaveAttribute('aria-pressed', 'true');
  await expect(line).toContainText('-11,424.00');
  await expect(total(page)).toHaveText('681,268.80');
  await expect(page.locator('.tally-cap')).toContainText('$11,424 a year from 1 saving');

  // Idle seats are measured after the unused ones are gone, so the lines never double count.
  const idle = receipt(page).getByRole('button', { name: /^ScribeLeaf: Reclaim 7 idle seats/ });
  await idle.click();
  await expect(total(page)).toHaveText('671,272.80');

  // The plan survives a reload.
  await page.waitForTimeout(300);
  await page.reload();
  await expect(
    receipt(page).getByRole('button', { name: /^ScribeLeaf: Release 8 unused seats/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(total(page)).toHaveText('671,272.80');

  // The safe ones are the high-confidence findings: unused seats and annual billing.
  await page.getByRole('button', { name: 'Take the safe ones' }).click();
  await expect(page.locator('.rc-foot')).toContainText('Savings taken (24)');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the plan (CSV)' }).click();
  expect((await download).suggestedFilename()).toBe('cedarline-savings-plan-2026-12-31.csv');

  await page.getByRole('button', { name: 'Clear the plan' }).click();
  await expect(total(page)).toHaveText('692,692.80');
});

test('a duplicate that would move patient data to a tool without a BAA is blocked', async ({ page }) => {
  await page.goto('/');
  await receipt(page)
    .getByRole('button', { name: /^SignRight, 10 seats/ })
    .click();
  await expect(page).toHaveURL(/tool=signright/);
  const note = page.getByRole('complementary', { name: 'Notes on SignRight' });
  await expect(note).toContainText('InkPath has no Business Associate Agreement');
  await expect(note.getByRole('button', { name: 'Add to plan' })).toHaveCount(2);
});

test('the statement prints as a plain receipt', async ({ page }) => {
  await page.goto('/');
  await expect(lead(page)).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Take the safe ones' })).toBeHidden();
  await expect(receipt(page)).toBeVisible();
});

test('the ledger filters, sorts and exports', async ({ page }) => {
  await page.goto('/ledger');
  await expect(lead(page)).toHaveText('Ledger');
  await expect(page.getByText('Showing 35 of 35')).toBeVisible();
  await expect(page.locator('.lg-table tbody tr').first()).toContainText('ChartWell EHR');

  await page.getByLabel('Show').selectOption('nobaa');
  await expect(page.getByText('Showing 1 of 35')).toBeVisible();
  await expect(page.locator('.lg-table tbody tr')).toContainText('Dropbin Business');
  await page.getByLabel('Show').selectOption('all');

  await page.getByLabel('Find').fill('okafor');
  await expect(page.getByText('Showing 7 of 35')).toBeVisible();
  await page.getByLabel('Find').fill('nothing like this');
  await expect(page.getByText('Nothing on the ledger matches that.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear the filters' }).click();

  await page.getByRole('button', { name: 'Tool' }).click();
  await expect(page.locator('.lg-table tbody tr').first()).toContainText('BackVault for 365');
  await expect(page).toHaveURL(/sort=name/);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  expect((await download).suggestedFilename()).toBe('cedarline-saas-ledger-2026-12-31.csv');

  await page.getByRole('link', { name: 'Dropbin Business' }).click();
  await expect(lead(page)).toHaveText('Dropbin Business');
  await expect(page.getByText('there is no Business Associate Agreement with Dropbin')).toBeVisible();
});

test('editing a record checks the numbers and re-runs the savings', async ({ page }) => {
  await page.goto('/ledger/scribeleaf');
  await expect(lead(page)).toHaveText('ScribeLeaf');
  const savings = page.getByRole('region', { name: 'Savings' });
  await expect(savings).toContainText('Release 8 unused seats');

  await page.getByLabel('Seats assigned', { exact: true }).fill('31');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('alert')).toHaveText('One field needs attention.');
  await expect(page.getByText('Can not assign more than the 30 seats paid for.')).toBeVisible();

  await page.getByLabel('Seats paid for', { exact: true }).fill('22');
  await page.getByLabel('Seats assigned', { exact: true }).fill('22');
  await page.getByLabel('Active in last 30 days', { exact: true }).fill('20');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The statement and savings have been worked out again.')).toBeVisible();
  await expect(savings).not.toContainText('unused seats');
  await expect(savings).toContainText('Bill annually, 15% off');

  await page.getByRole('button', { name: 'Mark as cancelled' }).click();
  await expect(page.locator('.slip-void')).toHaveText('Cancelled');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Statement' }).click();
  await expect(receipt(page).getByRole('button', { name: /^ScribeLeaf, 22 seats/ })).toHaveClass(/gone/);
});

test('a new subscription joins the ledger', async ({ page }) => {
  await page.goto('/ledger');
  await page.getByRole('link', { name: 'Add a subscription' }).click();
  await expect(lead(page)).toHaveText('Add a subscription');
  await page.getByRole('button', { name: 'Add to the ledger' }).click();
  await expect(page.getByRole('alert')).toContainText('fields need attention');

  await page.getByLabel('Tool name').fill('Shiftwise Rota');
  await page.getByLabel('Vendor').fill('Shiftwise');
  await page.getByLabel('Price per seat per month ($)').fill('4.50');
  await page.getByLabel('Seats paid for', { exact: true }).fill('20');
  await page.getByLabel('Seats assigned', { exact: true }).fill('12');
  await page.getByLabel('Active in last 30 days', { exact: true }).fill('12');
  await page.getByLabel('Next renewal').fill('2027-05-01');
  await page.getByLabel('Owner', { exact: true }).fill('Lauren Mbeki');
  await page.getByRole('button', { name: 'Add to the ledger' }).click();

  await expect(lead(page)).toHaveText('Shiftwise Rota');
  await expect(page).toHaveURL(/\/ledger\/shiftwise-rota$/);
  await expect(page.getByRole('region', { name: 'Savings' })).toContainText('Release 8 unused seats');
  await page.goto('/ledger');
  await expect(page.getByText('Showing 36 of 36')).toBeVisible();
});

test('renewals show the notice deadlines and record decisions', async ({ page }) => {
  await page.goto('/renewals');
  await expect(lead(page)).toHaveText('Renewals');
  await expect(page.getByText('2 are already past the notice date.')).toBeVisible();
  await expect(page.getByRole('img', { name: /Renewals over the next 12 months/ })).toBeVisible();

  const soon = page.getByRole('region', { name: /Within 30 days/ });
  await expect(soon).toContainText('Lockwell Passwords');
  await expect(soon).toContainText('Notice window closed on 21 Dec 2026. It renews automatically.');
  await expect(soon).toContainText('Give notice by 14 Jan 2027 (14 days) to cancel or change it.');

  const decide = page.getByRole('group', { name: 'Decision for MeshGate' });
  await decide.getByRole('button', { name: 'Renegotiate' }).click();
  await expect(decide.getByRole('button', { name: 'Renegotiate' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
  await page.reload();
  await expect(
    page.getByRole('group', { name: 'Decision for MeshGate' }).getByRole('button', { name: 'Renegotiate' }),
  ).toHaveAttribute('aria-pressed', 'true');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Add notice deadlines to a calendar' }).click();
  expect((await download).suggestedFilename()).toBe('cedarline-notice-deadlines-2026-12-31.ics');
});

test('unlisted apps are scored, and can be revoked or brought onto the ledger', async ({ page }) => {
  await page.goto('/unlisted');
  await expect(lead(page)).toHaveText('Apps nobody bought');
  await expect(page.getByText(/Staff clicked Allow 148 times in 90 days/)).toBeVisible();
  const list = page.getByRole('list', { name: 'Unlisted apps, riskiest first' });
  await expect(list.getByRole('listitem')).toHaveCount(12);
  await expect(page.getByRole('heading', { level: 2, name: 'PDFNimbus' })).toBeVisible();

  await list.getByRole('button', { name: /^TranscribeMate/ }).click();
  await expect(page).toHaveURL(/app=transcribemate-app/);
  await expect(
    page.getByText('Read, change and delete every file you can open', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/7 of them work in Clinical/)).toBeVisible();
  await page.getByRole('button', { name: 'Ask IT to revoke' }).click();
  await expect(page.getByText(/Ticket text: remove the consent for TranscribeMate/)).toBeVisible();
  await expect(list.getByRole('button', { name: /^TranscribeMate/ })).toContainText('Revoke requested');

  await list.getByRole('button', { name: /^Gridnote/ }).click();
  await page.getByRole('button', { name: 'Add to the ledger' }).click();
  await expect(lead(page)).toHaveText('Gridnote');
  await page.goto('/unlisted');
  await expect(
    page.getByRole('list', { name: 'Unlisted apps, riskiest first' }).getByRole('listitem'),
  ).toHaveCount(11);
  await expect(page.getByText(/and 1 has since been added/)).toBeVisible();
});

test('spend splits the bill and forecasts the cash', async ({ page }) => {
  await page.goto('/spend');
  await expect(lead(page)).toHaveText('Spend');
  await expect(page.locator('.sp-fig')).toHaveText('$4,276');
  await expect(page.getByRole('row', { name: /Paid for, not assigned/ })).toContainText('$37,247');
  await expect(page.getByRole('img', { name: /Biggest month Jun 2027/ })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  expect((await download).suggestedFilename()).toBe('cedarline-spend-by-department-2026-12-31.csv');
});

test('reset puts the seeded ledger back', async ({ page }) => {
  await page.goto('/');
  await receipt(page)
    .getByRole('button', { name: /^ScribeLeaf: Release 8 unused seats/ })
    .click();
  await expect(total(page)).toHaveText('681,268.80');
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Click again to reset' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Demo data reset' })).toBeVisible();
  await expect(total(page)).toHaveText('692,692.80');
});

test('unknown routes and tools show a friendly page', async ({ page }) => {
  await page.goto('/no-such-place');
  await expect(lead(page)).toHaveText('No such page on this statement');
  await page.getByRole('link', { name: 'Back to the statement' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/ledger/nope');
  await expect(lead(page)).toHaveText('No tool called nope');
});

test('keyboard users can skip to the content and see where focus is', async ({ page }) => {
  await page.goto('/');
  await expect(lead(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle);
  expect(outline).toBe('solid');
});

test.describe('phone width', () => {
  test.use({ viewport: { width: 375, height: 812 } });
  for (const path of [
    '/',
    '/ledger',
    '/ledger/dropbin',
    '/ledger/new',
    '/renewals',
    '/unlisted',
    '/spend',
    '/nope',
  ]) {
    test(`no sideways page scroll on ${path}`, async ({ page }) => {
      await page.goto(path);
      await lead(page).waitFor();
      await page.waitForTimeout(300);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(375);
    });
  }

  test('tapping a receipt line opens the note as a sheet', async ({ page }) => {
    await page.goto('/');
    const note = page.getByRole('complementary', { name: /^Notes on/ });
    await expect(note).toBeHidden();
    await receipt(page)
      .getByRole('button', { name: /^Dropbin Business, 30 seats/ })
      .click();
    await expect(page.getByRole('complementary', { name: 'Notes on Dropbin Business' })).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('complementary', { name: /^Notes on/ })).toBeHidden();
  });
});

test('the preview server sends the production CSP and the app runs under it', async ({ page }) => {
  const res = await page.goto('/');
  const headers = res?.headers() ?? {};
  const csp = headers['content-security-policy'] ?? '';
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("style-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('no-referrer');
  await expect(lead(page)).toBeVisible();
  for (const path of ['/ledger', '/ledger/chartwell', '/ledger/new', '/renewals', '/unlisted', '/spend']) {
    await page.goto(path);
    await expect(lead(page)).toBeVisible();
  }
});

test('built HTML has no inline scripts or styles, so the strict CSP holds', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)];
  expect(inline).toEqual([]);
  expect(html).not.toMatch(/\sstyle="/);
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    headers: { headers: { key: string; value: string }[] }[];
  };
  const csp = vercel.headers[0]?.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');
  expect(csp).toContain("frame-ancestors 'none'");
});
