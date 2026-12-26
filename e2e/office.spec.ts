import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/** Recetat, inventari, paratë, raportet dhe njoftimet: ajo që bën pronari ose përgjegjësi, jo arka. */
const API = 'http://localhost:8080';
async function apiAs(request: APIRequestContext, username: string) {
  const { token, user } = await (await request.post(`${API}/api/auth/login`, { data: { username, password: 'frenchtacos' } })).json();
  return { headers: { Authorization: `Bearer ${token}` }, id: user.staff.id as number };
}

async function signIn(page: Page, username: string, path: string) {
  await page.goto('/');
  await page.getByLabel('Përdoruesi').fill(username);
  await page.getByLabel('Fjalëkalimi').fill('frenchtacos');
  await page.getByRole('button', { name: 'Hyr' }).click();
  await expect(page.locator('main')).toBeVisible();
  await page.goto(path);
}

test('receta tregon ku shkon çmimi dhe ruhet si version i ri', async ({ page }) => {
  await signIn(page, 'drita', '/recipes');
  await page.getByRole('row', { name: /^Chicken Nuggets/ }).first().click();
  await expect(page.getByText('Marzhi mbi çmimin pa TVSH')).toBeVisible();
  const versions = page.getByRole('button', { name: /^Versionet/ });
  const before = Number((await versions.textContent())!.match(/\d+/)![0]);
  await page.getByRole('button', { name: 'Ndrysho recetën' }).click();
  await page.getByLabel('Pse ndryshon?').fill('Porcion më i vogël');
  await page.getByRole('button', { name: 'Ruaj', exact: true }).click();
  await expect(versions).toHaveText(`Versionet (${before + 1})`);
});

test('numërimi me mungesë të madhe kërkon shpjegim', async ({ page, request }) => {
  const { headers } = await apiAs(request, 'mira');
  const mozzarella = (await (await request.get(`${API}/api/ingredients`, { headers })).json()).find((i: { name: { sq: string } }) => i.name.sq === 'Mocarela');
  const delivery = await request.post(`${API}/api/stock/deliveries`, { headers, data: { id: crypto.randomUUID(), branchId: 1, supplier: 'Furnitor prove', lines: [{ ingredientId: mozzarella.id, quantity: 10_000, price: mozzarella.cost }] } });
  expect(delivery.ok(), await delivery.text()).toBe(true);
  await signIn(page, 'mira', '/stock');
  await page.getByLabel('Është: Mocarela').fill('0,5');
  const save = page.getByRole('button', { name: /^Ruaj numërimin/ });
  await expect(save).toBeDisabled();
  await expect(page.getByText(/^Mocarela: mungojnë/)).toBeVisible();
  await page.getByLabel('Çfarë ndodhi?: Mocarela').fill('Frigoriferi u prish');
  await save.click();
  await expect(page.getByRole('row', { name: /^Mocarela 500 g/ })).toBeVisible();
  await page.getByRole('button', { name: 'Lëvizjet' }).click();
  await page.getByRole('button', { name: 'Numërime' }).click();
  await expect(page.getByText('Frigoriferi u prish').first()).toBeVisible();
});

test('shpenzimi del te lista dhe hiqet pa u fshirë', async ({ page }) => {
  await signIn(page, 'agron', '/money?branch=3');
  const name = `Karrige ${Date.now() % 100_000}`;
  await page.getByRole('button', { name: 'Shpenzim i ri' }).click();
  await page.getByLabel('Shuma, L').fill('7200');
  await page.getByRole('button', { name: 'Riparime' }).click();
  await page.getByLabel('Përshkrimi').fill(name);
  await page.getByRole('button', { name: 'Banka' }).click();
  await page.getByRole('button', { name: 'Ruaj shpenzimin' }).click();
  await page.getByRole('button', { name: 'Shpenzimet' }).click();
  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toContainText('7.200 L');
  await row.getByRole('button', { name: `Hiq shpenzimin: ${name}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hiq shpenzimin' }).click();
  await expect(row).toContainText('hequr');
});

test('faturë biznesi me TVSH, pastaj korrigjim', async ({ page }) => {
  const buyer = `Zyra Provë ${Date.now() % 100_000}`;
  await signIn(page, 'agron', '/money?tab=invoices');
  await page.getByRole('button', { name: 'Faturë e re' }).click();
  await page.getByLabel('NIPT-i i blerësit').fill(`l${10_000_000 + (Date.now() % 89_999_999)}k`);
  await page.getByLabel('Emri i biznesit').fill(buyer);
  await page.getByLabel('Përshkrimi').fill('Drekë për 20 veta');
  await page.getByLabel('Çmimi me TVSH').fill('12000');
  await expect(page.getByText('10.000 L')).toBeVisible();
  await page.getByRole('button', { name: /^Lësho faturën 12.000 L/ }).click();
  await page.getByRole('row', { name: new RegExp(buyer) }).first().click();
  const view = page.getByRole('dialog');
  await view.getByLabel('Arsyeja').fill('NIPT i gabuar');
  await view.getByRole('button', { name: 'Korrigjo faturën' }).click();
  await expect(view).toBeHidden();
  await page.getByRole('row', { name: new RegExp(buyer) }).first().click();
  await expect(page.getByRole('dialog').getByText('Dokument korrigjues').first()).toBeVisible();
});

test('raporti i javës, Excel dhe gjendja e filialit', async ({ page }) => {
  await signIn(page, 'drita', '/reports');
  await page.getByRole('button', { name: 'Më parë' }).click();
  await expect(page.getByRole('heading', { name: /solli .*% të xhiros së javës/ })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Excel' }).click()]);
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  await page.goto('/today');
  await page.getByRole('row', { name: /Rr\. e Kavajës/ }).click();
  await expect(page.getByRole('heading', { name: 'Tani në filial' })).toBeVisible();
});

test('njoftimi i anulimit arrin te pronari', async ({ page, request }) => {
  const { headers } = await apiAs(request, 'mira');
  const approver = await apiAs(request, 'drita');
  const { products } = await (await request.get(`${API}/api/menu?branchId=1`, { headers })).json();
  const pepsi = products.find((p: { name: { sq: string } }) => p.name.sq === 'Pepsi');
  const order = await (await request.post(`${API}/api/orders`, { headers, data: { id: crypto.randomUUID(), branchId: 1, channel: 'PHONE', fulfilment: 'PICKUP', customerName: 'Provë', lines: [{ productId: pepsi.id, quantity: 12, optionIds: [] }] } })).json();
  const cancelled = await request.post(`${API}/api/orders/${order.id}/cancel`, { headers, data: { reason: 'CUSTOMER_LEFT', foodFate: 'NOT_COOKED', approverId: approver.id, approverPin: '9999' } });
  expect(cancelled.ok(), await cancelled.text()).toBe(true);
  await signIn(page, 'agron', '/alerts');
  await expect(page.locator('.alert-row').filter({ hasText: String(order.number) }).first()).toBeVisible();
});
