import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { withGroceries } from '../tests/fixture';

const FAMILY = 'github_pat_family';
const MINE = 'github_pat_mine';
const NOW = '2027-01-02T09:00:00Z';

/** GitHub, stood in for: two private stores, and which key opens which. */
function gitHub(plan: object) {
  const stores: Record<string, Record<string, { text: string; sha: string }>> = { 'cashflow-data': { 'data.json': { text: JSON.stringify(plan), sha: 's0' } }, 'cashflow-groceries': {} };
  const opens: Record<string, string[]> = { [MINE]: ['cashflow-data', 'cashflow-groceries'], [FAMILY]: ['cashflow-groceries'] };
  const asked: string[] = [];
  let n = 0;
  const on = async (ctx: BrowserContext, headers = true) => {
    if (headers) await openHeaders(ctx);
    await ctx.route('https://api.github.com/**', async (route) => {
      const q = route.request();
      const key = (await q.headerValue('authorization'))!.replace('Bearer ', '');
      const [, , , repo, , file] = new URL(q.url()).pathname.split('/');
      asked.push(`${key} ${repo}`);
      const json = (status: number, body: unknown) => route.fulfill({ status, json: body, headers: { 'access-control-allow-origin': '*' } });
      if (!opens[key]?.includes(repo)) return json(404, {});
      if (!file) return json(200, { private: true });
      const cur = stores[repo][file];
      if (q.method() === 'GET') return cur ? json(200, { content: Buffer.from(cur.text).toString('base64'), sha: cur.sha }) : json(404, {});
      const body = q.postDataJSON();
      if ((cur?.sha || null) !== (body.sha || null)) return json(409, {});
      stores[repo][file] = { text: Buffer.from(body.content, 'base64').toString(), sha: `s${++n}` };
      return json(200, { content: { sha: `s${n}` } });
    });
  };
  return { on, stores, asked, groceries: () => JSON.parse(stores['cashflow-groceries']['groceries.json'].text).groceries };
}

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

async function noSideScroll(page: Page) {
  const size = page.viewportSize()!;
  for (const width of [size.width, 360]) {
    await page.setViewportSize({ width, height: size.height });
    const [sw, w] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(sw).toBeLessThanOrEqual(w + 1);
    const cut = await page.evaluate(() => [...document.querySelectorAll('.changes button, .gr-tabs button')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent));
    expect(cut).toEqual([]);
  }
  await page.setViewportSize(size);
}

const plan = () => {
  const s = withGroceries();
  s.groceries = {
    m: { id: 'm', place: 'fridge', name: 'Milk, semi-skimmed', size: '2 litres', qty: 2, u: 1 },
    t: { id: 't', place: 'pantry', name: 'Chopped tomatoes', size: '400 g tin', qty: 4, u: 1 },
    b: { id: 'b', place: 'freezer', name: 'Butter', qty: 3, u: 1 },
    e: { id: 'e', place: 'fridge', name: 'Eggs', qty: 12, per: 12, u: 1 },
  };
  return s;
};

test('the family’s link: milk in three taps, the groceries only, and back into LifeLine', async ({ browser, baseURL }, info) => {
  const use = info.project.use;
  const gh = gitHub(plan());
  const mine = await browser.newContext({ ...use, serviceWorkers: 'block' });
  await gh.on(mine);
  const a = await mine.newPage();
  await a.clock.setFixedTime(new Date(NOW));
  await a.addInitScript((k) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('cashflow-me', 'a');
    localStorage.setItem('cashflow-conn', JSON.stringify({ owner: 'o', repo: 'cashflow-data', token: k }));
  }, MINE);
  await a.goto(`${baseURL}#/settings`);
  await expect(a.getByText('In step').first()).toBeVisible();
  // a key that opens the money is refused; the right one makes the link
  await a.getByLabel('The family’s access key').fill(MINE);
  await a.getByRole('button', { name: 'Make the link' }).click();
  await expect(a.getByText('with all the money in it')).toBeVisible();
  await a.getByLabel('The family’s access key').fill(FAMILY);
  await a.getByRole('button', { name: 'Make the link' }).click();
  await expect(a.getByRole('button', { name: 'Share the link' })).toBeVisible();

  const theirs = await browser.newContext({ ...use, serviceWorkers: 'block' });
  await gh.on(theirs);
  const p = await theirs.newPage();
  await p.clock.setFixedTime(new Date(NOW));
  await p.goto(`${baseURL}groceries/#k=${FAMILY}`);
  await expect(p).toHaveTitle('Groceries');
  await expect(p.getByRole('tab')).toHaveText([/Changes/, /Fridge/, /Freezer/, /Pantry/, /Household/, /A/, /Shopping list/]);
  await expect(p.locator('nav, a')).toHaveCount(0); // no way to the rest
  await expect(p.locator('link[rel=manifest]')).toHaveCount(0); // the saved icon opens this page, not LifeLine
  await expect(p.getByText('Saved — in step')).toBeVisible();
  const search = p.getByRole('searchbox');
  await search.fill('mi');
  await noSideScroll(p);
  await p.getByRole('list', { name: 'Found' }).getByRole('button', { name: /Milk/ }).click();
  await expect(p.getByRole('button', { name: 'Process' })).toBeDisabled();
  await p.getByRole('button', { name: 'Finished', exact: true }).click();
  await expect(p.getByText('Leaves 1 in the fridge.')).toBeVisible();
  await p.getByRole('button', { name: 'Process' }).click();
  await expect(p.getByRole('status')).toContainText('1 left in the fridge');
  await expect.poll(() => gh.groceries().m.qty).toBe(1);
  // the key stays in the address, for the home screen
  await p.getByRole('tab', { name: 'Fridge' }).click();
  expect(p.url()).toContain(`groceries/#k=${FAMILY}`);
  await p.reload();
  await expect(search).toBeVisible();
  // nothing of the money on the phone, in the store, or asked for
  const kept = await p.evaluate(() => JSON.stringify({ ...localStorage }));
  for (const word of ['Rent', 'Bank One', 'cashflow-state']) expect(kept + gh.stores['cashflow-groceries']['groceries.json'].text).not.toContain(word);
  expect(gh.asked.filter((x) => x.startsWith(FAMILY) && x.endsWith('cashflow-data'))).toHaveLength(1); // only the check in Settings
  // and LifeLine has it
  await a.getByRole('button', { name: 'Sync now' }).click();
  await expect.poll(() => JSON.parse(gh.stores['cashflow-data']['data.json'].text).groceries.m.qty).toBe(1);
  await mine.close();
  await theirs.close();
});

