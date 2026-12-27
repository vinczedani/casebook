// The game screen.
import { t } from './i18n.js';
import { h, icon, toast, sheet, confirmSheet, clock, buzz } from './ui.js';
import { gestures } from './gestures.js';
import { analyse } from './rules.js';
import { createGame } from './game.js';
import { openSession } from './session.js';
import { accuse } from './accuse.js';
import { boardSVG, cellAt, planSVG, marksSVG, shape, squareAt } from './board.js';
import { badge, caption, editPeople, nameOf } from './people.js';
import { openPicker } from './picker.js';
import { cluePages } from './clues.js';
import { rules } from './help.js';
import { settings, saveSettings } from './settings.js';
import { VERSION } from './version.js';

// Functions, because the language can change while the app runs.
const TOOLS = () => [['place', t('Place'), 'pin'], ['maybe', t('Maybe'), 'pencil'], ['cross', t('Nobody'), 'cross']];
const VIEWS = () => ({ scene: t('Scene'), faded: t('Faded scene'), plan: t('Plan') });

// Shows case `c` in `root`; calls exit() or exit('fix') once it is saved.
export function play(root, c, exit) {
  const { plan, people } = c;
  let tool = 'place', selected = null, info = null, closePicker = () => {}, leaving = false;
  const session = openSession(c, drawTime);
  const changed = () => { render(); session.save(); };
  const game = createGame(c, changed);
  const clues = cluePages(c, changed);

  // ----- touching the board -----
  const pick = (i) => {
    closePicker();
    closePicker = openPicker(game, i, squareAt(plan, i, inner.getBoundingClientRect()), tool === 'maybe');
  };
  const onTap = (fx, fy) => {
    const i = cellAt(plan, fx, fy), here = game.personAt(i);
    if (i < 0 || plan.out[i]) return;
    if (c.solved) { if (here) select(here.id); return; }
    if (tool === 'cross') { if (!here && game.usable(i)) game.toggleCross(i); return; }
    if (!game.usable(i)) { toast(t('Nobody can stand there.')); return; }
    // Someone chosen below and not placed yet goes straight in. Otherwise ask,
    // so reading a placed person's clue never moves them by accident.
    if (!selected || here || c.marks.placed[selected] !== undefined) { pick(i); return; }
    buzz(8);
    if (tool === 'maybe') game.note(selected, i); else game.place(selected, i);
  };
  const onLong = (fx, fy) => {
    if (tool === 'cross') return false; // may still become a drag
    const i = cellAt(plan, fx, fy);
    if (!game.usable(i) || c.solved) return true;
    buzz(20);
    pick(i);
    return true;
  };
  const onPaint = (fx, fy, first) => {
    const i = cellAt(plan, fx, fy);
    if (first) {
      if (tool !== 'cross' || c.solved) return false;
      game.startStroke(i);
    }
    if (game.paint(i)) drawBoard();
    return true;
  };

  // ----- layout -----
  const boardURL = URL.createObjectURL(c.board);
  const markLayer = h('div', { class: 'over' });
  const planLayer = h('div', { class: 'over plan-layer' });
  planLayer.innerHTML = boardSVG(plan, planSVG(plan));
  const inner = h('div', { class: 'board-inner' }, h('img', { alt: t('Crime scene'), src: boardURL, draggable: 'false' }), planLayer, markLayer);
  const frame = h('div', { class: 'board-frame', style: shape(plan), role: 'application', 'aria-label': t('Crime scene board') }, inner);
  const touch = gestures(frame, inner, { onTap, onLong, onPaint, onPaintEnd: game.endStroke });
  const banner = h('div', { class: 'banner', role: 'status' });
  const tools = h('div', { class: 'tools' });
  const tray = h('div', { class: 'tray', role: 'listbox', 'aria-label': t('People') });
  const title = h('h1', {}), timer = h('span', { class: 'timer' });
  const button = (name, label, onclick) => h('button', { class: 'ib', 'aria-label': label, onclick }, icon(name));
  const undoB = button('undo', t('Undo'), game.undo), redoB = button('redo', t('Redo'), game.redo);
  root.replaceChildren(h('main', { class: 'play' },
    h('header', { class: 'bar' },
      button('back', t('All cases'), () => leave()),
      h('div', { class: 'heading' }, title, timer),
      undoB, redoB,
      button('eye', t('Change view'), cycleView),
      button('more', t('Menu'), menu)),
    frame, tools, tray, banner, clues.strip));

  function drawTime() { timer.textContent = settings.timer ? clock(session.time()) : ''; }

  function cycleView() {
    const views = VIEWS(), keys = Object.keys(views);
    saveSettings({ view: keys[(keys.indexOf(settings.view) + 1) % keys.length] });
    render();
    toast(views[settings.view]);
  }

  function select(id) {
    selected = selected === id ? null : id;
    if (selected && tool === 'cross') tool = 'place';
    render();
    if (selected) tray.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }

  let shown = c.marks.placed; // who was where at the last redraw
  function drawBoard() {
    info = analyse(plan, c.marks);
    const before = c.trial && JSON.parse(c.trial);
    markLayer.innerHTML = boardSVG(plan, marksSVG(plan, c.marks, info, { people, selected, dim: settings.dim && !c.solved, nudge: settings.nudge && !c.solved, before }));
    // Pop only who just moved, not the whole board on every redraw.
    const { placed } = c.marks;
    for (const p of people) if (placed[p.id] !== undefined && placed[p.id] !== shown[p.id]) markLayer.querySelector(`[data-id="${p.id}"]`)?.classList.add('pop');
    shown = { ...placed };
  }

  function render() {
    const solved = !!c.solved;
    drawBoard();
    drawTime();
    frame.dataset.view = settings.view;
    title.textContent = c.title || t('Untitled case');
    undoB.disabled = solved || !c.undo.length;
    redoB.disabled = solved || !c.redo.length;
    tools.replaceChildren(
      ...TOOLS().map(([k, label, i]) => h('button', { class: k === tool ? 'on' : '', 'aria-pressed': String(k === tool), disabled: solved, onclick: () => { tool = k; render(); } }, icon(i), label)),
      h('button', { class: 'trial' + (c.trial ? ' on' : ''), 'aria-pressed': String(!!c.trial), disabled: solved, onclick: () => (c.trial ? game.endTrial(true) : game.startTrial()) }, icon('fork'), t('What if')));
    const scroll = tray.scrollLeft;
    tray.replaceChildren(...people.map((p) => {
      const on = p.id === selected, placed = c.marks.placed[p.id] !== undefined;
      return h('button', { class: 'chip' + (on ? ' on' : '') + (placed ? ' placed' : ''), role: 'option', 'aria-selected': String(on), 'aria-label': placed ? t('{name}, placed', { name: nameOf(p) }) : nameOf(p), onclick: () => select(p.id) },
        badge(p), h('small', {}, caption(p)), placed && h('i', {}, icon('check')));
    }));
    tray.scrollLeft = scroll;
    drawBanner();
    clues.render(game.person(selected));
  }

  // What to say under the board: [colour, text, ...[button, action]]
  function news() {
    if (c.solved) return ['good', t('Case closed: {name}', { name: nameOf(game.person(c.solved.by)) }), [t('Reopen'), reopen]];
    const problem = info.clash.size ? t('Two people share a row or column') : info.dead.length ? t('A row or column has no squares left') : '';
    // A contradiction is just what a theory is meant to show.
    if (c.trial) return [problem ? 'bad' : 'guess', problem || t('New marks are only a theory'), [t('Discard'), () => game.endTrial(false)], [t('Keep'), () => game.endTrial(true)]];
    if (problem) return ['bad', problem];
    if (Object.keys(c.marks.placed).length === people.length) return ['good', t('Everyone is placed'), [t('Name the murderer'), () => accuse(c, solve)]];
    return null;
  }
  function drawBanner() {
    const [kind = '', text, ...actions] = news() || [];
    banner.className = 'banner ' + kind;
    banner.hidden = !text;
    banner.replaceChildren(...(text ? [h('span', {}, text), ...actions.map(([label, onclick]) => h('button', { onclick }, label))] : []));
  }

  // ----- closing the case -----
  function solve(p) {
    session.stopClock();
    game.solve(p.id);
    buzz([30, 60, 30]);
    const stamp = h('div', { class: 'stamp' }, t('Case closed'));
    frame.append(stamp);
    setTimeout(() => stamp.remove(), 2600);
    toast(t('Solved in {time}. Your placement fits the grid; compare with the book\'s answer for the clues.', { time: clock(session.time()) }));
  }
  function reopen() { session.startClock(); game.reopen(); }

  function menu() {
    sheet(t('Case'), (b, close) => {
      const item = (label, fn, cls = '') => h('button', { class: 'item ' + cls, onclick: () => { close(); fn(); } }, label);
      const toggle = (key, label, note) => h('label', { class: 'switch' }, h('span', {}, label, h('small', {}, note)),
        h('input', { type: 'checkbox', checked: settings[key], onchange: (e) => { saveSettings({ [key]: e.target.checked }); render(); } }));
      b.append(
        h('input', { type: 'text', value: c.title, maxlength: 60, placeholder: t('Page or case name'), 'aria-label': t('Case name'), oninput: (e) => { c.title = e.target.value.trim(); changed(); } }),
        item(t('How to play'), () => rules()),
        item(t('People and names'), () => editPeople(people, changed)),
        item(t('Fix the scene'), () => leave('fix')),
        c.clues.length ? item(t('Open clue pages'), () => clues.open()) : item(t('Scan the suspects page'), clues.add),
        toggle('dim', t('Shade used rows and columns'), t('Darkens squares nobody else can take')),
        toggle('nudge', t('Point out last squares'), t('Outlines the only square left in a line')),
        toggle('timer', t('Show timer'), t('Stops while the app is closed')),
        item(t('Clear all marks'), () => confirmSheet(t('Clear all marks?'), t('Everyone leaves the board. You can still undo this.'), t('Clear'), () => { session.startClock(); game.clearAll(); }), 'warn'),
        h('p', { class: 'note' }, t('Version {v}', { v: VERSION })));
    });
  }

  async function leave(next) {
    if (leaving) return;
    leaving = true;
    closePicker();
    touch.stop();
    root.inert = true; // nothing can be changed any more
    await clues.finish();
    await session.close();
    clues.stop();
    URL.revokeObjectURL(boardURL);
    root.inert = false;
    exit(next);
  }

  render();
  if (!settings.helped) rules(() => saveSettings({ helped: true }));
}
