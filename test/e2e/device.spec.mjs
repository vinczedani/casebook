import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { test, expect, SOLUTION } from './app.mjs';

test('the language is asked once and remembered', async ({ page, app }) => {
  await app.start('Magyar');
  await expect(page.getByRole('heading', { name: 'Nyomozónapló' })).toBeVisible();
  await page.reload();
  await expect(app.button('Oldal beolvasása')).toBeVisible();
  await app.button('Menü').click();
  await app.button('English').click();
  await expect(app.button('Scan a page')).toBeVisible();
});

test('a backup restores a deleted case', async ({ page, app }) => {
  await app.newGame();
  await app.place('A', SOLUTION.A);
  await app.home();
  await page.evaluate(() => { navigator.canShare = undefined; }); // download instead of the share sheet
  const download = page.waitForEvent('download');
  await app.menu('Save a backup');
  const file = await (await download).path();
  await app.button('Close').click();

  await app.button('Delete Case 1').click();
  await app.button('Delete').click();
  await expect(app.button('Open Case 1')).toBeHidden();

  await app.menu();
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByText('Not a backup from this app')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await expect(page.getByText('Cases restored: 1')).toBeVisible();
  await app.button('Open Case 1').click();
  await app.sees('A');
});

for (const [width, height] of [[320, 568], [375, 667], [430, 932], [568, 320], [844, 390], [1280, 800]]) {
  test(`everything fits on ${width}×${height}`, async ({ page, app }) => {
    await page.setViewportSize({ width, height });
    await app.newGame();
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(await fits()).toBe(true);
    for (const name of ['All cases', 'Undo', 'Menu', 'Maybe', 'What if']) await expect(app.button(name)).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('option').first()).toBeInViewport({ ratio: 0.9 });
    const board = await page.locator('.board-inner').boundingBox();
    expect(board.width, 'the board gets most of the short side').toBeGreaterThan(Math.min(width, height) * 0.6);
    for (const i of [0, 14, 35]) { // corners and middle
      await app.tap(i);
      await app.settled('.picker');
      await expect(app.picker).toBeInViewport({ ratio: 1 });
      const card = await app.picker.boundingBox(), [x, y] = await app.square(i);
      expect(x > card.x && x < card.x + card.width && y > card.y && y < card.y + card.height, 'the picker covers its square').toBe(false);
      await page.keyboard.press('Escape');
      await expect(app.picker).toBeHidden();
    }
    await app.home();
    expect(await fits()).toBe(true);
  });
}

// A server whose files and connection the test controls.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
async function host() {
  const state = { release: 1 };
  const root = new URL('../../', import.meta.url);
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html';
    let body;
    try { body = readFileSync(new URL(path, root)); } catch { res.writeHead(404).end(); return; }
    if (state.release > 1 && path === 'sw.js') body = body.toString().replace(/VERSION = '/, "VERSION = 'next");
    if (state.release > 1 && path === 'js/version.js') body = "export const VERSION = '9.9.9';";
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain', 'cache-control': 'max-age=600' }).end(body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const stop = () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
  return { state, stop, url: `http://127.0.0.1:${server.address().port}/` };
}

test('works offline, and switches versions between games, never during one', async ({ page, app }) => {
  const { state, stop, url } = await host();
  const version = () => page.evaluate(async () => (await import(new URL('js/version.js', location.href))).VERSION);
  await page.goto(url);
  await app.button('English').click();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await app.scan();
  await app.button('Got it').click({ timeout: 15_000 });
  await app.settled();

  state.release = 2;
  await page.evaluate(async () => { window.samePage = true; await (await navigator.serviceWorker.getRegistration()).update(); });
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting)).toBe(true);
  await app.place('A', SOLUTION.A);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.samePage)).toBe(true);
  expect(await version()).not.toBe('9.9.9');

  await app.button('All cases').click();
  await expect(async () => expect(await version()).toBe('9.9.9')).toPass({ timeout: 15_000 });

  await stop();
  await page.reload();
  await app.button('Open Case 1').click();
  await app.sees('A');
  await app.home();
  await app.scan();
  await expect(app.button('All cases')).toBeVisible({ timeout: 15_000 });
});

test('a version that is already waiting is used at the next start', async ({ page, app }) => {
  const { state, stop, url } = await host();
  await page.goto(url);
  await app.button('English').click();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await app.menu(); // an open sheet counts as busy
  state.release = 2;
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting)).toBe(true);
  await page.reload();
  await expect(async () => {
    expect(await page.evaluate(async () => (await import(new URL('js/version.js', location.href))).VERSION)).toBe('9.9.9');
  }).toPass({ timeout: 15_000 });
  await stop();
});
