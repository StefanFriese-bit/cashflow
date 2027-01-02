import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fixture, withGroceries, withTravel } from '../tests/fixture';

/** Headers start closed. Most tests are about the lines under them: for those every header is opened as it appears. */
async function openHeaders(on: Page | BrowserContext) {
  await on.addInitScript(() => {
    const seen = new Set<string>();
    new MutationObserver(() => {
      const tab = document.querySelector('.gr-tabs [aria-selected="true"]')?.textContent || '';
      for (const b of document.querySelectorAll<HTMLElement>('.gr-card .band-head[aria-expanded="false"]')) {
        const k = tab + b.querySelector('b')!.textContent;
        if (!seen.has(k)) {
          seen.add(k);
          b.click();
          return; // one at a time: the next follows when this one is drawn
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

async function open(page: Page, when: string, hash = '#/today', extra: Record<string, string> = {}, plan = fixture()) {
  await page.clock.setFixedTime(new Date(when));
  const data = JSON.stringify(plan);
  await openHeaders(page);
  await page.addInitScript(
    ([d, x]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('cashflow-state-v1', d);
        localStorage.setItem('cashflow-me', 'a');
        for (const [k, v] of Object.entries(JSON.parse(x))) localStorage.setItem(k, v as string);
        sessionStorage.setItem('seeded', '1');
      }
    },
    [data, JSON.stringify(extra)] as const,
  );
  await page.goto(hash);
  if (hash !== '#/today') {
    // the due-soon pop-up shows on any page when the app opens; close it like a person would
    await page.locator('main h1').first().waitFor();
    await page.waitForTimeout(300);
    const pop = page.getByRole('alertdialog', { name: 'Payments due soon' });
    await page.addLocatorHandler(pop, () => pop.getByRole('button', { name: 'OK' }).click()); // whenever it comes up, on a slow machine too
  }
}

async function noSideScroll(page: Page) {
  const [sw, w] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw).toBeLessThanOrEqual(w + 1);
}

test('today: balances, the due-soon pop-up, ticking a payment off', async ({ page }) => {
  await open(page, '2026-11-30T09:00:00Z');
  await expect(page.getByRole('heading', { name: /Good morning, Alex/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Bank One: £/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Bank Two: £/ })).toBeVisible();
  const pop = page.getByRole('alertdialog', { name: 'Payments due soon' });
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('Rent');
  await pop.getByRole('button', { name: 'Paid' }).first().click();
  await expect(page.getByRole('button', { name: /Rent: paid/ }).first()).toBeVisible();
  // nothing left due: the pop-up goes away by itself
  await expect(pop).toBeHidden();
  // the pop-up does not come back the same day for the same payments
  await page.reload();
  await expect(page.getByRole('heading', { name: /Good morning/ })).toBeVisible();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await noSideScroll(page);
});

test('payments: check a guessed day, then change a payment’s date for every month', async ({ page }) => {
  await open(page, '2026-11-10T09:00:00Z', '#/payments');
  await page.getByRole('tab', { name: /Day not confirmed/ }).click();
  const rentRow = page.locator('[data-item="rent"]');
  await expect(rentRow).toContainText('1st of every month');
  await rentRow.getByRole('button', { name: 'Rent', exact: false }).first().click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('Day not confirmed');
  await dlg.getByRole('group', { name: 'Days of the month' }).getByRole('button', { name: '1', exact: true }).click();
  await dlg.getByRole('group', { name: 'Days of the month' }).getByRole('button', { name: '3', exact: true }).click();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('tab', { name: /^All/ }).click();
  await expect(page.locator('[data-item="rent"]')).toContainText('3rd of every month');
  await expect(page.locator('[data-item="rent"]')).toContainText('Next: Thu 3 Dec');
  await expect(page.locator('[data-item="rent"]')).not.toContainText('Day not confirmed');
  await noSideScroll(page);
});

test('one payment: move it and skip it, the week shows it', async ({ page }) => {
  await open(page, '2026-11-10T09:00:00Z', '#/weeks');
  if (await page.getByRole('tab', { name: 'List' }).getAttribute('aria-selected') !== 'true') await page.getByRole('tab', { name: 'List' }).click();
  await page.getByRole('tab', { name: 'Both' }).click(); // Weeks starts on your own payments since 08/12/2026
  await page.locator('[data-occ="ctax|2026-12-01"]').getByRole('button').first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Move this one to another date' }).click();
  await dlg.locator('input[type=date]').fill('2026-12-04');
  await dlg.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(dlg).toContainText('planned 1 Dec');
  await dlg.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('[data-occ="ctax|2026-12-01"]')).toContainText('moved');
  await noSideScroll(page);
});

test('the sheet view lists payments by week with the end-of-week balance', async ({ page, isMobile }) => {
  await open(page, '2026-11-10T09:00:00Z', '#/weeks');
  await page.getByRole('tab', { name: 'Sheet' }).click();
  const grid = page.locator('table.grid');
  await expect(grid).toContainText('Bank One — end of week');
  await expect(grid).toContainText('Rent');
  await expect(grid.locator('thead tr.wrow th').nth(1)).toHaveText('9–15 Nov');
  // each month has its own band on top, and a new month starts with a dark line
  await expect(grid.locator('thead tr.mrow th').nth(1)).toHaveText('November 2026');
  await expect(grid.locator('thead tr.mrow th').nth(2)).toHaveText('December 2026');
  await expect(grid.locator('thead tr.wrow th.mstart').first()).toHaveText('7–13 Dec');
  if (!isMobile) await noSideScroll(page);
});

test('us, loans and settings open without problems', async ({ page }) => {
  await open(page, '2026-11-10T09:00:00Z', '#/us');
  await expect(page.getByRole('heading', { name: 'Alex & Sam' })).toBeVisible();
  await noSideScroll(page);
  await page.goto('#/loans');
  await expect(page.getByRole('region', { name: 'Loan Family' })).toContainText('R4,000 left');
  await expect(page.getByRole('region', { name: 'Loan Family' })).toContainText('planned to be clear on');
  await noSideScroll(page);
  await page.goto('#/settings');
  await expect(page.getByText('Not connected — only on this device')).toBeVisible();
  await noSideScroll(page);
});

test('sync: connecting loads the shared plan, a change is saved back', async ({ page }) => {
  const files = new Map<string, { text: string; sha: string }>();
  const shared = fixture(9);
  shared.items.rent.amount = 1999; // as saved by the other phone
  files.set('data.json', { text: JSON.stringify(shared), sha: 's1' });
  let puts = 0;
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    if (req.url().includes('/cashflow-groceries')) return route.fulfill({ status: 404, json: {} }); // the family's store: not set up
    const path = new URL(req.url()).pathname.replace(/^\/repos\/[^/]+\/[^/]+\/?(contents\/)?/, '');
    if (req.method() === 'GET') {
      if (path === '') return route.fulfill({ json: { private: true } });
      const f = files.get(path);
      return f ? route.fulfill({ json: { content: Buffer.from(f.text).toString('base64'), sha: f.sha } }) : route.fulfill({ status: 404, json: {} });
    }
    if (req.method() === 'PUT') {
      const body = req.postDataJSON();
      if (body.sha !== files.get(path)?.sha) return route.fulfill({ status: 409, json: {} });
      puts++;
      files.set(path, { text: Buffer.from(body.content, 'base64').toString(), sha: `s${puts + 1}` });
      return route.fulfill({ json: { content: { sha: `s${puts + 1}` } } });
    }
    return route.fulfill({ status: 405, json: {} });
  });
  await open(page, '2026-11-10T09:00:00Z', '#/settings');
  await page.getByLabel('Access key').fill('github_pat_test');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('Saved — in step with every device')).toBeVisible();
  await page.goto('#/payments');
  await expect(page.locator('[data-item="rent"]')).toContainText('£1,999');
  await page.locator('[data-item="rent"]').getByRole('button').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  // a change on this device reaches the store
  await page.goto('#/weeks');
  if (await page.getByRole('tab', { name: 'List' }).getAttribute('aria-selected') !== 'true') await page.getByRole('tab', { name: 'List' }).click();
  await page.getByRole('button', { name: 'Mark Card in rand as paid' }).first().click();
  await expect.poll(() => puts, { timeout: 8000 }).toBeGreaterThan(0);
  const saved = JSON.parse(files.get('data.json')!.text);
  expect(saved.overrides['sa|2026-11-11'].paid.by).toBe('a');
  expect(saved.repayments['rep-sa|2026-11-11'].amount).toBe(2000);
});

test('loans: a repayment is never counted twice (hand entry + ticking off)', async ({ page }) => {
  await open(page, '2026-11-11T09:00:00Z', '#/loans');
  const card = page.getByRole('region', { name: 'Loan Family' });
  await expect(card).toContainText('Paid R6,000 of R10,000');
  // enter the 11 Nov R2,000 by hand
  await card.getByRole('button', { name: 'Repayment' }).click();
  let dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox').first().fill('2000');
  await expect(dlg.getByRole('alert')).toBeHidden();
  await dlg.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card).toContainText('Paid R8,000 of R10,000');
  // entering it again warns
  await card.getByRole('button', { name: 'Repayment' }).click();
  dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox').first().fill('2000');
  await expect(dlg.getByRole('alert')).toContainText('Already recorded');
  await expect(dlg.getByRole('button', { name: 'Save anyway' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  // ticking off the planned payment for the same day replaces the hand line: still R8,000
  await page.goto('#/today');
  await page.getByRole('button', { name: 'Mark Card in rand as paid' }).first().click();
  const confirmPaid = page.getByRole('dialog');
  if (await confirmPaid.isVisible().catch(() => false)) await confirmPaid.getByRole('button', { name: /Paid|Save/ }).first().click();
  await expect(page.getByRole('button', { name: /Card in rand: paid/ }).first()).toBeVisible();
  await page.goto('#/loans');
  await expect(card).toContainText('Paid R8,000 of R10,000');
  await card.getByRole('button', { name: /History/ }).click();
  await expect(card).toContainText('Card in rand');
  await expect(card.getByRole('button', { name: /Remove repayment/ })).toHaveCount(1); // only the Jan hand line can be removed
  await noSideScroll(page);
});

test('travel: add, change and delete a trip; the cash flow does not move', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await open(page, '2027-01-10T09:00:00Z', '#/travel', {}, withTravel());
  const alex = page.locator('[data-table="away"] [data-person="a"]');
  await expect(alex).toHaveText('Alex270106254'); // allowed 270, used 10, planned 6, left: 270 − 10 (Apr 2026) − 6 (May 2027)
  // nothing confirmed is never shown as zero; someone without a visa is not in the table
  await expect(page.locator('[data-table="away"] [data-person="c"]')).toHaveText('Pat270Trips to confirm');
  await expect(page.locator('[data-person="b"]')).toHaveCount(0);
  // a name opens its trips underneath; the days shown add up to used + planned
  await alex.getByRole('button', { name: 'Alex' }).click();
  await expect(page.locator('[data-row-trip]')).toHaveCount(2);
  await expect(page.locator('[data-row-trip="t1"]')).toContainText('Away 1 Apr – 12 Apr 2026');
  await expect(page.locator('[data-row-trip="t1"] .n')).toHaveText('10days');
  await expect(page.locator('[data-row-trip="t2"] .n')).toHaveText('6days');
  await noSideScroll(page);
  await alex.getByRole('button', { name: 'Alex' }).click();
  await expect(page.locator('[data-row-trip]')).toHaveCount(0);
  // a trip added under a name belongs to that person and stays on this page
  const pat = page.locator('[data-table="away"] [data-person="c"]');
  await pat.getByRole('button', { name: 'Pat', exact: true }).click();
  await expect(page.getByText('No trips entered yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Add a trip' }).click();
  await page.getByLabel('Destination (country)').fill('Farland');
  await page.getByLabel('Left the UK').fill('2027-06-01');
  await page.getByLabel('Back in the UK').fill('2027-06-05');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(pat).toHaveText('Pat27003267');
  await expect(page.locator('[data-row-trip]')).toHaveCount(1);
  await expect(page.locator('[data-row-trip]')).toContainText('Farland');
  await expect(alex).toHaveText('Alex270106254');
  const cash = () => page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('cashflow-state-v1')!);
    return JSON.stringify([s.items, s.overrides, s.balances, s.goals, s.savings, s.settings]);
  });
  const before = await cash();
  await page.getByRole('tab', { name: 'Trips' }).click();
  await page.getByRole('button', { name: 'Add a trip' }).click();
  const dlg = page.getByRole('dialog');
  const save = dlg.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await dlg.getByLabel('Destination (country)').fill('Norland');
  await dlg.getByLabel('Left the UK').fill('2027-02-20');
  await dlg.getByLabel('Back in the UK').fill('2027-02-10');
  await expect(dlg).toContainText('The return is before the day of leaving.');
  await expect(save).toBeDisabled();
  await dlg.getByLabel('Back in the UK').fill('2027-03-06');
  await dlg.getByLabel('Arrived there').fill('2027-02-21');
  await dlg.getByLabel('Left there').fill('2027-03-05');
  await save.click();
  await expect(page.locator('.planned-trips')).toContainText('20 Feb 2027 – 6 Mar 2027');
  await noSideScroll(page);
  await page.getByRole('tab', { name: 'Days' }).click();
  await expect(alex).toHaveText('Alex2701019241');
  await expect(page.locator('[data-table="year"] [data-band="2027-03-01"] [data-person="a"]')).toHaveText('Alex910586');
  await noSideScroll(page);
  // it survives a reload; deleting it puts the count back
  await page.reload();
  await expect(alex).toHaveText('Alex2701019241');
  await page.getByRole('tab', { name: 'Trips' }).click();
  await page.locator('.planned-trips [data-trip]').filter({ hasText: '20 Feb 2027' }).click();
  await dlg.getByRole('button', { name: 'Delete this trip' }).click();
  await page.getByRole('tab', { name: 'Days' }).click();
  await expect(alex).toHaveText('Alex270106254');
  expect(await cash()).toBe(before);
});

