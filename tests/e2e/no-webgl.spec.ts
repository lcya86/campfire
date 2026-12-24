/** 兜底：禁用 WebGL 时（Canvas 2D 不依赖 WebGL）仍能开局、认读、点亮火塘；控制台 0 error。 */
import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

const SHOTS = path.resolve('test-results/shots');

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--disable-webgl', '--disable-webgl2'] } });

test('无 WebGL 兜底：禁用 WebGL 时仍能开局并点亮火塘', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForFunction(() => !!(window as unknown as { __campfire?: unknown }).__campfire, null, { timeout: 30000 });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await expect(page.locator('#screen-start')).toBeVisible();
  const noGl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    return !(c.getContext('webgl2') || c.getContext('webgl'));
  });
  expect(noGl).toBe(true);
  await page.locator('#btn-start').click();
  await page.waitForFunction(() => (window as unknown as { __campfire: { getOverlay(): string } }).__campfire.getOverlay() === 'none', null, { timeout: 8000 });
  await page.waitForTimeout(1600);
  const [fx, fy] = await page.evaluate(() => (window as unknown as { __campfire: { hotspotClient(id: string): [number, number] } }).__campfire.hotspotClient('firePit'));
  await page.mouse.click(fx, fy);
  await page.waitForFunction(() => (window as unknown as { __campfire: { getOverlay(): string } }).__campfire.getOverlay() === 'quiz', null, { timeout: 6000 });
  await page.locator('#tray-options .glyph-card[data-glyph="火"]').click();
  await page.waitForFunction(() => !!(window as unknown as { __campfire: { getState(): { flags: { fireLit: boolean } } } }).__campfire.getState().flags.fireLit, null, { timeout: 6000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/50-no-webgl.png` });
  expect(errors, errors.join('\n')).toEqual([]);
});
