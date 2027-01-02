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
  const on = (ctx: BrowserContext) =>
    ctx.route('https://api.github.com/**', async (route) => {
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
  return { on, stores, asked, groceries: () => JSON.parse(stores['cashflow-groceries']['groceries.json'].text).groceries };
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
  await expect(p.getByRole('tab')).toHaveText([/Changes/, /Fridge/, /Freezer/, /Pantry/, /Household/, /A/]);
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
  const list = page.getByRole('region', { name: 'Grocery list' });
  await expect(list.locator('[data-ranout="e"]')).toContainText('Finished');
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
  await expect(list.locator('[data-wanted]')).toContainText('Batteries AAA');
  await noSideScroll(page);
  await list.getByLabel('Bought Batteries AAA, put in').selectOption('household');
  await expect(list).not.toContainText('Batteries');
  await page.getByRole('tab', { name: 'Household' }).click();
  await expect(page.locator('.gr-card')).toContainText('Batteries AAA');
  await expect(page.locator('.gr-card .step b')).toHaveText('2');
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
