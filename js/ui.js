import { t, explain, Problem } from './i18n.js';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}

export function svg(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  undo: 'M9 7L4 12l5 5M4 12h10a5 5 0 010 10h-2',
  redo: 'M15 7l5 5-5 5M20 12H10a5 5 0 000 10h2',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z',
  pin: 'M12 21s7-6 7-12a7 7 0 10-14 0c0 6 7 12 7 12z',
  pencil: 'M4 20l1-4L16 5l3 3L8 19z',
  cross: 'M6 6l12 12M18 6L6 18',
  fork: 'M6 3v6c0 4 6 4 6 8v4M18 3v6c0 4-6 4-6 8',
  check: 'M5 13l4 4L19 7',
  close: 'M6 6l12 12M18 6L6 18',
};
export function icon(name) {
  return svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: PATHS[name] }));
}

export const buzz = (pattern) => navigator.vibrate?.(pattern);
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A row of choices. options: [[value, label], ...]
export function segment(options, value, pick, cls = '') {
  return h('div', { class: 'seg ' + cls }, options.map(([v, label]) =>
    h('button', { class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onclick: () => pick(v) }, label)));
}

let toastTimer;
export function toast(text) {
  let t = document.querySelector('.toast');
  if (!t) { t = h('div', { class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
}

export const complain = (e) => toast(explain(e));

export function sheet(title, build) {
  const dlg = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => dlg.close();
  dlg.append(h('header', {}, h('h2', {}, title), h('button', { class: 'ib', 'aria-label': t('Close'), onclick: close }, icon('close'))));
  const body = h('div', { class: 'sheet-body' });
  dlg.append(body);
  build(body, close);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export function confirmSheet(title, text, action, fn) {
  sheet(title, (b, close) => b.append(
    h('p', {}, text),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: close }, t('Cancel')),
      h('button', { class: 'btn danger', onclick: () => { close(); fn(); } }, action))));
}

export function pickImage() {
  return new Promise((ok) => {
    const i = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
    i.addEventListener('change', () => { ok(i.files[0] || null); i.remove(); });
    i.addEventListener('cancel', () => { ok(null); i.remove(); });
    document.body.append(i);
    i.click();
  });
}

export async function decode(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img; // drawn upright: browsers apply the EXIF rotation
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

export function draw(img, max, turns = 0) {
  const w = img.naturalWidth || img.width, ht = img.naturalHeight || img.height;
  const k = Math.min(1, max / Math.max(w, ht));
  const W = Math.round(w * k), H = Math.round(ht * k);
  const c = document.createElement('canvas');
  c.width = turns % 2 ? H : W;
  c.height = turns % 2 ? W : H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.translate(c.width / 2, c.height / 2);
  g.rotate((turns * Math.PI) / 2);
  g.drawImage(img, -W / 2, -H / 2, W, H);
  return c;
}

export const toBlob = (canvas, q = 0.85) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Problem('Could not save the picture'))), 'image/jpeg', q));

export function clock(sec) {
  const s = Math.floor(sec % 60), m = Math.floor(sec / 60) % 60, hr = Math.floor(sec / 3600);
  return (hr ? hr + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
