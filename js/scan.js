import { t } from './i18n.js';
import { h, icon, toast, draw, decode, toBlob, gestures } from './ui.js';
import { capture } from './camera.js';
import { makeWarp } from './detect.js';
import { emptyPlan, emptyMarks, defaultPeople, sealOutline } from './rules.js';
import { planSVG, viewBox, toCell, defs, MARGIN } from './board.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduced() ? 0 : ms));

function startWorker() {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const open = new Map();
  let seq = 0;
  w.onmessage = ({ data: { id, result, error } }) => {
    const p = open.get(id);
    open.delete(id);
    if (error) p.no(new Error(error)); else p.ok(result);
  };
  w.onerror = () => { for (const p of open.values()) p.no(new Error(t('The scanner stopped working'))); open.clear(); };
  return {
    call: (type, args, transfer = []) => new Promise((ok, no) => { open.set(++seq, { ok, no }); w.postMessage({ id: seq, type, args }, transfer); }),
    stop: () => w.terminate(),
  };
}

const pixels = (c) => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  return { data: d.data, width: d.width, height: d.height };
};

// Curved grid lines over the photo.
function gridPath(p, N) {
  const warp = makeWarp(p), pt = [0, 0];
  let d = '';
  for (let i = 0; i <= N; i++) for (const flip of [0, 1]) {
    for (let k = 0; k <= 8; k++) {
      warp(flip ? k / 8 : i / N, flip ? i / N : k / 8, pt);
      d += (k ? 'L' : 'M') + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1);
    }
  }
  return d;
}

// Clear enough to skip the correction screen (every clean test page is well above).
const trusted = ({ scene, plan }) => !!plan && plan.N === scene.N && scene.score > 0.35 && plan.score > 0.45;