test('a dead link says so, and a pasted one opens', async ({ page, context }) => {
  const gh = gitHub(plan());
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: plan().groceries }), sha: 'g' };
  await gh.on(context);
  await page.goto('groceries/#k=github_pat_old');
  await expect(page.getByText('This link no longer works')).toBeVisible();
  await page.getByLabel('Paste the groceries link you were sent').fill(`https://x.y/cashflow/groceries/#k=${FAMILY}`);
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByRole('searchbox').fill('tom');
  await expect(page.getByRole('list', { name: 'Found' })).toContainText('Chopped tomatoes');
});

test('changes: half full, packs, out of the freezer, undo, and the grocery list', async ({ page, context }) => {
  const gh = gitHub(plan());
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: plan().groceries }), sha: 'g' };
  await gh.on(context);
  await page.goto(`groceries/#k=${FAMILY}`);
  const search = page.getByRole('searchbox');
  const found = page.getByRole('list', { name: 'Found' }).getByRole('button');
  const process = page.getByRole('button', { name: 'Process' });
  const status = page.getByRole('status');
  // half full
  await search.fill('milk');
  await found.first().click();
  await page.getByRole('button', { name: 'Almost finished' }).click();
  await expect(process).toBeDisabled();
  await page.getByRole('button', { name: 'Half full' }).click();
  await noSideScroll(page);
  await process.click();
  await expect(status).toContainText('half full. 1½ left in the fridge');
  await status.getByRole('button', { name: 'Undo' }).click();
  await search.fill('milk');
  await expect(found.first()).toContainText('2');
  await search.fill('');
  // by place, no typing; a dozen eggs
  await page.getByRole('button', { name: 'Fridge' }).click();
  await found.filter({ hasText: 'Eggs' }).click();
  await page.getByRole('button', { name: 'Finished', exact: true }).click();
  await page.getByRole('button', { name: 'All 12' }).click();
  await noSideScroll(page);
  await process.click();
  const list = page.getByRole('list', { name: 'Shopping list' });
  const shop = page.getByRole('tab', { name: 'Shopping list' });
  await expect(status).toContainText('It is on the shopping list');
  await expect(shop).toContainText('1');
  await shop.click();
  await expect(list.locator('[data-low="e"]')).toContainText('Finished');
  await expect(list.locator('[data-low="e"]')).toContainText('1 pack of 12');
  await page.getByRole('tab', { name: 'Changes' }).click();
  // butter out of the freezer, into the fridge
  await page.getByRole('button', { name: 'Freezer' }).click();
  await found.first().click();
  await page.getByRole('button', { name: 'Put in the fridge' }).click();
  await process.click();
  await expect.poll(() => gh.groceries().b).toMatchObject({ place: 'fridge', qty: 1, frozen: 2 });
  // not in the system: on the grocery list, then bought
  await search.fill('Batteries AAA');
  await expect(page.getByText('Not in the system.')).toBeVisible();
  await page.getByRole('button', { name: /Add “Batteries AAA”/ }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'One more' }).click();
  await dlg.getByRole('button', { name: 'Add', exact: true }).click();
  await shop.click();
  await expect(list.locator('[data-wanted]')).toContainText('Batteries AAA');
  await noSideScroll(page);
  await list.getByLabel('Bought Batteries AAA, put in').selectOption('household');
  await expect(list).not.toContainText('Batteries');
  await page.getByRole('tab', { name: 'Household' }).click();
  await expect(page.locator('.gr-card')).toContainText('Batteries AAA');
  await expect(page.locator('.gr-card .step input')).toHaveValue('2');
  await noSideScroll(page);
});

