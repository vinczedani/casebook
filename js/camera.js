// In-app camera. Frames go straight from the video into memory, so nothing is
// ever written to the phone's photo library.
import { t } from './i18n.js';
import { h, icon, pickImage, decode, toast } from './ui.js';

export const hasCamera = () => !!navigator.mediaDevices?.getUserMedia;

// Resolves with a canvas or image, or null when cancelled.
// `watch(canvas)` may look at live frames; it returns {path, locked} or null.
export function capture({ title, hint, watch }) {
  return new Promise((resolve) => {
    let stream = null, live = true, wake = 0;
    const video = h('video', { autoplay: true, muted: true, playsinline: true });
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'cam-lines');
    const path = document.createElementNS(ns, 'path');
    svg.append(path);
    const msg = h('p', { class: 'cam-hint', role: 'status' }, hint);
    const shutter = h('button', { class: 'shutter', 'aria-label': t('Take picture'), disabled: true, onclick: () => snap() });
    const flash = h('div', { class: 'cam-flash' });
    const root = h('div', { class: 'cam', role: 'dialog', 'aria-label': title },
      h('div', { class: 'cam-view' }, video, svg, h('div', { class: 'cam-frame' }, h('i'), h('i'), h('i'), h('i')), flash),
      h('header', {}, h('button', { class: 'ib', 'aria-label': t('Close camera'), onclick: () => finish(null) }, icon('close')), h('h2', {}, title), h('span', { class: 'ib' })),
      msg,
      h('footer', {},
        h('button', { class: 'cam-side', onclick: fromFile }, t('Choose photo')),
        shutter,
        h('span', { class: 'cam-side' })));
    document.body.append(root);

    function finish(result) {
      if (!live) return;
      live = false;
      clearTimeout(wake);
      stream?.getTracks().forEach((t) => t.stop());
      document.removeEventListener('visibilitychange', onHide);
      root.classList.add('leaving');
      setTimeout(() => root.remove(), 260);
      resolve(result);
    }
    function onHide() { if (document.hidden) finish(null); }

    async function fromFile() {
      const f = await pickImage();
      if (!f || !live) return;
      try { finish(await decode(f)); } catch { toast(t('That file could not be opened as a picture.')); }
    }
    function grab(max) {
      const k = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(video.videoWidth * k);
      c.height = Math.round(video.videoHeight * k);
      c.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, c.width, c.height);
      return c;
    }
    function snap() {
      if (!video.videoWidth) return;
      const shot = grab(3200);
      video.pause();
      navigator.vibrate?.(20);
      flash.classList.add('go');
      setTimeout(() => finish(shot), 180);
    }
    let locks = 0;
    async function look() {
      if (!live) return;
      if (video.videoWidth && !video.paused) {
        const c = grab(1500);
        const r = await watch(c).catch(() => null);
        if (!live || video.paused) return;
        svg.setAttribute('viewBox', `0 0 ${c.width} ${c.height}`);
        svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
        path.setAttribute('d', r?.path || '');
        root.classList.toggle('locked', !!r?.locked);
        locks = r?.locked ? locks + 1 : 0;
        msg.textContent = locks ? t('Got it, hold still…') : r?.path ? t('Almost. Get the small plan in view too.') : hint;
        if (locks >= 2) return snap();
      }
      wake = setTimeout(look, 120);
    }

    (async () => {
      try {
        if (!hasCamera()) throw new Error('none');
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        });
        if (!live) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        video.srcObject = s;
        await video.play();
        shutter.disabled = false;
        root.classList.add('ready');
        document.addEventListener('visibilitychange', onHide);
        if (watch) look();
      } catch (e) {
        if (!live) return;
        msg.textContent = e.name === 'NotAllowedError'
          ? t('Camera access is off for this site. Allow it in your browser settings, or choose a photo.')
          : t('No camera available here. Choose a photo instead.');
      }
    })();
  });
}
