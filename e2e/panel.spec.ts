import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, username: string) {
  await page.goto('/');
  await page.locator('input').nth(0).fill(username);
  await page.locator('input').nth(1).fill('frenchtacos');
  await page.locator('button[type=submit]').click();
  await expect(page.locator('main')).toBeVisible();
}

test('porosi me telefon, pastaj anulim me PIN që mbetet në histori', async ({ page }) => {
  await signIn(page, 'mira');
  await page.goto('/orders');
  await page.getByRole('button', { name: 'Porosi e re' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Menu tacos' }).click();
  await dialog.getByRole('button', { name: /^Medium Menu/ }).click();
  for (const name of ['Döner pule', 'Garlic', 'Pepsi', 'Pa salcë djathi']) await dialog.getByRole('button', { name, exact: true }).click();
  await dialog.getByRole('button', { name: 'Shto në porosi' }).click();
  await dialog.getByRole('button', { name: 'Dërgesë' }).click();
  await dialog.getByLabel('Telefoni').fill('0695550142');
  await dialog.getByLabel('Rruga').fill('Rr. Myslym Shyri');
  await expect(dialog.getByRole('complementary').getByText('940')).toBeVisible();
  await dialog.getByRole('button', { name: 'Dërgo në kuzhinë' }).click();

  await dialog.getByRole('button', { name: 'Anulo', exact: true }).click();
  for (const name of ['Klienti u largua', 'Nuk u gatua', 'Mira']) await dialog.getByRole('button', { name, exact: true }).click();
  await dialog.getByLabel('PIN-i i Mira').fill('2222');
  await dialog.getByRole('button', { name: 'Anulo porosinë', exact: true }).click();
  await expect(dialog.getByText('Dokumenti korrigjues')).toBeVisible();
  await expect(dialog.getByText('Medium Menu')).toBeVisible();
});

test('arkëtari sheh vetëm porositë dhe bisedat', async ({ page }) => {
  await signIn(page, 'elira');
  await expect(page.getByRole('navigation').first().getByRole('link')).toHaveText(['Porositë', 'WhatsApp']);
});

test('gjuha dhe pamja ndryshojnë pa u rihapur', async ({ page }) => {
  await signIn(page, 'drita');
  await page.getByLabel('Gjuha').first().selectOption('it');
  await expect(page.getByRole('link', { name: 'Ordini' }).first()).toBeVisible();
  await page.getByLabel('Aspetto').first().selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'it');
});