test('travel: what-if saves nothing until asked; visas, costs and papers can be filled in', async ({ page }) => {
  await open(page, '2027-01-10T09:00:00Z', '#/travel?s=whatif', {}, withTravel());
  const count = () => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('cashflow-state-v1')!).trips).length);
  await page.getByLabel('Destination (country)').fill('Norland');
  await page.getByLabel('Left the UK').fill('2028-01-20');
  await page.getByLabel('Back in the UK').fill('2028-02-05');
  await expect(page.getByText('May fall while “Renew the visa” is pending')).toBeVisible();
  await expect(page.locator('[data-whatif="away|2025-06-11|a"]')).toContainText('was 254');
  await page.getByLabel('Back in the UK').fill('2028-12-20');
  await expect(page.getByText('This trip breaks a limit.')).toBeVisible();
  expect(await count()).toBe(2);
  await noSideScroll(page);

  await page.getByRole('tab', { name: 'Visas' }).click();
  await expect(page.locator('[data-step="renew"]')).toContainText('£600.00');
  await page.getByRole('button', { name: 'Change Renew the visa' }).click();
  await page.getByRole('textbox', { name: 'Fee, Alex' }).fill('150');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-step="renew"]')).toContainText('£650.00');
  await noSideScroll(page);

  await page.getByRole('tab', { name: 'Papers' }).click();
  await page.locator('[data-gap="arr-b"]').click();
  await page.getByLabel('Date of arrival').fill('2020-01-05');
  await page.getByRole('switch', { name: /Every trip is in the log/ }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-gap="arr-b"]')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Birth certificate' }).click();
  await expect(page.getByText('1 of 1 found')).toBeVisible();
  await noSideScroll(page);
  await page.getByRole('tab', { name: 'Days' }).click();
  await page.getByRole('button', { name: 'Confirm trips for Pat' }).click();
  await page.getByRole('switch', { name: /Every trip is in the log/ }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-table="away"] [data-person="c"]')).toHaveText('Pat27000270');
});

