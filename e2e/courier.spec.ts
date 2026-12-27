import { expect, test, type APIRequestContext } from '@playwright/test';

const API = 'http://localhost:8080';

async function signIn(request: APIRequestContext, username: string) {
  const { token } = await (await request.post(`${API}/api/auth/login`, { data: { username, password: 'frenchtacos' } })).json();
  const headers = { Authorization: `Bearer ${token}` };
  const checked = async (response: Awaited<ReturnType<APIRequestContext['get']>>) => { expect(response.ok(), `${response.url()} ${await response.text()}`).toBeTruthy(); const text = await response.text(); return text ? JSON.parse(text) : undefined; };
  return {
    get: async (path: string) => checked(await request.get(API + path, { headers })),
    put: async (path: string, data: unknown) => checked(await request.put(API + path, { headers, data })),
    post: async (path: string, data: unknown = {}, extra = {}) => checked(await request.post(API + path, { headers: { ...headers, ...extra }, data })),
  };
}

test('motoristi merr, dorëzon pa sinjal dhe ia jep paratë filialit', async ({ page, context, browser, request }) => {
  test.setTimeout(90_000);
  const hq = await signIn(request, 'drita');
  const manager = await signIn(request, 'besnik');
  // Pas një prove të ndërprerë, turni i Sarës mund të ketë mbetur hapur.
  const board = await hq.get('/api/deliveries');
  const before = board.couriers.find((c: { name: string }) => c.name === 'Sara');
  if (before) await hq.post(`/api/deliveries/shifts/${before.shiftId}/finish`, { note: 'Provë' });
  const branchId = (await manager.get('/api/auth/me')).staff.branchIds[0];
  const { token: till } = await manager.post('/api/devices', { branchId, kind: 'TILL', name: `Arka provë ${Date.now() % 10_000}` });
  await manager.post('/api/pos/shifts', { id: crypto.randomUUID(), openingFloat: 5000 }, { 'X-Device': till });

  await page.goto('/');
  await page.getByLabel('Përdoruesi').fill('sara');
  await page.getByLabel('Fjalëkalimi').fill('frenchtacos');
  await page.getByRole('button', { name: 'Hyr' }).click();
  await page.getByRole('button', { name: 'Nise turnin' }).click();
  // Porositë i jep menaxheri me dorë. Pa pushimin, një ofertë automatike për një porosi tjetër mund të zërë ekranin në mes të provës.
  await expect.poll(async () => (await hq.get('/api/deliveries')).couriers.some((c: { name: string }) => c.name === 'Sara')).toBe(true);
  await (await signIn(request, 'sara')).put('/api/courier/available', { available: false });
  await expect(page.getByText('Je në pushim')).toBeVisible();

  const menu = await manager.get(`/api/menu?branchId=${branchId}`);
  const fries = menu.products.find((p: { code: string }) => p.code === 'fries-s').id;
  const place = async (landmark: string) => {
    const order = await manager.post('/api/orders', { branchId, channel: 'PHONE', fulfilment: 'DELIVERY', customerName: 'Luan', customerPhone: '+355695550123', cashTendered: 2000, address: { street: 'Rr. Medar Shtylla', entrance: '2', floor: '5', landmark }, lines: [{ productId: fries, quantity: 2, optionIds: [] }] });
    const sara = (await hq.get('/api/deliveries')).couriers.find((c: { name: string }) => c.name === 'Sara');
    await manager.post(`/api/deliveries/${order.id}/assign`, { courierId: sara.id });
    return order;
  };
  const first = await place('Përballë shkollës');
  const second = await place('Mbi farmacinë');
  await expect(page.getByText('2 porosi')).toBeVisible();
  await expect(page.getByRole('button', { name: `E mora ${first.number}` })).toBeDisabled();
  for (const o of [first, second]) await manager.post(`/api/orders/${o.id}/ready`);
  for (const o of [first, second]) await page.getByRole('button', { name: `E mora ${o.number}` }).click();
  await page.getByRole('button', { name: 'Nisu' }).click();
  await expect(page.getByText(`Porosia ${first.number}, ndalesa 1 nga 2`)).toBeVisible();
  await expect.poll(async () => (await manager.get(`/api/orders/${second.id}`)).order.status).toBe('OUT_FOR_DELIVERY');

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Mora paratë, u dorëzua' }).click();
  await expect(page.getByText('Pa sinjal. Punën mund ta vazhdosh.')).toBeVisible();
  await expect(page.getByText(`Porosia ${first.number} u dorëzua`)).toBeVisible();
  await page.getByRole('button', { name: `Shko te porosia ${second.number}` }).click();
  await expect(page.getByText('Mbi farmacinë')).toBeVisible();
  // Edhe nëse aplikacioni mbyllet pa sinjal, asgjë nuk humbet: hapi është në telefon.
  expect((await manager.get(`/api/orders/${first.id}`)).order.status).toBe('OUT_FOR_DELIVERY');
  await context.setOffline(false);
  await expect.poll(async () => (await manager.get(`/api/orders/${first.id}`)).order.status, { timeout: 15_000 }).toBe('COMPLETED');
  await page.getByRole('button', { name: 'Mora paratë, u dorëzua' }).click();
  await expect(page.getByText('Je në pushim')).toBeVisible();
  await expect.poll(async () => (await manager.get(`/api/orders/${second.id}`)).order.paidAt).toBeTruthy();

  await page.getByRole('tab', { name: 'Paratë' }).click();
  await expect(page.getByRole('button', { name: 'Mbyll turnin' })).toBeDisabled();
  await page.getByRole('button', { name: /^Dorëzo:/ }).click();
  await expect(page.getByText('Pret që filiali ta marrë')).toBeVisible();

  const office = await (await browser.newContext({ locale: 'sq-AL', viewport: { width: 1440, height: 900 } })).newPage();
  await office.goto('http://localhost:5173/');
  await office.getByLabel('Përdoruesi').fill('besnik');
  await office.getByLabel('Fjalëkalimi').fill('frenchtacos');
  await office.getByRole('button', { name: 'Hyr' }).click();
  await office.getByRole('link', { name: 'Dërgesat' }).click();
  await office.locator('.list-row', { hasText: 'Sara dorëzon' }).getByRole('button', { name: 'I mora' }).click();
  await office.getByLabel('Sa numërove?').fill(String(first.total + second.total));
  await office.getByRole('dialog').getByRole('button', { name: 'I mora' }).click();
  await expect(office.getByText('Sara dorëzon')).toHaveCount(0);

  await expect(page.getByText('E mori Besnik')).toBeVisible();
  await page.getByRole('button', { name: 'Mbyll turnin' }).click();
  await page.getByRole('tab', { name: 'Puna' }).click();
  await expect(page.getByRole('button', { name: 'Nise turnin' })).toBeVisible();
});
