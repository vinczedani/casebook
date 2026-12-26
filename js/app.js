import { h, icon, toast, sheet, confirmSheet, clock } from './ui.js';
import { allCases, putCase, removeCase, persist, exportAll, importAll } from './store.js';
import { scan } from './scan.js';
import { play } from './play.js';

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

const progress = (c) => (c.solved ? 'Solved' : Object.keys(c.marks.placed).length || Object.keys(c.marks.x).length || Object.keys(c.marks.notes).length ? 'In progress' : 'New');

async function home() {
  let cases = [];
  try { cases = await allCases(); } catch { toast('Saved cases are unavailable in this browser mode.'); }
  cases.sort((a, b) => !!a.solved - !!b.solved || b.updated - a.updated);
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = cases.map((c) => URL.createObjectURL(c.board));
  const solved = cases.filter((c) => c.solved).length;
  await go(() => {
    root.replaceChildren(h('main', { class: 'home' },
      h('header', { class: 'bar' }, h('h1', {}, 'Casebook'), h('button', { class: 'ib', 'aria-label': 'Menu', onclick: menu }, icon('more'))),
      cases.length
        ? h('p', { class: 'sub' }, `${solved} of ${cases.length} solved`)
        : h('section', { class: 'empty' },
          h('h2', {}, 'Scan a page, keep the book clean'),
          h('p', {}, 'Point your camera at a Murdoku scene. The squares, walls and blocked spots are read for you, and your progress is saved on this phone.'),
          h('button', { class: 'txt', onclick: rules }, 'How Murdoku works')),
      h('div', { class: 'cases' }, cases.map((c, i) => h('article', { class: 'case' + (c.solved ? ' solved' : '') },
        h('button', { class: 'open', 'aria-label': `Open ${c.title || 'untitled case'}`, onclick: () => open(c) },
          h('img', { src: urls[i], alt: '', loading: 'lazy' }),
          h('span', { class: 'meta' },
            h('b', {}, c.title || 'Untitled case'),
            h('small', {}, `${c.N} × ${c.N} · ${progress(c)}`),
            h('small', {}, c.solved || c.elapsed > 1 ? clock(c.elapsed) : ''),
            !c.solved && h('span', { class: 'meter' }, h('i', { style: `width:${(Object.keys(c.marks.placed).length / c.N) * 100}%` })))),
        h('button', { class: 'ib', 'aria-label': `Delete ${c.title || 'untitled case'}`, onclick: () => confirmSheet('Delete this case?', 'The scan and your progress are removed from this phone for good.', 'Delete', async () => { await removeCase(c.id); home(); }) }, icon('close'))))),
      h('div', { class: 'fab-wrap' }, h('button', { class: 'btn primary fab', onclick: create }, icon('camera'), 'Scan a page'))));
  });
}

const open = (c) => go(() => play(root, c, home));

async function create() {
  const c = await scan(root);
  if (!c) return home();
  try { await putCase(c); persist(); } catch { toast('Could not save. This browser may be out of space.'); }
  open(c);
}

function rules() {
  sheet('How Murdoku works', (b) => b.append(h('ul', {},
    h('li', {}, 'Each row and each column holds exactly one person, the victim included.'),
    h('li', {}, 'Nobody can stand on a blocked square (hatched on the plan). Seats, marked with a rounded outline, are fine.'),
    h('li', {}, '“Beside” means directly left, right, above or below, in the same area.'),
    h('li', {}, 'The murderer is the one person alone with the victim in the same area.')),
    h('p', {}, 'On the board: pick a person, tap a square. Hold a square to rule it out, or drag with Nobody. Pinch to zoom.')));
}

function menu() {
  sheet('Casebook', (b, close) => {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
      if (!file.files[0]) return;
      try { const n = await importAll(file.files[0]); close(); toast(`${n} ${n === 1 ? 'case' : 'cases'} restored`); home(); } catch (e) { toast(e.message); }
    } });
    b.append(
      h('button', { class: 'item', onclick: () => { close(); rules(); } }, 'How Murdoku works'),
      h('button', { class: 'item', onclick: async () => {
        try {
          const f = new File([await exportAll()], 'murdoku-backup.json', { type: 'application/json' });
          if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }).catch(() => {});
          else { const u = URL.createObjectURL(f); h('a', { href: u, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
        } catch (e) { toast(e.message); }
      } }, 'Save a backup'),
      h('button', { class: 'item', onclick: () => file.click() }, 'Restore a backup'), file,
      h('p', { class: 'note' }, 'Scans and progress never leave this device. To install, use “Add to Home Screen” in your browser’s share menu.'));
  });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
home();