// Runs the whole flow in `root`. Resolves with null, or {c, from}: the case to
// save and where its board sat on screen. Pass `existing` to correct a case.
export function scan(root, existing) {
  const worker = startWorker();
  return new Promise((resolve) => {
    const done = (c) => { worker.stop(); resolve(c); };
    if (existing) fix(); else begin();

    async function begin() {
      root.replaceChildren(h('main', { class: 'scan' }));
      const shot = await capture({
        title: t('Scan the scene page'),
        hint: t('Fit the scene and the small plan below it in view'),
        watch: async (canvas) => {
          const small = pixels(canvas);
          await worker.call('load', { small, large: null }, [small.data.buffer]);
          const g = await worker.call('find');
          if (!g.scene) return null;
          return {
            path: gridPath(g.scene.p, g.scene.N) + (g.plan ? gridPath(g.plan.p, g.plan.N) : ''),
            locked: trusted(g),
          };
        },
      });
      if (shot) analyse(shot, 0); else done(null);
    }

    async function analyse(source, turns) {
      const small = draw(source, 1800, turns), large = draw(source, 3200, turns);
      const status = h('p', { class: 'scan-status', role: 'status' }, t('Looking for clues…'));
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${small.width} ${small.height}`);
      const stage = h('div', { class: 'scan-photo sweeping', style: `aspect-ratio:${small.width}/${small.height}` }, small, svg, h('div', { class: 'beam' }));
      root.replaceChildren(h('main', { class: 'scan' }, stage, status));

      let grids;
      try {
        const a = pixels(small), b = pixels(large);
        await worker.call('load', { small: a, large: b }, [a.data.buffer, b.data.buffer]);
        [grids] = await Promise.all([worker.call('find'), wait(1100)]);
      } catch (e) { toast(t(e.message)); return done(null); }

      const photo = { source, turns, canvas: small };
      stage.classList.remove('sweeping');
      if (!grids.scene) {
        toast(t('No grid found. Drag the corners onto the scene.'));
        const w = small.width, y = small.height * 0.2, s = w * 0.7;
        const box = [w * 0.15, y, w * 0.15 + s, y, w * 0.15 + s, y + s, w * 0.15, y + s, 0, 0, 0, 0, 0, 0];
        return adjust(photo, { scene: { p: box, N: 6 }, plan: null });
      }
      for (const g of [grids.scene, grids.plan]) {
        if (!g) continue;
        const path = document.createElementNS(NS, 'path');
        path.setAttribute('d', gridPath(g.p, g.N));
        path.setAttribute('pathLength', '1');
        path.setAttribute('class', 'trace');
        svg.append(path);
      }
      status.textContent = t('Found a {n} × {n} scene', { n: grids.scene.N });
      navigator.vibrate?.(15);
      await wait(900);
      if (!trusted(grids)) return review(photo, grids);
      const r = await read(photo, grids);
      if (!r) return;
      const box = stage.getBoundingClientRect(), p = grids.scene.p, k = box.width / small.width;
      finish(photo, grids, r.plan, r.canvas, '', {
        x: box.left + ((p[0] + p[6]) / 2) * k, y: box.top + ((p[1] + p[3]) / 2) * k, w: ((p[2] + p[4] - p[0] - p[6]) / 2) * k,
      });
    }

    async function read(photo, grids) {
      const N = grids.scene.N;
      const size = Math.round(Math.min(130, Math.floor(1500 / N)) * (N + 2 * MARGIN));
      try {
        const [plan, pic] = await Promise.all([
          grids.plan ? worker.call('read', { p: grids.plan.p, N }) : emptyPlan(N),
          worker.call('board', { p: grids.scene.p, size, margin: MARGIN / N }),
        ]);
        const canvas = h('canvas', { width: size, height: size });
        canvas.getContext('2d').putImageData(new ImageData(pic.data, size, size), 0, 0);
        return { plan, canvas };
      } catch (e) { toast(t(e.message)); done(null); return null; }
    }

    // Correct a saved case. Cases from before photos were kept have no corners.
    async function fix() {
      const plan = JSON.parse(JSON.stringify(existing.plan));
      try {
        const canvas = draw(await decode(existing.board), 4000);
        if (!existing.photo) return review(null, null, { plan, canvas });
        const img = await decode(existing.photo);
        const small = draw(img, 1800), a = pixels(small), b = pixels(draw(img, 3200));
        await worker.call('load', { small: a, large: b }, [a.data.buffer, b.data.buffer]);
        review({ source: img, turns: 0, canvas: small }, JSON.parse(JSON.stringify(existing.grids)), { plan, canvas });
      } catch (e) { toast(t(e.message)); done(null); }
    }

    async function finish(photo, grids, plan, canvas, title, from) {
      const { N, out, blocked, seat, wallV, wallH } = plan;
      const now = Date.now();
      try {
        const scene = {
          N, plan: { N, out, blocked, seat, wallV, wallH }, board: await toBlob(canvas), updated: now,
          ...(photo && { photo: await toBlob(draw(photo.source, 2400, photo.turns), 0.8), grids }),
        };
        const fresh = { people: defaultPeople(N), marks: emptyMarks(), undo: [], redo: [], trial: null, solved: null };
        // Marks only make sense on a board of the same size.
        if (existing) done({ c: { ...existing, ...(existing.N === N ? {} : fresh), ...scene } });
        else done({ c: { id: crypto.randomUUID(), title, clues: [], elapsed: 0, created: now, ...fresh, ...scene }, from });
      } catch (e) { toast(t(e.message)); done(null); }
    }

    // ----- drag the corners by hand -----
    function adjust(photo, grids) {
      let active = 'scene', busy = false;
      const { canvas } = photo;
      const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      lines.setAttribute('viewBox', `0 0 ${canvas.width} ${canvas.height}`);
      const loupe = h('canvas', { class: 'loupe', width: 220, height: 220 });
      const knobs = [0, 1, 2, 3].map((i) => h('button', { class: 'knob', 'aria-label': t('Corner {n}', { n: i + 1 }), 'data-i': String(i) }));
      const stage = h('div', { class: 'scan-photo', style: `aspect-ratio:${canvas.width}/${canvas.height}` }, canvas, lines, ...knobs, loupe);
      const size = h('output', {});
      const seg = h('div', { class: 'seg' });

      const render = () => {
        lines.innerHTML = ['scene', 'plan'].filter((k) => grids[k]).map((k) =>
          `<path d="${gridPath(grids[k].p, grids[k].N)}" class="${k === active ? 'on' : 'off'}"/>`).join('');
        const g = grids[active];
        knobs.forEach((k, i) => {
          k.hidden = !g;
          if (g) { k.style.left = (g.p[i * 2] / canvas.width) * 100 + '%'; k.style.top = (g.p[i * 2 + 1] / canvas.height) * 100 + '%'; }
        });
        size.textContent = `${grids.scene.N} × ${grids.scene.N}`;
        seg.replaceChildren(...[['scene', t('Scene')], ['plan', grids.plan ? t('Small plan') : t('Add small plan')]].map(([k, label]) =>
          h('button', { class: k === active ? 'on' : '', 'aria-pressed': String(k === active), onclick: () => {
            if (k === 'plan' && !grids.plan) {
              const w = canvas.width, y = canvas.height * 0.6, s = w * 0.36;
              grids.plan = { N: grids.scene.N, p: [w * 0.12, y, w * 0.12 + s, y, w * 0.12 + s, y + s, w * 0.12, y + s, 0, 0, 0, 0, 0, 0] };
            }
            active = k;
            render();
          } }, label)));
      };
      const snapNow = async (which) => {
        if (busy) return;
        busy = true;
        const g = grids[which];
        const s = await worker.call('snap', { p: g.p, N: g.N }).catch(() => null);
        busy = false;
        const moved = s && Math.max(...s.p.slice(0, 8).map((v, i) => Math.abs(v - g.p[i])));
        if (s && s.score > 0.25 && moved < canvas.width * 0.05) grids[which] = s;
        render();
      };
      const resize = async (d) => {
        const N = Math.min(14, Math.max(4, grids.scene.N + d));
        for (const k of ['scene', 'plan']) if (grids[k]) grids[k] = { ...grids[k], N };
        render();
      };
      knobs.forEach((k, i) => {
        const move = (e) => {
          if (!k.hasPointerCapture(e.pointerId)) return;
          const r = stage.getBoundingClientRect(), g = grids[active];
          const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * canvas.width;
          const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * canvas.height;
          const p = g.p.slice();
          p[i * 2] = x; p[i * 2 + 1] = y;
          grids[active] = { ...g, p };
          render();
          const c = loupe.getContext('2d'), z = 55;
          c.fillStyle = '#000';
          c.fillRect(0, 0, 220, 220);
          c.drawImage(canvas, x - z, y - z, 2 * z, 2 * z, 0, 0, 220, 220);
          c.strokeStyle = '#ffd34d'; c.lineWidth = 2;
          c.beginPath(); c.moveTo(110, 85); c.lineTo(110, 135); c.moveTo(85, 110); c.lineTo(135, 110); c.stroke();
          loupe.classList.toggle('right', x < canvas.width / 2);
        };
        k.addEventListener('pointerdown', (e) => { k.setPointerCapture(e.pointerId); loupe.classList.add('on'); move(e); });
        k.addEventListener('pointermove', move);
        const end = () => { loupe.classList.remove('on'); snapNow(active); };
        k.addEventListener('pointerup', end);
        k.addEventListener('pointercancel', () => loupe.classList.remove('on'));
      });

      root.replaceChildren(h('main', { class: 'scan' },
        h('header', { class: 'bar' },
          h('button', { class: 'ib', 'aria-label': t('Cancel'), onclick: () => done(null) }, icon('close')),
          h('h1', {}, t('Line up the grid')),
          h('button', { class: 'txt', onclick: () => analyse(photo.source, photo.turns + 1) }, t('Rotate'))),
        seg, stage,
        h('footer', { class: 'dock' },
          h('div', { class: 'stepper' },
            h('button', { 'aria-label': t('Fewer squares'), onclick: () => resize(-1) }, '−'), size,
            h('button', { 'aria-label': t('More squares'), onclick: () => resize(1) }, '+')),
          h('button', { class: 'btn primary', onclick: () => review(photo, grids) }, t('Continue')))));
      render();
    }

    // ----- check what was read -----
    async function review(photo, grids, ready) {
      const r = ready || await read(photo, grids);
      if (!r) return;
      const { plan, canvas } = r, { N } = plan;
      let tool = 'blocked';
      const over = h('div', { class: 'over' });
      const inner = h('div', { class: 'board-inner' }, canvas, over);
      const frame = h('div', { class: 'board-frame' }, inner);
      const seg = h('div', { class: 'seg four' });
      const render = () => {
        sealOutline(plan);
        over.innerHTML = `<svg viewBox="${viewBox(N)}">${defs}${plan.out.map((o, i) => (o ? `<rect x="${(i % N) * 100}" y="${((i / N) | 0) * 100}" width="100" height="100" fill="#f2ecf4" fill-opacity=".82"/>` : '')).join('')}${planSVG(plan, { tint: false, strong: true })}</svg>`;
        seg.replaceChildren(...[['blocked', t('Blocked')], ['seat', t('Seat')], ['wall', t('Wall')], ['out', t('Outside')]].map(([k, l]) =>
          h('button', { class: k === tool ? 'on' : '', 'aria-pressed': String(k === tool), onclick: () => { tool = k; render(); } }, l)));
      };
      render();
      gestures(frame, inner, {
        onTap: (fx, fy) => {
          const [x, y] = toCell(N, fx, fy), c = Math.floor(x), r = Math.floor(y);
          if (c < 0 || r < 0 || c >= N || r >= N) return;
          const i = r * N + c;
          if (tool === 'wall') {
            const dx = x - c, dy = y - r;
            const [, arr, k] = [[dx, 'wallV', r * (N + 1) + c], [1 - dx, 'wallV', r * (N + 1) + c + 1], [dy, 'wallH', i], [1 - dy, 'wallH', i + N]].sort((a, b) => a[0] - b[0])[0];
            plan[arr][k] = !plan[arr][k];
          } else {
            plan[tool][i] = !plan[tool][i];
            if (tool === 'blocked' && plan.blocked[i]) plan.seat[i] = false;
            if (tool === 'seat' && plan.seat[i]) plan.blocked[i] = false;
          }
          navigator.vibrate?.(8);
          render();
        },
      });
      const title = !existing && h('input', { type: 'text', maxlength: 60, placeholder: t('Page or case name'), 'aria-label': t('Case name') });
      const save = h('button', { class: 'btn primary', onclick: () => { save.disabled = true; finish(photo, grids, plan, canvas, title ? title.value.trim() : ''); } }, existing ? t('Save') : t('Open the case'));
      root.replaceChildren(h('main', { class: 'scan' },
        h('header', { class: 'bar' },
          h('button', { class: 'ib', 'aria-label': t('Cancel'), onclick: () => done(null) }, icon('close')),
          h('h1', {}, existing ? t('Fix the scene') : t('Check the scene')),
          photo && h('button', { class: 'txt', onclick: () => adjust(photo, grids) }, t('Corners'))),
        frame,
        h('p', { class: 'note' }, existing || grids.plan
          ? t('Tap a square to correct it. For walls, choose Wall and tap a square near its edge.')
          : t('The small plan was not found, so mark blocked squares and walls yourself, or line it up under Corners.')),
        seg,
        h('footer', { class: 'dock' }, title, save)));
    }
  });
}
