// Pinch/drag zoom for the element inside `frame`. Single-finger behaviour is
// up to the caller: onLong and onPaint return false to leave the gesture open.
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
    if (start?.mode === 'tap' && e.type === 'pointerup') onTap?.(...start.at);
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
