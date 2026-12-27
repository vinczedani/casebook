// From a page of the book to a case: photo, find the grids, read the plan, and
// correct it by hand where needed.
import { t } from './i18n.js';
import { h, svg, toast, complain, draw, decode, toBlob, buzz, reducedMotion } from './ui.js';
import { capture } from './camera.js';
import { startReader, trusted, turnsNeeded, gridPath, straightGrid } from './reader.js';
import { alignCorners } from './corners.js';
import { reviewPlan } from './review.js';
import { newCase, startsOver, withScene } from './game.js';

const wait = (ms) => new Promise((r) => setTimeout(r, reducedMotion() ? 0 : ms));

// Both resolve with null when cancelled. A scan gives {c, from?}: the new case,
// and where its board sat on screen. A fix gives the corrected case.
export const scanCase = (root) => withReader(root, (reader) => scan(root, reader));
export const fixCase = (root, c) => withReader(root, (reader) => fix(root, reader, c));

async function withReader(root, job) {
  root.replaceChildren(h('main', { class: 'scan' })); // the last screen must not react while loading
  const reader = startReader();
  try { return await job(reader); } catch (e) { complain(e); return null; } finally { reader.stop(); }
}

async function scan(root, reader) {
  const shot = await capture({
    title: t('Scan the scene page'),
    hint: t('Fit the scene and the small plan below it in view'),
    watch: async (canvas) => {
      const found = await reader.glance(canvas);
      return found.scene && { path: gridPath(found.scene) + (found.plan ? gridPath(found.plan) : ''), locked: trusted(found) };
    },
  });
  if (!shot) return null;
  const page = await analyse(root, reader, shot, { upright: true });
  if (trusted(page.grids)) {
    const reading = await reader.read(page.grids);
    return { c: newCase(await toScene(page, reading), ''), from: page.from };
  }
  const r = await correct(root, reader, { page, reading: page.found && await reader.read(page.grids) });
  return r && { c: newCase(await toScene(r.page, r.reading), r.title) };
}

async function fix(root, reader, c) {
  const reading = { plan: structuredClone(c.plan), board: draw(await decode(c.board), 4000), file: c.board };
  // Cases from before photos were kept can only have their squares corrected.
  let page = null;
  if (c.photo) {
    const source = await decode(c.photo);
    page = { source, turns: 0, canvas: reader.load(source, 0), grids: c.grids, file: c.photo };
  }
  const r = await correct(root, reader, { page, reading }, c);
  return r && withScene(c, await toScene(r.page, r.reading), r.page?.turns);
}

// page = {source, turns, canvas, grids}; grid coordinates refer to `canvas`.
// `file` is the picture as already saved: reused, so it never loses quality.
async function toScene(page, { plan, board, file }) {
  const scene = { plan, board: file || await toBlob(board) };
  if (!page) return scene;
  return { ...scene, grids: page.grids, photo: page.file || await toBlob(draw(page.source, 2400, page.turns), 0.8) };
}

// Finds the grids while the photo is on screen. `upright`: a phone held
// sideways cannot tell which way is up, but the page can, so turn it if needed.
async function analyse(root, reader, source, { turns = 0, upright = false }) {
  const status = h('p', { class: 'scan-status', role: 'status' }, t('Looking for clues…'));
  const main = h('main', { class: 'scan' });
  let stage, lines, canvas;
  const look = () => {
    const preview = draw(source, 1800, turns);
    lines = svg('svg', { viewBox: `0 0 ${preview.width} ${preview.height}` });
    stage = h('div', { class: 'scan-photo sweeping', style: `aspect-ratio:${preview.width}/${preview.height}` }, preview, lines, h('div', { class: 'beam' }));
    main.replaceChildren(stage, status);
    canvas = reader.load(source, turns);
    return reader.find();
  };
  root.replaceChildren(main);
  const swept = wait(1100);
  let grids = await look();
  const more = upright ? turnsNeeded(grids) : 0;
  if (more) { turns += more; grids = await look(); }
  await swept;
  stage.classList.remove('sweeping');
  const page = { source, turns, canvas, grids, found: !!grids.scene };
  if (!page.found) {
    toast(t('No grid found. Drag the corners onto the scene.'));
    page.grids = { scene: straightGrid(canvas.width * 0.15, canvas.height * 0.2, canvas.width * 0.7, { cols: 6, rows: 6 }), plan: null };
    return page;
  }
  for (const g of [grids.scene, grids.plan]) if (g) lines.append(svg('path', { d: gridPath(g), pathLength: 1, class: 'trace' }));
  status.textContent = t('Found a {cols} × {rows} scene', grids.scene);
  buzz(15);
  await wait(900);
  const box = stage.getBoundingClientRect(), { p } = grids.scene, k = box.width / canvas.width;
  page.from = { x: box.left + ((p[0] + p[6]) / 2) * k, y: box.top + ((p[1] + p[3]) / 2) * k, w: ((p[2] + p[4] - p[0] - p[6]) / 2) * k };
  return page;
}

// Back and forth between the plan and the corners until the player is happy.
// Without a reading there is nothing to check yet, so the corners come first.
// `old`: the case being fixed, if it is not a new one.
async function correct(root, reader, { page, reading }, old = null) {
  for (;;) {
    if (reading) {
      const note = old || page.grids.plan
        ? t('Tap a square to correct it. For walls, choose Wall and tap a square near its edge.')
        : t('The small plan was not found, so mark blocked squares and walls yourself, or line it up under Corners.');
      const warning = old && startsOver(old, reading.plan, page?.turns) && t('The size or direction changed. If you save, all marks on the board are cleared.');
      const r = await reviewPlan(root, reading, { fixing: !!old, note, warning, corners: !!page });
      if (!r) return null;
      if (r !== 'corners') return { page, reading, title: r.title };
    }
    const grids = await alignCorners(root, reader, page.canvas, page.grids);
    if (grids === 'rotate') {
      page = await analyse(root, reader, page.source, { turns: page.turns + 1 });
      reading = page.found && await reader.read(page.grids);
    } else if (reading && grids && grids.scene === page.grids.scene && grids.plan === page.grids.plan) {
      continue; // nothing was moved: keep what was corrected by hand
    } else if (grids) {
      page = { ...page, grids };
      reading = await reader.read(grids);
    } else if (!reading) return null;
  }
}
