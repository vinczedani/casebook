import { test, expect, NO_PLAN, SCENE, SOLUTION, TALL_SIDEWAYS } from './app.mjs';

test('a page without a readable plan asks for help', async ({ page, app }) => {
  await app.start();
  await app.scan(NO_PLAN);
  await expect(page.getByRole('heading', { name: 'Check the scene' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('The small plan was not found')).toBeVisible();

  // Looking at the corners and going back keeps the corrections.
  await app.tap(7);
  const hatched = page.locator('rect[fill="url(#hatch)"]');
  await expect(hatched).toHaveCount(1);
  await app.button('Corners').click();
  await expect(page.getByRole('heading', { name: 'Line up the grid' })).toBeVisible();
  await expect(page.locator('.steppers')).toContainText(/−6\+.*−6\+/);
  await app.button('Cancel').click();
  await expect(hatched).toHaveCount(1);

  await page.getByRole('textbox', { name: 'Case name' }).fill('Page 12');
  await app.button('Open the case').click();
  await expect(page.getByRole('heading', { name: 'Page 12' })).toBeAttached();
});

test('corners can be dragged, resized and rotated', async ({ page, app }) => {
  await app.start();
  await app.scan(NO_PLAN);
  await expect(page.getByRole('heading', { name: 'Check the scene' })).toBeVisible({ timeout: 15_000 });
  await app.button('Corners').click();
  const knob = await app.button('Corner 1').boundingBox();
  const at = [knob.x + knob.width / 2, knob.y + knob.height / 2];
  await page.mouse.move(...at);
  await page.mouse.down();
  await page.mouse.move(at[0] + 6, at[1] + 6, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => { const k = await app.button('Corner 1').boundingBox(); return Math.hypot(k.x - knob.x, k.y - knob.y); }).toBeLessThan(3);
  await app.button('More columns').click();
  await app.button('Fewer rows').click();
  await expect(page.locator('.steppers')).toContainText(/−7\+.*−5\+/);
  await app.button('Rotate').click();
  await expect(page.getByRole('heading', { name: /Check the scene|Line up the grid/ })).toBeVisible({ timeout: 15_000 });
});

test('a longer scene in a sideways photo is turned upright and playable', async ({ page, app }) => {
  await app.start();
  // The player only hears about the upright scene.
  await page.evaluate(() => {
    window.heard = new Set();
    new MutationObserver(() => window.heard.add(document.querySelector('.scan-status')?.textContent)).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await app.scan(TALL_SIDEWAYS);
  await app.button('Got it').click({ timeout: 20_000 });
  await app.settled();
  expect(await page.evaluate(() => [...window.heard].filter((s) => s?.startsWith('Found')))).toEqual(['Found a 5 × 7 scene']);
  await expect(page.locator('.tray .chip')).toHaveCount(5);
  await app.tap(34 - 4, 5); // bottom left, only on the board when it stands upright
  await app.who('B').click();
  await app.sees('B');
  await app.home();
  await expect(page.getByText('5 × 7 · In progress')).toBeVisible();
});

test('Fix the scene changes the board and keeps the marks', async ({ page, app }) => {
  await app.newGame();
  await app.place('A', SOLUTION.A);
  await app.place('B', SOLUTION.B);
  await app.menu('Fix the scene');
  await expect(app.button('Corners')).toBeVisible();
  await app.tap(SOLUTION.B); // a seat turns out to be blocked
  await app.button('Save').click();
  await expect(app.button('Undo')).toBeVisible();
  await app.sees('A');
  await app.tap(SOLUTION.B);
  await expect(page.getByText('Nobody can stand there.')).toBeVisible();

  await app.menu('Fix the scene');
  await app.button('Cancel').click();
  await expect(app.button('Undo')).toBeVisible();
  await app.sees('A');
});

test('looking at the corners without moving them keeps the corrections', async ({ page, app }) => {
  await app.newGame();
  await app.menu('Fix the scene');
  const hatched = page.locator('rect[fill="url(#hatch)"]');
  await expect(app.button('Corners')).toBeVisible();
  const before = await hatched.count();
  await app.tap(SOLUTION.B);
  await expect(hatched).toHaveCount(before + 1);
  await app.button('Corners').click();
  await app.button('Continue').click();
  await expect(app.button('Save')).toBeVisible();
  await expect(hatched).toHaveCount(before + 1);
});

test('changing the size warns that the marks are cleared', async ({ page, app }) => {
  await app.newGame();
  await app.place('A', SOLUTION.A);
  await app.menu('Fix the scene');
  await app.button('Corners').click();
  const warning = page.getByRole('alert');
  await expect(warning).toBeHidden();
  await app.button('Fewer rows').click();
  await app.button('Continue').click();
  await expect(warning).toContainText('all marks on the board are cleared');
  await app.button('Cancel').click();
  await app.sees('A');
});

test('a new case never gets the name of another', async ({ page, app }) => {
  await app.newGame();
  await app.home();
  await app.scan();
  await expect(app.button('Undo')).toBeVisible({ timeout: 15_000 });
  await app.home();
  await app.button('Delete Case 1').click();
  await app.button('Delete').click();
  await expect(app.button('Open Case 1')).toBeHidden();
  await app.scan();
  await expect(page.getByRole('heading', { name: 'Case 3' })).toBeVisible({ timeout: 15_000 });
});

test('a file that is not a picture is refused', async ({ page, app }) => {
  await app.start();
  await app.scan({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('nope') });
  await expect(page.getByText('That file could not be opened as a picture.')).toBeVisible();
  await app.button('Close camera').click();
  await expect(app.button('Scan a page')).toBeVisible();
});

test.describe('live camera', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium can play a drawn page as a camera');

  // A canvas showing the page stands in for the camera.
  const pointCameraAt = (page, file) => page.addInitScript((src) => {
    navigator.mediaDevices.getUserMedia = async () => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      setInterval(() => g.drawImage(img, 0, 0), 60);
      return c.captureStream(15);
    };
  }, `data:image/png;base64,${file.buffer.toString('base64')}`);

  test('takes the picture by itself once the page is in view', async ({ page, app }) => {
    await pointCameraAt(page, SCENE);
    await app.start();
    await app.button('Scan a page').click();
    await expect(page.getByRole('heading', { name: 'How to play' })).toBeVisible({ timeout: 25_000 });
  });

  test('choosing a photo does not end the scan, leaving the app does', async ({ page, app }) => {
    await pointCameraAt(page, NO_PLAN);
    await app.start();
    await app.button('Scan a page').click();
    await expect(app.button('Take picture')).toBeEnabled();
    const hide = (hidden) => page.evaluate((v) => {
      Object.defineProperty(document, 'hidden', { value: v, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    // Android hides the page while its photo picker is open.
    const chooser = page.waitForEvent('filechooser');
    await app.button('Choose photo').click();
    const picker = await chooser;
    await hide(true);
    await hide(false);
    await picker.setFiles(SCENE);
    await expect(app.button('Got it')).toBeVisible({ timeout: 15_000 });
    await app.button('Got it').click();
    await app.home();

    await app.button('Scan a page').click();
    await expect(app.button('Take picture')).toBeEnabled();
    await hide(true);
    await hide(false);
    await expect(app.button('Scan a page')).toBeVisible();
  });
});
