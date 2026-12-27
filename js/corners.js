// Line the grids up with the photo by hand.
import { t } from './i18n.js';
import { h, svg, icon, segment } from './ui.js';
import { gridPath, straightGrid } from './reader.js';
import { MIN_N, MAX_N } from './rules.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Resolves with the corrected grids, 'rotate', or null when cancelled.
export function alignCorners(root, reader, canvas, start) {
  return new Promise((done) => {
    const grids = { ...start };
    let active = 'scene';
    const lines = svg('svg', { viewBox: `0 0 ${canvas.width} ${canvas.height}` });
    const loupe = h('canvas', { class: 'loupe', width: 220, height: 220 });
    const knobs = [0, 1, 2, 3].map((i) => h('button', { class: 'knob', 'aria-label': t('Corner {n}', { n: i + 1 }), 'data-i': String(i) }));
    const stage = h('div', { class: 'scan-photo', style: `aspect-ratio:${canvas.width}/${canvas.height}` }, canvas, lines, ...knobs, loupe);
    const stepper = (key, fewer, more) => {
      const count = h('output', {});
      return { key, count, el: h('div', { class: 'stepper' },
        h('button', { 'aria-label': fewer, onclick: () => resize(key, -1) }, '−'), count,
        h('button', { 'aria-label': more, onclick: () => resize(key, 1) }, '+')) };
    };
    const steppers = [stepper('cols', t('Fewer columns'), t('More columns')), stepper('rows', t('Fewer rows'), t('More rows'))];
    const tabs = h('div', {});

    const render = () => {
      lines.replaceChildren(...['scene', 'plan'].filter((k) => grids[k]).map((k) => svg('path', { d: gridPath(grids[k]), class: k === active ? 'on' : 'off' })));
      const { p } = grids[active];
      knobs.forEach((k, i) => {
        k.style.left = (p[i * 2] / canvas.width) * 100 + '%';
        k.style.top = (p[i * 2 + 1] / canvas.height) * 100 + '%';
      });
      steppers.forEach(({ key, count }) => { count.textContent = grids.scene[key]; });
      tabs.replaceChildren(segment([['scene', t('Scene')], ['plan', grids.plan ? t('Small plan') : t('Add small plan')]], active, (k) => {
        if (k === 'plan') grids.plan ||= straightGrid(canvas.width * 0.12, canvas.height * 0.6, canvas.width * 0.36, grids.scene);
        active = k;
        render();
      }));
    };

    // Pull the dropped corner onto the printed lines, unless that moves the
    // grid far away or the player has already changed it again.
    const snap = async (which) => {
      const from = grids[which];
      const to = await reader.snap(from).catch(() => null);
      if (!to || grids[which] !== from) return;
      const moved = Math.max(...to.p.slice(0, 8).map((v, i) => Math.abs(v - from.p[i])));
      if (to.score > 0.25 && moved < canvas.width * 0.05) { grids[which] = to; render(); }
    };
    const resize = (key, by) => {
      const n = Math.min(MAX_N, Math.max(MIN_N, grids.scene[key] + by));
      for (const k of ['scene', 'plan']) if (grids[k]) grids[k] = { ...grids[k], [key]: n };
      render();
    };

    const magnify = (x, y) => {
      const c = loupe.getContext('2d'), z = 55;
      c.fillStyle = '#000';
      c.fillRect(0, 0, 220, 220);
      c.drawImage(canvas, x - z, y - z, 2 * z, 2 * z, 0, 0, 220, 220);
      c.strokeStyle = '#ffd34d'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(110, 85); c.lineTo(110, 135); c.moveTo(85, 110); c.lineTo(135, 110); c.stroke();
      loupe.classList.toggle('right', x < canvas.width / 2);
    };
    knobs.forEach((k, i) => {
      const move = (e) => {
        if (!k.hasPointerCapture(e.pointerId)) return;
        const r = stage.getBoundingClientRect(), p = grids[active].p.slice();
        p[i * 2] = clamp01((e.clientX - r.left) / r.width) * canvas.width;
        p[i * 2 + 1] = clamp01((e.clientY - r.top) / r.height) * canvas.height;
        grids[active] = { ...grids[active], p };
        render();
        magnify(p[i * 2], p[i * 2 + 1]);
      };
      k.addEventListener('pointerdown', (e) => { k.setPointerCapture(e.pointerId); loupe.classList.add('on'); move(e); });
      k.addEventListener('pointermove', move);
      k.addEventListener('pointerup', () => { loupe.classList.remove('on'); snap(active); });
      k.addEventListener('pointercancel', () => loupe.classList.remove('on'));
    });

    root.replaceChildren(h('main', { class: 'scan' },
      h('header', { class: 'bar' },
        h('button', { class: 'ib', 'aria-label': t('Cancel'), onclick: () => done(null) }, icon('close')),
        h('h1', {}, t('Line up the grid')),
        h('button', { class: 'txt', onclick: () => done('rotate') }, t('Rotate'))),
      tabs, stage,
      h('footer', { class: 'dock' },
        h('div', { class: 'steppers' }, steppers[0].el, h('span', { 'aria-hidden': 'true' }, '×'), steppers[1].el),
        h('button', { class: 'btn primary', onclick: () => done({ ...grids }) }, t('Continue')))));
    render();
  });
}
