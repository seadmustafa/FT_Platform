import { expect, test, type Page } from '@playwright/test';

const api = 'http://localhost:8080/api';
const pin = async (page: Page, name: RegExp, digits: string) => {
  await page.getByRole('button', { name }).click();
  await page.keyboard.type(digits);
  await page.keyboard.press('Enter');
};
const pair = async (page: Page, kind: RegExp) => {
  await page.goto('/');
  await page.getByLabel('Përdoruesi').fill('mira');
  await page.getByLabel('Fjalëkalimi').fill('frenchtacos');
  await page.getByRole('button', { name: 'Vazhdo' }).click();
  await page.getByRole('button', { name: kind }).click();
  await page.getByRole('button', { name: 'Lidhe pajisjen' }).click();
};

test.use({ actionTimeout: 12_000 });
test('arka shet me dhe pa internet, kuzhina e bën gati dhe salla e thërret', async ({ browser, request }) => {
  const { token } = await (await request.post(`${api}/auth/login`, { data: { username: 'mira', password: 'frenchtacos' } })).json();
  const headers = { Authorization: `Bearer ${token}` };
  for (const s of await (await request.get(`${api}/shifts`, { headers })).json()) if (!s.closedAt) await request.post(`${api}/shifts/${s.id}/close`, { headers, data: { counted: 0, explanation: 'Provë' } });
  for (const d of await (await request.get(`${api}/devices`, { headers })).json()) await request.delete(`${api}/devices/${d.id}`, { headers });

  const till = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await till.newPage();
  await pair(page, /^Arka/);
  await pin(page, /Elira/, '1111');
  await page.getByLabel(/Paratë në sirtar/).fill('5000');
  await page.getByRole('button', { name: 'Hap turnin' }).click();

  // Me internet, cash dhe me kusur.
  const sell = async (given: string) => {
    await page.getByRole('button', { name: 'Patate dhe snack' }).click();
    await page.getByRole('button', { name: /^French Fries Small/ }).first().click();
    const number = await page.locator('.bon header .num').innerText();
    await page.getByRole('button', { name: 'Paguaj' }).click();
    await page.getByRole('button', { name: given, exact: true }).click();
    await page.getByRole('button', { name: /^Mbyll porosinë/ }).click();
    await expect(page.locator('.done-number > .display')).toHaveText(number);
    return number;
  };
  const first = await sell('500');
  await expect(page.locator('.done-change')).not.toBeEmpty();
  await expect(page.getByText('Kuponi u regjistrua (provë)')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Porosi e re' }).click();

  // Pa internet shitja ecën njësoj dhe pret në radhë.
  await till.setOffline(true);
  await expect(page.getByText(/^Pa internet që nga/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Shitja vazhdon normalisht')).toBeVisible();
  const second = await sell('Saktë');
  expect(Number(second)).toBeGreaterThan(Number(first) % 29);
  await expect(page.getByText(/^Porosia u mbyll pa internet/)).toBeVisible();
  await page.getByRole('button', { name: 'Porosi e re' }).click();
  await till.setOffline(false);
  await expect(page.getByText('Të gjitha u dërguan')).toBeVisible({ timeout: 20_000 });

  const hall = await browser.newPage();
  await pair(hall, /^Salla/);
  await hall.getByRole('button', { name: 'Nis ekranin' }).click();
  const kitchen = await browser.newContext({ viewport: { width: 1280, height: 800 } }).then((c) => c.newPage());
  await pair(kitchen, /^Kuzhina/);
  await pin(kitchen, /Ilir/, '3333');
  const ticket = kitchen.locator('.kds-ticket').filter({ has: kitchen.locator('.num', { hasText: new RegExp(`^${second}$`) }) });
  await ticket.getByRole('button', { name: 'Gati' }).click();
  await expect(hall.locator('.hall-big')).toHaveText(second);

  // Turni mbyllet duke numëruar; diferenca kërkon shpjegim.
  await page.getByRole('button', { name: 'Sirtari' }).click();
  await page.getByRole('button', { name: 'Mbyll turnin' }).click();
  await page.getByLabel(/^5\.000/).fill('1');
  await page.getByRole('button', { name: 'Mbyll turnin' }).click();
  await expect(page.getByText('Mungojnë')).toBeVisible();
  await page.getByLabel('Shpjegimi').fill('Provë');
  await page.getByRole('button', { name: 'Mbylle me shpjegim' }).click();
  await expect(page.getByRole('heading', { name: 'Turni u mbyll' })).toBeVisible();
});