test('the family’s page is light on a phone in dark mode too', async ({ page, context }) => {
  const gh = gitHub(plan());
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: plan().groceries }), sha: 'g' };
  await gh.on(context);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`groceries/#k=${FAMILY}`);
  await page.getByRole('searchbox').fill('mi');
  const colours = await page.evaluate(() => [document.body, document.querySelector('.ch-list')!].map((n) => getComputedStyle(n).backgroundColor));
  expect(colours).toEqual(['rgb(244, 239, 228)', 'rgb(255, 253, 248)']);
});

test('the minimum: at it nothing happens, below it the shopping list has it; bought puts it back', async ({ page, context }) => {
  const gh = gitHub(plan());
  const g = { c: { id: 'c', place: 'fridge', name: 'Cherry tomatoes, sweet and organic', size: '250 g', qty: 1, u: 1 }, b: { id: 'b', place: 'fridge', name: 'Butter', qty: 2, frozen: 2, u: 1 } };
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: g }), sha: 'g' };
  await gh.on(context);
  await page.goto(`groceries/#k=${FAMILY}`);
  const shop = page.getByRole('tab', { name: 'Shopping list' });
  await page.getByRole('tab', { name: 'Fridge' }).click();
  const min = page.getByLabel('Minimum Cherry tomatoes');
  await min.fill('1');
  await min.press('Enter');
  await expect.poll(() => gh.groceries().c.min).toBe(1);
  await expect(shop.locator('.n')).toHaveCount(0);
  await min.fill('x');
  await min.blur();
  await expect(min).toHaveValue('1'); // not a number: as it was
  // everything inside its own column, names not broken up, on the narrowest phone too
  const size = page.viewportSize()!;
  for (const width of [size.width, 360]) {
    await page.setViewportSize({ width, height: size.height });
    const bad = await page.evaluate(() => {
      const out = [...document.querySelectorAll('.groceries td button, .groceries td .pick, .groceries td input')].filter((n) => {
        const c = n.closest('td')!.getBoundingClientRect();
        const r = n.getBoundingClientRect();
        return r.width > 0 && (r.right > c.right + 0.5 || r.left < c.left - 0.5);
      }).length;
      return [out, document.querySelector('.groceries tbody th')!.getBoundingClientRect().width > 120];
    });
    expect(bad).toEqual([0, true]);
  }
  await noSideScroll(page);
  // half used
  await page.getByRole('tab', { name: 'Changes' }).click();
  await page.getByRole('searchbox').fill('cher');
  await page.getByRole('list', { name: 'Found' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Almost finished' }).click();
  await page.getByRole('button', { name: 'Half full' }).click();
  await page.getByRole('button', { name: 'Process' }).click();
  await expect(shop.locator('.n')).toHaveText('1');
  await shop.click();
  await expect(page.locator('[data-low="c"]')).toContainText('½ left, minimum 1');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Bought Cherry tomatoes' }).click();
  await expect(page.getByText('Nothing to buy.')).toBeVisible();
  await expect.poll(() => gh.groceries().c.qty).toBe(1.5);
});