test('groceries: three lists, the two-month alarm, use one up, add two in a row', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await open(page, '2027-01-01T09:00:00Z', '#/today', {}, withGroceries());
  await expect(page).toHaveTitle('LifeLine');
  const pop = page.getByRole('alertdialog', { name: 'Payments due soon' });
  await page.addLocatorHandler(pop, () => pop.getByRole('button', { name: 'OK' }).click()); // whenever it comes up, on a slow machine too
  const cash = () => page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('cashflow-state-v1')!);
    return JSON.stringify([s.items, s.overrides, s.balances, s.goals, s.savings, s.trips, s.settings]);
  });
  const before = await cash();
  const menu = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Groceries/ });
  await expect(menu.locator('.dot')).toHaveText('2');
  // Today says so, and takes you there
  await expect(page.getByText('2 items to use from the Apocalypse Cupboard.')).toBeVisible();
  await expect(page.getByText('First: Baked beans, best before 31 Dec 2026.')).toBeVisible();
  await page.getByRole('button', { name: 'See', exact: true }).click();
  await expect(page.locator('[data-band="past"]')).toContainText('Baked beans');
  await expect(page.locator('[data-band="soon"]')).toContainText('50 days left');
  await expect(page.locator('[data-band="later"]')).toContainText('Rice');
  await expect(page.locator('[data-band="nodate"]')).toContainText('Salt');
  await noSideScroll(page);
  // every + button lies inside the list and every name inside its column, on the narrowest phone too, whatever the name
  const size = page.viewportSize()!;
  for (const width of [size.width, 360]) {
    await page.setViewportSize({ width, height: size.height });
    const over = await page.evaluate(() => {
      const edge = document.querySelector('.gr-card')!.getBoundingClientRect().right;
      const cut = [...document.querySelectorAll('.step button')].filter((b) => b.getBoundingClientRect().right > edge);
      const spill = [...document.querySelectorAll('.groceries .who span')].filter((n) => n.getBoundingClientRect().right > n.closest('th')!.getBoundingClientRect().right);
      return cut.length + spill.length;
    });
    expect(over).toBe(0);
  }
  await page.setViewportSize(size);
  // one less; the last one takes the line and its alarm away
  await page.getByRole('button', { name: 'One less Chopped tomatoes' }).click();
  await expect(page.locator('[data-grocery="g1"] .step input')).toHaveValue('5');
  await page.getByRole('button', { name: 'One less Baked beans' }).click();
  await expect(page.locator('[data-grocery="g3"]')).toHaveCount(0);
  await expect(menu.locator('.dot')).toHaveText('1');
  // the fridge keeps a line at 0
  await page.getByRole('tab', { name: 'Fridge' }).click();
  await page.getByRole('button', { name: 'One less Milk' }).click();
  await expect(page.locator('[data-grocery="g5"] .step input')).toHaveValue('0');
  await expect(page.getByRole('button', { name: 'One less Milk' })).toBeDisabled();
  // the pantry: two in a row without closing the form
  await page.getByRole('tab', { name: 'Pantry' }).click();
  await expect(page.getByText('Nothing listed yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Add an item' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: /^Save in|^First choose/ })).toBeDisabled();
  await dlg.getByLabel('Item', { exact: true }).fill('Pasta');
  await dlg.getByLabel('How many').fill('3');
  await expect(dlg.getByRole('button', { name: 'First choose where it goes' })).toBeDisabled();
  await expect(dlg.getByRole('button', { name: 'Save and add another' })).toBeDisabled();
  await dlg.getByRole('tab', { name: 'Pantry' }).click();
  await dlg.getByRole('button', { name: 'Save and add another' }).click();
  await expect(dlg.getByLabel('Item', { exact: true })).toHaveValue('');
  await dlg.getByLabel('Item', { exact: true }).fill('Honey');
  // moved to the reserve, it asks for a date
  await dlg.getByRole('tab', { name: 'Apocalypse Cupboard' }).click();
  await dlg.getByLabel('Best before').fill('2027-02-01');
  await noSideScroll(page);
  await dlg.getByRole('button', { name: /^Save in/ }).click();
  await expect(page.locator('[data-grocery]')).toHaveCount(1);
  await expect(page.locator('[data-grocery]')).toContainText('Pasta');
  await expect(menu.locator('.dot')).toHaveText('2');
  // household things: a plain list, no dates
  await page.getByRole('tab', { name: 'Household' }).click();
  await page.getByRole('button', { name: 'Add an item' }).click();
  await dlg.getByLabel('Item', { exact: true }).fill('Bin liners');
  await dlg.getByRole('tab', { name: 'Household' }).click();
  await expect(dlg.getByLabel('Best before')).toHaveCount(0);
  await dlg.getByRole('button', { name: /^Save in/ }).click();
  await expect(page.locator('[data-grocery]')).toHaveCount(1);
  await expect(menu.locator('.dot')).toHaveText('2');
  // it survives a reload, and nothing in the cash flow moved
  await page.reload();
  await page.getByRole('tab', { name: 'Apocalypse Cupboard' }).click();
  await expect(page.locator('[data-band="soon"]')).toContainText('Honey');
  expect(await cash()).toBe(before);
});

