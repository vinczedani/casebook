import { t, LANGS, setLang, applyLang } from './i18n.js';
import { h, icon, toast, sheet, confirmSheet, clock } from './ui.js';
import { allCases, putCase, removeCase, persist, exportAll, importAll, settings } from './store.js';
import { scan } from './scan.js';
import { play } from './play.js';
import { rules } from './help.js';

const root = document.getElementById('app');
let urls = [];

// Cross-fades between screens where the browser supports it.
function go(fn) {
  if (!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve(fn());
  const t = document.startViewTransition(fn);
  t.ready.catch(() => {}); // skipped animations are fine, the update still runs
  t.finished.catch(() => {});
  return t.updateCallbackDone;
}

const progress = (c) => (c.solved ? t('Solved') : Object.keys(c.marks.placed).length || Object.keys(c.marks.x).length || Object.keys(c.marks.notes).length ? t('In progress') : t('New'));

async function home() {
  let cases = [];
  try { cases = await allCases(); } catch { toast(t('Saved cases are unavailable in this browser mode.')); }
  cases.sort((a, b) => !!a.solved - !!b.solved || b.updated - a.updated);
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = cases.map((c) => URL.createObjectURL(c.board));
  const solved = cases.filter((c) => c.solved).length;
  await go(() => {
    root.replaceChildren(h('main', { class: 'home' },
      h('header', { class: 'bar' }, h('h1', {}, t('Casebook')), h('button', { class: 'ib', 'aria-label': t('Menu'), onclick: menu }, icon('more'))),
      cases.length
        ? h('p', { class: 'sub' }, t('{a} of {b} solved', { a: solved, b: cases.length }))
        : h('section', { class: 'empty' },
          h('h2', {}, t('Scan a page, keep the book clean')),
          h('p', {}, t('Point your camera at a scene in your book. The squares, walls and blocked spots are read for you, and your progress is saved on this phone.')),
          h('button', { class: 'txt', onclick: () => rules() }, t('How to play'))),
      h('div', { class: 'cases' }, cases.map((c, i) => h('article', { class: 'case' + (c.solved ? ' solved' : '') },
        h('button', { class: 'open', 'aria-label': t('Open {name}', { name: c.title || t('Untitled case') }), onclick: () => open(c) },
          h('img', { src: urls[i], alt: '', loading: 'lazy' }),
          h('span', { class: 'meta' },
            h('b', {}, c.title || t('Untitled case')),
            h('small', {}, `${c.N} × ${c.N} · ${progress(c)}`),
            h('small', {}, c.solved || c.elapsed > 1 ? clock(c.elapsed) : ''),
            !c.solved && h('span', { class: 'meter' }, h('i', { style: `width:${(Object.keys(c.marks.placed).length / c.N) * 100}%` })))),
        h('button', { class: 'ib', 'aria-label': t('Delete {name}', { name: c.title || t('Untitled case') }), onclick: () => confirmSheet(t('Delete this case?'), t('The scan and your progress are removed from this phone for good.'), t('Delete'), async () => { await removeCase(c.id); home(); }) }, icon('close'))))),
      h('div', { class: 'fab-wrap' }, h('button', { class: 'btn primary fab', onclick: create }, icon('camera'), t('Scan a page')))));
  });
}

const screen = (c) => play(root, c, (next) => (next === 'fix' ? fix(c) : home()));
const open = (c) => go(() => screen(c));

// The board grows out of where it sat on the scanned photo.
function openFrom(c, from) {
  if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return open(c);
  screen(c);
  const frame = root.querySelector('.board-frame'), now = frame.getBoundingClientRect();
  frame.animate([
    { transform: `translate(${from.x - now.left}px,${from.y - now.top}px) scale(${from.w / now.width})`, transformOrigin: '0 0' },
    { transform: 'none', transformOrigin: '0 0' },
  ], { duration: 560, easing: 'cubic-bezier(.2,.8,.2,1)' });
}

async function fix(c) {
  const r = await scan(root, c);
  if (r) await putCase(r.c).catch(() => toast(t('Could not save. This browser may be out of space.')));
  open(r ? r.c : c);
}

async function create() {
  const r = await scan(root);
  if (!r) return home();
  const { c, from } = r;
  if (!c.title) c.title = t('Case {n}', { n: (await allCases().catch(() => [])).length + 1 });
  try { await putCase(c); persist(); } catch { toast(t('Could not save. This browser may be out of space.')); }
  openFrom(c, from);
}

// First start on this device: nothing else is shown until a language is chosen.
function welcome() {
  const first = navigator.languages?.some((l) => l.startsWith('hu')) ? ['hu', 'en'] : ['en', 'hu'];
  root.replaceChildren(h('main', { class: 'welcome' },
    h('img', { src: 'icons/icon.svg', alt: '', width: 96, height: 96 }),
    h('h1', {}, h('span', { lang: 'hu' }, 'Válassz nyelvet'), h('span', { lang: 'en' }, 'Choose a language')),
    first.map((k) => h('button', { class: 'btn', lang: k, onclick: () => { setLang(k); home(); } }, LANGS[k]))));
}

function menu() {
  sheet(t('Casebook'), (b, close) => {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
      if (!file.files[0]) return;
      try { const n = await importAll(file.files[0]); close(); toast(t('Cases restored: {n}', { n })); home(); } catch (e) { toast(t(e.message)); }
    } });
    b.append(
      h('div', { class: 'langs' }, h('span', {}, t('Language')), h('div', { class: 'seg' }, Object.entries(LANGS).map(([k, l]) =>
        h('button', { class: k === settings.lang ? 'on' : '', lang: k, 'aria-pressed': String(k === settings.lang), onclick: () => { close(); setLang(k); home(); } }, l)))),
      h('button', { class: 'item', onclick: () => { close(); rules(); } }, t('How to play')),
      h('button', { class: 'item', onclick: async () => {
        try {
          const f = new File([await exportAll()], 'casebook-backup.json', { type: 'application/json' });
          if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }).catch(() => {});
          else { const u = URL.createObjectURL(f); h('a', { href: u, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
        } catch (e) { toast(t(e.message)); }
      } }, t('Save a backup')),
      h('button', { class: 'item', onclick: () => file.click() }, t('Restore a backup')), file,
      h('p', { class: 'note' }, t('Scans and progress never leave this device. To install, use “Add to Home Screen” in your browser’s share menu.')),
      h('p', { class: 'note' }, t('Free, unofficial fan-made tool for personal use with a book you own. Not affiliated with or endorsed by the author or publishers of Murdoku. It contains no puzzles or artwork from the books.')));
  });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
applyLang();
if (settings.lang) home(); else welcome();
