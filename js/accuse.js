// Naming the murderer once everyone is placed.
import { t } from './i18n.js';
import { h, sheet } from './ui.js';
import { checkAccusation } from './rules.js';
import { badge, nameOf } from './people.js';

const WHY = {
  'no-victim': () => t('The victim is not on the board.'),
  crowd: (name) => t('{name} was there, but so were others.', { name }),
  elsewhere: (name) => t('{name} was not in the same area as the victim.', { name }),
};

// Calls solve(person) when the accusation holds, or the player insists.
export function accuse({ plan, marks, people }, solve) {
  sheet(t('Who did it?'), (b, close) => {
    const verdict = h('div', { class: 'verdict', role: 'status' });
    const settle = (p) => { close(); solve(p); };
    const judge = (p) => {
      const { ok, reason } = checkAccusation(plan, marks, people, p.id);
      if (ok) { settle(p); return; }
      verdict.replaceChildren(h('p', {}, WHY[reason](nameOf(p))), h('button', { class: 'btn small', onclick: () => settle(p) }, t('Close the case anyway')));
      verdict.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 160, iterations: 2 });
    };
    b.append(h('p', {}, t('The murderer is the one person alone with the victim in the same area.')),
      h('div', { class: 'lineup' }, people.filter((p) => !p.victim).map((p) => h('button', { class: 'chip', 'aria-label': nameOf(p), onclick: () => judge(p) }, badge(p), p.name && h('small', {}, p.name)))), verdict);
  });
}