test('groceries: butter to the freezer and back, and the word to take one out', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  const s = withGroceries();
  s.groceries = {
    b: { id: 'b', place: 'fridge', name: 'Butter, slightly salted organic', size: '250 g', qty: 3, u: 1 },
    v: { id: 'v', place: 'fridge', name: 'Vegetarian sausages', size: 'pack of 8', qty: 1, u: 1 },
    c: { id: 'c', place: 'fridge', name: 'Cheddar', qty: 3, u: 1 },
  };
  await open(page, '2027-01-02T09:00:00Z', '#/groceries', {}, s);
  const pop = page.getByRole('alertdialog', { name: 'Payments due soon' });
  await page.addLocatorHandler(pop, () => pop.getByRole('button', { name: 'OK' }).click()); // whenever it comes up, on a slow machine too
  const menu = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Groceries/ });
  const count = (id: string) => page.locator(`[data-grocery="${id}"] .step input`);
  const butter = page.locator('[data-grocery="b"]');
  // nothing cut off or spilling over, on the narrowest phone too, the four tabs included
  const fits = async () => {
    const size = page.viewportSize()!;
    for (const width of [size.width, 360]) {
      await page.setViewportSize({ width, height: size.height });
      await noSideScroll(page);
      const bad = await page.evaluate(() => {
        const spill = [...document.querySelectorAll('.groceries td button, .groceries td .pick, .groceries .who span')].filter((n) => {
          const c = n.closest('td, th')!.getBoundingClientRect();
          const r = n.getBoundingClientRect();
          return r.right > c.right + 0.5 || r.left < c.left - 0.5;
        });
        const tabs = [...document.querySelectorAll('.gr-seg .seg')].filter((n) => n.scrollWidth > n.clientWidth);
        return spill.length + tabs.length;
      });
      expect(bad).toBe(0);
    }
    await page.setViewportSize(size);
  };
  await fits();
  // three there: it asks how many, and closing it moves nothing
  const ask = page.getByRole('dialog').filter({ hasText: 'Move to the freezer' });
  await butter.getByLabel(/^Move Butter/).selectOption('freezer');
  await expect(ask).toContainText('3 in the fridge. How many move?');
  await noSideScroll(page);
  await ask.getByRole('button', { name: 'Close' }).click();
  await expect(ask).toHaveCount(0);
  await expect(count('b')).toHaveValue('3');
  await butter.getByLabel(/^Move Butter/).selectOption('freezer');
  await ask.getByRole('button', { name: 'Move 2' }).click();
  await expect(ask).toHaveCount(0);
  // all the cheddar: nothing of it stays behind in the fridge
  await page.getByLabel(/^Move Cheddar/).selectOption({ label: 'Freezer' });
  await ask.getByRole('button', { name: 'All 3' }).click();
  await expect(page.locator('[data-grocery="c"]')).toHaveCount(0);
  await expect(count('b')).toHaveValue('1');
  await expect(butter).toContainText('2 in the freezer');
  await expect(menu.locator('.dot')).toHaveCount(0);
  // one pack of sausages: it goes without asking, off the fridge list, and nothing asks for it back
  await page.getByLabel(/^Move Vegetarian/).selectOption('freezer');
  await expect(page.locator('[data-grocery="v"]')).toHaveCount(0);
  await expect(menu.locator('.dot')).toHaveCount(0);
  // the butter is finished: the fridge, the menu and Today all say so
  await page.getByRole('button', { name: /^One less Butter/ }).click();
  await expect(menu.locator('.dot')).toHaveText('1');
  await expect(page.locator('[data-band="out"]')).toContainText('Butter');
  await fits();
  await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Today/ }).click();
  await expect(page.getByText('Take out of the freezer: Butter, slightly salted organic.')).toBeVisible();
  await page.getByRole('button', { name: 'See', exact: true }).click();
  await page.getByRole('button', { name: /^Take one Butter.* out of the freezer$/ }).click();
  await expect(page.locator('[data-band="out"]')).toHaveCount(0);
  await expect(count('b')).toHaveValue('1');
  await expect(menu.locator('.dot')).toHaveCount(0);
  // the freezer has its own counts, and sends things back
  await page.getByRole('tab', { name: 'Freezer' }).click();
  await expect(count('b')).toHaveValue('1');
  await expect(butter).toContainText('1 in the fridge');
  await expect(count('v')).toHaveValue('1');
  await expect(count('c')).toHaveValue('3');
  await fits();
  await page.getByLabel(/^Move Vegetarian/).selectOption('fridge');
  await expect(page.locator('[data-grocery="v"]')).toHaveCount(0);
  // the form: both counts, and its own "low"
  await butter.locator('.who').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByLabel('In the fridge')).toHaveValue('1');
  await dlg.getByLabel('Reserve in the freezer (optional)').fill('4');
  await dlg.getByRole('tab', { name: '1 left' }).click();
  await fits();
  // out of the fridge altogether, the freezer's packs are counted in; back again, as it was
  await dlg.getByRole('tab', { name: 'Pantry' }).click();
  await expect(dlg.getByLabel('How many')).toHaveValue('5');
  await dlg.getByRole('tab', { name: 'Fridge' }).click();
  await dlg.getByLabel('Reserve in the freezer (optional)').fill('4');
  await dlg.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(count('b')).toHaveValue('4');
  await expect(menu.locator('.dot')).toHaveText('1'); // 1 left is low for butter now
  await page.reload();
  await page.getByRole('tab', { name: 'Fridge' }).click();
  await expect(page.locator('[data-band="out"]')).toContainText('4 in the freezer');
});