test('categories: guessed, changed in the list, added, renamed and removed', async ({ page, context }) => {
  page.on('dialog', (d) => d.accept());
  const gh = gitHub(plan());
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: plan().groceries }), sha: 'g' };
  await gh.on(context);
  await page.goto(`groceries/#k=${FAMILY}`);
  await page.getByRole('tab', { name: 'Pantry' }).click();
  await expect(page.locator('[data-cat="tins"]')).toContainText('Chopped tomatoes');
  await page.getByRole('button', { name: 'Categories' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('New category').fill('refills');
  await expect(dlg.getByRole('button', { name: 'Add', exact: true })).toBeDisabled(); // there already
  await dlg.getByLabel('New category').fill('Camping');
  await dlg.getByRole('button', { name: 'Add', exact: true }).click();
  await dlg.getByLabel('Name of Refills').fill('Refill jars');
  await dlg.getByLabel('Name of Refills').press('Enter');
  await expect(dlg.getByLabel('Name of Refill jars')).toBeVisible();
  await noSideScroll(page);
  await dlg.getByRole('button', { name: 'Close' }).click();
  const pick = page.getByLabel('Category of Chopped tomatoes').filter({ visible: true });
  await pick.selectOption({ label: 'Camping' });
  const band = page.locator('tbody', { has: page.locator('tr.band', { hasText: 'Camping' }) });
  await expect(band).toContainText('Chopped tomatoes');
  await expect.poll(() => Object.values((JSON.parse(gh.stores['cashflow-groceries']['groceries.json'].text).groceryCats ?? {}) as Record<string, { name: string }>).map((c) => c.name).sort()).toEqual(['Camping', 'Refill jars']);
  // the whole row still lies inside the list, on the narrowest phone too
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: size.height });
  const gap = await page.evaluate(() => document.querySelector('.gr-card')!.getBoundingClientRect().right - document.querySelector('.groceries td.min')!.getBoundingClientRect().right);
  expect(Math.abs(gap)).toBeLessThan(3);
  await page.setViewportSize(size);
  await noSideScroll(page);
  // removed: its things go to Other
  await page.getByRole('button', { name: 'Categories' }).click();
  await dlg.getByRole('button', { name: 'Remove Camping' }).click();
  await dlg.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('[data-cat="other"]')).toContainText('Chopped tomatoes');
  await page.reload();
  await page.getByRole('tab', { name: 'Pantry' }).click();
  await expect(page.locator('[data-cat="other"]')).toContainText('Chopped tomatoes');
});

