import { readFileSync } from 'node:fs';
import { test, expect, SCENE, SOLUTION } from './app.mjs';

const { version } = JSON.parse(readFileSync('package.json'));

test('scan a page, solve the case, and find it solved later', async ({ page, app }) => {
  await app.newGame();
  await expect(page.getByRole('heading', { name: 'Case 1' })).toBeVisible();
  await app.placeAll();
  await app.sees('ABCDEV');

  await app.button('Name the murderer').click();
  await app.button('Suspect C').click();
  await expect(page.getByText('Suspect C was not in the same area as the victim.')).toBeVisible();
  await app.button('Suspect A').click();
  await expect(page.getByText('Case closed: Suspect A')).toBeVisible();

  await app.home();
  await page.reload();
  await expect(page.getByText('1 of 1 solved')).toBeVisible();
  await expect(page.locator('.case.solved .stamp')).toHaveText('Case closed');
  await app.menu();
  await app.button('Magyar').click();
  const stamp = page.locator('.case.solved .stamp');
  await expect(stamp).toHaveText('Megoldva');
  await app.settled('.case.solved .stamp');
  const [mark, picture] = [await stamp.boundingBox(), await page.locator('.case.solved .thumb').boundingBox()];
  expect(mark.x >= picture.x - 3 && mark.x + mark.width <= picture.x + picture.width + 3, 'the stamp stays on the picture').toBe(true);
  await page.getByRole('button', { name: 'Menü', exact: true }).click();
  await app.button('English').click();
  await app.button('Open Case 1').click();
  await app.sees('ABCDEV');
  await app.button('Reopen').click();
  await expect(app.button('Name the murderer')).toBeVisible();
  await app.menu();
  await expect(page.getByText(`Version ${version}`)).toBeVisible();
});

test('progress survives the page being closed at any moment', async ({ page, app }) => {
  await app.newGame();
  await app.place('B', SOLUTION.B);
  await page.waitForTimeout(600); // saved shortly after each move
  await page.reload();
  await app.button('Open Case 1').click();
  await app.sees('B');
});

test('press a square to place, pencil in, rule out and clear', async ({ page, app }) => {
  await app.newGame();
  await app.tap(3);
  await app.picker.getByRole('button', { name: 'Maybe' }).click();
  await app.who('A').click();
  await app.who('B').click();
  await app.button('Done').click();
  await expect(page.locator('.play .over text')).toHaveText(['A', 'B']);

  await app.tap(3);
  await app.button('Clear').click();
  await expect(page.locator('.play .over text')).toHaveCount(0);

  await app.tap(4);
  await app.picker.getByRole('button', { name: 'Nobody' }).click();
  await app.seesCrosses(1);
  await app.button('Undo').click();
  await app.seesCrosses(0);
  await app.button('Redo').click();
  await app.seesCrosses(1);

  await app.tap(1); // furniture
  await expect(page.getByText('Nobody can stand there.')).toBeVisible();
  await expect(app.picker).toBeHidden();
});

test('holding a square opens the picker, and pressing outside closes it', async ({ page, app }) => {
  await app.newGame();
  await page.mouse.move(...await app.square(14));
  await page.mouse.down();
  await expect(app.picker).toBeVisible();
  await page.mouse.up();
  await expect(app.picker).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(app.picker).toBeHidden();
  await app.sees('');
});

test('dragging with Nobody crosses out a row in one move', async ({ page, app }) => {
  await app.newGame();
  await page.locator('.tools').getByRole('button', { name: 'Nobody' }).click();
  await page.mouse.move(...await app.square(30));
  await page.mouse.down();
  await page.mouse.move(...await app.square(35), { steps: 6 });
  await page.mouse.up();
  await app.seesCrosses(5); // one of the six is furniture
  await app.button('Undo').click();
  await app.seesCrosses(0);
});

test('a theory shows what it breaks and can be thrown away', async ({ page, app }) => {
  await app.newGame();
  await app.place('A', SOLUTION.A);
  await app.button('What if').click();
  await app.place('B', SOLUTION.A + 1); // the same row
  await expect(page.getByText('Two people share a row or column')).toBeVisible();
  await app.button('Discard').click();
  await app.sees('A');
});

test('names, clue pages and faces', async ({ page, app }) => {
  await app.newGame();
  await app.menu('People and names');
  await page.getByRole('textbox', { name: 'Name', exact: true }).first().fill('Zoe');
  await page.keyboard.press('Tab');
  await app.button('Close').click();
  await expect(page.getByRole('option', { name: 'Zoe' })).toContainText('Z');

  await app.button('Scan suspects').click();
  await app.choosePhoto(SCENE);
  await expect(page.getByText('Tap this face: Zoe')).toBeVisible();
  await app.settled('dialog.sheet');
  const view = await page.locator('.page-view').boundingBox();
  await page.mouse.click(view.x + view.width / 2, view.y + view.height / 2);
  await expect(page.getByText('Tap this face: Suspect B')).toBeVisible();
  await app.button('Close').click();
  await page.getByRole('option', { name: 'Zoe' }).click();
  const clue = app.button('Open the page at Zoe');
  await expect(clue).toBeVisible();
  await page.setViewportSize({ width: 667, height: 375 }); // the phone on its side
  await expect.poll(async () => (await clue.boundingBox()).height).toBeGreaterThan(100);
});

test('saving works again after the browser drops the database', async ({ page, app }) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...a) {
      const r = open.apply(this, a);
      r.addEventListener('success', () => { window.lastDb = r.result; });
      return r;
    };
  });
  await app.newGame();
  await page.evaluate(() => window.lastDb.close());
  await app.place('A', SOLUTION.A);
  await app.home();
  await page.reload();
  await app.button('Open Case 1').click();
  await app.sees('A');
});

test('the board still works after the browser misses a finger being lifted', async ({ page, app }) => {
  await app.newGame();
  await app.place('A', SOLUTION.A);
  await page.locator('.board-frame').dispatchEvent('pointerdown', { pointerId: 777, pointerType: 'touch', isPrimary: true, clientX: 5, clientY: 5 });
  await app.place('B', SOLUTION.B);
  await app.sees('AB');
});

test('a press that slides a little still counts, a long slide does not', async ({ page, app }) => {
  await app.newGame();
  const slide = async (px) => {
    const [x, y] = await app.square(SOLUTION.A);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + px, y, { steps: 4 });
    await page.mouse.up();
  };
  await slide(60);
  await expect(app.picker).toBeHidden();
  await slide(18);
  await app.who('A').click();
  await app.sees('A');
});
