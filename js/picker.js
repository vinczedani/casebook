// Press a square, then choose who is there.
import { t } from './i18n.js';
import { h, icon, buzz, segment } from './ui.js';
import { badge, caption, nameOf } from './people.js';

// spot = {x, y, size} of the square on screen. Returns a function that closes it.
export function openPicker(game, i, spot, maybe) {
  const { people, marks } = game.case;
  const named = people.some((p) => p.name);
  const card = h('div', { class: 'picker', role: 'dialog', tabindex: '-1', 'aria-label': t('Who is on this square?') });
  const act = (move) => { buzz(8); close(); move(); };

  const person = (p) => {
    const at = game.case.marks.placed[p.id];
    const on = maybe ? game.notesAt(i).includes(p.id) : at === i;
    const choose = () => { if (maybe) { game.note(p.id, i); draw(); } else act(() => game.place(p.id, i)); };
    return h('button', { class: 'chip' + (on ? ' on' : '') + (at !== undefined && at !== i ? ' placed' : ''), disabled: maybe && at !== undefined, 'aria-pressed': String(on), 'aria-label': nameOf(p), onclick: choose },
      badge(p), named && h('small', {}, caption(p)));
  };
  const draw = () => card.replaceChildren(
    segment([[false, t('Place')], [true, t('Maybe')]], maybe, (v) => { maybe = v; draw(); }),
    h('div', { class: 'who' }, people.map(person)),
    h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: () => act(() => game.toggleCross(i)) }, icon('cross'), marks.x[i] ? t('Allow again') : t('Nobody')),
      (game.personAt(i) || game.notesAt(i).length > 0) && h('button', { class: 'btn small', onclick: () => act(() => game.clear(i)) }, t('Clear')),
      maybe && h('button', { class: 'btn small primary', onclick: close }, t('Done'))));
  draw();

  // Closes on the next press, never on the release that opened it.
  const back = h('div', { class: 'picker-back', onpointerdown: (e) => { if (e.target === back) close(); }, onkeydown: (e) => { if (e.key === 'Escape') close(); } },
    h('div', { class: 'picker-spot', style: `left:${spot.x}px;top:${spot.y}px;width:${spot.size}px;height:${spot.size}px` }), card);
  function close() { back.remove(); }
  document.body.append(back);

  // Below the square if it fits, else above; never on top of it.
  const w = card.offsetWidth, ht = card.offsetHeight, middle = spot.x + spot.size / 2, below = spot.y + spot.size + 10;
  const fits = below + ht < innerHeight - 8;
  card.style.left = Math.max(8, Math.min(innerWidth - w - 8, middle - w / 2)) + 'px';
  card.style.top = (fits ? below : Math.max(8, spot.y - ht - 10)) + 'px';
  card.style.transformOrigin = `${middle - card.offsetLeft}px ${fits ? 0 : ht}px`;
  card.focus({ preventScroll: true });
  return close;
}
