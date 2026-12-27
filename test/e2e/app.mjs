// What a player does, as steps the tests can share.
import { test as base, expect } from '@playwright/test';
import { CASE, SOLUTION, TALL, drawPage, png, sideways } from '../page.mjs';

export { expect, SOLUTION };
export const SCENE = { name: 'page.png', mimeType: 'image/png', buffer: png(drawPage(CASE, { tilt: 0.03 })) };
export const TALL_SIDEWAYS = { ...SCENE, buffer: png(sideways(drawPage(TALL, { tilt: 0.02 }))) };
export const NO_PLAN = { ...SCENE, buffer: png(drawPage(CASE, { withPlan: false })) };

export const test = base.extend({
  // Fails any test in which the app logs an error.
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await use(page);
    expect(errors, 'errors in the page').toEqual([]);
  },
  app: async ({ page }, use) => { await use(new App(page)); },
});

class App {
  constructor(page) { this.page = page; }

  button(name, exact = true) { return this.page.getByRole('button', { name, exact }); }

  async start(lang = 'English') {
    await this.page.goto('/');
    await this.button(lang).click();
  }

  async choosePhoto(file) {
    const chooser = this.page.waitForEvent('filechooser');
    await this.button('Choose photo').click();
    await (await chooser).setFiles(file);
  }

  // From the case list into a new game.
  async scan(file = SCENE) {
    await this.button('Scan a page').click();
    await this.choosePhoto(file);
  }
  async newGame() {
    await this.start();
    await this.scan();
    await expect(this.page.getByRole('heading', { name: 'How to play' })).toBeVisible({ timeout: 15_000 });
    await this.button('Got it').click();
    await this.settled();
  }

  // Boards and sheets slide into place; wait until they stand still.
  async settled(selector = '.board-frame') {
    await this.page.locator(selector).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  }

  async square(i, cols = 6) {
    const box = await this.page.locator('.board-inner').boundingBox(), size = box.width / (cols + 0.6);
    return [box.x + ((i % cols) + 0.8) * size, box.y + (Math.floor(i / cols) + 0.8) * size];
  }
  async tap(i, cols) { await this.page.mouse.click(...await this.square(i, cols)); }

  get picker() { return this.page.getByRole('dialog', { name: 'Who is on this square?' }); }
  who(letter) { return this.picker.getByRole('button', { name: letter === 'V' ? 'Victim' : `Suspect ${letter}`, exact: true }); }
  async place(letter, i) {
    await this.tap(i);
    await this.who(letter).click();
    await expect(this.picker).toBeHidden();
  }
  async placeAll() { for (const [letter, i] of Object.entries(SOLUTION)) await this.place(letter, i); }

  // Letters on the board, in order of the people.
  async sees(letters) { await expect(this.page.locator('.play .over g[data-id]')).toHaveText([...letters]); }
  async seesCrosses(n) { await expect(this.page.locator('.play .over:not(.plan-layer) path[stroke="#c0392b"]')).toHaveCount(n); }

  async menu(item) {
    await this.button('Menu').click();
    if (item) await this.button(item).click();
  }
  async home() { await this.button('All cases').click(); await expect(this.button('Scan a page')).toBeVisible(); }
}
