// How suspects are named and drawn, and the sheet that edits them.
import { t } from './i18n.js';
import { h, sheet } from './ui.js';

export const nameOf = (p) => p.name || (p.victim ? t('Victim') : t('Suspect {letter}', { letter: p.letter }));
// Under a badge there is only room for a name; the letter is on the badge.
export const caption = (p) => p.name || (p.victim ? t('Victim') : '\u00a0');

export const badge = (p) => h('span', { class: 'face' + (p.avatar ? '' : ' plain'), style: `--c:${p.color}` },
  p.avatar && h('img', { src: p.avatar, alt: '' }), h('b', {}, p.letter));

export function editPeople(people, done) {
  const row = (p) => {
    const letter = h('input', { type: 'text', value: p.letter, maxlength: 2, 'aria-label': t('Letter'), class: 'letter', oninput: () => { p.letter = letter.value.trim().toUpperCase() || '?'; } });
    // The book names suspects alphabetically, so the letter follows the name.
    const rename = (e) => {
      p.name = e.target.value.trim();
      const first = [...p.name][0]?.toUpperCase();
      if (first && !people.some((q) => q !== p && q.letter === first)) letter.value = p.letter = first;
    };
    return h('div', { class: 'person' }, badge(p), letter,
      h('input', { type: 'text', value: p.name, maxlength: 24, placeholder: p.victim ? t('Victim') : t('Name'), 'aria-label': t('Name'), autocomplete: 'off', onchange: rename }),
      h('label', { class: 'vic' }, h('input', { type: 'radio', name: 'victim', checked: p.victim, onchange: () => people.forEach((q) => { q.victim = q === p; }) }), t('Victim')));
  };
  const dlg = sheet(t('People'), (b) => b.append(
    h('p', {}, t('The letter is what you see on the board. Mark who the victim is.')), ...people.map(row)));
  dlg.addEventListener('close', done);
}