test('units or packs: the switch turns stock and minimum over together', async ({ page, context }) => {
  const gh = gitHub(plan());
  const g = { e: { id: 'e', place: 'fridge', name: 'Eggs', qty: 24, per: 12, u: 1 }, c: { id: 'c', place: 'fridge', name: 'Courgettes', qty: 2, min: 1, u: 1 }, l: { id: 'l', place: 'fridge', name: 'Lemons', qty: 4, u: 1 } };
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: g }), sha: 'g' };
  await gh.on(context);
  await page.goto(`groceries/#k=${FAMILY}`);
  await page.getByRole('tab', { name: 'Fridge' }).click();
  const row = (id: string) => page.locator(`[data-grocery="${id}"]`);
  const n = (id: string) => row(id).locator('.step input');
  const dlg = page.getByRole('dialog');
  // pack size known: at once
  await row('e').getByRole('button', { name: 'Packs', exact: true }).click();
  await expect(n('e')).toHaveValue('2');
  await row('e').getByLabel(/^Minimum/).fill('1');
  await row('e').getByLabel(/^Minimum/).press('Enter');
  await row('e').getByRole('button', { name: 'One less Eggs' }).click();
  await expect(n('e')).toHaveValue('1');
  await expect.poll(() => gh.groceries().e).toMatchObject({ qty: 12, min: 12 });
  await row('e').getByRole('button', { name: 'Units', exact: true }).click();
  await expect(n('e')).toHaveValue('12');
  await expect(row('e').getByLabel(/^Minimum/)).toHaveValue('12');
  // moving and the form speak the same language as the line
  await row('e').getByRole('button', { name: 'Packs', exact: true }).click();
  await row('e').getByRole('button', { name: 'One more Eggs' }).click();
  await row('e').getByLabel('Move Eggs to').selectOption('pantry');
  await expect(dlg).toContainText('2 packs in the fridge');
  await expect(dlg.getByRole('button', { name: 'All 2 packs' })).toBeVisible();
  await dlg.getByLabel('Or another number').fill('3');
  await expect(dlg.getByRole('button', { name: 'Move', exact: true })).toBeDisabled();
  await dlg.getByRole('button', { name: 'Close' }).click();
  await row('e').locator('.who').click();
  await expect(dlg.getByLabel('In the fridge, in units')).toHaveValue('24');
  await dlg.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(n('e')).toHaveValue('2');
  await row('e').getByRole('button', { name: 'One less Eggs' }).click();
  await row('e').getByRole('button', { name: 'Units', exact: true }).click();
  // not known: asked once
  await expect(row('c').getByRole('button', { name: 'Packs', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await row('c').getByRole('button', { name: 'Units', exact: true }).click();
  await expect(dlg.getByRole('button', { name: 'Count in units' })).toBeDisabled();
  await dlg.getByLabel('How many are in one pack?').fill('3');
  await noSideScroll(page);
  await dlg.getByRole('button', { name: 'Count in units' }).click();
  await expect(n('c')).toHaveValue('6');
  await expect(row('c').getByLabel(/^Minimum/)).toHaveValue('3');
  // loose: only the word changes
  await row('l').getByRole('button', { name: 'Units', exact: true }).click();
  await dlg.getByRole('button', { name: /units already/ }).click();
  await expect(n('l')).toHaveValue('4');
  await expect(row('l').getByRole('button', { name: 'Units', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // a pack finished on Changes
  await row('e').getByRole('button', { name: 'Packs', exact: true }).click();
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: size.height });
  const out = await page.evaluate(() => [...document.querySelectorAll('.count')].filter((x) => x.getBoundingClientRect().right > x.closest('td')!.getBoundingClientRect().right || x.getBoundingClientRect().left < x.closest('td')!.getBoundingClientRect().left).length);
  expect(out).toBe(0);
  await page.setViewportSize(size);
  await noSideScroll(page);
  await page.getByRole('tab', { name: 'Changes' }).click();
  await page.getByRole('searchbox').fill('egg');
  await page.getByRole('list', { name: 'Found' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Finished', exact: true }).click();
  await page.getByRole('button', { name: 'Process' }).click();
  await expect.poll(() => gh.groceries().e.qty).toBe(0);
  await page.getByRole('tab', { name: 'Shopping list' }).click();
  await expect(page.locator('[data-low="e"]')).toContainText('Finished, minimum 1 pack');
});

test('search looks in all four places from any of them, and says where; the reserve has its own button', async ({ page, context }) => {
  const gh = gitHub(plan());
  const g = {
    m: { id: 'm', place: 'fridge', name: 'Milk', qty: 2, u: 1 },
    b: { id: 'b', place: 'fridge', name: 'Butter', qty: 1, frozen: 2, u: 1 },
    p: { id: 'p', place: 'pantry', name: 'Peanut butter', qty: 3, u: 1 },
    r: { id: 'r', place: 'ac', name: 'Butter beans', qty: 4, bb: '2030-01-01', u: 1 },
  };
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: g }), sha: 'g' };
  await gh.on(context, false);
  await page.goto(`groceries/#k=${FAMILY}`);
  const box = page.getByRole('searchbox');
  const heads = page.locator('tr.band b');
  await page.getByRole('tab', { name: 'Household' }).click(); // the wrong page on purpose
  await box.fill('BUT');
  await expect(heads).toHaveText(['Fridge', 'Freezer', 'Pantry']);
  await expect(page.locator('[data-place="pantry"]')).toContainText('Peanut butter');
  await noSideScroll(page);
  // each line works on its own place
  await page.locator('[data-place="freezer"]').getByRole('button', { name: 'One more Butter' }).click();
  await expect.poll(() => gh.groceries().b).toMatchObject({ qty: 1, frozen: 3 });
  await page.locator('[data-place="pantry"]').getByLabel(/^Move Peanut/).selectOption('household');
  await expect(page.getByRole('dialog')).toContainText('3 in the pantry');
  await page.getByRole('dialog').getByRole('button', { name: 'Move 1', exact: true }).click();
  await expect(heads).toHaveText(['Fridge', 'Freezer', 'Pantry', 'Household']);
  await expect(page.locator('[data-place="pantry"] .step input')).toHaveValue('2');
  // the reserve: one tap, the search goes along
  await page.getByRole('button', { name: 'Apocalypse Cupboard 1' }).click();
  await expect(heads).toHaveText(['Apocalypse Cupboard', 'Fridge', 'Freezer', 'Pantry', 'Household']);
  await expect(page.locator('[data-place="ac"]')).toContainText('Butter beans');
  await noSideScroll(page);
  await box.fill('zebra');
  await expect(page.getByText('Not in the fridge, freezer, pantry or household.')).toBeVisible();
  // a tab by hand starts clean
  await page.getByRole('tab', { name: 'Fridge' }).click();
  await expect(box).toHaveValue('');
});

test('headers are closed until tapped, and open for what was just put there', async ({ page, context }) => {
  const gh = gitHub(plan());
  const g = {
    m: { id: 'm', place: 'fridge', name: 'Milk', qty: 2, u: 1 },
    c: { id: 'c', place: 'fridge', name: 'Carrots', qty: 2, u: 1 },
    b: { id: 'b', place: 'fridge', name: 'Burgers', qty: 0, frozen: 2, u: 1 },
    o: { id: 'o', place: 'ac', name: 'Old tin', qty: 1, bb: '2020-01-01', u: 1 },
    l: { id: 'l', place: 'ac', name: 'New tin', qty: 1, bb: '2040-01-01', u: 1 },
  };
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: g }), sha: 'g' };
  await gh.on(context, false);
  await page.goto(`groceries/#k=${FAMILY}`);
  await page.getByRole('tab', { name: 'Fridge' }).click();
  const rows = page.locator('[data-grocery]');
  const head = (n: RegExp) => page.locator('.gr-card').getByRole('button', { name: n });
  await expect(rows).toHaveCount(1); // only what has to come out of the freezer
  await expect(head(/^Dairy & eggs 1/)).toHaveAttribute('aria-expanded', 'false');
  // the arrow you see is at the far right
  const gap = await page.evaluate(() => {
    const arrow = [...document.querySelectorAll('[data-cat="dairy"] .chev')].map((x) => x.getBoundingClientRect()).filter((x) => x.width);
    return [arrow.length, document.querySelector('.gr-card')!.getBoundingClientRect().right - arrow[0].right];
  });
  expect(gap[0]).toBe(1);
  expect(gap[1]).toBeLessThan(30);
  await head(/^Dairy/).click();
  await expect(rows).toHaveCount(2);
  await expect(page.locator('[data-cat="dairy"]')).toContainText('Milk');
  // another tab and back: as you left it
  await page.getByRole('tab', { name: 'Pantry' }).click();
  await page.getByRole('tab', { name: 'Fridge' }).click();
  await expect(rows).toHaveCount(2);
  await head(/^Dairy/).click();
  await expect(rows).toHaveCount(1);
  // added, or given another category: that header opens
  await page.getByRole('button', { name: 'Add an item' }).click();
  await page.getByRole('dialog').getByLabel('Item', { exact: true }).fill('Plums');
  await page.getByRole('dialog').getByRole('tab', { name: 'Fridge' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save in the fridge' }).click();
  await expect(page.locator('[data-cat="veg"]')).toContainText('Plums');
  await page.getByLabel('Category of Plums').filter({ visible: true }).selectOption({ label: 'Refills' });
  await expect(page.locator('[data-cat="refills"]')).toContainText('Plums');
  await noSideScroll(page);
  // the reserve: what is past its date shows at once, the rest waits
  await page.getByRole('tab', { name: 'Apocalypse Cupboard' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Old tin');
  await head(/^Later/).click();
  await expect(rows).toHaveCount(2);
});

test('the number in stock can be typed: 30 eggs at once, one and a half boxes, packs', async ({ page, context }) => {
  const gh = gitHub(plan());
  const g = { e: { id: 'e', place: 'fridge', name: 'Eggs', qty: 6, per: 12, u: 1 }, s: { id: 's', place: 'household', name: 'Dishwasher salt', qty: 2, u: 1 }, t: { id: 't', place: 'ac', name: 'Tins', qty: 3, bb: '2030-01-01', u: 1 } };
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: g }), sha: 'g' };
  await gh.on(context);
  await page.goto(`groceries/#k=${FAMILY}`);
  await page.getByRole('tab', { name: 'Household' }).click();
  const salt = page.getByLabel('In stock Dishwasher salt');
  await salt.click();
  await salt.pressSequentially('1,5'); // tapped, the old number is replaced; a comma will do
  await page.getByRole('heading', { name: 'Groceries' }).click(); // tapping elsewhere is enough
  await expect(salt).toHaveValue('1½');
  await expect.poll(() => gh.groceries().s.qty).toBe(1.5);
  await salt.click();
  await expect(salt).toHaveAttribute('placeholder', '1.5');
  await salt.press('Enter'); // looked, typed nothing
  await expect(salt).toHaveValue('1½');
  // the minimum is typed over by a tap too
  const min = page.getByLabel('Minimum Dishwasher salt');
  for (const v of ['1', '3', '0.5']) {
    await min.click();
    await min.pressSequentially(v);
    await min.press('Enter');
    await expect(min).toHaveValue(v);
  }
  await min.click();
  await min.press('Enter'); // nothing typed: it stays
  await expect(min).toHaveValue('0.5');
  await page.locator('[data-grocery="s"] .who').click();
  const form = page.getByRole('dialog');
  await expect(form.getByLabel(/^Minimum/)).toHaveValue('0.5');
  await form.getByLabel(/^Minimum/).fill('');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(min).toHaveValue('');
  await expect.poll(() => gh.groceries().s.min).toBe(undefined);
  // not a number: nothing happens
  for (const bad of ['', 'two', '-1']) {
    await salt.fill(bad);
    await salt.press('Enter');
    await expect(salt).toHaveValue('1½');
  }
  // typed and straight on to +
  await page.getByRole('tab', { name: 'Fridge' }).click();
  const eggs = page.getByLabel('In stock Eggs');
  await eggs.fill('30');
  await page.getByRole('button', { name: 'One more Eggs' }).click();
  await expect(eggs).toHaveValue('31');
  await eggs.fill('30');
  await eggs.press('Enter');
  await page.getByRole('button', { name: 'Packs', exact: true }).click();
  await expect(eggs).toHaveValue('2½');
  await eggs.fill('1.5');
  await eggs.press('Enter');
  await expect.poll(() => gh.groceries().e.qty).toBe(18);
  await noSideScroll(page);
  // the reserve: 0 asks first, and No leaves it alone
  await page.getByRole('tab', { name: 'Apocalypse Cupboard' }).click();
  const tins = page.getByLabel('In stock Tins');
  page.once('dialog', (d) => d.dismiss());
  await tins.fill('0');
  await tins.press('Enter');
  await expect(tins).toHaveValue('3');
  page.once('dialog', (d) => d.accept());
  await tins.fill('0');
  await tins.press('Enter');
  await expect(tins).toHaveCount(0);
});