test('groceries: single things counted, moved in whole packs', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  const s = withGroceries();
  s.groceries = {
    s: { id: 's', place: 'fridge', name: 'Vegetarian sausages', qty: 24, per: 8, u: 1 },
    l: { id: 'l', place: 'household', name: 'Bin liners, extra long', qty: 110, per: 22, u: 1 },
  };
  await open(page, '2027-01-02T09:00:00Z', '#/groceries', {}, s);
  const pop = page.getByRole('alertdialog', { name: 'Payments due soon' });
  await page.addLocatorHandler(pop, () => pop.getByRole('button', { name: 'OK' }).click()); // whenever it comes up, on a slow machine too
  const row = (id: string) => page.locator(`[data-grocery="${id}"]`);
  await expect(row('s')).toContainText('3 packs of 8');
  await row('s').getByLabel(/^Move Veg/).selectOption('freezer');
  const ask = page.getByRole('dialog').filter({ hasText: 'Move to the freezer' });
  await noSideScroll(page);
  await expect(ask.getByRole('button', { name: 'Move 24' })).toHaveCount(0);
  await ask.getByLabel('Or another number').fill('25');
  await expect(ask.getByRole('button', { name: 'Move', exact: true })).toBeDisabled(); // more than there are
  await ask.getByLabel('Or another number').fill('3');
  await ask.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(row('s')).toContainText('2 packs of 8 + 5');
  await expect(row('s')).toContainText('3 units in the freezer');
  await row('s').getByLabel(/^Move Veg/).selectOption('freezer');
  await ask.getByRole('button', { name: 'Move 16' }).click();
  await expect(row('s').locator('.step input')).toHaveValue('5');
  // three figures still fit, on the narrowest phone too
  await page.getByRole('tab', { name: 'Household' }).click();
  await expect(row('l').locator('.step input')).toHaveValue('110');
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: size.height });
  const cut = await page.evaluate(() => [...document.querySelectorAll('.step button')].filter((b) => b.getBoundingClientRect().right > b.closest('td')!.getBoundingClientRect().right + 0.5).length);
  expect(cut).toBe(0);
  await page.setViewportSize(size);
  await row('l').getByRole('button', { name: /^One less/ }).click();
  await expect(row('l')).toContainText('4 packs of 22 + 21');
  await row('l').locator('.who').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByLabel('Units in one pack (optional)')).toHaveValue('22');
  await dlg.getByLabel('How many').fill('44');
  await expect(dlg).toContainText('2 packs of 22');
  await dlg.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row('l').locator('.step input')).toHaveValue('44');
});

