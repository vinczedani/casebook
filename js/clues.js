// Photos of the suspects page: the strip under the board, the full pages, and
// linking each face to its person.
import { t } from './i18n.js';
import { h, icon, sheet, confirmSheet, complain, draw, toBlob, buzz } from './ui.js';
import { gestures } from './gestures.js';
import { capture } from './camera.js';
import { nameOf } from './people.js';

const FACE = 0.075; // half a portrait, as a share of the page width

// `changed` runs after pages or faces change, to redraw and save.
export function cluePages(c, changed) {
  const { people } = c;
  const strip = h('div', { class: 'clue' });
  let urls = c.clues.map((b) => URL.createObjectURL(b));

  // Leaving the case waits for a page that is still being added.
  let adding = null, live = true;
  const add = () => (adding = scanPage());
  async function scanPage() {
    try {
      const shot = await capture({ title: t('Scan the suspects page'), hint: t('Fill the view with the suspects and their clues') });
      if (!shot) return;
      const page = await toBlob(draw(shot, 2400), 0.82);
      c.clues.push(page);
      urls.push(URL.createObjectURL(page));
      changed();
      if (live) open({ page: c.clues.length - 1, linking: true });
    } catch (e) { complain(e); }
  }

  function remove(page) {
    c.clues.splice(page, 1);
    URL.revokeObjectURL(urls.splice(page, 1)[0]);
    for (const p of people) {
      if (p.spot?.page === page) { delete p.spot; delete p.avatar; }
      else if (p.spot?.page > page) p.spot.page--;
    }
    changed();
  }

  // focus: a linked person to zoom in on.
  function open({ page = 0, focus = null, linking = false } = {}) {
    if (focus) page = focus.spot.page;
    const queue = linking ? people.filter((p) => !p.spot) : [];
    const prompt = h('p', { class: 'tag-prompt', role: 'status' });
    const img = h('img', { alt: t('Suspects and clues'), draggable: 'false' });
    const pins = h('div', { class: 'pins' });
    const inner = h('div', { class: 'page-inner' }, img, pins);
    const view = h('div', { class: 'page-view' }, inner);
    const buttons = h('div', { class: 'row' });

    const drawPins = () => pins.replaceChildren(...people.filter((p) => p.spot?.page === page).map((p) =>
      h('span', { style: `left:${p.spot.x * 100}%;top:${p.spot.y * 100}%;background:${p.color}` }, p.letter)));
    const ask = () => {
      if (queue.length) {
        prompt.replaceChildren(h('span', {}, t('Tap this face:'), ' ', h('b', {}, nameOf(queue[0]))),
          h('button', { class: 'txt', onclick: () => { queue.shift(); ask(); } }, t('Skip')));
      } else if (linking) prompt.replaceChildren(h('span', {}, t('All linked. Tap anyone on the board screen to see their clue.')));
    };
    const leaveFor = (next) => { dlg.close(); next(); };
    const show = () => {
      img.src = urls[page];
      drawPins();
      buttons.replaceChildren(
        ...(urls.length > 1 ? urls.map((_, i) => h('button', { class: 'btn small' + (i === page ? ' primary' : ''), onclick: () => { page = i; show(); } }, t('Page {n}', { n: i + 1 }))) : []),
        h('button', { class: 'btn small', onclick: () => leaveFor(add) }, t('Add page')),
        h('button', { class: 'btn small', onclick: () => leaveFor(() => open({ page, linking: true })) }, t('Link faces')),
        h('button', { class: 'btn small danger', onclick: () => confirmSheet(t('Remove this page?'), t('The photo and its face links go away. Your marks stay.'), t('Remove'), () => leaveFor(() => remove(page))) }, t('Remove')));
    };
    const link = (x, y) => {
      if (!queue.length || x < 0 || y < 0 || x > 1 || y > 1) return;
      const p = queue.shift(), w = img.naturalWidth, r = w * FACE;
      const face = h('canvas', { width: 112, height: 112 });
      face.getContext('2d').drawImage(img, x * w - r, y * img.naturalHeight - r, 2 * r, 2 * r, 0, 0, 112, 112);
      p.spot = { page, x, y };
      p.avatar = face.toDataURL('image/jpeg', 0.8);
      buzz(10);
      drawPins();
      ask();
      changed();
    };

    const dlg = sheet(t('Clue pages'), (b) => b.append(prompt, view, buttons));
    dlg.classList.add('tall');
    const zoom = gestures(view, inner, { max: 7, onTap: link });
    dlg.addEventListener('close', zoom.stop);
    show();
    ask();
    if (focus) img.decode().then(() => zoom.focus(focus.spot.x, focus.spot.y + 0.05, 2.4)).catch(() => {});
  }

  // The selected person's name and clue, cut out of the photo. Their face is
  // already in the tray, so start just below it.
  function crop(p) {
    const img = h('img', { src: urls[p.spot.page], alt: t('Clue for {name}', { name: nameOf(p) }) });
    const box = h('button', { class: 'clue-crop', 'aria-label': t('Open the page at {name}', { name: nameOf(p) }), onclick: () => open({ focus: p }) }, img);
    const align = () => {
      const w = box.clientWidth / 0.55, ht = (w * img.naturalHeight) / img.naturalWidth;
      const x = Math.min(0, Math.max(box.clientWidth - w, box.clientWidth / 2 - p.spot.x * w));
      const y = Math.min(0, Math.max(box.clientHeight - ht, -p.spot.y * ht - 0.085 * w));
      img.style.width = w + 'px';
      img.style.transform = `translate(${x}px,${y}px)`;
    };
    img.decode().then(align).catch(() => {});
    return box;
  }
  const message = (text, ...buttons) => h('div', { class: 'clue-empty' }, h('p', {}, text), h('div', { class: 'row' }, buttons));

  function render(p) {
    if (!urls.length) {
      strip.replaceChildren(message(t('Scan the suspects page too and the clues stay next to the board.'),
        h('button', { class: 'btn', onclick: add }, icon('camera'), t('Scan suspects'))));
    } else if (p?.spot) strip.replaceChildren(crop(p));
    else {
      strip.replaceChildren(message(p ? t('{name} is not linked to the page yet.', { name: nameOf(p) }) : t('Pick someone to see their clue here.'),
        h('button', { class: 'btn', onclick: () => open() }, t('Open clues')),
        people.some((q) => !q.spot) && h('button', { class: 'btn', onclick: () => open({ linking: true }) }, t('Link faces'))));
    }
  }

  return {
    strip, render, add, open,
    finish() { live = false; return adding; },
    stop() { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; },
  };
}