test('a typed number is saved by a tap on nothing, and by leaving the app', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, serviceWorkers: 'block' });
  const gh = gitHub(plan());
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: { s: { id: 's', place: 'household', name: 'Salt', qty: 2, u: 1 } } }), sha: 'g' };
  await gh.on(context);
  const page = await context.newPage();
  await page.goto(`${baseURL}groceries/#k=${FAMILY}`);
  await page.getByRole('tab', { name: 'Household' }).tap();
  const box = page.getByLabel('In stock Salt');
  await box.tap();
  await box.pressSequentially('1.5');
  await page.getByRole('heading', { name: 'Groceries' }).tap();
  await expect(box).toHaveValue('1½');
  await box.tap();
  await box.pressSequentially('0.5');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect(box).toHaveValue('½');
  const min = page.getByLabel('Minimum Salt');
  await min.tap();
  await min.pressSequentially('1');
  await page.getByRole('heading', { name: 'Groceries' }).tap();
  await expect.poll(() => gh.groceries().s).toMatchObject({ qty: 0.5, min: 1 });
  await context.close();
});

test('the last one in the freezer and a low spice jar: take out, buy one, fill up', async ({ page, context }) => {
  const gh = gitHub(plan());
  const g = {
    m: { id: 'm', place: 'fridge', name: 'Milk', qty: 1, frozen: 1, min: 1, u: 1 },
    t: { id: 't', place: 'pantry', name: 'Turmeric, spices', size: '48g', qty: 0.5, min: 0.5, u: 1 },
    r: { id: 'r', place: 'pantry', name: 'Turmeric refill', size: '1kg', qty: 0.8, u: 1 },
    b: { id: 'b', place: 'pantry', name: 'Basil, spices', size: '20g', qty: 0.2, min: 0.5, u: 1 },
  };
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: g }), sha: 'g' };
  await gh.on(context);
  await page.goto(`groceries/#k=${FAMILY}`);
  // a quarter left, said on Changes: what follows is said at once
  await page.getByRole('searchbox').fill('milk');
  await page.getByRole('list', { name: 'Found' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Almost finished' }).click();
  await page.getByRole('button', { name: 'A quarter left' }).click();
  await page.getByRole('button', { name: 'Process' }).click();
  await expect(page.getByRole('status')).toContainText('Take one out of the freezer. It is on the shopping list.');
  await page.getByRole('tab', { name: 'Fridge' }).click();
  await expect(page.locator('[data-band="out"]')).toContainText('Milk');
  await page.getByRole('button', { name: 'Take one Milk out of the freezer' }).click();
  await expect(page.getByLabel('In stock Milk')).toHaveValue('1¼');
  const shop = page.getByRole('tab', { name: 'Shopping list' });
  await shop.click();
  await expect(page.locator('[data-low="m"]')).toContainText('None left in the freezer');
  await expect(page.getByText('Organic whenever they have it')).toBeVisible();
  await page.getByRole('button', { name: 'Bought Milk' }).click();
  await expect(page.getByRole('status')).toContainText('1 put in the freezer');
  await expect(page.locator('[data-low]')).toHaveCount(1); // the basil, which has no refill pack
  await expect.poll(() => gh.groceries().m).toMatchObject({ qty: 1.25, frozen: 1 });
  // the jar drops below its minimum: filled up, not bought
  await page.getByRole('tab', { name: 'Pantry' }).click();
  await page.getByLabel('In stock Turmeric, spices').fill('0.25');
  await page.getByLabel('In stock Turmeric, spices').press('Enter');
  await expect(page.locator('[data-band="fill"]')).toContainText('Refill pack: 800 g left');
  await noSideScroll(page);
  const cut = await page.evaluate(() => [...document.querySelectorAll('.groceries td.move .btn')].filter((b) => b.getBoundingClientRect().right > b.closest('td')!.getBoundingClientRect().right + 0.5).length);
  expect(cut).toBe(0);
  await page.getByRole('button', { name: 'Fill up Turmeric, spices from the refill pack' }).click();
  await expect(page.locator('[data-band="fill"]')).toHaveCount(0);
  await expect.poll(() => [gh.groceries().t.qty, gh.groceries().r.qty]).toEqual([1, 0.76]);
  // another pack, or none, is chosen in the form
  await page.locator('[data-grocery="b"] .who').click();
  const from = page.getByRole('dialog').getByLabel('Filled up from');
  await expect(from).toHaveValue('');
  await from.selectOption({ label: 'Turmeric refill, 1kg' });
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-band="fill"]')).toContainText('Basil');
});

