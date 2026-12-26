import { expect, test } from '@playwright/test';

test('biseda bëhet porosi, stafi e pranon dhe klienti merr numrin', async ({ page, request }) => {
  // Filiali rri hapur gjithë ditën, që testi të mos varet nga ora kur niset.
  const api = 'http://localhost:8080/api';
  const { token } = await (await request.post(`${api}/auth/login`, { data: { username: 'drita', password: 'frenchtacos' } })).json();
  const headers = { Authorization: `Bearer ${token}` };
  const branch = (await (await request.get(`${api}/branches`, { headers })).json()).find((b: { code: string }) => b.code === 'ELB');
  const hours = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opens: '00:00', closes: '00:00' }));
  expect((await request.put(`${api}/branches/${branch.id}`, { headers, data: { ...branch, hours } })).ok()).toBe(true);

  await page.goto('/');
  await page.locator('input').nth(0).fill('drita');
  await page.locator('input').nth(1).fill('frenchtacos');
  await page.locator('button[type=submit]').click();
  await page.getByRole('link', { name: 'WhatsApp' }).first().click();
  await page.getByRole('button', { name: 'Provo si klient' }).click();
  const chat = page.getByRole('log');
  await expect(chat.getByText('Cili filial të vjen më afër')).toBeVisible();
  const write = async (text: string) => { await page.getByRole('textbox', { name: 'Shkruaj si klient' }).fill(text); await page.keyboard.press('Enter'); };
  await write('te rruga e elbasanit');
  const confirm = chat.getByRole('button', { name: 'Po, e konfirmoj' });
  await expect(chat.getByText('2 × Medium')).toBeVisible();
  await confirm.click();
  await page.getByRole('button', { name: /^Prano/ }).click();
  await expect(chat.getByText('Filiali e pranoi porosinë')).toBeVisible();
  await write('jam alergjik nga arrat');
  await expect(chat.getByText('Për alergjitë po të lidh')).toBeVisible();
  await page.getByRole('button', { name: 'Përgjigju si staf' }).click();
  await page.getByRole('textbox', { name: 'Shkruaji klientit' }).fill('Po pyes kuzhinën.');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Bisedën e ka Drita')).toBeVisible();
});
