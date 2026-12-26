import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Telefoni').fill(phone);
  await page.getByRole('button', { name: 'Merr kodin me SMS' }).click();
  await page.getByLabel('Kodi me 6 shifra').fill('123456');
  await expect(page.getByRole('button', { name: 'Njoftimet' })).toBeVisible();
}

const API = 'http://localhost:8080';

test('nga zgjedhja e tacos-it te porosia e pranuar', async ({ page, request }) => {
  await signIn(page, `069${1_000_000 + Math.floor(Math.random() * 8_999_999)}`);
  await page.getByRole('button', { name: 'Bëj tacos-in tënd' }).click();
  await page.getByRole('radio', { name: /^Large/ }).click();
  await expect(page.getByRole('button', { name: 'Zgjidh: Mishi' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Döner pule' }).click();
  await page.getByRole('checkbox', { name: 'Garlic', exact: true }).click();
  await page.getByRole('switch', { name: 'Bëje menu' }).click();
  await page.getByRole('radio', { name: 'Pepsi', exact: true }).click();
  await page.getByRole('button', { name: /Shto në shportë/ }).click();
  await page.getByRole('button', { name: /Shiko shportën/ }).click();
  await expect(page.getByText('Large Menu')).toBeVisible();
  // Kur testi niset natën dhe filialet janë mbyllur, porosia shkon për orën e parë të hapur.
  await page.getByRole('button', { name: /^Porosit/ }).click();
  await expect(page.getByRole('heading', { name: 'Po pret filialin' })).toBeVisible();

  const id = page.url().split('/').pop()!;
  const { token } = await (await request.post(`${API}/api/auth/login`, { data: { username: 'drita', password: 'frenchtacos' } })).json();
  await request.post(`${API}/api/orders/${id}/accept`, { data: { minutes: 20 }, headers: { Authorization: `Bearer ${token}` } });
  await expect(page.getByText('Numri yt')).toBeVisible({ timeout: 12_000 });
});

test('klienti i njohur këmben pikët me kupon', async ({ page }) => {
  await signIn(page, '0695550177');
  await page.getByRole('tab', { name: 'Pikët' }).click();
  await page.getByRole('button', { name: 'Merre: Pepsi' }).click();
  await expect(page.getByText('Pepsi falas', { exact: true }).first()).toBeVisible();
});

test('gjuha dhe pamja ruhen', async ({ page }) => {
  await page.goto('/me');
  await page.getByRole('radio', { name: 'Italiano' }).click();
  await page.getByRole('radio', { name: 'Scuro' }).click();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Punti' })).toBeVisible();
});