test('adding from the wrong page: it asks where, says where it went, and can be undone; Condiments', async ({ page, context }) => {
  const gh = gitHub(plan());
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: { h: { id: 'h', place: 'pantry', name: 'Honey', qty: 1, u: 1 } } }), sha: 'g' };
  await gh.on(context);
  await page.goto(`groceries/#k=${FAMILY}`);
  await page.getByRole('tab', { name: 'Pantry' }).click();
  await expect(page.locator('tr.band b')).toHaveText(['Condiments']);
  await page.getByRole('button', { name: 'Add an item' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Item', { exact: true }).fill('Cream');
  await expect(dlg.getByRole('tab', { selected: true })).toHaveCount(0);
  await expect(dlg.getByRole('button', { name: 'First choose where it goes' })).toBeDisabled();
  await noSideScroll(page);
  await dlg.getByRole('tab', { name: 'Fridge' }).click();
  await dlg.getByRole('button', { name: 'Save and add another' }).click();
  await expect(dlg.getByRole('tab', { name: 'Fridge' })).toHaveAttribute('aria-selected', 'true'); // a whole bag for the fridge: chosen once
  await dlg.getByLabel('Item', { exact: true }).fill('Yogurt');
  await dlg.getByRole('button', { name: 'Save in the fridge' }).click();
  await expect(page.getByRole('status')).toContainText('Yogurt is in the fridge.');
  await expect.poll(() => Object.values(gh.groceries() as Record<string, { name: string; place: string }>).map((x) => `${x.name} ${x.place}`).sort()).toEqual(['Cream fridge', 'Honey pantry', 'Yogurt fridge']);
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('tab', { name: 'Fridge' }).click();
  await expect(page.locator('[data-grocery]')).toHaveCount(1);
  await expect(page.locator('[data-grocery]')).toContainText('Cream');
});

