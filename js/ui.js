import { t } from './i18n.js';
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
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'icon');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', PATHS[name]);
  s.append(p);
  return s;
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

export const toBlob = (canvas, q = 0.85) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error(t('Could not save the picture')))), 'image/jpeg', q));

export function clock(sec) {
  const s = Math.floor(sec % 60), m = Math.floor(sec / 60) % 60, hr = Math.floor(sec / 3600);
  return (hr ? hr + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}

// Pinch/drag zoom for the element inside `frame`. Single-finger behaviour is
// up to the caller through onTap / onPaint.
export function gestures(frame, inner, { onTap, onLong, onPaint, onPaintEnd, max = 5 }) {
  let k = 1, tx = 0, ty = 0;
  const pts = new Map();
  let start = null, pinch = null, timer = 0;
  const apply = () => {
    const w = frame.clientWidth, ht = frame.clientHeight, iw = inner.offsetWidth * k, ih = inner.offsetHeight * k;
    tx = iw <= w ? (w - iw) / 2 : Math.min(0, Math.max(w - iw, tx));
    ty = ih <= ht ? (ht - ih) / 2 : Math.min(0, Math.max(ht - ih, ty));
    inner.style.transform = `translate(${tx}px,${ty}px) scale(${k})`;
  };
  const local = (e) => {
    const r = inner.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  const zoomAt = (x, y, nk) => {
    nk = Math.min(max, Math.max(1, nk));
    tx = x - ((x - tx) * nk) / k;
    ty = y - ((y - ty) * nk) / k;
    k = nk;
    apply();
  };
  frame.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    try { frame.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    clearTimeout(timer);
    if (pts.size === 1) {
      start = { x: e.clientX, y: e.clientY, tx, ty, at: local(e), mode: 'tap' };
      if (onLong) timer = setTimeout(() => { if (start?.mode === 'tap' && onLong(...start.at) !== false) start.mode = 'done'; }, 450);
    } else if (pts.size === 2) {
      if (start?.mode === 'paint') onPaintEnd?.();
      if (start) start.mode = 'done';
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
    }
  });
  frame.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()], r = frame.getBoundingClientRect();
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
      tx += x - pinch.x; ty += y - pinch.y;
      pinch.x = x; pinch.y = y;
      zoomAt(x - r.left, y - r.top, (pinch.k * Math.hypot(a[0] - b[0], a[1] - b[1])) / pinch.d);
      return;
    }
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (start.mode === 'tap' && Math.hypot(dx, dy) > 9) {
      clearTimeout(timer);
      start.mode = onPaint?.(...start.at, true) ? 'paint' : 'pan';
    }
    if (start.mode === 'paint') {
      // Fill in between events, so a quick swipe does not skip squares.
      const to = local(e), from = start.last || start.at;
      for (let i = 1; i <= 12; i++) onPaint(from[0] + ((to[0] - from[0]) * i) / 12, from[1] + ((to[1] - from[1]) * i) / 12, false);
      start.last = to;
    }
    if (start.mode === 'pan') { tx = start.tx + dx; ty = start.ty + dy; apply(); }
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    clearTimeout(timer);
    if (pts.size < 2) pinch = null;
    if (pts.size) return;
    if (start?.mode === 'tap' && e.type === 'pointerup') onTap?.(...start.at, e);
    if (start?.mode === 'paint') onPaintEnd?.();
    start = null;
  };
  frame.addEventListener('pointerup', up);
  frame.addEventListener('pointercancel', up);
  frame.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = frame.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, k * Math.exp(-e.deltaY / 300));
  }, { passive: false });
  const ro = new ResizeObserver(apply);
  ro.observe(frame);
  ro.observe(inner);
  return {
    // Centre a point of the content, given as 0..1 fractions.
    focus(fx, fy, nk) {
      k = nk;
      tx = frame.clientWidth / 2 - fx * inner.offsetWidth * k;
      ty = frame.clientHeight / 2 - fy * inner.offsetHeight * k;
      apply();
    },
    stop: () => ro.disconnect(),
  };
}