test('groceries: from the pantry to the Apocalypse Cupboard with a date, and back out', async ({ page }) => {
  const s = withGroceries();
  s.groceries = {
    c: { id: 'c', place: 'pantry', name: 'Chickpeas', size: '380 g, organic', qty: 5, u: 1 },
    h: { id: 'h', place: 'pantry', name: 'Honey', qty: 1, u: 1 },
  };
  await open(page, '2027-01-02T09:00:00Z', '#/groceries?s=pantry', {}, s);
  const pop = page.getByRole('alertdialog', { name: 'Payments due soon' });
  await page.addLocatorHandler(pop, () => pop.getByRole('button', { name: 'OK' }).click()); // whenever it comes up, on a slow machine too
  const menu = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Groceries/ });
  const list = page.locator('.gr-card');
  const ask = page.getByRole('dialog').filter({ hasText: 'Move to the Apocalypse Cupboard' });
  const chick = page.getByLabel(/^Move Chickpeas/).filter({ visible: true });
  await expect(chick.locator('option:not([hidden])')).toHaveText(['Fridge', 'Freezer', 'Household', 'Apocalypse Cupboard']);
  await chick.selectOption('ac');
  await ask.getByLabel('Best before').fill('2027-02-15');
  await noSideScroll(page);
  await ask.getByRole('button', { name: 'Move 2' }).click();
  await expect(page.locator('[data-grocery="c"] .step input')).toHaveValue('3');
  await expect(menu.locator('.dot')).toHaveText('1'); // its alarm works at once
  // one honey: still asks, for the date; then it is off the pantry
  await page.getByLabel(/^Move Honey/).filter({ visible: true }).selectOption('ac');
  await ask.getByRole('button', { name: 'Move it' }).click();
  await expect(list).not.toContainText('Honey');
  await page.getByRole('tab', { name: 'Apocalypse Cupboard' }).click();
  await expect(page.locator('[data-band="soon"]')).toContainText('Chickpeas');
  await expect(page.locator('[data-band="nodate"]')).toContainText('Honey');
  // nothing cut off, on the narrowest phone too
  const size = page.viewportSize()!;
  for (const width of [size.width, 360]) {
    await page.setViewportSize({ width, height: size.height });
    await noSideScroll(page);
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll('.groceries td button, .groceries td .pick, .groceries .who span')].filter((n) => {
        const c = n.closest('td, th')!.getBoundingClientRect();
        const r = n.getBoundingClientRect();
        return r.width > 0 && (r.right > c.right + 0.5 || r.left < c.left - 0.5);
      }).length,
    );
    expect(bad).toBe(0);
    // the count is the last column, right up to the edge: no empty column beside it squeezing the names
    const gap = await page.evaluate(() => document.querySelector('.gr-card')!.getBoundingClientRect().right - document.querySelector('.groceries td.qty')!.getBoundingClientRect().right);
    expect(gap).toBeLessThan(3);
    // a band is one colour from edge to edge
    const colours = await page.evaluate(() => new Set([...document.querySelectorAll('.groceries tr.band > *')].map((n) => getComputedStyle(n).backgroundColor)).size);
    expect(colours).toBe(1);
  }
  await page.setViewportSize(size);
  // back to the pantry: added to the three that stayed
  await chick.selectOption('pantry');
  await page.getByRole('dialog').getByRole('button', { name: 'All 2' }).click();
  await expect(list).not.toContainText('Chickpeas');
  await page.getByRole('tab', { name: 'Pantry' }).click();
  await expect(page.locator('[data-grocery]')).toHaveCount(1);
  await expect(page.locator('[data-grocery="c"] .step input')).toHaveValue('5');
});