test('another shop has its own part of the shopping list, with what else comes from there', async ({ page, context }) => {
  const gh = gitHub(plan());
  const g = {
    o: { id: 'o', place: 'pantry', name: 'Olive oil', qty: 3.75, min: 2, shop: 'Big Store', u: 1 },
    r: { id: 'r', place: 'pantry', name: 'Rice', qty: 0.5, min: 1, u: 1 },
    t: { id: 't', place: 'pantry', name: 'Tinned tomatoes', qty: 7, u: 1 },
    w: { id: 'w', place: 'buy', name: 'Tinned tomatoes', qty: 1, u: 1 },
  };
  gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: g }), sha: 'g' };
  await gh.on(context);
  await page.goto(`groceries/#k=${FAMILY}`);
  await page.getByRole('tab', { name: 'Shopping list' }).click();
  const usual = page.getByRole('list', { name: 'Shopping list' });
  const big = page.locator('[data-shop="Big Store"]');
  await expect(usual.getByRole('listitem')).toHaveCount(2);
  await expect(big).toContainText('Nothing needed.');
  await expect(big).toContainText('Still in stock: Olive oil (3¾)');
  // chosen in the form of the stock line: what was asked for moves along
  await page.getByRole('tab', { name: 'Pantry' }).click();
  await page.locator('[data-grocery="t"] .who').click();
  await page.getByRole('dialog').getByLabel('Bought at').selectOption('Big Store');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  // a new shop is typed
  await page.locator('[data-grocery="r"] .who').click();
  await page.getByRole('dialog').getByLabel('Bought at').selectOption('Another shop');
  await page.getByRole('dialog').getByLabel('Name of the shop').fill(' Corner Shop ');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => [gh.groceries().t.shop, gh.groceries().r.shop]).toEqual(['Big Store', 'Corner Shop']);
  await page.getByRole('tab', { name: 'Shopping list' }).click();
  await expect(big.getByRole('listitem')).toHaveCount(1);
  await expect(big).toContainText('Not there, or not going?');
  await expect(page.locator('[data-shop="Corner Shop"]')).toContainText('Rice');
  await expect(usual).toHaveCount(0);
  await noSideScroll(page);
});

test('Get the latest: what was added elsewhere appears at once', async ({ page, context }) => {
  const gh = gitHub(plan());
  const put = (g: object, sha: string) => (gh.stores['cashflow-groceries']['groceries.json'] = { text: JSON.stringify({ v: 1, groceries: g }), sha });
  const rice = { id: 'r', place: 'pantry', name: 'Rice', qty: 0, u: 1 };
  put({ r: rice }, 'g1');
  await gh.on(context);
  await page.goto(`groceries/#k=${FAMILY}`);
  await page.getByRole('tab', { name: 'Shopping list' }).click();
  await expect(page.locator('[data-low]')).toHaveCount(1);
  put({ r: rice, o: { id: 'o', place: 'pantry', name: 'Oats', qty: 0, u: 1 } }, 'g2');
  await page.getByRole('button', { name: 'Get the latest' }).click();
  await expect(page.locator('[data-low]')).toHaveCount(2, { timeout: 3000 });
  await expect(page.getByText(/List fetched at \d\d:\d\d/)).toBeVisible();
  await noSideScroll(page);
});
