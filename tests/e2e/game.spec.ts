import { expect, test, type Page } from '@playwright/test';

/** Fija Math.random para que las jugadas sean deterministas. */
async function stubRandom(page: Page, value: number): Promise<void> {
  await page.addInitScript((fixedValue) => {
    Math.random = () => fixedValue;
  }, value);
}

/** Abre el juego y espera a que el módulo haya inicializado los eventos. */
async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
}

test.describe('Penales por un Premio', () => {
  test('gana al meter tres goles al medio', async ({ page }) => {
    await stubRandom(page, 0.1);
    await openGame(page);

    await page.getByRole('button', { name: '¡A patear!' }).click();

    const target = page.getByRole('button', { name: 'Patear abajo al medio' });

    for (let shot = 0; shot < 3; shot += 1) {
      await target.click();
      if (shot < 2) {
        await expect(page.locator('#zones')).not.toHaveClass(/locked/, { timeout: 5_000 });
      }
    }

    await expect(page.getByRole('heading', { name: '¡Ganaste el premio!' })).toBeVisible({
      timeout: 6_000,
    });
    await expect(page.locator('#goals')).toHaveText('3');
    await expect(page.getByRole('button', { name: 'Jugar de nuevo' })).toBeVisible();
  });

  test('pierde cuando el arquero ataja los tres primeros', async ({ page }) => {
    // 0.9 queda por encima de la probabilidad de gol: todos los tiros se atajan.
    await stubRandom(page, 0.9);
    await openGame(page);
    await page.getByRole('button', { name: '¡A patear!' }).click();

    const target = page.getByRole('button', { name: 'Patear arriba a la izquierda' });

    for (let shot = 0; shot < 3; shot += 1) {
      await target.click();
      if (shot < 2) {
        await expect(page.locator('#zones')).not.toHaveClass(/locked/, { timeout: 5_000 });
      }
    }

    await expect(page.getByRole('heading', { name: 'Esta vez no' })).toBeVisible({
      timeout: 6_000,
    });
    await expect(page.locator('#goals')).toHaveText('0');
    await expect(page.locator('#misses')).toHaveText('3');
    await expect(page.getByRole('button', { name: 'Revancha' })).toBeVisible();
  });

  test('la revancha reinicia el marcador', async ({ page }) => {
    await stubRandom(page, 0.9);
    await openGame(page);
    await page.getByRole('button', { name: '¡A patear!' }).click();

    const target = page.getByRole('button', { name: 'Patear arriba a la izquierda' });
    for (let shot = 0; shot < 3; shot += 1) {
      await target.click();
      if (shot < 2) {
        await expect(page.locator('#zones')).not.toHaveClass(/locked/, { timeout: 5_000 });
      }
    }

    await expect(page.getByRole('heading', { name: 'Esta vez no' })).toBeVisible({
      timeout: 6_000,
    });
    await page.getByRole('button', { name: 'Revancha' }).click();

    await expect(page.locator('#goals')).toHaveText('0');
    await expect(page.locator('#misses')).toHaveText('0');
    await expect(page.locator('#end')).toBeHidden();
    await expect(page.locator('#zones')).not.toHaveClass(/locked/);
  });

  test('el sonido se silencia desde la portada y se sincroniza', async ({ page }) => {
    await openGame(page);

    const introSound = page.locator('#introSoundBtn');
    await expect(introSound).toHaveAttribute('aria-pressed', 'true');
    await introSound.click();
    await expect(introSound).toHaveAttribute('aria-pressed', 'false');

    await page.getByRole('button', { name: '¡A patear!' }).click();
    await expect(page.locator('#soundBtn')).toHaveAttribute('aria-pressed', 'false');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('#introSoundBtn')).toHaveAttribute('aria-pressed', 'false');
  });

  test('la intro entra completa en pantalla', async ({ page }) => {
    await openGame(page);

    await expect(page.getByRole('button', { name: '¡A patear!' })).toBeInViewport();
    await expect(page.locator('.intro')).toHaveCSS('position', 'fixed');
  });
});
