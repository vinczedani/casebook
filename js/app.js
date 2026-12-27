import { t, LANGS, setLang, applyLang, Problem } from './i18n.js';
import { h, icon, toast, complain, sheet, confirmSheet, segment, clock, reducedMotion } from './ui.js';
import { allCases, putCase, putCases, removeCase, persist } from './store.js';
import { pack, unpack, newer } from './backup.js';
import { settings } from './settings.js';
import { VERSION } from './version.js';
import { scanCase, fixCase } from './scan.js';
import { play } from './play.js';
import { rules } from './help.js';

const root = document.getElementById('app');
let urls = [];

const untouched = ({ marks }) => [marks.placed, marks.notes, marks.x].every((m) => !Object.keys(m).length);
const progress = (c) => (c.solved ? t('Solved') : untouched(c) ? t('New') : t('In progress'));

async function home() {
  let cases = [];
  try { cases = await allCases(); } catch { toast(t('Saved cases are unavailable in this browser mode.')); }
  cases.sort((a, b) => !!a.solved - !!b.solved || b.updated - a.updated);
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = cases.map((c) => URL.createObjectURL(c.board));
  const solved = cases.filter((c) => c.solved).length;
  root.replaceChildren(h('main', { class: 'home' },
    h('header', { class: 'bar' }, h('h1', {}, t('Casebook')), h('button', { class: 'ib', 'aria-label': t('Menu'), onclick: menu }, icon('more'))),
    cases.length
      ? h('p', { class: 'sub' }, t('{a} of {b} solved', { a: solved, b: cases.length }))
      : h('section', { class: 'empty' },
        h('h2', {}, t('Scan a page, keep the book clean')),
        h('p', {}, t('Point your camera at a scene in your book. The squares, walls and blocked spots are read for you, and your progress is saved on this phone.')),
        h('button', { class: 'txt', onclick: () => rules() }, t('How to play'))),
    h('div', { class: 'cases' }, cases.map((c, i) => card(c, urls[i]))),
    h('div', { class: 'fab-wrap' }, h('button', { class: 'btn primary fab', onclick: create }, icon('camera'), t('Scan a page')))));
  switchVersion();
}

function card(c, picture) {
  const name = c.title || t('Untitled case');
  const remove = () => confirmSheet(t('Delete this case?'), t('The scan and your progress are removed from this phone for good.'), t('Delete'), () => removeCase(c.id).then(home, complain));
  return h('article', { class: 'case' + (c.solved ? ' solved' : '') },
    h('button', { class: 'open', 'aria-label': t('Open {name}', { name }), onclick: () => open(c) },
      h('span', { class: 'thumb' },
        h('img', { src: picture, alt: '', loading: 'lazy' }),
        c.solved && h('span', { class: 'stamp', 'aria-hidden': 'true' }, t('Case closed'))),
      h('span', { class: 'meta' },
        h('b', {}, name),
        h('small', {}, `${c.plan.cols} × ${c.plan.rows} · ${progress(c)}`),
        h('small', {}, c.solved || c.elapsed > 1 ? clock(c.elapsed) : ''),
        !c.solved && h('span', { class: 'meter' }, h('i', { style: `width:${(Object.keys(c.marks.placed).length / c.people.length) * 100}%` })))),
    h('button', { class: 'ib', 'aria-label': t('Delete {name}', { name }), onclick: remove }, icon('close')));
}

const open = (c) => play(root, c, (next) => (next === 'fix' ? fix(c) : home()));

// The board grows out of where it sat on the scanned photo.
function openFrom(c, from) {
  open(c);
  if (!from || reducedMotion()) return;
  root.querySelector('.play').style.animation = 'none'; // no fade: the photo is already there
  const frame = root.querySelector('.board-frame'), now = frame.getBoundingClientRect();
  const board = frame.querySelector('.board-inner').getBoundingClientRect(), k = from.w / board.width;
  frame.animate([
    { transform: `translate(${from.x - now.left - k * (board.left - now.left)}px,${from.y - now.top}px) scale(${k})`, transformOrigin: '0 0' },
    { transform: 'none', transformOrigin: '0 0' },
  ], { duration: 560, easing: 'cubic-bezier(.2,.8,.2,1)' });
}

const store = (c) => putCase(c).catch(() => toast(t('Could not save. This browser may be out of space.')));

async function fix(c) {
  const r = await fixCase(root, c);
  if (r) await store(r.c);
  open(r ? r.c : c);
}

async function create() {
  const r = await scanCase(root);
  if (!r) return home();
  r.c.title ||= t('Case {n}', { n: (await allCases().catch(() => [])).length + 1 });
  await store(r.c);
  persist();
  openFrom(r.c, r.from);
}

async function backup() {
  const f = new File([await pack(await allCases())], 'casebook-backup.json', { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }).catch(() => {}); return; }
  const url = URL.createObjectURL(f);
  h('a', { href: url, download: f.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function restore(file) {
  const cases = newer(unpack(await file.text()), await allCases());
  await putCases(cases).catch(() => { throw new Problem('Could not save. This browser may be out of space.'); });
  toast(t('Cases restored: {n}', { n: cases.length }));
  home();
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
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => {
      if (file.files[0]) restore(file.files[0]).then(close, complain);
    } });
    b.append(
      h('div', { class: 'langs' }, h('span', {}, t('Language')), segment(Object.entries(LANGS), settings.lang, (k) => { close(); setLang(k); home(); })),
      h('button', { class: 'item', onclick: () => { close(); rules(); } }, t('How to play')),
      h('button', { class: 'item', onclick: () => backup().catch(complain) }, t('Save a backup')),
      h('button', { class: 'item', onclick: () => file.click() }, t('Restore a backup')), file,
      h('p', { class: 'note' }, t('Scans and progress never leave this device. To install, use “Add to Home Screen” in your browser’s share menu.')),
      h('p', { class: 'note' }, t('Free, unofficial fan-made tool for personal use with a book you own. Not affiliated with or endorsed by the author or publishers of Murdoku. It contains no puzzles or artwork from the books.')),
      h('p', { class: 'note' }, t('Version {v}', { v: VERSION })));
  });
}

// Offline copy. A new version is downloaded whole in the background. The app
// switches to it on the case list only, never during a game or a scan.
let registration = null, outdated = false;
function switchVersion() {
  const idle = root.querySelector('.home, .welcome') && !document.querySelector('dialog');
  if (!idle) return;
  if (outdated) location.reload();
  else if (navigator.serviceWorker?.controller) registration?.waiting?.postMessage('activate');
}
async function keepOffline() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  if (location.hostname === 'localhost') { // while developing, always use the files as they are
    for (const reg of await sw.getRegistrations()) reg.unregister();
    return;
  }
  let had = !!sw.controller; // the first one ever is this same version
  sw.addEventListener('controllerchange', () => {
    if (had) { outdated = true; switchVersion(); }
    had = true;
  });
  registration = await sw.register('./sw.js');
  registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', switchVersion));
  // A version already waiting only shows up here a moment later.
  setTimeout(switchVersion, 500);
}

keepOffline().catch(() => {});
applyLang();
if (settings.lang) home(); else welcome();
