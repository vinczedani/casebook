import { t } from './i18n.js';
import { h, sheet } from './ui.js';

export function rules(after) {
  const dlg = sheet(t('How to play'), (b, close) => b.append(
    h('ol', {},
      h('li', {}, h('b', {}, t('Read the clues.'), ' '), t('Scan the suspects page, or keep the book open beside you.')),
      h('li', {}, h('b', {}, t('Tap a square, pick a person.'), ' '), t('Choose Maybe to pencil in several people, or Nobody to rule the square out.')),
      h('li', {}, h('b', {}, t('Use the grid.'), ' '), t('Each row and each column holds exactly one person. Once someone is placed, their row and column go dark.')),
      h('li', {}, h('b', {}, t('Name the murderer.'), ' '), t('It is whoever is alone with the victim in the same area. The button appears when everyone is placed.'))),
    h('p', {}, t('There are as many people as rows, victim (V) included: 6 people on a 6 × 6 scene. If a scene is longer one way, count its shorter side: the extra rows or columns stay empty.')),
    h('p', {}, t('Furniture blocks a square unless the book marks it as a seat, such as a chair or a horse. “Beside” means directly left, right, above or below, in the same area.')),
    h('p', {}, t('Faster ways: hold a square to change what is there, pinch to zoom, or pick Nobody and drag to cross out many squares.')),
    h('p', {}, t('Did the scan get a square or wall wrong? Open the ⋯ menu and choose Fix the scene.')),
    h('button', { class: 'btn primary', onclick: close }, t('Got it'))));
  if (after) dlg.addEventListener('close', after);
}
