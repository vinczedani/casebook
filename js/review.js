// Check and correct what was read from the plan.
import { t } from './i18n.js';
import { h, icon, buzz, segment } from './ui.js';
import { gestures } from './gestures.js';
import { sealOutline, toggleSquare, toggleWall } from './rules.js';
import { boardSVG, cellAt, planSVG, shape, toCell } from './board.js';

// Changes `plan` in place. Resolves with {title}, 'corners', or null when
// cancelled. `fixing`: an existing case, which already has its name.
export function reviewPlan(root, { plan, board }, { fixing, note, warning, corners }) {
  return new Promise((resolve) => {
    let tool = 'blocked';
    const over = h('div', { class: 'over' });
    const inner = h('div', { class: 'board-inner' }, board, over);
    const frame = h('div', { class: 'board-frame', style: shape(plan) }, inner);
    const tabs = h('div', {});
    const render = () => {
      over.innerHTML = boardSVG(plan, planSVG(plan, { review: true }));
      tabs.replaceChildren(segment([['blocked', t('Blocked')], ['seat', t('Seat')], ['wall', t('Wall')], ['out', t('Outside')]], tool, (k) => { tool = k; render(); }));
    };
    const touch = gestures(frame, inner, {
      onTap: (fx, fy) => {
        const i = cellAt(plan, fx, fy);
        if (i < 0) return;
        if (tool === 'wall') toggleWall(plan, ...toCell(plan, fx, fy)); else toggleSquare(plan, tool, i);
        buzz(8);
        render();
      },
    });
    const done = (result) => { touch.stop(); resolve(result); };
    const title = h('input', { type: 'text', maxlength: 60, placeholder: t('Page or case name'), 'aria-label': t('Case name') });
    root.replaceChildren(h('main', { class: 'scan' },
      h('header', { class: 'bar' },
        h('button', { class: 'ib', 'aria-label': t('Cancel'), onclick: () => done(null) }, icon('close')),
        h('h1', {}, fixing ? t('Fix the scene') : t('Check the scene')),
        corners && h('button', { class: 'txt', onclick: () => done('corners') }, t('Corners'))),
      frame,
      h('p', { class: 'note' }, warning && h('b', { role: 'alert' }, warning), note),
      tabs,
      h('footer', { class: 'dock' }, !fixing && title,
        h('button', { class: 'btn primary', onclick: () => done({ title: title.value.trim() }) }, fixing ? t('Save') : t('Open the case')))));
    sealOutline(plan);
    render();
  });
}
